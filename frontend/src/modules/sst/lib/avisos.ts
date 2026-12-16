import type { AvisoTrabajador, BandejaAvisos } from '@volador/shared';
import { EVENTOS_AVISO, type EventoAviso } from '@volador/shared/reglas';
import type { BadgeVariant } from '@core/ui/atoms/Badge';

/** Guardas de la bandeja de avisos (el navegador no carga zod). */

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const textoONulo = (v: unknown): v is string | null => v === null || typeof v === 'string';

function esAviso(v: unknown): v is AvisoTrabajador {
  return (
    esRegistro(v) &&
    ['id', 'titulo', 'mensaje', 'creadoEn'].every((campo) => typeof v[campo] === 'string') &&
    EVENTOS_AVISO.some((evento) => evento === v['evento']) &&
    textoONulo(v['enlace']) &&
    textoONulo(v['leidoEn'])
  );
}

export function esBandejaAvisos(v: unknown): v is BandejaAvisos {
  return esRegistro(v) && typeof v['noLeidos'] === 'number' && Array.isArray(v['items']) && v['items'].every(esAviso);
}

/** Color de la marca "Nuevo" según la urgencia. */
export const VARIANTE_AVISO: Readonly<Record<EventoAviso, BadgeVariant>> = {
  recordatorio_pendientes: 'default',
  certificado_por_vencer: 'warning',
  certificado_vencido: 'danger',
  plazo_por_vencer: 'warning',
  plazo_vencido: 'danger',
  documentos_nuevos: 'warning',
  vacuna_atrasada: 'danger',
  vacuna_dosis_rechazada: 'danger',
};
