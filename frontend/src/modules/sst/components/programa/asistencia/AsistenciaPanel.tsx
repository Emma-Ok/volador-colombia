import { useEffect, useRef, type ReactNode, type SubmitEvent } from 'react';
import type { AsistenciaModulo, RegistroAsistencia } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldError } from '@core/ui/tokens';
import { EstadoCard } from '@modules/sst/components/programa/ActividadPaneles';
import { asistenciaContent as texts } from '@modules/sst/data/asistencia.data';
import { mensajeResultado, motivoPendiente } from '@modules/sst/lib/asistencia';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { useAsistencia, type ControlAsistencia, type UseAsistenciaOptions } from '@modules/sst/services/useAsistencia';
import { CampoAsistencia } from './CampoAsistencia';
import { DatosFaltantes, TusDatos } from './DatosPersona';
import { ReportesRefuerzo } from './ReportesRefuerzo';

export interface AsistenciaPanelProps extends UseAsistenciaOptions {
  /** Siguiente paso del módulo, visible al registrarla. */
  readonly accion: ReactNode;
}

/**
 * Paso "Registro de asistencia" de un módulo con formulario: los datos de la persona en solo lectura, las preguntas y
 * el resultado que calcula el servidor. Un formulario bloqueante sin aprobar se puede intentar de nuevo.
 */
export function AsistenciaPanel({ accion, ...options }: AsistenciaPanelProps) {
  const control = useAsistencia(options);
  const { carga, resultado } = control;
  useTrabajoEnCurso(control.aMedias);

  if (carga.tipo === 'cargando') {
    return (
      <p role="status" className={cn(cardSurface, 'p-4 text-label text-ink-secondary sm:p-6')}>
        {texts.cargando}
      </p>
    );
  }
  if (carga.tipo === 'error') {
    return (
      <EstadoCard icon="alert" tone="neutral" title={texts.titulo} message={carga.mensaje}>
        <Button variant="outline" icon="refresh" onClick={() => void control.cargar()}>
          {texts.reintentar}
        </Button>
      </EstadoCard>
    );
  }
  if (carga.tipo === 'respondida') {
    return (
      <EstadoCard icon="circle-check" tone="success" title={texts.yaRegistrada}>
        {accion}
      </EstadoCard>
    );
  }
  const { datos } = carga;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {resultado ? (
        <Resultado resultado={resultado} datos={datos} accion={accion} onReintentar={control.reintentar} />
      ) : (
        <Formulario control={control} datos={datos} />
      )}
      {datos.formulario.mostrarReportes && <ReportesRefuerzo />}
    </div>
  );
}

interface ResultadoProps {
  readonly resultado: RegistroAsistencia;
  readonly datos: AsistenciaModulo;
  readonly accion: ReactNode;
  readonly onReintentar: () => void;
}

/** Puntaje y si aprobó; recibe el foco para que el lector de pantalla lo anuncie. */
function Resultado({ resultado, datos, accion, onReintentar }: ResultadoProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const puntaje = mensajeResultado(resultado, datos.formulario.calificacion?.notaMinima, texts);
  const pendiente = motivoPendiente(resultado, texts);
  return (
    <div ref={ref} tabIndex={-1} className="rounded-xl focus:outline-none" data-asistencia-resultado={resultado.registrada}>
      {resultado.registrada ? (
        <EstadoCard icon="circle-check" tone="success" title={texts.registrada} message={puntaje || undefined}>
          {accion}
        </EstadoCard>
      ) : (
        <EstadoCard icon="alert" tone="neutral" title={pendiente.titulo} message={`${puntaje} ${pendiente.mensaje}`.trim()}>
          <Button icon="refresh" onClick={onReintentar}>
            {texts.intentarDeNuevo}
          </Button>
        </EstadoCard>
      )}
    </div>
  );
}

function Formulario({ control, datos }: { readonly control: ControlAsistencia; readonly datos: AsistenciaModulo }) {
  const { borrador, errores, erroresDatos, porCorregir, enviando, errorEnvio, responder, completar, enviar } = control;
  const { formulario } = datos;
  const formRef = useRef<HTMLFormElement>(null);

  const alEnviar = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await enviar()) return;
    // Los errores ya están pintados en el siguiente cuadro: el foco va al primero.
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void alEnviar(e)}
      className={cn(cardSurface, 'flex min-w-0 flex-col gap-5 p-4 sm:p-6')}
      data-asistencia-formulario
    >
      <header className="flex flex-col gap-1.5">
        <h2 className="text-heading font-semibold text-balance text-ink">{formulario.titulo}</h2>
        {formulario.subtitulo && <p className="text-label font-medium text-ink-secondary">{formulario.subtitulo}</p>}
        {formulario.descripcion && (
          <p className="text-label text-pretty whitespace-pre-line text-ink-secondary">{formulario.descripcion}</p>
        )}
      </header>
      <TusDatos datos={datos} />
      <DatosFaltantes datos={datos} borrador={borrador.preregistro} errores={erroresDatos} onCambiar={completar} />
      {formulario.campos.map(
        (campo) =>
          campo.tipo !== 'precargado' && (
            <CampoAsistencia
              key={campo.id}
              campo={campo}
              valor={borrador.respuestas[campo.id]}
              error={errores[campo.id]}
              onChange={(valor) => responder(campo.id, valor)}
            />
          ),
      )}
      <div className="flex flex-col items-start gap-3">
        {(errorEnvio ?? porCorregir) && (
          <p role="alert" className={fieldError}>
            {errorEnvio ?? texts.revisa}
          </p>
        )}
        <Button type="submit" icon="check" disabled={enviando}>
          {enviando ? texts.enviando : texts.enviar}
        </Button>
      </div>
    </form>
  );
}
