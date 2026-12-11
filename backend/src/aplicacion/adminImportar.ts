/** Importación CSV de trabajadores y contratistas (caso de uso `importar` de `AdminService`). */
import { errores } from '../dominio/errores.ts';
import { ok } from '../dominio/resultado.ts';
import { prepararImportacion } from '../dominio/admin.ts';
import type { FilaImportacion } from '../puertos/admin.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';
import { exigirSst } from './adminPermisos.ts';

type Preparacion = Extract<ReturnType<typeof prepararImportacion>, { ok: true }>['valor'];

/**
 * Filas válidas que no se pueden importar, cada una con su error: las de una persona retirada (se reactiva desde su
 * ficha, nunca por archivo) y las de contratistas si la empresa no tiene su programa publicado.
 */
async function filtrarFilas(ctx: ContextoAdmin, empresaId: string, { validas, errores: previos }: Preparacion) {
  const retiradas = await ctx.situaciones.listCedulasRetiradas(empresaId);
  const hayContratistas = validas.some((f) => f.tipo === 'Contratista');
  const sinPrograma = hayContratistas && !(await ctx.programas.findActivoDeEmpresa(empresaId, 'contratista'));
  const problemaDe = (f: Preparacion['validas'][number]): string | null => {
    if (retiradas.has(f.cedula)) return errores.personaRetirada().message;
    return sinPrograma && f.tipo === 'Contratista' ? errores.sinProgramaContratistas().message : null;
  };
  const rechazadas = validas.flatMap((f) => {
    const mensaje = problemaDe(f);
    return mensaje === null ? [] : [{ fila: f.linea, cedula: f.cedula, mensaje }];
  });
  return {
    aceptadas: validas.filter((f) => problemaDe(f) === null),
    errores: [...previos, ...rechazadas].sort((a, b) => a.fila - b.fila),
  };
}

export async function importar(
  ctx: ContextoAdmin,
  ...[admin, csv]: Parameters<AdminService['importar']>
): ReturnType<AdminService['importar']> {
  const { trabajadores, empresasContratistas, auditar } = ctx;
  await exigirSst(ctx, admin, 'importar');
  const preparada = prepararImportacion(csv);
  if (!preparada.ok) return preparada;
  const { aceptadas: preparadas, errores: erroresFila } = await filtrarFilas(ctx, admin.empresaId, preparada.valor);
  // Empresas contratistas nuevas (por NIT; manda el nombre de la primera fila) y el id de cada una.
  const porNit = new Map<string, { readonly nombre: string; readonly nit: string }>();
  for (const f of preparadas)
    if (f.empresaContratista && !porNit.has(f.empresaContratista.nit)) porNit.set(f.empresaContratista.nit, f.empresaContratista);
  const ids = porNit.size > 0 ? await empresasContratistas.asegurar(admin.empresaId, [...porNit.values()]) : new Map<string, string>();
  const validas: FilaImportacion[] = preparadas.map(({ empresaContratista, linea: _linea, ...fila }) => {
    const id = empresaContratista && ids.get(empresaContratista.nit);
    return id ? { ...fila, empresaContratistaId: id } : fila;
  });
  const existentes = await trabajadores.listCedulas(admin.empresaId);
  if (validas.length > 0) await trabajadores.upsertMuchos(admin.empresaId, validas);
  const actualizados = validas.filter((v) => existentes.has(v.cedula)).length;
  const resultado = { creados: validas.length - actualizados, actualizados, errores: erroresFila };
  await auditar(admin, {
    accion: 'importar_trabajadores',
    entidad: 'trabajador',
    entidadId: null,
    detalle: { creados: resultado.creados, actualizados, errores: erroresFila.length },
  });
  return ok(resultado);
}
