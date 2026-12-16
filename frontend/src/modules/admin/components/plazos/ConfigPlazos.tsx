import { useId, type ReactNode } from 'react';
import type { PlazosEmpresa } from '@volador/shared';
import { LIMITES_PLAZOS } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, fieldControl, fieldError, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import { Interruptor } from '@modules/admin/components/Interruptor';
import { Aviso } from '@modules/admin/components/reportes/Aviso';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminPlazosTexts } from '@modules/admin/data/admin.plazos.data';
import { formatFechaHora, formatTemplate } from '@modules/admin/lib/admin';
import type { CampoPlazo } from '@modules/admin/lib/plazos';
import { useConfigPlazos } from '@modules/admin/services/useConfigPlazos';

export interface ConfigPlazosProps {
  readonly datos: PlazosEmpresa;
  readonly texts: AdminPlazosTexts;
}

type Control = ReturnType<typeof useConfigPlazos>;

/** Recordatorios, vigencia y reinducción (isla, solo rol sst): todo se guarda junto. */
function ConfigPlazosIsla({ datos, texts }: ConfigPlazosProps) {
  const control = useConfigPlazos(datos, texts);
  const { guardado, borrador, ocupado, aviso, puedeGuardar, cambiar, guardar } = control;
  const { recordatorios, vencimiento, reinduccion } = texts;
  const id = useId();
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      data-config-plazos
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <Tarjeta titulo={recordatorios.title} intro={recordatorios.intro}>
        <div className="grid gap-5 sm:grid-cols-2">
          <CampoNumero campo="diasSinAvance" control={control} texts={texts} />
          <CampoNumero campo="repetirCadaDias" control={control} texts={texts} />
        </div>
        <a
          href={adminContent.routes.configNotificaciones}
          className={cn(
            'inline-flex min-h-11 items-center self-start rounded-md text-label font-medium text-ink underline underline-offset-4',
            focusRing,
          )}
        >
          {recordatorios.enlace}
        </a>
      </Tarjeta>
      <Tarjeta titulo={vencimiento.title} intro={vencimiento.intro}>
        <div className="grid gap-5 sm:grid-cols-2">
          <CampoNumero campo="vigenciaMeses" control={control} texts={texts} />
          <CampoNumero campo="avisoVencimientoDias" control={control} texts={texts} />
        </div>
        <p className={fieldHint}>{vencimiento.contratistas}</p>
      </Tarjeta>
      <Tarjeta titulo={reinduccion.title} intro={reinduccion.intro}>
        <div className="flex flex-col gap-1.5">
          <p className={fieldLabel}>{reinduccion.refirmar}</p>
          <Interruptor
            id={`${id}-refirmar`}
            activo={borrador.refirmarFormatos}
            nombre={reinduccion.refirmar}
            textos={reinduccion.textos}
            onCambiar={(refirmarFormatos) => cambiar({ refirmarFormatos })}
          />
          <p className={fieldHint}>{reinduccion.refirmarAyuda}</p>
        </div>
      </Tarjeta>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon="check" cargando={ocupado} disabled={!puedeGuardar}>
          {ocupado ? texts.guardando : texts.guardar}
        </Button>
        <Aviso aviso={aviso} />
        {guardado.actualizadoEn && (
          <p className="text-label text-ink-subtle">
            {formatTemplate(texts.actualizado, { fecha: formatFechaHora(guardado.actualizadoEn) })}
          </p>
        )}
      </div>
    </form>
  );
}

function Tarjeta({ titulo, intro, children }: { readonly titulo: string; readonly intro: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-heading font-semibold text-ink">
          {titulo}
        </h2>
        <p className="text-label text-ink-secondary">{intro}</p>
      </div>
      {children}
    </section>
  );
}

interface CampoNumeroProps {
  readonly campo: CampoPlazo;
  readonly control: Control;
  readonly texts: AdminPlazosTexts;
}

function CampoNumero({ campo, control, texts }: CampoNumeroProps) {
  const id = useId();
  const { label, ayuda, unidad } = texts.campos[campo];
  const { min, max } = LIMITES_PLAZOS[campo];
  const error = control.errores[campo];
  const idError = error ? ` ${id}-error` : '';
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label} ({unidad})
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        name={campo}
        min={min}
        max={max}
        value={control.borrador[campo]}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-ayuda${idError}`}
        onChange={(e) => control.cambiar({ [campo]: e.target.value })}
        className={cn(fieldControl, 'h-11 w-32')}
      />
      <p id={`${id}-ayuda`} className={fieldHint}>
        {ayuda}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}

export const ConfigPlazos = conLimiteDeError(ConfigPlazosIsla, 'ConfigPlazos');
