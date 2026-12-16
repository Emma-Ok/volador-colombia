import { useId } from 'react';
import type { ConfigVacunas } from '@volador/shared';
import { LIMITES_VACUNAS, VACUNAS, type VacunaId } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import { Aviso } from '@modules/admin/components/reportes/Aviso';
import type { EsquemaVacunasTexts } from '@modules/admin/data/admin.vacunas.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import { diasValidos, margenValido } from '@modules/admin/lib/vacunas';
import { useEsquemaVacunas } from '@modules/admin/services/useEsquemaVacunas';

export interface EsquemaVacunasCardProps {
  readonly datos: ConfigVacunas;
  readonly texts: EsquemaVacunasTexts;
}

/** Esquema de vacunas de los contratistas (isla de Plazos, solo rol sst): se guarda aparte de los demás plazos. */
function EsquemaVacunasIsla({ datos, texts }: EsquemaVacunasCardProps) {
  const control = useEsquemaVacunas(datos, texts);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')} data-esquema-vacunas>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-titulo`} className="text-heading font-semibold text-ink">
          {texts.title}
        </h2>
        <p className="text-label text-ink-secondary">{texts.intro}</p>
      </div>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void control.guardar();
        }}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {VACUNAS.map((vacuna) => (
            <DosisDeVacuna key={vacuna} vacuna={vacuna} control={control} texts={texts} />
          ))}
        </div>
        <CampoDias
          label={texts.margen}
          ayuda={texts.margenAyuda}
          valor={control.borrador.margen}
          limites={LIMITES_VACUNAS.margenDias}
          valido={margenValido(control.borrador.margen)}
          texts={texts}
          onCambio={control.cambiarMargen}
        />
        <p className={fieldHint}>{texts.programa}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" icon="check" disabled={!control.puedeGuardar}>
            {control.ocupado ? texts.guardando : texts.guardar}
          </Button>
          <Aviso aviso={control.aviso} />
        </div>
      </form>
    </section>
  );
}

interface DosisDeVacunaProps {
  readonly vacuna: VacunaId;
  readonly control: ReturnType<typeof useEsquemaVacunas>;
  readonly texts: EsquemaVacunasTexts;
}

function DosisDeVacuna({ vacuna, control, texts }: DosisDeVacunaProps) {
  const dias = control.borrador.esquema[vacuna];
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-lg border border-line p-3" data-vacuna={vacuna}>
      <legend className="px-1 text-sm font-semibold text-ink">{texts.nombres[vacuna]}</legend>
      <p className={fieldHint}>{texts.primera}</p>
      {dias.map((valor, i) => (
        <CampoDias
          key={`${vacuna}-${i + 2}`}
          label={formatTemplate(texts.dosis, { n: i + 2, anterior: i + 1 })}
          valor={valor}
          limites={LIMITES_VACUNAS.diasDesdeAnterior}
          valido={diasValidos(valor)}
          texts={texts}
          onCambio={(v) => control.escribir(vacuna, i, v)}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        {control.puedeAgregar(vacuna) && (
          <Button variant="outline" size="sm" icon="plus" onClick={() => control.agregar(vacuna)}>
            {texts.agregar}
          </Button>
        )}
        {dias.length > 0 && (
          <Button variant="ghost" size="sm" icon="x" onClick={() => control.quitar(vacuna)}>
            {formatTemplate(texts.quitar, { n: dias.length + 1 })}
          </Button>
        )}
      </div>
    </fieldset>
  );
}

interface CampoDiasProps {
  readonly label: string;
  readonly ayuda?: string;
  readonly valor: string;
  readonly limites: { readonly min: number; readonly max: number };
  readonly valido: boolean;
  readonly texts: EsquemaVacunasTexts;
  readonly onCambio: (valor: string) => void;
}

function CampoDias({ label, ayuda, valor, limites, valido, texts, onCambio }: CampoDiasProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={limites.min}
        max={limites.max}
        value={valor}
        aria-invalid={valido ? undefined : true}
        aria-describedby={`${id}-ayuda`}
        onChange={(e) => onCambio(e.target.value)}
        className={cn(fieldControl, 'h-11 w-32')}
      />
      <div id={`${id}-ayuda`} className="flex flex-col gap-1">
        {ayuda && <p className={fieldHint}>{ayuda}</p>}
        {!valido && <p className={fieldError}>{formatTemplate(texts.fueraDeRango, limites)}</p>}
      </div>
    </div>
  );
}

export const EsquemaVacunasCard = conLimiteDeError(EsquemaVacunasIsla, 'EsquemaVacunasCard');
