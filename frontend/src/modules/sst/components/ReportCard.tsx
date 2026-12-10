import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { API_REPORTES } from '@volador/shared/reglas';
import { descargarQrPng } from '@core/lib/qrPng';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { useWakeLock } from '@core/ui/hooks/useWakeLock';
import { Container } from '@core/ui/layout/Container';
import { MOTION } from '@core/ui/motion/MotionList';
import { DetailSheet } from '@core/ui/molecules/DetailSheet';
import type { UnsafeReportChannel } from '@modules/sst/domain/types';
import type { DestinoReporte } from '@modules/sst/lib/reportes';
import { useCanalReportes } from '@modules/sst/services/useCanalReportes';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface ReportCardProps {
  readonly channel: UnsafeReportChannel;
  /** Subtítulo de la tarjeta (nombre de la organización). */
  readonly organization: string;
}

/** Pantallas anchas (`lg`): el QR se ve en la tarjeta y el modal es un diálogo centrado. */
const WIDE_QUERY = '(min-width: 68.75rem)';

/**
 * Tarjeta de reporte: el QR y "Reportar ahora" en una sola tarjeta, con una franja roja de 3px como único acento.
 * El QR lo genera la API con el dominio del portal y el código de la empresa; "Reportar ahora" sigue el canal que
 * configuró el responsable SST (formulario del portal o dirección externa).
 *
 * - Escritorio (`lg`): QR visible arriba, separador "o", "Reportar ahora" a todo el ancho de la tarjeta,
 *   "Mostrar QR para que otro lo escanee" (diálogo con el QR ampliado) y "Descargar QR".
 * - Móvil: "Reportar ahora" primero (no se escanea un QR desde la misma pantalla) y, debajo, el botón que abre el
 *   QR en una hoja casi a pantalla completa. La imagen de la tarjeta (`loading="lazy"` dentro de un bloque
 *   `display:none`) no se descarga en móvil; la del modal se monta solo al abrirlo. Cuando "Reportar ahora" sale
 *   de la vista, aparece una barra inferior fija con la misma acción.
 *
 * El orden del DOM es el del móvil (acciones, luego QR). En escritorio solo cambia el orden visual con `order`;
 * los enfocables (Reportar → Mostrar QR → Descargar) conservan su orden en ambos casos.
 */
function ReportCardIsla({ channel, organization }: ReportCardProps) {
  const titleId = useId();
  const [qrOpen, setQrOpen] = useState(false);
  const wide = useMediaQuery(WIDE_QUERY);
  const ctaRef = useRef<HTMLDivElement>(null);
  const showBar = useStickyBar(ctaRef);
  const destino = useCanalReportes();
  // Pantalla encendida mientras otro escanea el QR.
  useWakeLock(qrOpen);

  const download = <DescargarQr channel={channel} />;

  return (
    <>
      <section aria-labelledby={titleId} data-report-card className="relative overflow-hidden rounded-lg border border-line bg-surface">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-destructive" />

        <header className="flex items-center gap-3 px-4 pt-5 md:px-5">
          <IconBadge icon="alert" tone="danger" />
          <div className="min-w-0">
            <h2 id={titleId} className="text-sm leading-tight font-medium text-ink">
              {channel.credentialTitle}
            </h2>
            <p className="mt-0.5 text-xs leading-tight text-ink-subtle">{organization}</p>
          </div>
        </header>

        <div className="flex flex-col px-4 pt-4 pb-4 md:px-5 md:pb-5">
          {/* Acción principal: primera en móvil; en escritorio va bajo el QR y el separador. */}
          <div ref={ctaRef} data-report-cta data-full-width className="lg:order-3">
            <ReportarAhora channel={channel} destino={destino} />
          </div>

          {/* QR ampliado en un modal, para que otra persona lo escanee. */}
          <div data-full-width className="mt-2 lg:order-4">
            <Button variant="outline" size="md" icon="qr" fullWidth aria-haspopup="dialog" onClick={() => setQrOpen(true)}>
              {channel.showQrLabel}
            </Button>
          </div>

          {/* Escritorio: separador "o" entre el QR y la acción. */}
          <div aria-hidden="true" className="my-4 hidden items-center gap-3 lg:order-2 lg:flex">
            <span className="h-px flex-1 bg-zinc-200" />
            <span className="text-xs text-ink-subtle">{channel.qrSeparatorLabel}</span>
            <span className="h-px flex-1 bg-zinc-200" />
          </div>

          {/* Escritorio: el QR visible en la tarjeta. En móvil está oculto y, por ser diferido, no se descarga. */}
          <figure data-report-card-qr className="hidden flex-col items-center lg:order-1 lg:flex">
            <div className="rounded-lg border border-line bg-surface p-2">
              <QrPicture channel={channel} loading="lazy" className="block size-60" />
            </div>
            <figcaption className="mt-2 text-xs text-ink-subtle">{channel.qrHint}</figcaption>
          </figure>

          <div className="mt-1 hidden justify-center lg:order-5 lg:flex">{download}</div>
        </div>
      </section>

      <QrModal
        channel={channel}
        organization={organization}
        open={qrOpen}
        wide={wide}
        download={download}
        onClose={() => setQrOpen(false)}
      />

      {/* Móvil: barra fija con la acción cuando el botón de la tarjeta queda fuera de la vista. */}
      <StickyReportBar show={showBar}>
        <ReportarAhora channel={channel} destino={destino} />
      </StickyReportBar>
    </>
  );
}

