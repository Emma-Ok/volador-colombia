import { useId, type ReactNode } from 'react';
import { LIMITES_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import { Aviso } from '@modules/admin/components/reportes/Aviso';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { OTRA_EMPRESA, type BorradorFicha } from '@modules/admin/lib/asistencia';
import { usePreregistro, type ControlPreregistro } from '@modules/admin/services/usePreregistro';

type Texts = AdminAsistenciaTexts['preregistro'];

export interface PreregistroFichaProps {
  readonly personaId: string;
  readonly texts: Texts;
}

/** Empresa, cargo y correo de la persona, para que el responsable SST los corrija (solo rol sst; el backend da 403). */
function PreregistroFichaIsla({ personaId, texts }: PreregistroFichaProps) {
  const control = usePreregistro(personaId, texts);
  const { editando, ocupado, aviso } = control;
  return (
    <section aria-labelledby="preregistro-titulo" className={cn(cardSurface, 'flex flex-col gap-3 p-4 sm:p-5')} data-admin-preregistro>
      <div>
        <h2 id="preregistro-titulo" className="text-sm font-semibold text-ink">
          {texts.title}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">{texts.intro}</p>
      </div>
      {editando ? (
        <Formulario control={control} editando={editando} texts={texts} />
      ) : (
        <Button variant="outline" size="sm" icon="pencil" className="self-start" disabled={ocupado} onClick={control.cargar}>
          {ocupado ? texts.cargando : texts.corregir}
        </Button>
      )}
      <Aviso aviso={aviso} />
    </section>
  );
}

interface FormularioProps {
  readonly control: ControlPreregistro;
  readonly editando: NonNullable<ControlPreregistro['editando']>;
  readonly texts: Texts;
}

function Formulario({ control, editando, texts }: FormularioProps) {
  const id = useId();
  const { errores, ocupado, cambiar, guardar } = control;
  const { persona, borrador } = editando;
  const campo = (clave: keyof BorradorFicha) => ({
    id: `${id}-${clave}`,
    error: errores[clave] ? texts.errores[clave] : undefined,
    etiqueta: texts[clave],
  });
  const entrada = (clave: keyof BorradorFicha) => ({
    id: `${id}-${clave}`,
    value: borrador[clave],
    'aria-invalid': errores[clave],
    'aria-describedby': errores[clave] ? `${id}-${clave}-error` : undefined,
    className: cn(fieldControl, 'h-11'),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      {persona.empresaContratista === null ? (
        <>
          <Campo {...campo('empresa')}>
            <select {...entrada('empresa')} onChange={(e) => cambiar({ empresa: e.target.value })}>
              <option value="">{texts.empresaSin}</option>
              {persona.empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
              <option value={OTRA_EMPRESA}>{texts.empresaOtro}</option>
            </select>
          </Campo>
          {borrador.empresa === OTRA_EMPRESA && (
            <Campo {...campo('otraEmpresa')}>
              <input
                {...entrada('otraEmpresa')}
                maxLength={LIMITES_ASISTENCIA.empresa}
                onChange={(e) => cambiar({ otraEmpresa: e.target.value })}
              />
            </Campo>
          )}
        </>
      ) : (
        <div>
          <p className={fieldLabel}>{texts.empresa}</p>
          <p className="text-sm text-ink">{persona.empresaContratista}</p>
          <p className={fieldHint}>{texts.empresaContratista}</p>
        </div>
      )}
      <Campo {...campo('cargo')}>
        <input {...entrada('cargo')} maxLength={LIMITES_ASISTENCIA.cargo} onChange={(e) => cambiar({ cargo: e.target.value })} />
      </Campo>
      <Campo {...campo('correo')}>
        <input
          {...entrada('correo')}
          type="email"
          autoComplete="off"
          maxLength={LIMITES_ASISTENCIA.correo}
          onChange={(e) => cambiar({ correo: e.target.value })}
        />
      </Campo>
      <Button type="submit" size="sm" icon="check" className="self-start" disabled={ocupado}>
        {ocupado ? texts.guardando : texts.guardar}
      </Button>
    </form>
  );
}

interface CampoProps {
  readonly id: string;
  readonly etiqueta: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}

function Campo({ id, etiqueta, error, children }: CampoProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {etiqueta}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}

export const PreregistroFicha = conLimiteDeError(PreregistroFichaIsla, 'PreregistroFicha');
