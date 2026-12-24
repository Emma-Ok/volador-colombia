import { useId } from 'react';
import { LIMITES_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, fieldHint, fieldLabel } from '@core/ui/tokens';
import { ResultadoGuardado } from '@modules/admin/components/reportes/ResultadoGuardado';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { OTRA_EMPRESA, type BorradorFicha } from '@modules/admin/lib/asistencia';
import { usePreregistro, type ControlPreregistro } from '@modules/admin/services/usePreregistro';
import { Campo, type CampoProps } from '@core/ui/molecules/Campo';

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
      <ResultadoGuardado aviso={aviso} />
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
  const campo = (clave: keyof BorradorFicha): PropsDeCampo => ({
    id: `${id}-${clave}`,
    etiqueta: texts[clave],
    error: errores[clave] ? texts.errores[clave] : undefined,
    anunciarError: true,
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
      <CampoEmpresa persona={persona} borrador={borrador} cambiar={cambiar} campo={campo} texts={texts} />
      <Campo {...campo('cargo')}>
        {(control) => (
          <input
            {...control}
            value={borrador.cargo}
            maxLength={LIMITES_ASISTENCIA.cargo}
            onChange={(e) => cambiar({ cargo: e.target.value })}
          />
        )}
      </Campo>
      <Campo {...campo('correo')}>
        {(control) => (
          <input
            {...control}
            value={borrador.correo}
            type="email"
            autoComplete="off"
            maxLength={LIMITES_ASISTENCIA.correo}
            onChange={(e) => cambiar({ correo: e.target.value })}
          />
        )}
      </Campo>
      <Button type="submit" size="sm" icon="check" className="self-start" disabled={ocupado}>
        {ocupado ? texts.guardando : texts.guardar}
      </Button>
    </form>
  );
}

type PropsDeCampo = Pick<CampoProps, 'id' | 'etiqueta' | 'error' | 'anunciarError'>;

interface CampoEmpresaProps extends Pick<FormularioProps['editando'], 'persona' | 'borrador'>, Pick<ControlPreregistro, 'cambiar'> {
  readonly campo: (clave: keyof BorradorFicha) => PropsDeCampo;
  readonly texts: Texts;
}

/** Empresa de la lista u otra escrita; la de un contratista viene de su registro y no se cambia aquí. */
function CampoEmpresa({ persona, borrador, cambiar, campo, texts }: Readonly<CampoEmpresaProps>) {
  if (persona.empresaContratista !== null) {
    return (
      <div>
        <p className={fieldLabel}>{texts.empresa}</p>
        <p className="text-sm text-ink">{persona.empresaContratista}</p>
        <p className={fieldHint}>{texts.empresaContratista}</p>
      </div>
    );
  }
  return (
    <>
      <Campo {...campo('empresa')}>
        {(control) => (
          <select {...control} value={borrador.empresa} onChange={(e) => cambiar({ empresa: e.target.value })}>
            <option value="">{texts.empresaSin}</option>
            {persona.empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
            <option value={OTRA_EMPRESA}>{texts.empresaOtro}</option>
          </select>
        )}
      </Campo>
      {borrador.empresa === OTRA_EMPRESA && (
        <Campo {...campo('otraEmpresa')}>
          {(control) => (
            <input
              {...control}
              value={borrador.otraEmpresa}
              maxLength={LIMITES_ASISTENCIA.empresa}
              onChange={(e) => cambiar({ otraEmpresa: e.target.value })}
            />
          )}
        </Campo>
      )}
    </>
  );
}

export const PreregistroFicha = conLimiteDeError(PreregistroFichaIsla, 'PreregistroFicha');
