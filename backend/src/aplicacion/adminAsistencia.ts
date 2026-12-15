/**
 * Asistencias en el panel (0034): ver las de una persona, descargar las de un módulo y el catálogo de empresas de
 * origen. Todo es del rol `sst` (datos personales, Ley 1581) y queda en `audit_log` sin los datos.
 */
import type {
  AsistenciasPersona,
  CrearEmpresaOrigenPayload,
  EmpresaOrigen,
  EmpresaOrigenCambios,
  EmpresasOrigen,
  RangoAsistencias,
} from '@volador/shared';
import { aRegistrada, erroresAsistencia, instantesDelRango, tablaAsistencias } from '../dominio/asistencia.ts';
import { errores } from '../dominio/errores.ts';
import { escribirCsv } from '../lib/csv.ts';
import type { EmpresasRepository } from '../puertos/acceso.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { AsistenciaRepository, EmpresasOrigenRepository } from '../puertos/asistencia.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import type { SituacionesRepository } from '../puertos/situacion.ts';
import { json } from './contenidoComun.ts';

export interface AdminAsistenciaServiceDeps {
  readonly asistencias: Pick<AsistenciaRepository, 'listDePersona' | 'listDeModulo'>;
  readonly empresasOrigen: EmpresasOrigenRepository;
  readonly empresas: Pick<EmpresasRepository, 'findParaCertificado'>;
  readonly situaciones: Pick<SituacionesRepository, 'find'>;
  readonly cursos: Pick<CursosRepository, 'findActivoDeEmpresa'>;
  readonly auditoria: AuditoriaRepository;
}

export interface AdminAsistenciaService {
  dePersona(admin: AdminSesionActiva, personaId: string): Promise<AsistenciasPersona>;
  /** Una fila por respuesta (también los intentos sin aprobar), sin las personas de prueba. */
  csvDeModulo(
    admin: AdminSesionActiva,
    cursoId: string,
    rango: RangoAsistencias,
  ): Promise<{ readonly contenido: string; readonly nombreArchivo: string }>;
  empresas(admin: AdminSesionActiva): Promise<EmpresasOrigen>;
  crearEmpresa(admin: AdminSesionActiva, payload: CrearEmpresaOrigenPayload): Promise<EmpresasOrigen>;
  /** Renombrar, desactivar o mover; nunca se borra (la usan las fichas). */
  cambiarEmpresa(admin: AdminSesionActiva, id: string, cambios: EmpresaOrigenCambios): Promise<EmpresasOrigen>;
}

function exigirSst(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresAsistencia.soloResponsableSst();
}

async function proyectoDe(deps: AdminAsistenciaServiceDeps, empresaId: string): Promise<string> {
  return (await deps.empresas.findParaCertificado(empresaId))?.proyectoNombre ?? '';
}

async function dePersona(deps: AdminAsistenciaServiceDeps, admin: AdminSesionActiva, personaId: string): Promise<AsistenciasPersona> {
  exigirSst(admin);
  if (!(await deps.situaciones.find(personaId, admin.empresaId))) throw errores.trabajadorNoEncontrado();
  const [filas, proyecto] = await Promise.all([deps.asistencias.listDePersona(personaId), proyectoDe(deps, admin.empresaId)]);
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'ver_asistencias',
    entidad: 'persona',
    entidadId: personaId,
    detalle: { antes: null, despues: json({ registros: filas.length }) },
  });
  return { personaId, asistencias: filas.map((f) => aRegistrada(f, proyecto)) };
}

