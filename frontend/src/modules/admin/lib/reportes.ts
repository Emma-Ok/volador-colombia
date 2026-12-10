import type { ConfiguracionReportes, EventoReporte, ReporteDetalle } from '@volador/shared';
import {
  TEXTO_ESTADO_REPORTE,
  esEstadoReporte,
  esTipoReporte,
  queryReportes,
  type EstadoReporte,
  type FiltrosReportesQuery,
} from '@volador/shared/reportes-reglas';
import type { BadgeVariant } from '@core/ui/atoms/Badge';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatFecha, formatTemplate } from '@modules/admin/lib/admin';

/** Reportes de actos y condiciones inseguras en el panel: filtros en la URL, historial legible y guardas. */

export const VARIANTE_ESTADO_REPORTE: Readonly<Record<EstadoReporte, BadgeVariant>> = {
  abierto: 'warning',
  en_gestion: 'warning',
  cerrado: 'success',
  descartado: 'default',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const siCumple = (valor: string | null, patron: RegExp) => (valor !== null && patron.test(valor) ? valor : undefined);

function paginaDe(valor: string | null): number | undefined {
  const pagina = Number.parseInt(valor ?? '', 10);
  return Number.isInteger(pagina) && pagina > 1 && pagina <= 10_000 ? pagina : undefined;
}

/** Filtros de `/admin/reportes` desde la URL (valores inválidos se ignoran, como en el backend). */
export function filtrosReportesDesdeUrl(url: URL): FiltrosReportesQuery {
  const q = url.searchParams;
  const estado = q.get('estado');
  const tipo = q.get('tipo');
  return {
    estado: esEstadoReporte(estado) ? estado : undefined,
    tipo: esTipoReporte(tipo) ? tipo : undefined,
    categoriaId: siCumple(q.get('categoriaId'), UUID),
    sede: q.get('sede')?.trim().slice(0, 120) || undefined,
    desde: siCumple(q.get('desde'), FECHA),
    hasta: siCumple(q.get('hasta'), FECHA),
    vencidos: q.get('vencidos') === '1' || undefined,
    pagina: paginaDe(q.get('pagina')),
  };
}

export function reportesHref(filtros: FiltrosReportesQuery = {}): string {
  return `${adminContent.routes.reportes}${queryReportes(filtros)}`;
}

export function reporteHref(id: string): string {
  return `${adminContent.routes.reportes}/${encodeURIComponent(id)}`;
}

// ── Historial ────────────────────────────────────────────────────────────────────────────────────────────────

type Registro = Readonly<Record<string, unknown>> | null;
type LectorValor = (valor: unknown) => string | null;

const textoDe: LectorValor = (valor) => (typeof valor === 'string' && valor ? valor : null);
const estadoDe: LectorValor = (valor) => (esEstadoReporte(valor) ? TEXTO_ESTADO_REPORTE[valor] : textoDe(valor));
const fechaDe: LectorValor = (valor) => {
  const fecha = textoDe(valor);
  return fecha && formatFecha(fecha);
};

/** "Responsable: Sin asignar → Carolina": el valor de `campo` antes y después, con `vacio` si no tenía. */
function cambioDe(plantilla: string, campo: string, { antes, despues }: EventoReporte, leer: LectorValor, vacio: string): string {
  const valorDe = (registro: Registro) => leer(registro?.[campo]) ?? vacio;
  return formatTemplate(plantilla, { antes: valorDe(antes), despues: valorDe(despues) });
}

function lineasDeGestion(evento: EventoReporte, { eventos: t, sinDato }: AdminReportesTexts['detalle']): readonly string[] {
  const cambios = evento.despues ?? {};
  const lineas = [
    ...('accionCorrectiva' in cambios ? [t.accion] : []),
    ...('fechaCompromiso' in cambios ? [cambioDe(t.compromiso, 'fechaCompromiso', evento, fechaDe, sinDato)] : []),
  ];
  return lineas.length > 0 ? lineas : [t.gestion];
}

/** Qué pasó en un evento del historial, en una o más líneas (el comentario va aparte). */
export function lineasDeEvento(evento: EventoReporte, persona: string, texts: AdminReportesTexts): readonly string[] {
  const { eventos: t, sinDato } = texts.detalle;
  switch (evento.tipo) {
    case 'creado':
      return [formatTemplate(t.creado, { persona })];
    case 'comentario':
      return [t.comentario];
    case 'estado':
      return [cambioDe(t.estado, 'estado', evento, estadoDe, sinDato)];
    case 'asignacion':
      return [cambioDe(t.asignacion, 'responsable', evento, textoDe, texts.sinResponsable)];
    case 'gestion':
      return lineasDeGestion(evento, texts.detalle);
  }
}

// ── Guardas (el navegador no carga zod) ──────────────────────────────────────────────────────────────────────

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function esReporteDetalle(v: unknown): v is ReporteDetalle {
  return (
    esRegistro(v) &&
    typeof v['id'] === 'string' &&
    typeof v['consecutivo'] === 'string' &&
    esEstadoReporte(v['estado']) &&
    Array.isArray(v['historial']) &&
    Array.isArray(v['responsables']) &&
    Array.isArray(v['transiciones'])
  );
}

export function esConfiguracionReportes(v: unknown): v is ConfiguracionReportes {
  return esRegistro(v) && Array.isArray(v['categorias']) && esRegistro(v['canal']) && typeof v['canal']['canal'] === 'string';
}