/** "Reportar ahora": el formulario del portal o, con canal externo, su dirección en pestaña nueva. */
function ReportarAhora({ channel, destino }: { readonly channel: UnsafeReportChannel; readonly destino: DestinoReporte }) {
  return (
    <Button
      href={destino.href}
      external={destino.externo}
      variant="danger"
      size="md"
      icon={destino.externo ? 'arrow-up-right' : 'arrow-right'}
      iconPosition="end"
      fullWidth
    >
      {channel.ctaLabel}
    </Button>
  );
}

/** Descarga del QR en PNG (el backend lo entrega en SVG), para imprimirlo o enviarlo. */
function DescargarQr({ channel }: { readonly channel: UnsafeReportChannel }) {
  const [descargando, setDescargando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const descargar = async () => {
    setDescargando(true);
    setFallo(!(await descargarQrPng(API_REPORTES.qr, channel.qrDownloadFileName)));
    setDescargando(false);
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        icon="download"
        className="text-ink-secondary"
        disabled={descargando}
        onClick={() => void descargar()}
      >
        {channel.downloadQrLabel}
      </Button>
      {fallo && (
        <p role="alert" className="text-center text-xs text-danger">
          {channel.qrError}
        </p>
      )}
    </div>
  );
}

interface QrModalProps {
  readonly channel: UnsafeReportChannel;
  readonly organization: string;
  readonly open: boolean;
  readonly wide: boolean;
  readonly download: ReactNode;
  readonly onClose: () => void;
}

/** El QR ampliado para que otra persona lo escanee: diálogo en escritorio, hoja casi a pantalla completa en móvil. */
function QrModal({ channel, organization, open, wide, download, onClose }: QrModalProps) {
  return (
    <DetailSheet
      open={open}
      onClose={onClose}
      variant={wide ? 'dialog' : 'drawer'}
      title={channel.qrModalTitle}
      description={`${channel.credentialTitle} · ${organization}`}
      closeLabel={channel.close}
      contentClassName={
        wide ? 'bg-surface sm:max-w-xl' : 'data-[vaul-drawer-direction=bottom]:h-[94dvh] data-[vaul-drawer-direction=bottom]:max-h-[94dvh]'
      }
      // Un solo cierre, como en los demás modales del portal: la X de la cabecera (más Esc, gesto y fondo).
      footer={<div className="flex justify-center lg:justify-end">{download}</div>}
    >
      <div data-qr-modal className="flex min-h-full flex-col items-center justify-center gap-3 py-2">
        {/* Zona de silencio: fondo blanco puro y margen amplio, sin bordes ni sombras que invadan el código. */}
        <div className="bg-surface p-4">
          <QrPicture channel={channel} loading="eager" className="block size-[min(80vw,60vh)]" />
        </div>
        <p className="text-center text-xs text-ink-subtle">{channel.qrBrightnessHint}</p>
      </div>
    </DetailSheet>
  );
}

/** El QR vigente (SVG de la API); sin señal, el aviso en su lugar. */
function QrPicture({
  channel,
  loading,
  className,
}: {
  readonly channel: UnsafeReportChannel;
  readonly loading: 'lazy' | 'eager';
  readonly className: string;
}) {
  const [fallo, setFallo] = useState(false);
  if (fallo) {
    return (
      <p role="alert" className={cn(className, 'flex items-center justify-center text-center text-label text-ink-secondary')}>
        {channel.qrError}
      </p>
    );
  }
  return (
    <img
      src={API_REPORTES.qr}
      alt={channel.qrAlt}
      width={800}
      height={800}
      loading={loading}
      decoding="async"
      onError={() => setFallo(true)}
      className={className}
    />
  );
}

/** `true` cuando el elemento ya pasó por encima del borde superior de la ventana (se hizo scroll más allá). */
function useStickyBar(ref: RefObject<HTMLElement | null>): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setShow(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return show;
}

function StickyReportBar({ show, children }: { readonly show: boolean; readonly children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          data-report-sticky-bar
          initial={reduced ? false : { y: MOTION.travel, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { y: MOTION.travel, opacity: 0 }}
          transition={{ duration: reduced ? 0 : MOTION.duration, ease: MOTION.ease }}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
        >
          <Container>{children}</Container>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export const ReportCard = conLimiteDeError(ReportCardIsla, 'ReportCard');
