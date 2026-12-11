/** Certificado de ingreso del contratista: generar (o renovar uno vencido / revocado) y enviar por correo. */
import { REGLAS_CONTRATISTAS } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { Intento } from '../puertos/evaluacion.ts';
import type { PdfCertificado } from './certificados.ts';
import { escaparHtml } from '../lib/html.ts';
import { detalleContratista } from './adminContratistasDetalle.ts';
import type { AdminContratistasService, ContextoAdminContratistas } from './adminContratistas.ts';
import { describirError, log } from '../lib/log.ts';

/** El intento aprobado con su puntaje (sin él no hay certificado de ingreso). */
function intentoCalificado(intento: Intento | undefined) {
  if (!intento || intento.puntaje === null || intento.total === null) throw errores.certificadoIngresoNoDisponible(1);
  return { id: intento.id, puntaje: intento.puntaje, total: intento.total };
}

/** Renovación: el anterior queda en el histórico (código verificable, no válido) y deja libre el único por programa. */
async function archivarAnterior(ctx: ContextoAdminContratistas, admin: AdminSesionActiva, trabajadorId: string, programaId: string) {
  const { certificados, ahora, auditar } = ctx;
  const anterior = await certificados.findByTrabajadorPrograma(trabajadorId, programaId);
  if (!anterior) return null;
  await certificados.archivar(anterior.id, ahora().toISOString());
  await auditar(admin, {
    accion: 'certificado_ingreso_archivado',
    entidad: 'certificados',
    entidadId: anterior.id,
    detalle: { codigo: anterior.codigo, motivo: anterior.revocado ? 'revocado' : 'vencido', venceEl: anterior.venceEl },
  });
  return anterior;
}

export async function generarCertificado(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, vigenciaMeses]: Parameters<AdminContratistasService['generarCertificado']>
): ReturnType<AdminContratistasService['generarCertificado']> {
  const { evaluacion, certificado, auditar, exigirSst, contexto, contratistaActivo, aprobadoDe } = ctx;
  await exigirSst(admin, 'generar_certificado', 'trabajadores', trabajadorId);
  const t = await contratistaActivo(admin, trabajadorId);
  const info = await contexto(admin.empresaId, t.id);
  if (!info?.cursoId) throw errores.programaNoEncontrado();
  const actual = await detalleContratista(ctx, admin, t.id);
  // Idempotente mientras el certificado esté vigente.
  if (actual.certificado?.vigente) return actual;
  // Sin certificado o renovación (vencido o revocado): mismas exigencias que la primera vez, al día de hoy.
  if (actual.faltantes.length > 0) throw errores.certificadoIngresoNoDisponible(actual.faltantes.length);
  const intento = intentoCalificado(aprobadoDe(await evaluacion.listIntentos(t.id, info.cursoId)));
  const anterior = actual.certificado ? await archivarAnterior(ctx, admin, t.id, info.programa.id) : null;
  const meses = vigenciaMeses ?? REGLAS_CONTRATISTAS.vigenciaMesesDefecto;
  const emitido = await certificado.emitir({
    trabajadorId: t.id,
    programa: { id: info.programa.id, nombre: info.programa.nombre, proyecto: info.programa.proyecto },
    cursoId: info.cursoId,
    intento,
    requierePeligros: false,
    ingreso: { vigenciaMeses: meses, empresaContratista: actual.empresaContratista },
  });
  await auditar(admin, {
    accion: 'certificado_ingreso_generado',
    entidad: 'certificados',
    entidadId: emitido.id,
    detalle: { codigo: emitido.codigo, vigenciaMeses: meses, venceEl: emitido.venceEl, renovacionDe: anterior?.codigo ?? null },
  });
  return detalleContratista(ctx, admin, t.id);
}

export async function enviarCertificado(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, correos]: Parameters<AdminContratistasService['enviarCertificado']>
): ReturnType<AdminContratistasService['enviarCertificado']> {
  const { certificados, certificado, correo, auditar, exigirSst, contexto, contratistaActivo } = ctx;
  await exigirSst(admin, 'enviar_certificado', 'trabajadores', trabajadorId);
  const t = await contratistaActivo(admin, trabajadorId);
  if (!correo.habilitado) throw errores.correoNoConfigurado();
  const info = await contexto(admin.empresaId, t.id);
  const cert = info ? await certificados.findByTrabajadorPrograma(t.id, info.programa.id) : null;
  if (!cert || cert.revocado) throw errores.sinCertificadoIngreso();
  const pdf: PdfCertificado = await certificado.pdfDeEmpresa(admin.empresaId, cert.codigo);
  const vence = cert.venceEl ? ` Vigente hasta el ${cert.venceEl.split('-').reverse().join('/')}.` : '';
  const texto = `${admin.empresaNombre} adjunta el certificado de ingreso de ${t.nombre} (código ${cert.codigo}).${vence}`;
  try {
    await correo.enviar({
      para: correos,
      asunto: `Certificado de ingreso · ${t.nombre}`,
      texto,
      html: `<p>${escaparHtml(texto)}</p>`,
      adjuntos: [{ nombre: `certificado-ingreso-${cert.codigo}.pdf`, contenido: pdf.contenido }],
    });
  } catch (error) {
    log.error('correo_certificado_fallido', { certificadoId: cert.id, ...describirError(error) });
    throw errores.correoFallido();
  }
  // Solo los dominios: la auditoría no guarda los correos completos.
  const dominios = [...new Set(correos.map((c) => c.split('@')[1] ?? ''))].join(', ');
  await auditar(admin, {
    accion: 'certificado_ingreso_enviado',
    entidad: 'certificados',
    entidadId: cert.id,
    detalle: { codigo: cert.codigo, destinatarios: correos.length, dominios },
  });
  return { enviados: correos.length };
}
