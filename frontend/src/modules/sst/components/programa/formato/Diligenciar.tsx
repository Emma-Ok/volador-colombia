import { useId } from 'react';
import type { FormatoEnviado, FormatoTrabajador } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import { progressFill, progressTrack } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';
import { useDiligenciarFormato, type DiligenciarFormato } from '@modules/sst/services/useDiligenciarFormato';
import { FirmaCampo } from '@modules/sst/components/programa/FirmaCampo';
import { Campo } from './Campo';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';

export interface DiligenciarProps {
  readonly actividadId: string;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
  readonly loginHref: string;
  readonly onEnviado: (respuesta: FormatoEnviado) => void;
}

interface ParteProps {
  readonly f: DiligenciarFormato;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
}

/** Un paso por sección y, si el formato lleva firma, uno final para firmar; en el último se envía. */
export function Diligenciar(props: DiligenciarProps) {
  const { formato, texts } = props;
  const f = useDiligenciarFormato(props);
  const { paso } = f.estado;
  const id = useId();
  const seccion = f.secciones[paso];
  const enFirma = f.conFirma && paso === f.secciones.length;
  /** Último paso: el de firma o, sin firma, la última sección (ahí se envía). */
  const ultimo = paso === f.totalPasos - 1;
  const parte = { f, formato, texts };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p id={`${id}-paso`} className="font-mono text-xs text-ink-secondary tabular-nums">
          {formatTemplate(texts.stepCounter, { n: paso + 1, total: f.totalPasos })}
        </p>
        <Progress value={((paso + 1) / f.totalPasos) * 100} aria-labelledby={`${id}-paso`} className={cn(progressTrack, progressFill)} />
      </div>

      {f.enCola && <Aviso texto={sinConexionContent.enCola} />}
      <EncabezadoPaso {...parte} enFirma={enFirma} />

      {seccion && !enFirma && <CamposSeccion {...parte} />}
      {enFirma && <PasoFirma {...parte} />}
      {!f.conFirma && ultimo && <Aviso texto={texts.sendNoticeUnsigned} />}
      {ultimo ? <AccionesUltimoPaso {...parte} /> : <AccionesPaso {...parte} />}
    </div>
  );
}

/** Título del paso (sección o firma) y su descripción. */
function EncabezadoPaso({ f, texts, enFirma }: ParteProps & { readonly enFirma: boolean }) {
  const seccion = f.secciones[f.estado.paso];
  const descripcion = enFirma ? texts.signatureIntro : seccion?.descripcion;
  return (
    <div className="flex flex-col gap-1.5">
      <h2 ref={f.headingRef} tabIndex={-1} className="text-lg font-semibold text-ink focus:outline-none">
        {enFirma ? texts.signatureStep : seccion?.titulo}
      </h2>
      {descripcion && <p className="text-sm text-pretty text-ink-secondary">{descripcion}</p>}
    </div>
  );
}

function Aviso({ texto }: { readonly texto: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs text-pretty text-warning">
      <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
      {texto}
    </p>
  );
}

function CamposSeccion({ f, formato, texts }: ParteProps) {
  const seccion = f.secciones[f.estado.paso];
  if (!seccion) return null;
  const { valores, errores } = f.estado;
  return (
    <div className="flex flex-col gap-5" data-formato-seccion={seccion.id}>
      {seccion.campos.map((campo) => (
        <Campo
          key={campo.id}
          campo={campo}
          valor={campo.tipo === 'calculado' ? f.calculados[campo.id] : valores[campo.id]}
          bloqueado={f.bloqueados.has(campo.id)}
          sugerido={!f.bloqueados.has(campo.id) && campo.id in formato.prellenado}
          error={errores[campo.id]}
          texts={texts}
          onChange={(valor) => f.cambiar(campo.id, valor)}
        />
      ))}
    </div>
  );
}

function PasoFirma({ f, formato, texts }: ParteProps) {
  const { firma } = formato.formato.esquema;
  if (!firma) return null;
  return (
    <div className="flex flex-col gap-4">
      <FirmaCampo
        ref={f.firmaRef}
        nombreRegistrado={formato.firmante.nombre}
        texts={texts.typedSignature}
        label={firma.etiqueta}
        hint={texts.signatureHint}
        clearLabel={texts.clearSignature}
        lostNotice={texts.signatureLost}
        error={f.estado.firmaError ?? undefined}
        disabled={f.estado.enviando}
        onChange={f.firmar}
      />
      <Aviso texto={texts.sendNotice} />
    </div>
  );
}

/** Celular: "Enviar" arriba a todo el ancho y debajo "Anterior" | "Vista previa"; desde `sm`, en una fila. */
function AccionesUltimoPaso({ f, texts }: ParteProps) {
  const { paso, enviando, previsualizando } = f.estado;
  return (
    <div className="grid grid-cols-2 gap-2 border-t border-line-soft pt-4 sm:flex sm:items-center sm:justify-between sm:gap-3">
      <Button
        icon="send"
        onClick={() => void f.enviar()}
        cargando={enviando}
        disabled={f.enCola}
        className="order-first col-span-2 w-full sm:order-last sm:w-auto"
        data-formato-enviar
      >
        {enviando ? texts.sending : texts.send}
      </Button>
      <Button
        variant="outline"
        icon="arrow-left"
        onClick={() => f.irA(paso - 1)}
        disabled={paso === 0 || enviando}
        className="w-full sm:w-auto"
      >
        {texts.previous}
      </Button>
      <Button
        variant="outline"
        icon="eye"
        onClick={() => void f.verPdf()}
        cargando={previsualizando}
        disabled={enviando}
        className="w-full sm:ml-auto sm:w-auto"
      >
        {previsualizando ? texts.previewing : texts.preview}
      </Button>
    </div>
  );
}

function AccionesPaso({ f, texts }: ParteProps) {
  const { paso, enviando } = f.estado;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
      <Button variant="outline" icon="arrow-left" onClick={() => f.irA(paso - 1)} disabled={paso === 0 || enviando}>
        {texts.previous}
      </Button>
      <Button icon="arrow-right" iconPosition="end" onClick={f.siguiente}>
        {texts.next}
      </Button>
    </div>
  );
}
