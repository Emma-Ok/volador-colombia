import type { CanalPublico, MiReporte, MisReportes, ReporteCreado } from '@volador/shared';
import { INICIO_AUDIENCIA } from '@volador/shared/reglas';
import { RUTAS_REPORTE, esEstadoReporte, esTipoReporte } from '@volador/shared/reportes-reglas';
import { unsafeReportChannel } from '@modules/sst/data/reports.data';

/** Reportes de actos y condiciones inseguras: enlace del canal y guardas de la API (el navegador no carga zod). */

/** A dónde lleva "Reportar ahora". */
export interface DestinoReporte {
  readonly href: string;
  /** Canal externo: pestaña nueva. */
  readonly externo: boolean;
}

/**
 * Destino según el canal. Mientras no se conoce (cargando o sin red) es el formulario del portal: esa página
 * redirige sola si el canal es externo. Con el código de empresa, el ingreso llega precargado.
 */
export function destinoReporte(canal: CanalPublico | null): DestinoReporte {
  if (canal?.canal === 'externo' && canal.url) return { href: canal.url, externo: true };
  const query = canal?.codigoEmpresa ? `?empresa=${encodeURIComponent(canal.codigoEmpresa)}` : '';
  return { href: `${RUTAS_REPORTE.nuevo}${query}`, externo: false };
}

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const textoONulo = (v: unknown): v is string | null => v === null || typeof v === 'string';

export function esCanalPublico(v: unknown): v is CanalPublico {
  return esRegistro(v) && (v['canal'] === 'interno' || v['canal'] === 'externo') && textoONulo(v['url']) && textoONulo(v['codigoEmpresa']);
}

export function esReporteCreado(v: unknown): v is ReporteCreado {
  return (
    esRegistro(v) &&
    typeof v['id'] === 'string' &&
    typeof v['consecutivo'] === 'string' &&
    esEstadoReporte(v['estado']) &&
    typeof v['tieneFoto'] === 'boolean'
  );
}

function esMiReporte(v: unknown): v is MiReporte {
  return (
    esRegistro(v) &&
    typeof v['id'] === 'string' &&
    typeof v['consecutivo'] === 'string' &&
    esTipoReporte(v['tipo']) &&
    esEstadoReporte(v['estado']) &&
    textoONulo(v['accionCorrectiva'])
  );
}

export function esMisReportes(v: unknown): v is MisReportes {
  return esRegistro(v) && Array.isArray(v['reportes']) && v['reportes'].every(esMiReporte);
}

/** A dónde vuelve cada persona desde la página de reportes: el contratista, a su ingreso; el resto, a la inducción. */
export function volverAlRecorrido(audiencia: string | undefined): { readonly href: string; readonly label: string } {
  return audiencia === 'contratista'
    ? { href: INICIO_AUDIENCIA.contratista, label: unsafeReportChannel.backLabelContratista }
    : { href: unsafeReportChannel.backHref, label: unsafeReportChannel.backLabel };
}