async function csvDeModulo(
  deps: AdminAsistenciaServiceDeps,
  ...[admin, cursoId, rango]: Parameters<AdminAsistenciaService['csvDeModulo']>
): ReturnType<AdminAsistenciaService['csvDeModulo']> {
  exigirSst(admin);
  const curso = await deps.cursos.findActivoDeEmpresa(cursoId, admin.empresaId);
  if (!curso) throw errores.cursoNoEncontrado();
  const { desde, hasta } = instantesDelRango(rango);
  const [filas, proyecto] = await Promise.all([
    deps.asistencias.listDeModulo(admin.empresaId, curso.id, desde, hasta),
    proyectoDe(deps, admin.empresaId),
  ]);
  const tabla = tablaAsistencias(filas, proyecto);
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'exportar_asistencia',
    entidad: 'cursos',
    entidadId: curso.id,
    detalle: { antes: null, despues: json({ registros: filas.length, modulo: filas.at(-1)?.moduloTitulo ?? curso.titulo, ...rango }) },
  });
  return { contenido: escribirCsv(tabla.encabezado, tabla.filas), nombreArchivo: `asistencia-${rango.desde}-a-${rango.hasta}.csv` };
}

/** Deja `id` en esa posición (1 = primera) y devuelve las que cambian de número. */
function reordenar(lista: readonly EmpresaOrigen[], id: string, posicion: number): readonly { id: string; orden: number }[] {
  const ids = lista.filter((e) => e.id !== id).map((e) => e.id);
  ids.splice(posicion - 1, 0, id);
  const ordenDe = new Map(lista.map((e) => [e.id, e.orden]));
  return ids.map((x, i) => ({ id: x, orden: i + 1 })).filter((x) => ordenDe.get(x.id) !== x.orden);
}

async function cambiarEmpresa(
  deps: AdminAsistenciaServiceDeps,
  ...[admin, id, { nombre, activo, orden }]: Parameters<AdminAsistenciaService['cambiarEmpresa']>
): Promise<EmpresasOrigen> {
  exigirSst(admin);
  const { empresasOrigen, auditoria } = deps;
  const lista = await empresasOrigen.listar(admin.empresaId);
  const antes = lista.find((e) => e.id === id);
  if (!antes) throw erroresAsistencia.empresaNoEncontrada();
  const datos = { ...(nombre === undefined ? {} : { nombre }), ...(activo === undefined ? {} : { activo }) };
  if (Object.keys(datos).length > 0 && (await empresasOrigen.actualizar(id, admin.empresaId, datos)) === 'duplicada') {
    throw erroresAsistencia.empresaDuplicada();
  }
  const movidas = orden === undefined ? [] : reordenar(lista, id, orden);
  await Promise.all(movidas.map((m) => empresasOrigen.actualizar(m.id, admin.empresaId, { orden: m.orden })));
  const empresas = [...(await empresasOrigen.listar(admin.empresaId))];
  await auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'empresa_origen_actualizada',
    entidad: 'empresas_origen',
    entidadId: id,
    detalle: { antes: json(antes), despues: json(empresas.find((e) => e.id === id) ?? null) },
  });
  return { empresas };
}

export function createAdminAsistenciaService(deps: AdminAsistenciaServiceDeps): AdminAsistenciaService {
  const { empresasOrigen, auditoria } = deps;
  return {
    dePersona: (...args) => dePersona(deps, ...args),
    csvDeModulo: (...args) => csvDeModulo(deps, ...args),

    async empresas(admin) {
      exigirSst(admin);
      return { empresas: [...(await empresasOrigen.listar(admin.empresaId))] };
    },

    async crearEmpresa(admin, { nombre }) {
      exigirSst(admin);
      const lista = await empresasOrigen.listar(admin.empresaId);
      const creada = await empresasOrigen.crear(admin.empresaId, nombre, Math.max(0, ...lista.map((e) => e.orden)) + 1);
      if (creada === 'duplicada') throw erroresAsistencia.empresaDuplicada();
      await auditoria.registrar({
        adminId: admin.adminId,
        empresaId: admin.empresaId,
        accion: 'empresa_origen_creada',
        entidad: 'empresas_origen',
        entidadId: creada.id,
        detalle: { antes: null, despues: json(creada) },
      });
      return { empresas: [...lista, creada] };
    },

    cambiarEmpresa: (...args) => cambiarEmpresa(deps, ...args),
  };
}
