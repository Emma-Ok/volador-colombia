import { useId, type ReactNode } from 'react';
import type { AsistenciaModulo } from '@volador/shared';
import { LIMITES_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import { asistenciaContent as texts } from '@modules/sst/data/asistencia.data';
import {
  OTRA_EMPRESA,
  tusDatos,
  type BorradorPreregistro,
  type CampoPreregistro,
  type ErroresPreregistro,
} from '@modules/sst/lib/asistencia';
import { MensajeError, idDeCampo } from './CampoAsistencia';

/** Lo que ya se sabe de la persona (pre-registro): solo lectura, no se vuelve a pedir. */
export function TusDatos({ datos }: { readonly datos: AsistenciaModulo }) {
  const id = useId();
  const linea = tusDatos(datos.formulario, datos.precargados);
  if (!linea) return null;
  return (
    <section aria-labelledby={id} className="flex items-start gap-3 rounded-lg border border-line bg-surface-subtle p-3" data-tus-datos>
      <Icon name="id-card" className="mt-0.5 size-5 shrink-0 text-ink-subtle" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label break-words text-ink">
          <span id={id} className="font-semibold">
            {texts.tusDatos}:
          </span>{' '}
          {linea}
        </p>
        <p className={fieldHint}>{texts.avisoDatos}</p>
      </div>
    </section>
  );
}

interface FaltantesProps {
  readonly datos: AsistenciaModulo;
  readonly borrador: BorradorPreregistro;
  readonly errores: ErroresPreregistro;
  readonly onCambiar: (cambio: Partial<BorradorPreregistro>) => void;
}

/** Empresa, cargo o correo que aún no tiene: se llenan aquí una sola vez y quedan en su registro. */
export function DatosFaltantes({ datos, borrador, errores, onCambiar }: FaltantesProps) {
  const { faltantes, empresas } = datos;
  if (faltantes.length === 0) return null;
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border border-line p-4" data-datos-faltantes>
      <legend className="px-1 text-label font-semibold text-ink">{texts.faltantesTitulo}</legend>
      <p className={fieldHint}>{texts.faltantesAyuda}</p>
      {faltantes.includes('empresa') && empresas.length > 0 && (
        <Campo campo="empresa" etiqueta={texts.empresa} error={errores.empresa}>
          {(control) => (
            <select {...control} value={borrador.empresa} onChange={(e) => onCambiar({ empresa: e.target.value })}>
              <option value="">{texts.empresaElige}</option>
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
              <option value={OTRA_EMPRESA}>{texts.empresaOtro}</option>
            </select>
          )}
        </Campo>
      )}
      {faltantes.includes('empresa') && borrador.empresa === OTRA_EMPRESA && (
        <Campo campo="otraEmpresa" etiqueta={texts.empresaOtroNombre} error={errores.otraEmpresa}>
          {(control) => (
            <input
              {...control}
              autoComplete="organization"
              maxLength={LIMITES_ASISTENCIA.empresa}
              value={borrador.otraEmpresa}
              onChange={(e) => onCambiar({ otraEmpresa: e.target.value })}
            />
          )}
        </Campo>
      )}
      {faltantes.includes('cargo') && (
        <Campo campo="cargo" etiqueta={texts.cargo} error={errores.cargo}>
          {(control) => (
            <input
              {...control}
              autoComplete="organization-title"
              maxLength={LIMITES_ASISTENCIA.cargo}
              value={borrador.cargo}
              onChange={(e) => onCambiar({ cargo: e.target.value })}
            />
          )}
        </Campo>
      )}
      {faltantes.includes('correo') && (
        <Campo campo="correo" etiqueta={texts.correo} error={errores.correo}>
          {(control) => (
            <input
              {...control}
              type="email"
              autoComplete="email"
              maxLength={LIMITES_ASISTENCIA.correo}
              value={borrador.correo}
              onChange={(e) => onCambiar({ correo: e.target.value })}
            />
          )}
        </Campo>
      )}
    </fieldset>
  );
}

interface ControlProps {
  readonly id: string;
  readonly required: true;
  readonly 'aria-invalid': true | undefined;
  readonly 'aria-describedby': string | undefined;
  readonly className: string;
}

interface CampoProps {
  readonly campo: CampoPreregistro;
  readonly etiqueta: string;
  readonly error: string | undefined;
  readonly children: (control: ControlProps) => ReactNode;
}

function Campo({ campo, etiqueta, error, children }: CampoProps) {
  const id = idDeCampo(campo);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {etiqueta}
      </label>
      {children({
        id,
        required: true,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? `${id}-error` : undefined,
        className: cn(fieldControl, 'h-11'),
      })}
      <MensajeError id={id} error={error} />
    </div>
  );
}
