import { useId } from 'react';
import type { SituacionPersona } from '@volador/shared';
import { REGLAS_ADMIN, type RolAdmin } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Confirmacion } from '@core/ui/molecules/Confirmacion';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import { Interruptor } from '@modules/admin/components/Interruptor';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import { formatFecha, formatTemplate } from '@modules/admin/lib/admin';
import { useSituacion } from '@modules/admin/services/useSituacion';

export interface SituacionCardProps {
  readonly persona: { readonly id: string; readonly nombre: string };
  readonly situacion: SituacionPersona;
  /** Solo `sst` ve los botones (el servidor responde 403 al rol consulta). */
  readonly rol: RolAdmin;
}

const { tarjeta: t, retirar: tr, reactivar: ta } = situacionContent;

function descripcionDe(s: SituacionPersona): string {
  if (s.situacion === 'retirado') return t.retirada;
  return s.esPrueba ? t.activaPrueba : t.activa;
}

/** Situación de la persona en su ficha (isla): retirar con motivo, reactivar y marcar como cuenta de prueba. */
function SituacionCardIsla({ persona, situacion: s, rol }: SituacionCardProps) {
  const id = useId();
  const a = useSituacion(persona.id);
  const retirada = s.situacion === 'retirado';
  const edita = rol === 'sst';

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5', retirada && 'border-danger-line')}
      data-situacion={s.situacion}
    >
      <div>
        <h2 id={`${id}-titulo`} className="text-sm font-semibold text-ink">
          {retirada ? t.titleRetirada : t.titleActiva}
        </h2>
        <p className="mt-1 text-sm text-pretty text-ink-secondary">{descripcionDe(s)}</p>
      </div>

      {retirada && <DatosRetiro s={s} />}

      {edita && (
        <div className="flex flex-col gap-2">
          {retirada ? (
            <Button icon="undo" className="self-start" onClick={() => a.abrir('reactivar')} disabled={a.enviando}>
              {t.reactivar}
            </Button>
          ) : (
            <Button variant="outline" icon="user-x" className="self-start" onClick={() => a.abrir('retirar')} disabled={a.enviando}>
              {t.retirar}
            </Button>
          )}
        </div>
      )}

      {edita && (
        <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
          <p className="text-sm font-medium text-ink">{t.pruebaTitle}</p>
          <Interruptor
            id={`${id}-prueba`}
            nombre={t.pruebaTitle}
            activo={s.esPrueba}
            onCambiar={a.cambiarPrueba}
            textos={t.prueba}
            disabled={a.enviando}
          />
          <p className="text-xs text-pretty text-ink-subtle">{t.pruebaHint}</p>
        </div>
      )}
      {a.dialogo === null && <ErrorSituacion error={a.error} />}

      <Confirmacion
        abierto={a.dialogo === 'retirar'}
        onCerrar={a.cerrar}
        titulo={formatTemplate(tr.title, { nombre: persona.nombre })}
        mensaje={tr.message}
        cancelar={tr.cancel}
        confirmar={tr.confirm}
        icono="user-x"
        peligro
        ocupado={a.enviando}
        error={a.error}
        onConfirmar={a.retirar}
      >
        <CampoMotivo motivo={a.motivo} onEscribir={a.escribir} />
      </Confirmacion>

      <Confirmacion
        abierto={a.dialogo === 'reactivar'}
        onCerrar={a.cerrar}
        titulo={formatTemplate(ta.title, { nombre: persona.nombre })}
        mensaje={ta.message}
        cancelar={ta.cancel}
        confirmar={ta.confirm}
        icono="undo"
        ocupado={a.enviando}
        error={a.error}
        onConfirmar={a.reactivar}
      />
    </section>
  );
}

/** Fecha, motivo y quién la retiró. */
function DatosRetiro({ s }: { readonly s: SituacionPersona }) {
  return (
    <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-xs text-ink-subtle">{t.fecha}</dt>
        <dd className="font-mono text-ink tabular-nums">{s.fechaRetiro ? formatFecha(s.fechaRetiro) : '—'}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-ink-subtle">{t.motivo}</dt>
        <dd className="break-words text-ink">{s.motivoRetiro ?? '—'}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-ink-subtle">{t.por}</dt>
        <dd className="break-words text-ink">{s.retiradoPor ?? '—'}</dd>
      </div>
    </dl>
  );
}

function ErrorSituacion({ error }: { readonly error: string | null }) {
  return (
    <p role="alert" className={cn('text-sm text-danger', !error && 'sr-only')}>
      {error}
    </p>
  );
}

function CampoMotivo({ motivo, onEscribir }: { readonly motivo: string; readonly onEscribir: (motivo: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-motivo`} className={fieldLabel}>
        {tr.motivoLabel}
      </label>
      <textarea
        id={`${id}-motivo`}
        rows={3}
        maxLength={REGLAS_ADMIN.maxMotivoRetiro}
        value={motivo}
        onChange={(e) => onEscribir(e.target.value)}
        aria-describedby={`${id}-hint`}
        aria-required
        className={cn(fieldControl, 'py-2')}
      />
      <p id={`${id}-hint`} className="text-xs text-ink-subtle">
        {tr.motivoHint}
      </p>
    </div>
  );
}

export const SituacionCard = conLimiteDeError(SituacionCardIsla, 'SituacionCard');
