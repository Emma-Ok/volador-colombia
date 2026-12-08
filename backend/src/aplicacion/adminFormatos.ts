/** Enlaces firmados de 60 s a los formatos de un trabajador: casos de uso de `AdminService`. */
import { API_ADMIN, REGLAS_ADMIN, tieneDatosSensibles } from '@volador/shared';
import { igualesHex } from '../lib/crypto.ts';
import { errores } from '../dominio/errores.ts';
import { nombreArchivoFormato } from '../dominio/formatos.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';

export async function enlaceFormato(
  ctx: ContextoAdmin,
  ...[admin, trabajadorId, formatoId]: Parameters<AdminService['enlaceFormato']>
): ReturnType<AdminService['enlaceFormato']> {
  const { ahora, auditar, firmaEnlace, respuestaDe } = ctx;
  const { trabajador, formato, respuesta } = await respuestaDe(admin, trabajadorId, formatoId);
  const sensible = tieneDatosSensibles(formato.esquema);
  const detalle = { codigo: formato.codigo, sensible, rol: admin.rol };
  if (sensible && admin.rol !== 'sst') {
    await auditar(admin, { accion: 'formato_denegado', entidad: 'formatos_respuestas', entidadId: respuesta.id, detalle });
    throw errores.datosSensibles();
  }
  const segundos = REGLAS_ADMIN.segundosEnlaceFormato;
  const vence = Math.floor(ahora().getTime() / 1000) + segundos;
  const token = `${trabajador.id}.${formato.id}.${vence}.${await firmaEnlace(admin.adminId, trabajador.id, formato.id, vence)}`;
  await auditar(admin, { accion: 'formato_consultado', entidad: 'formatos_respuestas', entidadId: respuesta.id, detalle });
  return { url: API_ADMIN.formatoArchivo(token), expiraEnSegundos: segundos };
}

export async function archivoFormato(
  ctx: ContextoAdmin,
  ...[admin, token]: Parameters<AdminService['archivoFormato']>
): ReturnType<AdminService['archivoFormato']> {
  const { formatos, ahora, firmaEnlace, respuestaDe } = ctx;
  const [trabajadorId, formatoId, venceTexto, firma] = token.split('.');
  const vence = Number(venceTexto);
  const vigente =
    trabajadorId !== undefined &&
    formatoId !== undefined &&
    firma !== undefined &&
    Number.isInteger(vence) &&
    vence >= Math.floor(ahora().getTime() / 1000) &&
    igualesHex(firma, await firmaEnlace(admin.adminId, trabajadorId, formatoId, vence));
  if (!vigente) throw errores.enlaceVencido();
  const { trabajador, formato, respuesta } = await respuestaDe(admin, trabajadorId, formatoId);
  // El rol se vuelve a comprobar: un enlace no sobrevive a un cambio de rol.
  if (tieneDatosSensibles(formato.esquema) && admin.rol !== 'sst') throw errores.datosSensibles();
  const contenido = await formatos.descargarArchivo(respuesta.pdfPath);
  if (!contenido) throw errores.formatoNoEnviado();
  return { contenido, nombreArchivo: nombreArchivoFormato(formato.codigo, trabajador.cedula) };
}
