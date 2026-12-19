import type { CursoDetalle, DocumentosContratista, FormatoTrabajador, PeligroCatalogo, ProgramaTrabajador } from '@volador/shared';
import type { ProgramaTexts } from '@modules/sst/domain/types';
import { actividadHref, certificadoHref } from '@modules/sst/lib/capacitacion';
import { adyacentes, buscarActividad, siguienteDestino } from '@modules/sst/lib/programa';
import type { RutasRecorrido } from '@modules/sst/lib/recorrido';
import { formatTemplate } from '@modules/sst/services/progress';

/** Qué muestra el detalle: una actividad (con los datos que su panel necesita, cargados por SSR) o el certificado. */
export type ProgramaVista =
  | {
      readonly kind: 'actividad';
      readonly actividadId: string;
      /** Actividad de video o módulo: detalle del curso con su progreso. */
      readonly curso?: CursoDetalle | undefined;
      /** Identificación de peligros (suelta o paso de un módulo): catálogo GTC 45 activo. */
      readonly catalogo?: readonly PeligroCatalogo[] | undefined;
      /** Formato digital: esquema, datos prellenados y la respuesta si ya lo envió. */
      readonly formato?: FormatoTrabajador | undefined;
      /** Documento del contratista: estado de sus requisitos y archivos. */
      readonly documentos?: DocumentosContratista | undefined;
    }
  | { readonly kind: 'certificado' }
  /** La inducción general dentro del recorrido: su propio programa (audiencia `induccion`), video y peligros. */
  | { readonly kind: 'induccion'; readonly datos: DatosInduccion };

/** Lo que la página de la inducción general carga por SSR de `/api/induccion`. */
export interface DatosInduccion {
  readonly programa: ProgramaTrabajador;
  /** Curso (video) del módulo de la inducción. */
  readonly curso?: CursoDetalle | undefined;
}

export type VistaActividad = Extract<ProgramaVista, { kind: 'actividad' }>;

/** Lo que resalta el panel lateral: la actividad abierta, `certificado` o `induccion`. */
export function seccionAbierta(vista: ProgramaVista): string {
  if (vista.kind === 'actividad') return vista.actividadId;
  return vista.kind;
}

/** "Continuar: …" (o "Ver mi certificado"): texto, destino e icono. */
export interface Continuar {
  readonly label: string;
  readonly href: string;
  readonly icon: 'badge-check' | 'arrow-right';
}

export function continuarDe(
  programa: ProgramaTrabajador,
  vista: ProgramaVista,
  texts: ProgramaTexts,
  rutas: RutasRecorrido,
): Continuar | null {
  const sugerido = siguienteDestino(programa, vista.kind === 'actividad' ? vista.actividadId : null);
  if (!sugerido) return null;
  if (sugerido.kind === 'actividad') {
    const { actividad } = sugerido;
    return {
      label: formatTemplate(texts.continue, { title: actividad.titulo }),
      href: actividadHref(actividad.id, rutas),
      icon: 'arrow-right',
    };
  }
  // En la entrada del certificado no se ofrece "Ver mi certificado" (ya está en pantalla).
  if (vista.kind === 'certificado') return null;
  return { label: texts.viewCertificate, href: certificadoHref(rutas), icon: 'badge-check' };
}

/** Destinos de los atajos de escritorio (←/→ o j/k). */
export interface Atajos {
  readonly prev?: string | undefined;
  readonly next?: string | undefined;
}

export function atajosDe(programa: ProgramaTrabajador, vista: ProgramaVista, rutas: RutasRecorrido): Atajos {
  if (vista.kind === 'induccion') return {};
  if (vista.kind === 'certificado') {
    const ultima = programa.programa.secciones.flatMap((s) => s.actividades).at(-1);
    return { prev: ultima ? actividadHref(ultima.id, rutas) : undefined };
  }
  if (!buscarActividad(programa, vista.actividadId)) return {};
  const { prev, next } = adyacentes(programa, vista.actividadId);
  return {
    prev: prev ? actividadHref(prev.id, rutas) : undefined,
    next: next ? actividadHref(next.id, rutas) : certificadoSiDisponible(programa, rutas),
  };
}

function certificadoSiDisponible(programa: ProgramaTrabajador, rutas: RutasRecorrido): string | undefined {
  return programa.progreso.certificado.disponible ? certificadoHref(rutas) : undefined;
}

/** Tecla → destino: → o j avanza, ← o k retrocede. */
export function destinoDeTecla(key: string, atajos: Atajos): string | undefined {
  const tecla = key.toLowerCase();
  if (key === 'ArrowRight' || tecla === 'j') return atajos.next;
  if (key === 'ArrowLeft' || tecla === 'k') return atajos.prev;
  return undefined;
}
