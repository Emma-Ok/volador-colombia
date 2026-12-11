import { omitir } from '@volador/shared/utilidades';
import type { CrearReportePayload, ReporteCreado } from '@volador/shared';
import { LIMITES_REPORTE, TIPOS_FOTO_REPORTE, type TipoReporte } from '@volador/shared/reportes-reglas';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';

/** Estado puro del formulario de reportes (la lógica con efectos vive en `useReporteNuevo`). */

export interface CamposReporte {
  readonly tipo: TipoReporte | '';
  readonly categoriaId: string;
  readonly lugar: string;
  readonly sede: string;
  readonly descripcion: string;
}
export type CampoReporte = keyof CamposReporte;
export type ErroresReporte = Readonly<Partial<Record<CampoReporte, string>>>;

/** Orden en pantalla: al enviar, el foco va al primer campo con error. */
export const ORDEN_CAMPOS: readonly CampoReporte[] = ['tipo', 'categoriaId', 'lugar', 'sede', 'descripcion'];

export interface FotoReporte {
  readonly archivo: File;
  /** Clave de idempotencia de esta foto: la misma en cada reintento. */
  readonly clave: string;
}

export type FaseReporte =
  | 'editando'
  /** Creando el reporte. */
  | 'enviando'
  /** El reporte ya existe; sube la foto. */
  | 'subiendo'
  /** El reporte ya existe, pero la foto no llegó: reintentar o terminar sin ella. */
  | 'foto_pendiente'
  | 'enviado';

export interface EstadoReporteNuevo {
  readonly fase: FaseReporte;
  readonly campos: CamposReporte;
  readonly errores: ErroresReporte;
  /** Clave de idempotencia del envío en curso; cambiar un campo la descarta (ya es otro reporte). */
  readonly clave: string | null;
  /** Ya escribió algo: se guarda el borrador. */
  readonly tocado: boolean;
  readonly restaurado: boolean;
  readonly foto: FotoReporte | null;
  readonly preparandoFoto: boolean;
  readonly errorFoto: string | null;
  readonly error: string | null;
  readonly progreso: number;
  readonly creado: ReporteCreado | null;
}

export function estadoInicial(sede: string | null): EstadoReporteNuevo {
  return {
    fase: 'editando',
    campos: { tipo: '', categoriaId: '', lugar: '', sede: sede ?? '', descripcion: '' },
    errores: {},
    clave: null,
    tocado: false,
    restaurado: false,
    foto: null,
    preparandoFoto: false,
    errorFoto: null,
    error: null,
    progreso: 0,
    creado: null,
  };
}

export type AccionReporte =
  | { readonly tipo: 'campo'; readonly campo: CampoReporte; readonly valor: string }
  | { readonly tipo: 'restaurar'; readonly campos: CamposReporte; readonly clave: string | null }
  | { readonly tipo: 'invalido'; readonly errores: ErroresReporte; readonly error: string }
  | { readonly tipo: 'foto_elegida' }
  | { readonly tipo: 'foto_lista'; readonly foto: FotoReporte }
  | { readonly tipo: 'foto_invalida'; readonly error: string }
  | { readonly tipo: 'foto_quitada' }
  | { readonly tipo: 'enviando'; readonly clave: string }
  | { readonly tipo: 'fallo'; readonly error: string }
  | { readonly tipo: 'subiendo'; readonly creado: ReporteCreado }
  | { readonly tipo: 'progreso'; readonly progreso: number }
  | { readonly tipo: 'foto_fallo'; readonly error: string }
  | { readonly tipo: 'enviado'; readonly creado: ReporteCreado }
  | { readonly tipo: 'otro'; readonly sede: string | null };

type AccionFoto = Extract<AccionReporte, { tipo: `foto_${string}` }>;

function reducirFoto(s: EstadoReporteNuevo, a: AccionFoto): EstadoReporteNuevo {
  switch (a.tipo) {
    case 'foto_elegida':
      return { ...s, foto: null, preparandoFoto: true, errorFoto: null };
    case 'foto_lista':
      return { ...s, foto: a.foto, preparandoFoto: false };
    case 'foto_invalida':
      return { ...s, foto: null, preparandoFoto: false, errorFoto: a.error };
    case 'foto_quitada':
      return { ...s, foto: null, preparandoFoto: false, errorFoto: null };
    case 'foto_fallo':
      return { ...s, fase: 'foto_pendiente', error: a.error };
  }
}

const esAccionFoto = (a: AccionReporte): a is AccionFoto => a.tipo.startsWith('foto_');

/** Reducer puro del formulario. */
export function reducirReporte(s: EstadoReporteNuevo, a: AccionReporte): EstadoReporteNuevo {
  if (esAccionFoto(a)) return reducirFoto(s, a);
  switch (a.tipo) {
    case 'campo': {
      const errores = omitir(s.errores, a.campo);
      return { ...s, campos: { ...s.campos, [a.campo]: a.valor }, errores, clave: null, tocado: true, error: null };
    }
    case 'restaurar':
      return { ...s, campos: a.campos, clave: a.clave, tocado: true, restaurado: true };
    case 'invalido':
      return { ...s, errores: a.errores, error: a.error };
    case 'enviando':
      return { ...s, fase: 'enviando', clave: a.clave, errores: {}, error: null, restaurado: false };
    case 'fallo':
      return { ...s, fase: 'editando', error: a.error };
    case 'subiendo':
      return { ...s, fase: 'subiendo', creado: a.creado, progreso: 0, error: null };
    case 'progreso':
      return { ...s, progreso: a.progreso };
    case 'enviado':
      return { ...s, fase: 'enviado', creado: a.creado, error: null };
    case 'otro':
      return estadoInicial(a.sede);
  }
}

/** Campos obligatorios sin llenar (el servidor valida lo mismo con zod). */
export function erroresReporte(campos: CamposReporte, textos: ReporteNuevoTexts['form']['errores']): ErroresReporte {
  const obligatorios: readonly CampoReporte[] = ['tipo', 'categoriaId', 'lugar', 'descripcion'];
  return Object.fromEntries(obligatorios.filter((c) => campos[c].trim() === '').map((c) => [c, textos[c]]));
}

/** Cuerpo del POST; `null` si falta el tipo (no pasa la validación previa). */
export function payloadReporte({ tipo, categoriaId, lugar, sede, descripcion }: CamposReporte): CrearReportePayload | null {
  if (tipo === '') return null;
  return { tipo, categoriaId, lugar: lugar.trim(), sede: sede.trim() || null, descripcion: descripcion.trim() };
}

/** Tipo y peso de la foto ya reducida (el servidor comprueba el tipo real por los primeros bytes). */
export function problemaFoto(foto: File, textos: ReporteNuevoTexts['form']['foto']): string | null {
  if (!(TIPOS_FOTO_REPORTE as readonly string[]).includes(foto.type)) return textos.tipoInvalido;
  return foto.size > LIMITES_REPORTE.fotoMaxBytes ? textos.demasiadoGrande : null;
}
