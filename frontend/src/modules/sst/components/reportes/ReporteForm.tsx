import { useEffect, useRef, type ReactNode } from 'react';
import type { FormularioReporte } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, fieldError, progressFill, progressTrack } from '@core/ui/tokens';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { CamposReporte } from '@modules/sst/components/reportes/CamposReporte';
import { FotoCampo } from '@modules/sst/components/reportes/FotoCampo';
import { formatTemplate } from '@modules/sst/services/progress';
import type { ControlReporte } from '@modules/sst/services/useReporteNuevo';

interface PasoProps {
  readonly control: ControlReporte;
  readonly texts: ReporteNuevoTexts;
}

/** El paso del reporte en pantalla: formulario, subida de la foto o confirmación con el consecutivo. */
export function ReporteForm({ control, formulario, texts }: PasoProps & { readonly formulario: FormularioReporte }) {
  const { fase } = control.estado;
  if (fase === 'enviado') return <Confirmacion control={control} texts={texts} />;
  if (fase === 'subiendo' || fase === 'foto_pendiente') return <SubidaFoto control={control} texts={texts} />;
  return <Formulario control={control} formulario={formulario} texts={texts} />;
}

function Formulario({ control, formulario, texts }: PasoProps & { readonly formulario: FormularioReporte }) {
  const { estado, formRef } = control;
  const t = texts.form;
  const enviando = estado.fase === 'enviando';
  return (
    <form
      ref={formRef}
      noValidate
      aria-busy={enviando}
      data-reporte-form
      onSubmit={(e) => {
        e.preventDefault();
        void control.enviar();
      }}
      className={cn(cardSurface, 'flex flex-col gap-5 p-4 md:p-6')}
    >
      {estado.restaurado && (
        <p role="status" className="text-label text-ink-secondary">
          {t.restaurado}
        </p>
      )}
      <CamposReporte campos={estado.campos} errores={estado.errores} formulario={formulario} texts={t} cambiar={control.cambiar} />
      <FotoCampo
        foto={estado.foto?.archivo ?? null}
        preparando={estado.preparandoFoto}
        error={estado.errorFoto}
        texts={t.foto}
        onElegir={(archivo) => void control.elegirFoto(archivo)}
        onQuitar={control.quitarFoto}
      />
      {estado.error && (
        <p role="alert" className={fieldError}>
          {estado.error}
        </p>
      )}
      <div>
        <Button type="submit" icon="send" cargando={enviando} disabled={estado.preparandoFoto} className="w-full sm:w-auto">
          {enviando ? t.enviando : t.enviar}
        </Button>
      </div>
    </form>
  );
}

/** Tarjeta de un paso posterior al formulario: lleva el foco a su título (lector de pantalla y teclado). */
function TarjetaPaso({ titulo, icono, children }: { readonly titulo: string; readonly icono: ReactNode; readonly children: ReactNode }) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
    tituloRef.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <section className={cn(cardSurface, 'flex flex-col items-start gap-4 p-4 md:p-6')} data-reporte-paso>
      {icono}
      <h2 ref={tituloRef} tabIndex={-1} className="text-heading font-semibold text-ink focus:outline-none">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** El reporte ya existe: avance de la foto o, si falló, reintentar o terminar sin ella. */
function SubidaFoto({ control, texts }: PasoProps) {
  const { estado } = control;
  const t = texts.subida;
  const consecutivo = estado.creado?.consecutivo ?? '';
  const porcentaje = Math.round(estado.progreso * 100);
  if (estado.fase === 'foto_pendiente') {
    return (
      <TarjetaPaso
        key="pendiente"
        titulo={formatTemplate(t.fallo, { consecutivo })}
        icono={<Icon name="alert" className="size-8 text-warning-graphic" />}
      >
        <p role="alert" className={fieldError}>
          {estado.error}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button icon="refresh" onClick={() => void control.reintentarFoto()}>
            {t.reintentar}
          </Button>
          <Button variant="outline" onClick={control.terminarSinFoto}>
            {t.sinFoto}
          </Button>
        </div>
      </TarjetaPaso>
    );
  }
  return (
    <TarjetaPaso key="subiendo" titulo={t.titulo} icono={<Icon name="upload" className="size-8 text-ink-secondary" />}>
      <p className="text-body text-ink-secondary">{formatTemplate(t.detalle, { consecutivo })}</p>
      <div className="flex w-full flex-col gap-1.5">
        <p className="font-mono text-label text-ink tabular-nums">{formatTemplate(t.progreso, { porcentaje })}</p>
        <Progress value={porcentaje} aria-label={t.titulo} className={cn(progressTrack, progressFill)} />
      </div>
    </TarjetaPaso>
  );
}

function Confirmacion({ control, texts }: PasoProps) {
  const { creado } = control.estado;
  const t = texts.enviado;
  return (
    <TarjetaPaso
      titulo={formatTemplate(t.titulo, { consecutivo: creado?.consecutivo ?? '' })}
      icono={<Icon name="circle-check" className="size-8 text-success-graphic" />}
    >
      <p className="text-body text-ink-secondary">
        {t.detalle}
        {creado?.tieneFoto ? ` ${t.conFoto}` : ''}
      </p>
      <Button variant="outline" icon="plus" onClick={control.otro}>
        {t.otro}
      </Button>
    </TarjetaPaso>
  );
}
