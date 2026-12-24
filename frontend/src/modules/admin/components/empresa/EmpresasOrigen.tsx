import { useId, useState } from 'react';
import type { EmpresaOrigen } from '@volador/shared';
import { LIMITES_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { ProveedorTooltips } from '@core/ui/molecules/ProveedorTooltips';
import { cardSurface, fieldControl, fieldError, fieldLabel } from '@core/ui/tokens';
import { Interruptor } from '@modules/admin/components/Interruptor';
import { ResultadoGuardado } from '@modules/admin/components/reportes/ResultadoGuardado';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import { useEmpresasOrigen, type ControlEmpresas } from '@modules/admin/services/useEmpresasOrigen';

type Texts = AdminAsistenciaTexts['empresas'];

export interface EmpresasOrigenProps {
  readonly empresas: readonly EmpresaOrigen[];
  readonly texts: Texts;
}

/** Catálogo de empresas: agregar, renombrar, ordenar y desactivar (no se borran: los registros las usan). */
function EmpresasOrigenIsla({ empresas: inicial, texts }: EmpresasOrigenProps) {
  const control = useEmpresasOrigen(inicial, texts.guardado);
  const { empresas, abierto, ocupado, aviso } = control;
  return (
    <section aria-labelledby="empresas-titulo" className={cn(cardSurface, 'p-4 sm:p-6')} data-config-empresas>
      <h2 id="empresas-titulo" className="text-heading font-semibold text-ink">
        {texts.title}
      </h2>
      <p className="mt-1 text-label text-ink-secondary">{texts.intro}</p>
      {empresas.length === 0 && <p className="mt-4 text-label text-ink-subtle">{texts.vacio}</p>}
      {empresas.length > 0 && (
        <ProveedorTooltips>
          <ul className="mt-4 divide-y divide-line-soft border-y border-line-soft">
            {empresas.map((e, i) => (
              <li key={e.id} className="py-3" data-empresa={e.nombre}>
                {abierto?.tipo === 'editar' && abierto.id === e.id ? (
                  <EmpresaForm
                    inicial={e.nombre}
                    ocupado={ocupado}
                    texts={texts}
                    onGuardar={(nombre) => control.renombrar(e.id, nombre)}
                    onCancelar={() => control.abrir(null)}
                  />
                ) : (
                  <EmpresaFila empresa={e} esPrimera={i === 0} esUltima={i === empresas.length - 1} control={control} texts={texts} />
                )}
              </li>
            ))}
          </ul>
        </ProveedorTooltips>
      )}
      <div className="mt-4 flex flex-col items-start gap-3">
        <ResultadoGuardado aviso={aviso} />
        {abierto?.tipo === 'nueva' ? (
          <EmpresaForm inicial="" ocupado={ocupado} texts={texts} onGuardar={control.crear} onCancelar={() => control.abrir(null)} />
        ) : (
          <Button variant="outline" icon="plus" disabled={ocupado} onClick={() => control.abrir({ tipo: 'nueva' })}>
            {texts.nueva}
          </Button>
        )}
      </div>
    </section>
  );
}

interface FilaProps {
  readonly empresa: EmpresaOrigen;
  readonly esPrimera: boolean;
  readonly esUltima: boolean;
  readonly control: ControlEmpresas;
  readonly texts: Texts;
}

function EmpresaFila({ empresa: e, esPrimera, esUltima, control, texts }: FilaProps) {
  const { ocupado } = control;
  const con = (plantilla: string) => formatTemplate(plantilla, { nombre: e.nombre });
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className={cn('min-w-0 text-label font-medium break-words', e.activo ? 'text-ink' : 'text-ink-subtle')}>{e.nombre}</p>
      <div className="flex shrink-0 items-center gap-2">
        <Interruptor
          id={`empresa-${e.id}`}
          activo={e.activo}
          disabled={ocupado}
          nombre={e.nombre}
          textos={texts}
          onCambiar={(activo) => control.activar(e.id, activo)}
        />
        <IconButton icon="arrow-up" label={con(texts.subir)} disabled={ocupado || esPrimera} onClick={() => control.mover(e.id, -1)} />
        <IconButton icon="arrow-down" label={con(texts.bajar)} disabled={ocupado || esUltima} onClick={() => control.mover(e.id, 1)} />
        <IconButton
          icon="pencil"
          label={con(texts.renombrar)}
          disabled={ocupado}
          onClick={() => control.abrir({ tipo: 'editar', id: e.id })}
        />
      </div>
    </div>
  );
}

interface EmpresaFormProps {
  readonly inicial: string;
  readonly ocupado: boolean;
  readonly texts: Texts;
  readonly onGuardar: (nombre: string) => void;
  readonly onCancelar: () => void;
}

/** Nombre de una empresa, nueva o existente. */
function EmpresaForm({ inicial, ocupado, texts, onGuardar, onCancelar }: EmpresaFormProps) {
  const id = useId();
  const [nombre, setNombre] = useState(inicial);
  const [falta, setFalta] = useState(false);
  return (
    <form
      noValidate
      className="flex w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (nombre.trim().length < 2) return setFalta(true);
        onGuardar(nombre.trim());
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className={fieldLabel}>
          {texts.nombre}
        </label>
        <input
          id={id}
          value={nombre}
          maxLength={LIMITES_ASISTENCIA.empresa}
          autoFocus
          aria-invalid={falta ? true : undefined}
          aria-describedby={falta ? `${id}-error` : undefined}
          onChange={(e) => {
            setNombre(e.target.value);
            setFalta(false);
          }}
          className={cn(fieldControl, 'h-11')}
        />
        {falta && (
          <p id={`${id}-error`} className={fieldError}>
            {texts.nombreFalta}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={ocupado}>
          {inicial ? texts.guardar : texts.crear}
        </Button>
        <Button variant="ghost" size="sm" disabled={ocupado} onClick={onCancelar}>
          {texts.cancelar}
        </Button>
      </div>
    </form>
  );
}

export const EmpresasOrigen = conLimiteDeError(EmpresasOrigenIsla, 'EmpresasOrigen');
