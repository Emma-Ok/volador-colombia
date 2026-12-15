import { useId } from 'react';
import {
  AUTORIZACION_SALUD,
  CLASES_RIESGO_ROMANAS,
  CONCEPTOS_APTITUD,
  NOMBRES_CONCEPTO,
  NOMBRES_TIPO_EXAMEN,
  TIPOS_EXAMEN,
  type RequisitoContratista,
} from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import type { DatosSoporte } from '@modules/sst/lib/datosSoporte';

interface CamposProps {
  readonly datos: DatosSoporte;
  readonly texts: DocumentosTexts['datos'];
  readonly deshabilitado: boolean;
  readonly onCambio: (cambio: Partial<DatosSoporte>) => void;
}

/** Aviso del dato de salud: va antes de elegir el archivo. */
export function AvisoSoporte({ requisito }: { readonly requisito: RequisitoContratista }) {
  if (requisito !== 'aptitud_medica') return null;
  return <p className="rounded-lg border border-line bg-surface-subtle p-3 text-sm text-ink">{AUTORIZACION_SALUD.aviso}</p>;
}

/** Datos que acompañan al soporte: clase de riesgo (ARL) o tipo de examen, concepto y autorización (aptitud médica). */
export function DatosSoporteCampos({ requisito, ...campos }: CamposProps & { readonly requisito: RequisitoContratista }) {
  if (requisito === 'arl_afiliacion') return <CamposArl {...campos} />;
  if (requisito === 'aptitud_medica') return <CamposAptitud {...campos} />;
  return null;
}

function CamposArl({ datos, texts, deshabilitado, onCambio }: CamposProps) {
  return (
    <Selector
      label={texts.clase}
      hint={texts.claseHint}
      elegir={texts.elegir}
      valor={datos.claseRiesgo === null ? '' : String(datos.claseRiesgo)}
      opciones={CLASES_RIESGO_ROMANAS.map((romano, i) => ({ valor: String(i + 1), nombre: romano }))}
      deshabilitado={deshabilitado}
      onCambio={(v) => onCambio({ claseRiesgo: v === '' ? null : Number(v) })}
    />
  );
}

function CamposAptitud({ datos, texts, deshabilitado, onCambio }: CamposProps) {
  return (
    <>
      <Selector
        label={texts.tipoExamen}
        elegir={texts.elegir}
        valor={datos.tipoExamen ?? ''}
        opciones={TIPOS_EXAMEN.map((t) => ({ valor: t, nombre: NOMBRES_TIPO_EXAMEN[t] }))}
        deshabilitado={deshabilitado}
        onCambio={(v) => onCambio({ tipoExamen: TIPOS_EXAMEN.find((t) => t === v) ?? null })}
      />
      <Selector
        label={texts.concepto}
        hint={texts.conceptoHint}
        elegir={texts.elegir}
        valor={datos.concepto ?? ''}
        opciones={CONCEPTOS_APTITUD.map((c) => ({ valor: c, nombre: NOMBRES_CONCEPTO[c] }))}
        deshabilitado={deshabilitado}
        onCambio={(v) => onCambio({ concepto: CONCEPTOS_APTITUD.find((c) => c === v) ?? null })}
      />
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm text-ink">
        <input
          type="checkbox"
          required
          checked={datos.autoriza}
          disabled={deshabilitado}
          onChange={(e) => onCambio({ autoriza: e.target.checked })}
          className="mt-0.5 size-5 shrink-0 accent-zinc-900"
        />
        <span>{AUTORIZACION_SALUD.texto}</span>
      </label>
    </>
  );
}

interface SelectorProps {
  readonly label: string;
  readonly hint?: string;
  readonly elegir: string;
  readonly valor: string;
  readonly opciones: readonly { readonly valor: string; readonly nombre: string }[];
  readonly deshabilitado: boolean;
  readonly onCambio: (valor: string) => void;
}

function Selector({ label, hint, elegir, valor, opciones, deshabilitado, onCambio }: SelectorProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      <select
        id={id}
        required
        value={valor}
        disabled={deshabilitado}
        onChange={(e) => onCambio(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(fieldControl, 'h-11')}
      >
        <option value="">{elegir}</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.nombre}
          </option>
        ))}
      </select>
      {hint && (
        <p id={`${id}-hint`} className={fieldHint}>
          {hint}
        </p>
      )}
    </div>
  );
}
