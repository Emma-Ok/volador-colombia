import type { EventoNotificacion, Notificacion, RolAdmin } from '@volador/shared';
import { categoriaDe } from '@volador/shared/notificaciones/categorias-reglas';
import type { AdminCuenta } from '../src/puertos/admin.ts';
import type { TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { SituacionesEnMemoria } from './fakesSituacion.ts';
import type { PerfilLaboral } from '../src/puertos/formatos.ts';
import type { NotificacionNueva, NotificacionesRepository, ReglaRegistro } from '../src/puertos/notificaciones.ts';

/** Reglas por defecto: las mismas de `notificacion_reglas_por_defecto` (la versión vigente es la de la migración 0029). */
export const REGLAS_POR_DEFECTO: readonly Omit<ReglaRegistro, 'id' | 'empresaId' | 'updatedAt'>[] = [
  {
    evento: 'reporte_riesgo_nuevo',
    activa: true,
    prioridad: 'alta',
    tituloPlantilla: 'Nuevo reporte de peligros: {nombre}',
    mensajePlantilla: '{nombre} ({sede}) registró la identificación de peligros de {curso}. Revísala en el consolidado de peligros.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'evaluacion_reprobada_max_intentos',
    activa: true,
    prioridad: 'alta',
    tituloPlantilla: '{nombre} agotó los intentos de la evaluación',
    mensajePlantilla:
      '{nombre} ({sede}) reprobó el último intento de la evaluación de {curso}. Debe volver a ver el video antes de repetirla.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'certificado_emitido',
    activa: true,
    prioridad: 'baja',
    tituloPlantilla: 'Certificado emitido: {nombre}',
    mensajePlantilla: '{nombre} ({sede}) completó {programa} y recibió su certificado.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'formato_firmado',
    activa: true,
    prioridad: 'media',
    tituloPlantilla: 'Formato firmado: {formato}',
    mensajePlantilla: '{nombre} ({sede}) firmó el formato {formato}.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'inscripcion_estancada',
    activa: true,
    prioridad: 'media',
    tituloPlantilla: '{nombre} lleva {dias} días sin avanzar',
    mensajePlantilla: '{nombre} ({sede}) no registra avance en {programa} desde hace {dias} días o más.',
    parametros: { dias: 7 },
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'reporte_condicion_nuevo',
    activa: true,
    prioridad: 'alta',
    tituloPlantilla: 'Nuevo reporte {consecutivo}: {tipo}',
    mensajePlantilla: '{nombre} reportó {tipo} en {lugar} (categoría: {categoria}). Revísalo y asigna un responsable.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'certificado_por_vencer',
    activa: true,
    prioridad: 'media',
    tituloPlantilla: 'Certificado por vencer: {nombre}',
    mensajePlantilla: 'El certificado de {nombre} ({sede}) en {programa} vence el {vence}.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'certificado_vencido',
    activa: true,
    prioridad: 'alta',
    tituloPlantilla: 'Certificado vencido: {nombre}',
    mensajePlantilla: 'El certificado de {nombre} ({sede}) en {programa} venció el {vence}. Debe renovarlo.',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
  {
    evento: 'induccion_completada',
    activa: true,
    prioridad: 'baja',
    tituloPlantilla: 'Inducción general completada: {nombre}',
    mensajePlantilla: '{nombre} completó la inducción general ({codigo}).',
    parametros: {},
    destinatarios: 'todos_sst',
    adminsDestino: [],
  },
];

export type AdminPrueba = AdminCuenta & { rol?: RolAdmin; activo?: boolean };

/** Fila de la bandeja en memoria (con el destinatario y la empresa). */
export type NotificacionGuardada = Notificacion & Pick<NotificacionNueva, 'adminId' | 'empresaId' | 'reglaId' | 'clave'>;

interface Fuentes {
  readonly ahora: () => Date;
  readonly empresas: readonly { readonly id: string }[];
  readonly trabajadores: readonly TrabajadorCertificado[];
  readonly admins: readonly AdminPrueba[];
  readonly perfiles: ReadonlyMap<string, PerfilLaboral>;
  readonly situaciones: Pick<SituacionesEnMemoria, 'vigente'>;
}

/**
 * Doble en memoria de `NotificacionesRepository`. `fallar.activo = true` hace que toda operación lance (para probar
 * que la acción que dispara el evento no se rompe).
 */
export function crearNotificacionesEnMemoria(fuentes: Fuentes) {
  const { ahora, empresas, trabajadores, admins, perfiles, situaciones } = fuentes;
  const reglas: ReglaRegistro[] = [];
  const bandeja: NotificacionGuardada[] = [];
  const fallar = { activo: false };
  let secuencia = 0;
  const nuevoId = (prefijo: string) => `${prefijo}-0000-4000-8000-${String(++secuencia).padStart(12, '0')}`;

  const comprobar = () => {
    if (fallar.activo) throw new Error('fallo simulado de la base');
  };

  function asegurar(empresaId: string): void {
    for (const base of REGLAS_POR_DEFECTO) {
      if (reglas.some((r) => r.empresaId === empresaId && r.evento === base.evento)) continue;
      reglas.push({ ...base, id: nuevoId('abcdef00'), empresaId, updatedAt: ahora().toISOString() });
    }
  }
  for (const empresa of empresas) asegurar(empresa.id);

  const regla = (empresaId: string, evento: EventoNotificacion) => reglas.find((r) => r.empresaId === empresaId && r.evento === evento);
  const delAdmin = (adminId: string) => bandeja.filter((n) => n.adminId === adminId);

  const repo: NotificacionesRepository = {
    async findRegla(empresaId, evento) {
      comprobar();
      return regla(empresaId, evento) ?? null;
    },
    async listReglas(empresaId) {
      comprobar();
      return reglas.filter((r) => r.empresaId === empresaId);
    },
    async actualizarRegla(empresaId, evento, cambios, updatedAt) {
      comprobar();
      const i = reglas.findIndex((r) => r.empresaId === empresaId && r.evento === evento);
      const actual = reglas[i];
      if (!actual) return null;
      reglas[i] = { ...actual, ...cambios, adminsDestino: [...cambios.adminsDestino], updatedAt };
      return reglas[i] ?? null;
    },
    async asegurarReglas(empresaId) {
      comprobar();
      asegurar(empresaId);
    },
    async listAdminsActivos(empresaId) {
      comprobar();
      return admins
        .filter((a) => a.empresaId === empresaId && a.activo !== false)
        .map((a) => ({ id: a.id, nombre: a.nombre, email: a.email, rol: a.rol ?? 'sst' }));
    },
    async findPersona(trabajadorId) {
      comprobar();
      const t = trabajadores.find((x) => x.id === trabajadorId && situaciones.vigente(x.id));
      return t ? { empresaId: t.empresaId, nombre: t.nombre, sede: perfiles.get(t.id)?.sede ?? null, tipo: t.tipo } : null;
    },
    async crear(filas) {
      comprobar();
      for (const f of filas) {
        // `unique (admin_id, clave)` con `on conflict do nothing` (0032).
        if (f.clave && bandeja.some((n) => n.adminId === f.adminId && n.clave === f.clave)) continue;
        bandeja.push({
          id: nuevoId('bbbbbbbb'),
          adminId: f.adminId,
          empresaId: f.empresaId,
          reglaId: f.reglaId,
          evento: f.evento,
          prioridad: f.prioridad,
          titulo: f.titulo,
          mensaje: f.mensaje,
          enlace: f.enlace,
          entidadTipo: f.entidadTipo,
          entidadId: f.entidadId,
          clave: f.clave,
          leidaEn: null,
          creadaEn: new Date(ahora().getTime() + secuencia).toISOString(),
        });
      }
    },
    async listar(adminId, filtros) {
      comprobar();
      const filtradas = delAdmin(adminId)
        .filter((n) => !filtros.noLeidas || n.leidaEn === null)
        .filter((n) => !filtros.prioridad || n.prioridad === filtros.prioridad)
        .filter((n) => !filtros.categoria || categoriaDe(n.evento) === filtros.categoria)
        .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
      const desde = (filtros.pagina - 1) * filtros.porPagina;
      const items = filtradas
        .slice(desde, desde + filtros.porPagina)
        .map(({ adminId: _a, empresaId: _e, reglaId: _r, clave: _c, ...publica }) => publica);
      return { items, total: filtradas.length };
    },
    async contarNoLeidas(adminId, eventos) {
      comprobar();
      return delAdmin(adminId).filter((n) => n.leidaEn === null && (!eventos || eventos.includes(n.evento))).length;
    },
    async marcarLeida(adminId, id, momento) {
      comprobar();
      const n = bandeja.find((x) => x.id === id && x.adminId === adminId);
      if (!n) return false;
      if (n.leidaEn === null) Object.assign(n, { leidaEn: momento });
      return true;
    },
    async marcarTodas(adminId, momento) {
      comprobar();
      const pendientes = delAdmin(adminId).filter((n) => n.leidaEn === null);
      for (const n of pendientes) Object.assign(n, { leidaEn: momento });
      return pendientes.length;
    },
  };

  return { repo, reglas, bandeja, fallar };
}
