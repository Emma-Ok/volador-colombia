import { useId } from 'react';
import type { AsistenciaModulo } from '@volador/shared';
import { LIMITES_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { Icon } from '@core/ui/icons/Icon';
import { fieldHint } from '@core/ui/tokens';
import { asistenciaContent as texts } from '@modules/sst/data/asistencia.data';
import { OTRA_EMPRESA, tusDatos, type BorradorPreregistro, type ErroresPreregistro } from '@modules/sst/lib/asistencia';
import { idDeCampo } from './CampoAsistencia';
import { Campo } from '@core/ui/molecules/Campo';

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
        <Campo id={idDeCampo('empresa')} etiqueta={texts.empresa} error={errores.empresa}>
          {(control) => (
            <select {...control} required value={borrador.empresa} onChange={(e) => onCambiar({ empresa: e.target.value })}>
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
        <Campo id={idDeCampo('otraEmpresa')} etiqueta={texts.empresaOtroNombre} error={errores.otraEmpresa}>
          {(control) => (
            <input
              {...control}
              required
              autoComplete="organization"
              maxLength={LIMITES_ASISTENCIA.empresa}
              value={borrador.otraEmpresa}
              onChange={(e) => onCambiar({ otraEmpresa: e.target.value })}
            />
          )}
        </Campo>
      )}
      {faltantes.includes('cargo') && (
        <Campo id={idDeCampo('cargo')} etiqueta={texts.cargo} error={errores.cargo}>
          {(control) => (
            <input
              {...control}
              required
              autoComplete="organization-title"
              maxLength={LIMITES_ASISTENCIA.cargo}
              value={borrador.cargo}
              onChange={(e) => onCambiar({ cargo: e.target.value })}
            />
          )}
        </Campo>
      )}
      {faltantes.includes('correo') && (
        <Campo id={idDeCampo('correo')} etiqueta={texts.correo} error={errores.correo}>
          {(control) => (
            <input
              {...control}
              required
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
