import { useId } from 'react';
import type { RequisitoContratista } from '@volador/shared/reglas';
import { REGLAS_DOCUMENTOS } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { formatFileSize } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { DateSelects } from '@core/ui/molecules/DateSelects';
import { Progress } from '@core/ui/primitives/progress';
import { fieldControl, fieldHint, fieldLabel, progressFill, progressTrack } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';
import { useSubidaDocumento, type Aplicar, type EstadoSubida } from '@modules/sst/services/useSubidaDocumento';

import { AvisoSoporte, DatosSoporteCampos } from './DatosSoporteCampos';

export interface SubirFormProps {
  readonly requisito: RequisitoContratista;
  /** Vacunas: número de dosis (pide la fecha de aplicación). */
  readonly dosis: number | null;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
  /** Tras un envío aceptado (cierra el reemplazo). */
  readonly onEnviado?: () => void;
}

function etiquetaBoton(estado: EstadoSubida, texts: DocumentosTexts): string {
  if (estado.enviando) return texts.subiendo;
  return estado.reintentable ? texts.reintentar : texts.subir;
}

/** Título, pista y años de la fecha que pide cada soporte. */
function campoFecha(requisito: RequisitoContratista, texts: DocumentosTexts) {
  const anio = new Date().getFullYear();
  if (requisito === 'seguridad_social') {
    return { legend: texts.vigenciaLegend, hint: texts.vigenciaHint, minYear: anio, maxYear: anio + 5 };
  }
  if (requisito === 'arl_afiliacion') return { legend: texts.datos.fechaExpedicion, minYear: anio - 1, maxYear: anio };
  if (requisito === 'aptitud_medica') return { legend: texts.datos.fechaExamen, minYear: anio - 5, maxYear: anio };
  return { legend: texts.dosisFechaLegend, minYear: anio - 90, maxYear: anio };
}

/** Formulario de un soporte: archivo (fotos reducidas), fecha si aplica, avance, Cancelar y Reintentar. */
export function SubirForm({ requisito, dosis, texts, aplicar, onEnviado }: SubirFormProps) {
  const id = useId();
  const subida = useSubidaDocumento({ requisito, dosis, texts, aplicar, onEnviado });
  const { estado, formRef, pideFecha } = subida;
  const { enviando, preparando, error } = estado;
  const errorId = `${id}-error`;
  const idError = error ? ` ${errorId}` : '';
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        void subida.enviar();
      }}
      noValidate
      className="flex flex-col gap-3"
      aria-busy={enviando || preparando}
    >
      <AvisoSoporte requisito={requisito} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-archivo`} className={fieldLabel}>
          {texts.elegirArchivo}
        </label>
        <input
          id={`${id}-archivo`}
          type="file"
          accept={REGLAS_DOCUMENTOS.tipos.join(',')}
          disabled={enviando}
          onChange={(e) => void subida.elegir(e.target.files?.[0] ?? null)}
          aria-describedby={`${id}-ayuda${idError}`}
          className={cn(
            fieldControl,
            'h-auto min-h-11 py-2 text-sm file:mr-3 file:min-h-9 file:rounded-md file:border-0 file:bg-surface-subtle file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink',
          )}
        />
        <p id={`${id}-ayuda`} className={fieldHint}>
          {texts.ayudaArchivo}
        </p>
        <EstadoArchivo estado={estado} texts={texts} />
      </div>
      {pideFecha && (
        <DateSelects {...campoFecha(requisito, texts)} value={estado.fecha} onChange={subida.cambiarFecha} name={`${id}-fecha`} />
      )}
      <DatosSoporteCampos
        requisito={requisito}
        datos={estado.datos}
        texts={texts.datos}
        deshabilitado={enviando}
        onCambio={subida.cambiarDatos}
      />
      <MensajesSubida estado={estado} texts={texts} errorId={errorId} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={estado.reintentable ? 'refresh' : 'upload'} disabled={enviando || preparando || subida.enCola}>
          {etiquetaBoton(estado, texts)}
        </Button>
        {enviando && (
          <Button variant="outline" icon="x" onClick={subida.cancelar}>
            {texts.cancelarSubida}
          </Button>
        )}
      </div>
    </form>
  );
}

/** "Preparando la foto…" o el ahorro al reducirla. */
function EstadoArchivo({ estado, texts }: { readonly estado: EstadoSubida; readonly texts: DocumentosTexts }) {
  const { preparando, archivo, original } = estado;
  if (preparando) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-secondary" role="status">
        <Icon name="loader" className="size-4 motion-safe:animate-spin" />
        {texts.preparandoFoto}
      </p>
    );
  }
  if (!archivo || original === null) return null;
  return (
    <p className="text-sm text-ink-secondary" role="status">
      {formatTemplate(texts.fotoReducida, { antes: formatFileSize(original), despues: formatFileSize(archivo.size) })}
    </p>
  );
}

/** Avance de la subida, error y aviso. */
function MensajesSubida({
  estado,
  texts,
  errorId,
}: {
  readonly estado: EstadoSubida;
  readonly texts: DocumentosTexts;
  readonly errorId: string;
}) {
  const porcentaje = Math.round(estado.progreso * 100);
  return (
    <>
      {estado.enviando && (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="font-mono text-sm text-ink tabular-nums">{formatTemplate(texts.subiendoProgreso, { porcentaje })}</p>
          <Progress value={porcentaje} aria-label={texts.subiendo} className={cn(progressTrack, progressFill)} />
        </div>
      )}
      {estado.error && (
        <p id={errorId} className="text-sm font-medium text-danger" role="alert">
          {estado.error}
        </p>
      )}
      {estado.aviso && (
        <p className="text-sm text-ink-secondary" role="status">
          {estado.aviso}
        </p>
      )}
    </>
  );
}
