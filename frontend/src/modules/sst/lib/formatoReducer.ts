import { omitir } from '@volador/shared/utilidades';
import type { ErrorCampo } from '@volador/shared/formatos-reglas';

export type Valores = Readonly<Record<string, unknown>>;

/** Estado del wizard de un formato digital (un paso por sección y, si lleva firma, el paso de firmar). */
export interface EstadoFormato {
  readonly valores: Valores;
  readonly paso: number;
  readonly errores: Readonly<Record<string, ErrorCampo>>;
  readonly firmaError: string | null;
  readonly firmado: boolean;
  readonly enviando: boolean;
  readonly previsualizando: boolean;
}

export type AccionFormato =
  | { readonly tipo: 'restaurar'; readonly valores: Valores; readonly paso: number }
  | { readonly tipo: 'cambiar'; readonly id: string; readonly valor: unknown }
  | { readonly tipo: 'errores'; readonly errores: Readonly<Record<string, ErrorCampo>> }
  | { readonly tipo: 'irA'; readonly paso: number }
  | { readonly tipo: 'firma'; readonly conFirma: boolean }
  | { readonly tipo: 'firmaFaltante'; readonly mensaje: string }
  | { readonly tipo: 'enviando'; readonly activo: boolean }
  | { readonly tipo: 'previsualizando'; readonly activo: boolean };

export function formatoInicial(valores: Valores): EstadoFormato {
  return { valores, paso: 0, errores: {}, firmaError: null, firmado: false, enviando: false, previsualizando: false };
}

/** Reducer puro del formato: cada cambio con nombre. */
export function reducirFormato(s: EstadoFormato, a: AccionFormato): EstadoFormato {
  switch (a.tipo) {
    case 'restaurar':
      return { ...s, valores: a.valores, paso: a.paso };
    case 'cambiar': {
      const errores = omitir(s.errores, a.id);
      return { ...s, valores: { ...s.valores, [a.id]: a.valor }, errores };
    }
    case 'errores':
      return { ...s, errores: a.errores };
    case 'irA':
      return { ...s, paso: a.paso };
    case 'firma':
      return { ...s, firmado: a.conFirma, firmaError: a.conFirma ? null : s.firmaError };
    case 'firmaFaltante':
      return { ...s, firmaError: a.mensaje };
    case 'enviando':
      return { ...s, enviando: a.activo };
    case 'previsualizando':
      return { ...s, previsualizando: a.activo };
  }
}
