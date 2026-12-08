import { useState, type SubmitEvent } from 'react';
import type { Actividad, ActividadCambios } from '@volador/shared';
import { REGLAS_REQUISITO, VACUNAS_CONTRATISTA, type VacunaContratista } from '@volador/shared/reglas';

export interface DocumentoForm {
  /** Texto del campo (vacío = sin vigencia). */
  readonly vigencia: string;
  readonly permiteNoPosee: boolean;
  readonly dosis: Partial<Record<VacunaContratista, number>>;
}

/** Requisito del documento: vigencia, novedad y dosis por vacuna (por defecto las del catálogo). */
function documentoInicial(a: Actividad): DocumentoForm | null {
  if (a.tipo !== 'documento') return null;
  const dosis = a.config.dosis ?? (a.config.requisito === 'vacunas' ? VACUNAS_CONTRATISTA : {});
  return {
    vigencia: a.config.vigenciaDias === null ? '' : String(a.config.vigenciaDias),
    permiteNoPosee: a.config.permiteNoPosee,
    dosis: { ...dosis },
  };
}

/** Días de vigencia escritos (entero), o `null` si no aplica (vacunas) o está vacío. */
function vigenciaDias(documento: DocumentoForm, esVacunas: boolean): number | null {
  if (esVacunas || !documento.vigencia.trim()) return null;
  const vigencia = Number(documento.vigencia);
  return Number.isInteger(vigencia) ? vigencia : null;
}

/** Dosis escrita para una vacuna: entero entre 1 y el máximo. */
export function dosisValida(valor: string): number {
  return Math.min(REGLAS_REQUISITO.maxDosis, Math.max(1, Math.trunc(Number(valor)) || 1));
}

/** Estado del formulario de una actividad del borrador (comunes + módulo o documento) y los cambios a enviar. */
export function useActividadForm(a: Actividad, onGuardar: (cambios: ActividadCambios) => void) {
  const [titulo, setTitulo] = useState(a.titulo);
  const [descripcion, setDescripcion] = useState(a.descripcion ?? '');
  const [obligatoria, setObligatoria] = useState(a.obligatoria);
  const [modulo, setModulo] = useState(a.tipo === 'modulo' ? { cursoId: a.cursoId, ...a.config } : null);
  const [documento, setDocumento] = useState(() => documentoInicial(a));
  const esVacunas = a.tipo === 'documento' && a.config.requisito === 'vacunas';

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    onGuardar({
      titulo: titulo.trim(),
      descripcion: descripcion.trim() || null,
      obligatoria,
      ...(modulo ? { modulo } : {}),
      ...(documento
        ? {
            documento: {
              vigenciaDias: vigenciaDias(documento, esVacunas),
              permiteNoPosee: documento.permiteNoPosee,
              dosis: esVacunas ? documento.dosis : null,
            },
          }
        : {}),
    });
  };

  /** Vacunas sin ninguna elegida: no se puede guardar. */
  const sinVacunas = esVacunas && Object.keys(documento?.dosis ?? {}).length === 0;
  return {
    campos: { titulo, setTitulo, descripcion, setDescripcion, obligatoria, setObligatoria },
    modulo,
    setModulo,
    documento,
    setDocumento,
    esVacunas,
    sinVacunas,
    enviar,
  };
}

export type Modulo = NonNullable<ReturnType<typeof useActividadForm>['modulo']>;
export type CamposActividad = ReturnType<typeof useActividadForm>['campos'];
