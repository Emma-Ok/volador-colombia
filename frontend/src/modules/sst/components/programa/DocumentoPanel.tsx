import { useState, type ReactNode } from 'react';
import type { ActividadDocumento, DocumentosContratista } from '@volador/shared';
import { requisitosDeActividad } from '@volador/shared/reglas';
import { toast } from 'sonner';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import type { Aplicar } from '@modules/sst/services/useSubidaDocumento';
import { RequisitoCard } from './documento/RequisitoCard';
import { mensajeDeError } from '@core/api/mensajes';

export interface DocumentoPanelProps {
  readonly actividad: ActividadDocumento;
  /** Estado al cargar la página (SSR); `undefined` si no se pudo cargar. */
  readonly documentos: DocumentosContratista | undefined;
  readonly texts: DocumentosTexts;
  readonly loginHref: string;
  /** Tras subir o declarar una novedad: el servidor recalcula el programa. */
  readonly onCambio: () => void;
  readonly accion?: ReactNode;
}

/**
 * Documento del contratista (0013): adjunta el soporte (o cada dosis, en el esquema de vacunación) o declara "No
 * poseo este documento". El estado lo decide el servidor; el panel lo pinta y se actualiza con cada respuesta.
 */
export function DocumentoPanel({ actividad, documentos, texts, loginHref, onCambio, accion }: DocumentoPanelProps) {
  const [docs, setDocs] = useState(documentos);
  const requisitos = requisitosDeActividad(actividad.config);
  const varios = requisitos.length > 1;

  const aplicar: Aplicar = (result, exito) => {
    if (result.ok) {
      setDocs(result.data);
      // Sin texto: lo envió la cola sin conexión (ella ya avisó "Se envió: …").
      if (exito) toast.success(exito, { id: `documento-${actividad.id}` });
      onCambio();
      return null;
    }
    if (result.status === 401) window.location.assign(loginHref);
    return mensajeDeError(result, { respaldo: texts.errorRed });
  };

  if (!docs) {
    return <p className="text-sm text-danger">{texts.sinDatos}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {requisitos.map((r) => {
        const estado = docs.requisitos.find((x) => x.requisito === r);
        return estado ? (
          <RequisitoCard key={r} estado={estado} titulo={varios ? texts.nombres[r] : null} texts={texts} aplicar={aplicar} />
        ) : null;
      })}
      {accion && <div className="flex flex-wrap items-center gap-2">{accion}</div>}
    </div>
  );
}
