import type { CategoriaReporte, ResponsableReporte } from '@volador/shared';
import { transicionPermitida } from '@volador/shared';
import type { TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { SituacionesEnMemoria } from './fakesSituacion.ts';
import type { PerfilLaboral } from '../src/puertos/formatos.ts';
import type {
  EventoReporteRegistro,
  FotoReporte,
  ReporteConPersona,
  ReporteRegistro,
  ReportesRepository,
} from '../src/puertos/reportes.ts';
import type { AdminPrueba } from './fakesNotificaciones.ts';

/** Las mismas de `reportes_por_defecto` (migración 0029). */
export const CATEGORIAS_POR_DEFECTO = [
  'Agua acumulada / criaderos de mosquitos',
  'Orden y aseo',
  'Equipos o herramientas',
  'Eléctrico',
  'Trabajo en alturas',
  'No uso de EPP',
  'Químicos',
  'Animales',
  'Otro',
] as const;
export const URL_FORM_PRECARGADA = 'https://docs.google.com/forms/d/e/1FAIpQLSebiJLmvo5GncZrBAr6--4aeitWwU6f8s-VSJljEBklSJC39A/viewform';

interface Fuentes {
  readonly ahora: () => Date;
  readonly empresas: readonly { readonly id: string; readonly codigo: string }[];
  readonly trabajadores: readonly TrabajadorCertificado[];
  readonly admins: readonly AdminPrueba[];
  readonly perfiles: ReadonlyMap<string, PerfilLaboral>;
  readonly situaciones: Pick<SituacionesEnMemoria, 'esPrueba'>;
}

type Guardado = { -readonly [K in keyof Omit<ReporteRegistro, 'categoria'>]: ReporteRegistro[K] };
type Ajuste = { canal: 'interno' | 'externo'; url: string | null; actualizadoEn: string; por: string | null };

const hexa = (n: number, ancho: number) => n.toString(16).padStart(ancho, '0');

/** Doble en memoria de `ReportesRepository` (mismas restricciones que la 0029). */
export function crearReportesEnMemoria({ ahora, empresas, trabajadores, admins, perfiles, situaciones }: Fuentes) {
  let secuencia = 0;
  const nuevoId = (prefijo: string) => `${prefijo}-0000-4000-8000-${hexa(++secuencia, 12)}`;
  /** Hora de la BD: una milésima más por fila, para que el orden por fecha sea estable. */
  const momento = () => new Date(ahora().getTime() + secuencia).toISOString();

  const categorias: (CategoriaReporte & { empresaId: string })[] = [];
  const ajustes = new Map<string, Ajuste>();
  const reportes: Guardado[] = [];
  const eventos: EventoReporteRegistro[] = [];
  const bucket = new Map<string, Uint8Array>();

  const porDefecto = (empresaId: string) => {
    CATEGORIAS_POR_DEFECTO.forEach((nombre, i) => {
      if (categorias.some((c) => c.empresaId === empresaId && c.nombre === nombre)) return;
      categorias.push({ id: nuevoId('cccccccc'), empresaId, nombre, descripcion: null, activa: true, orden: i + 1 });
    });
    if (!ajustes.has(empresaId))
      ajustes.set(empresaId, { canal: 'interno', url: URL_FORM_PRECARGADA, actualizadoEn: momento(), por: null });
  };
  for (const e of empresas) porDefecto(e.id);

  const publica = ({ empresaId: _e, ...c }: CategoriaReporte & { empresaId: string }): CategoriaReporte => c;
  const adminRef = (id: string | null): ResponsableReporte | null => {
    const a = admins.find((x) => x.id === id);
    return a ? { id: a.id, nombre: a.nombre, email: a.email } : null;
  };
  const registro = (r: Guardado): ReporteRegistro => ({ ...r, categoria: categorias.find((c) => c.id === r.categoriaId)?.nombre ?? '' });
  const conPersona = (r: Guardado): ReporteConPersona => {
    const t = trabajadores.find((x) => x.id === r.trabajadorId);
    if (!t) throw new Error('reporte sin persona');
    return {
      ...registro(r),
      persona: { id: t.id, nombre: t.nombre, tipo: t.tipo === 'Contratista' ? 'Contratista' : 'Trabajador', cargo: t.cargo },
      responsable: adminRef(r.responsableAdminId),
    };
  };
  const pendiente = (r: Guardado) => r.estado === 'abierto' || r.estado === 'en_gestion';
  const vencido = (r: Guardado, hoy: string) => pendiente(r) && r.fechaCompromiso !== null && r.fechaCompromiso < hoy;
  /** Fecha de Bogotá (UTC−5) de un instante. */
  const diaBogota = (iso: string) => new Date(new Date(iso).getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
  const duplicada = (empresaId: string, nombre: string | undefined, salvo: string | null) =>
    categorias.some((c) => c.empresaId === empresaId && c.nombre === nombre && c.id !== salvo);
  const recientes = (a: Guardado, b: Guardado) => b.createdAt.localeCompare(a.createdAt);

  const repo: ReportesRepository = {
    async listCategorias(empresaId) {
      return categorias
        .filter((c) => c.empresaId === empresaId)
        .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre))
        .map(publica);
    },
    async crearCategoria(empresaId, datos, orden) {
      if (duplicada(empresaId, datos.nombre, null)) return 'nombre_duplicado';
      const nueva = { id: nuevoId('cccccccc'), empresaId, nombre: datos.nombre, descripcion: datos.descripcion, activa: true, orden };
      categorias.push(nueva);
      return publica(nueva);
    },
    async actualizarCategoria(empresaId, id, cambios) {
      if (duplicada(empresaId, cambios.nombre, id)) return 'nombre_duplicado';
      const c = categorias.find((x) => x.empresaId === empresaId && x.id === id);
      if (!c) return null;
      Object.assign(c, Object.fromEntries(Object.entries(cambios).filter(([, v]) => v !== undefined)));
      return publica({ ...c });
    },
    async ordenarCategorias(empresaId, ids) {
      for (const [i, id] of ids.entries()) {
        const c = categorias.find((x) => x.empresaId === empresaId && x.id === id);
        if (c) c.orden = i + 1;
      }
    },
    async findCanal(empresaId) {
      const a = ajustes.get(empresaId);
      return a ? { canal: a.canal, url: a.url, actualizadoEn: a.actualizadoEn } : null;
    },
    async guardarCanal(empresaId, canal, url, adminId, updatedAt) {
      if (canal === 'externo' && url === null) throw new Error('empresa_ajustes_canal_check');
      ajustes.set(empresaId, { canal, url, actualizadoEn: updatedAt, por: adminId });
      return { canal, url, actualizadoEn: updatedAt };
    },
    async asegurarPorDefecto(empresaId) {
      porDefecto(empresaId);
    },
    async findEmpresa(empresaId) {
      const e = empresas.find((x) => x.id === empresaId);
      return e ? { id: e.id, codigo: e.codigo } : null;
    },
    async findEmpresaPorCodigo(codigo) {
      const e = empresas.find((x) => x.codigo === codigo);
      return e ? { id: e.id, codigo: e.codigo } : null;
    },
    async empresaUnica() {
      const [unica, otra] = empresas;
      return unica && !otra ? { id: unica.id, codigo: unica.codigo } : null;
    },

    async crear(nuevo) {
      const repetida = reportes.some((r) => r.trabajadorId === nuevo.trabajadorId && r.claveIdempotencia === nuevo.claveIdempotencia);
      if (nuevo.claveIdempotencia !== null && repetida) return 'clave_duplicada';
      const id = nuevoId('eeeeeeee');
      const r: Guardado = {
        ...nuevo,
        id,
        consecutivo: `RCI-${String(reportes.length + 1).padStart(4, '0')}`,
        fotoPath: null,
        fotoMime: null,
        fotoClave: null,
        estado: 'abierto',
        responsableAdminId: null,
        accionCorrectiva: null,
        fechaCompromiso: null,
        cerradoEn: null,
        createdAt: momento(),
        updatedAt: momento(),
      };
      reportes.push(r);
      return registro(r);
    },
    async findPorClave(trabajadorId, clave) {
      const r = reportes.find((x) => x.trabajadorId === trabajadorId && x.claveIdempotencia === clave);
      return r ? registro(r) : null;
    },
    async findDeEmpresa(id, empresaId) {
      const r = reportes.find((x) => x.id === id && x.empresaId === empresaId);
      return r ? conPersona(r) : null;
    },
    async listDeTrabajador(trabajadorId, limite) {
      return reportes
        .filter((r) => r.trabajadorId === trabajadorId)
        .sort(recientes)
        .slice(0, limite)
        .map(registro);
    },
    async guardarFoto(id, foto: FotoReporte, updatedAt) {
      const r = reportes.find((x) => x.id === id);
      if (!r || r.fotoPath !== null) return false;
      Object.assign(r, { fotoPath: foto.path, fotoMime: foto.mime, fotoClave: foto.clave, updatedAt });
      return true;
    },
    async actualizar(leido, cambios, updatedAt) {
      const r = reportes.find((x) => x.id === leido.id && x.empresaId === leido.empresaId);
      if (!r || r.updatedAt !== leido.updatedAt) return null;
      const nuevo = { ...r, ...cambios, updatedAt };
      // `reportes_condicion_cierre_check`: cerrado ⇔ con acción correctiva y fecha de cierre.
      const coherente = nuevo.estado === 'cerrado' ? nuevo.accionCorrectiva !== null && nuevo.cerradoEn !== null : nuevo.cerradoEn === null;
      if (!coherente || (nuevo.estado !== r.estado && !transicionPermitida(r.estado, nuevo.estado))) throw new Error('cierre_check');
      Object.assign(r, nuevo);
      return registro(r);
    },
    async listar(empresaId, f, hoy) {
      const filtrados = reportes
        .filter((r) => r.empresaId === empresaId && !situaciones.esPrueba(r.trabajadorId))
        .filter((r) => !f.estado || r.estado === f.estado)
        .filter((r) => !f.tipo || r.tipo === f.tipo)
        .filter((r) => !f.categoriaId || r.categoriaId === f.categoriaId)
        .filter((r) => !f.sede || r.sede === f.sede)
        .filter((r) => !f.desde || diaBogota(r.createdAt) >= f.desde)
        .filter((r) => !f.hasta || diaBogota(r.createdAt) <= f.hasta)
        .filter((r) => !f.vencidos || vencido(r, hoy))
        .sort(recientes);
      const desde = (f.pagina - 1) * f.porPagina;
      return { filas: filtrados.slice(desde, desde + f.porPagina).map(conPersona), total: filtrados.length };
    },
    async contadores(empresaId, hoy) {
      const propios = reportes.filter((r) => r.empresaId === empresaId && !situaciones.esPrueba(r.trabajadorId));
      const cuenta = (estado: Guardado['estado']) => propios.filter((r) => r.estado === estado).length;
      return {
        abiertos: cuenta('abierto'),
        enGestion: cuenta('en_gestion'),
        vencidos: propios.filter((r) => vencido(r, hoy)).length,
        cerrados: cuenta('cerrado'),
        descartados: cuenta('descartado'),
        total: propios.length,
      };
    },
    async sedes(empresaId) {
      const deReportes = reportes.filter((r) => r.empresaId === empresaId && !situaciones.esPrueba(r.trabajadorId)).map((r) => r.sede);
      const dePersonas = trabajadores
        .filter((t) => t.empresaId === empresaId && !situaciones.esPrueba(t.id))
        .map((t) => perfiles.get(t.id)?.sede ?? null);
      return [...new Set([...deReportes, ...dePersonas].flatMap((s) => (s?.trim() ? [s.trim()] : [])))].sort();
    },
    async listResponsables(empresaId) {
      return admins
        .filter((a) => a.empresaId === empresaId && (a.rol ?? 'sst') === 'sst' && a.activo !== false)
        .map((a) => ({ id: a.id, nombre: a.nombre, email: a.email }));
    },
    async sedeDe(trabajadorId) {
      return perfiles.get(trabajadorId)?.sede ?? null;
    },
    async crearEvento(e) {
      eventos.push({ ...e, id: nuevoId('dddddddd'), admin: adminRef(e.adminId), createdAt: momento() });
    },
    async listEventos(reporteId) {
      return eventos.filter((e) => e.reporteId === reporteId);
    },
    async subirFoto(path, contenido) {
      bucket.set(path, contenido);
    },
    async descartarFoto(path) {
      bucket.delete(path);
    },
    async descargarFoto(path) {
      return bucket.get(path) ?? null;
    },
  };

  return { repo, categorias, ajustes, reportes, eventos, bucket };
}
