import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ActividadFormato, FormatoEnviado, FormatoTrabajador } from '@volador/shared';
import {
  LIMITES_FORMATO,
  NO_RESPONDE,
  calcularCampos,
  camposConValor,
  maxFechas,
  textoValor,
  validarCampo,
  validarDatosFormato,
  type CampoFormato,
  type ErrorCampo,
  type SeccionFormato,
  type ValorCampo,
} from '@volador/shared/formatos-reglas';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { CollapseContent } from '@core/ui/motion/CollapseContent';
import { Collapsible, CollapsibleTrigger } from '@core/ui/primitives/collapsible';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, choiceChecked, choiceIdle, fieldControl, focusRing, progressFill, progressTrack } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { fechaCorta } from '@modules/sst/lib/programa';
import { enviarFormato, vistaPreviaFormato } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { borrarBorradorFormato, guardarBorradorFormato, leerBorradorFormato } from '@modules/sst/services/formatoDraft';
import { formatTemplate } from '@modules/sst/services/progress';
import { FirmaCanvas, type FirmaCanvasHandle } from '@modules/sst/components/programa/FirmaCanvas';

export interface FormatoDigitalProps {
  readonly actividad: ActividadFormato;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
  readonly loginHref: string;
  /** Tras enviarlo: el servidor ya completó la actividad; se vuelve a pedir el programa. */
  readonly onEnviado: () => void;
  /** "Continuar: …" (siguiente actividad o certificado). */
  readonly accion?: ReactNode;
}

type Valores = Readonly<Record<string, unknown>>;

/** Hoy en Colombia (`aaaa-mm-dd`): igual en el servidor (SSR) y en el celular, para los campos calculados. */
const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

/** Valor legible de una respuesta (fechas como dd/mm/aaaa). */
function mostrarValor(campo: CampoFormato, valor: ValorCampo | undefined, textos: Parameters<typeof textoValor>[2]): string {
  if (campo.tipo === 'fecha' && typeof valor === 'string' && valor !== NO_RESPONDE) return fechaCalendario(valor);
  if (campo.tipo === 'fechas' && Array.isArray(valor)) return valor.length > 0 ? valor.map(fechaCalendario).join(', ') : textos.vacio;
  return textoValor(campo, valor, textos);
}

/**
 * Formato digital (TH-FOR-011, SST-FOR-057, encuesta SST-FOR-011): un paso por sección y, si el formato lleva
 * firma, uno final para firmar. Los datos del registro llegan bloqueados (el servidor los reescribe igual); lo ya
 * respondido en otro formato llega propuesto y se puede corregir. Los calculados (edad, IMC…) se muestran al vuelo
 * y el servidor los vuelve a calcular. La validación es la misma de `shared` en el navegador y en el servidor, y al
 * enviarlo queda de solo lectura con su PDF. La descarga en blanco es secundaria y no cuenta.
 */
export function FormatoDigital({ actividad, formato, texts, loginHref, onEnviado, accion }: FormatoDigitalProps) {
  const [respuesta, setRespuesta] = useState<FormatoEnviado | null>(formato.respuesta);
  const blanco = (
    <BlankDownload href={actividad.config.archivoUrl} nombre={actividad.config.nombreArchivo} texts={texts} />
  );
  return (
    <section aria-label={formato.formato.titulo} className={cn(cardSurface, 'flex flex-col gap-6 p-4 sm:p-6 desk:p-8')}>
      {respuesta ? (
        <Enviado actividadId={actividad.id} formato={formato} respuesta={respuesta} texts={texts} accion={accion} />
      ) : (
        <Diligenciar
          actividadId={actividad.id}
          formato={formato}
          texts={texts}
          loginHref={loginHref}
          onEnviado={(enviado) => {
            setRespuesta(enviado);
            onEnviado();
          }}
        />
      )}
      {blanco}
    </section>
  );
}

// ── Diligenciar ──────────────────────────────────────────────────────────────────────────────────────────────

interface DiligenciarProps {
  readonly actividadId: string;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
  readonly loginHref: string;
  readonly onEnviado: (respuesta: FormatoEnviado) => void;
}

function Diligenciar({ actividadId, formato, texts, loginHref, onEnviado }: DiligenciarProps) {
  const { api } = useRecorrido();
  const { esquema } = formato.formato;
  const bloqueados = new Set(formato.bloqueados);
  const secciones = esquema.secciones;
  const conFirma = esquema.firma !== undefined;
  const totalPasos = secciones.length + (conFirma ? 1 : 0);
  /** Lo del registro (bloqueado) manda sobre el borrador; lo propuesto desde otro formato, no. */
  const fijos = Object.fromEntries(formato.bloqueados.flatMap((id) => (id in formato.prellenado ? [[id, formato.prellenado[id]]] : [])));

  const [valores, setValores] = useState<Valores>(formato.prellenado);
  const [paso, setPaso] = useState(0);
  const [errores, setErrores] = useState<Readonly<Record<string, ErrorCampo>>>({});
  const [firmaError, setFirmaError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [previsualizando, setPrevisualizando] = useState(false);
  const firmaRef = useRef<FirmaCanvasHandle | null>(null);
  const [firmado, setFirmado] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const navegado = useRef(false);
  const cargado = useRef(false);

  // Borrador (después de hidratar: el primer render es idéntico al del servidor). Lo bloqueado manda.
  useEffect(() => {
    const draft = leerBorradorFormato(actividadId);
    cargado.current = true;
    if (!draft) return;
    setValores({ ...formato.prellenado, ...draft.datos, ...fijos });
    setPaso(Math.min(draft.paso, totalPasos - 1));
    toast(texts.draftRestored, { id: `formato-borrador-${actividadId}` });
  }, [actividadId, formato.prellenado, totalPasos, texts.draftRestored]);

  useEffect(() => {
    if (cargado.current) guardarBorradorFormato(actividadId, { datos: valores, paso });
  }, [actividadId, valores, paso]);

  useEffect(() => {
    if (navegado.current) headingRef.current?.focus();
  }, [paso]);

  // A medias: avanzó de paso, cambió algún campo o firmó (el borrador se guarda igual, pero no se sale con un toque).
  const conCambios = paso > 0 || firmado || Object.keys(valores).some((k) => valores[k] !== formato.prellenado[k]);
  useTrabajoEnCurso(conCambios || enviando);

  const cambiar = (id: string, valor: unknown) => {
    setValores((v) => ({ ...v, [id]: valor }));
    setErrores(({ [id]: _quitado, ...resto }) => resto);
  };

  const erroresDe = (seccion: SeccionFormato) => {
    const encontrados: Record<string, ErrorCampo> = {};
    for (const campo of seccion.campos) {
      if (campo.tipo === 'texto_legal' || campo.tipo === 'calculado' || bloqueados.has(campo.id)) continue;
      const { error } = validarCampo(campo, valores[campo.id]);
      if (error) encontrados[campo.id] = error;
    }
    return encontrados;
  };

  const irA = (destino: number) => {
    navegado.current = true;
    setPaso(destino);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const siguiente = () => {
    const seccion = secciones[paso];
    const encontrados = seccion ? erroresDe(seccion) : {};
    setErrores(encontrados);
    const [primero] = Object.keys(encontrados);
    if (primero) {
      document.getElementById(`campo-${primero}`)?.focus();
      return;
    }
    irA(paso + 1);
  };

  /** Todo el formato contra el esquema (por si cambió algo en otro paso). Lleva al primer paso con errores. */
  const validarTodo = (): boolean => {
    const resultado = validarDatosFormato(esquema, valores);
    if (resultado.ok) return true;
    const indice = secciones.findIndex((s) => s.campos.some((c) => c.id in resultado.errores));
    setErrores(resultado.errores);
    if (indice >= 0) irA(indice);
    toast.error(texts.fixErrors);
    return false;
  };

  const manejarFallo = (status: number, message: string, porDefecto: string) => {
    if (status === 401) return window.location.assign(loginHref);
    // Ya enviado (otra pestaña): se recarga para mostrarlo de solo lectura.
    if (status === 409) return window.location.reload();
    toast.error(status === 0 ? texts.networkError : message || porDefecto);
  };

  const verPdf = async () => {
    if (previsualizando || !validarTodo()) return;
    setPrevisualizando(true);
    // La ventana se abre en el clic (antes de esperar la red) para que el navegador no la bloquee.
    const ventana = window.open('', '_blank');
    const result = await vistaPreviaFormato(api, actividadId, { datos: valores, firma: conFirma ? (firmaRef.current?.png() ?? null) : null });
    setPrevisualizando(false);
    if (!result.ok) {
      ventana?.close();
      return manejarFallo(result.status, result.message, texts.previewError);
    }
    const url = URL.createObjectURL(result.data);
    if (ventana) ventana.location.href = url;
    else {
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `vista-previa-${formato.formato.codigo}.pdf`;
      enlace.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const enviar = async () => {
    if (enviando || !validarTodo()) return;
    const firma = conFirma ? (firmaRef.current?.png() ?? null) : null;
    if (conFirma && !firma) {
      setFirmaError(texts.signatureRequired);
      return;
    }
    setEnviando(true);
    const result = await enviarFormato(api, actividadId, { datos: valores, firma });
    setEnviando(false);
    if (!result.ok) return manejarFallo(result.status, result.message, texts.sendError);
    borrarBorradorFormato(actividadId);
    const validados = validarDatosFormato(esquema, valores);
    toast.success(texts.sentToast, { id: `formato-enviado-${actividadId}` });
    const datos = validados.ok ? { ...validados.datos, ...calcularCampos(esquema, validados.datos, hoyBogota()) } : {};
    onEnviado({ enviadoAt: result.data.enviadoAt, hash: result.data.hash, datos });
  };

  const seccion = secciones[paso];
  const enFirma = conFirma && paso === secciones.length;
  /** Último paso: el de firma o, sin firma, la última sección (ahí se envía). */
  const ultimo = paso === totalPasos - 1;
  const calculados = calcularCampos(esquema, valores, hoyBogota());
  const id = useId();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p id={`${id}-paso`} className="font-mono text-xs text-ink-secondary tabular-nums">
          {formatTemplate(texts.stepCounter, { n: paso + 1, total: totalPasos })}
        </p>
        <Progress
          value={((paso + 1) / totalPasos) * 100}
          aria-labelledby={`${id}-paso`}
          className={cn(progressTrack, progressFill)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-ink focus:outline-none">
          {enFirma ? texts.signatureStep : seccion?.titulo}
        </h2>
        {enFirma ? (
          <p className="text-sm text-pretty text-ink-secondary">{texts.signatureIntro}</p>
        ) : (
          seccion?.descripcion && <p className="text-sm text-pretty text-ink-secondary">{seccion.descripcion}</p>
        )}
      </div>

      {seccion && !enFirma && (
        <div className="flex flex-col gap-5" data-formato-seccion={seccion.id}>
          {seccion.campos.map((campo) => (
            <Campo
              key={campo.id}
              campo={campo}
              valor={campo.tipo === 'calculado' ? calculados[campo.id] : valores[campo.id]}
              bloqueado={bloqueados.has(campo.id)}
              sugerido={!bloqueados.has(campo.id) && campo.id in formato.prellenado}
              error={errores[campo.id]}
              texts={texts}
              onChange={(valor) => cambiar(campo.id, valor)}
            />
          ))}
        </div>
      )}

      {enFirma && (
        <div className="flex flex-col gap-4">
          <FirmaCanvas
            ref={firmaRef}
            label={esquema.firma.etiqueta}
            hint={texts.signatureHint}
            clearLabel={texts.clearSignature}
            lostNotice={texts.signatureLost}
            error={firmaError ?? undefined}
            disabled={enviando}
            onChange={(conFirma) => {
              setFirmado(conFirma);
              if (conFirma) setFirmaError(null);
            }}
          />
          <p className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs text-pretty text-warning">
            <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
            {texts.sendNotice}
          </p>
        </div>
      )}

      {!conFirma && ultimo && (
        <p className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs text-pretty text-warning">
          <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
          {texts.sendNoticeUnsigned}
        </p>
      )}

      {ultimo ? (
        // Celular: "Enviar" arriba a todo el ancho y debajo "Anterior" | "Vista previa"; desde `sm`, en una fila.
        <div className="grid grid-cols-2 gap-2 border-t border-line-soft pt-4 sm:flex sm:items-center sm:justify-between sm:gap-3">
          <Button
            icon="send"
            onClick={() => void enviar()}
            disabled={enviando}
            className="order-first col-span-2 w-full sm:order-last sm:w-auto"
            data-formato-enviar
          >
            {enviando ? texts.sending : texts.send}
          </Button>
          <Button variant="outline" icon="arrow-left" onClick={() => irA(paso - 1)} disabled={paso === 0 || enviando} className="w-full sm:w-auto">
            {texts.previous}
          </Button>
          <Button variant="outline" icon="eye" onClick={() => void verPdf()} disabled={previsualizando || enviando} className="w-full sm:ml-auto sm:w-auto">
            {previsualizando ? texts.previewing : texts.preview}
          </Button>
        </div>
      ) : (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
        <Button variant="outline" icon="arrow-left" onClick={() => irA(paso - 1)} disabled={paso === 0 || enviando}>
          {texts.previous}
        </Button>
        <Button icon="arrow-right" iconPosition="end" onClick={siguiente}>
          {texts.next}
        </Button>
      </div>
      )}
    </div>
  );
}

// ── Campos ───────────────────────────────────────────────────────────────────────────────────────────────────

interface CampoProps {
  readonly campo: CampoFormato;
  readonly valor: unknown;
  readonly bloqueado: boolean;
  /** Propuesto desde otro formato que ya envió (se puede corregir). */
  readonly sugerido?: boolean;
  readonly error: ErrorCampo | undefined;
  readonly texts: CapacitacionFormatoTexts;
  readonly onChange: (valor: unknown) => void;
}

// Control del sistema de diseño; 16px también en escritorio (legibilidad en formularios largos).
const inputClass = cn(fieldControl, 'min-h-11 py-2');

const opcionClass = (checked: boolean, disabled = false) =>
  cn(
    'flex min-h-11 items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 text-sm text-ink',
    'transition-colors duration-150 motion-reduce:transition-none',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  );

/** `aaaa-mm-dd` (fecha de calendario, sin zona horaria) → `dd/mm/aaaa`. */
function fechaCalendario(valor: string): string {
  const [anio, mes, dia] = valor.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : valor;
}

function esConCual(v: unknown): v is { valor: string; cual?: string } {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && 'valor' in v && typeof v.valor === 'string';
}

function mensajeError(campo: CampoFormato, error: ErrorCampo, texts: CapacitacionFormatoTexts): string {
  return error === 'fuera_de_rango'
    ? formatTemplate(texts.errors.fuera_de_rango, { min: campo.min ?? 0, max: campo.max ?? 0 })
    : texts.errors[error];
}

function Campo({ campo, valor, bloqueado, sugerido = false, error, texts, onChange }: CampoProps) {
  const domId = `campo-${campo.id}`;
  const errorId = `${domId}-error`;
  const noResponde = campo.sensible === true && valor === NO_RESPONDE;
  const describedBy = error ? errorId : undefined;

  if (campo.tipo === 'texto_legal') return <TextoLegal campo={campo} texts={texts} />;

  const errorNode = (
    <>
      {sugerido && <p className="text-xs text-ink-subtle">{texts.suggested}</p>}
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {mensajeError(campo, error, texts)}
        </p>
      )}
    </>
  );

  // Calculado (edad, IMC, antigüedad…): solo lectura; lo vuelve a calcular el servidor al enviar.
  if (campo.tipo === 'calculado') {
    const textos = { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.calculatedPending };
    return (
      <div className="flex flex-col gap-1.5" data-campo={campo.id} data-calculado>
        <span id={`${domId}-label`} className="text-sm font-medium text-ink">
          {campo.etiqueta}
        </span>
        <output id={domId} aria-labelledby={`${domId}-label`} className={cn(inputClass, 'min-h-10 bg-surface-subtle text-zinc-700 tabular-nums')}>
          {textoValor(campo, valor as ValorCampo | undefined, textos)}
        </output>
        <p className="text-xs text-ink-subtle">{texts.calculated}</p>
      </div>
    );
  }

  // Lista de fechas (los hijos): hasta `max`, se agregan y se quitan.
  if (campo.tipo === 'fechas') {
    const fechas = Array.isArray(valor) ? valor.map((v) => (typeof v === 'string' ? v : '')) : [];
    const maximo = maxFechas(campo);
    return (
      <fieldset id={domId} tabIndex={-1} className="flex flex-col gap-2 focus:outline-none" aria-describedby={describedBy} data-campo={campo.id}>
        <legend className="mb-1.5">
          <Etiqueta campo={campo} />
        </legend>
        {fechas.map((fecha, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="date"
              value={fecha}
              aria-label={formatTemplate(texts.dateItem, { n: i + 1 })}
              aria-invalid={error ? true : undefined}
              className={cn(inputClass, 'max-w-48', error && 'border-danger')}
              onChange={(e) => onChange(fechas.map((f, j) => (j === i ? e.target.value : f)))}
            />
            <IconButton icon="x" label={formatTemplate(texts.removeDate, { n: i + 1 })} onClick={() => onChange(fechas.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Button variant="outline" icon="plus" className="w-fit" disabled={fechas.length >= maximo} onClick={() => onChange([...fechas, ''])}>
          {fechas.length >= maximo ? formatTemplate(texts.maxDates, { max: maximo }) : texts.addDate}
        </Button>
        {errorNode}
      </fieldset>
    );
  }

  if (bloqueado) {
    const mostrado = textoValor(campo, valor as ValorCampo | undefined, { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.empty });
    return (
      <div className="flex flex-col gap-1.5" data-campo={campo.id} data-bloqueado>
        <label htmlFor={domId} className="text-sm font-medium text-ink">
          {campo.etiqueta}
        </label>
        <div className="relative">
          <input id={domId} value={campo.tipo === 'fecha' && typeof valor === 'string' ? fechaCalendario(valor) : mostrado} readOnly data-locked="" className={cn(inputClass, 'pr-9')} />
          <Icon name="lock" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-locked" />
        </div>
        <p className="text-xs text-ink-subtle">{texts.locked}</p>
      </div>
    );
  }

  // Texto, número, fecha y área de texto (con "Prefiero no responder" si es sensible).
  if (campo.tipo === 'texto' || campo.tipo === 'textarea' || campo.tipo === 'numero' || campo.tipo === 'fecha') {
    const texto = typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '';
    const comun = {
      id: domId,
      value: noResponde ? '' : texto,
      disabled: noResponde,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
      className: cn(inputClass, error && 'border-danger'),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    } as const;
    return (
      <div className="flex flex-col gap-1.5" data-campo={campo.id}>
        <Etiqueta campo={campo} htmlFor={domId} />
        {campo.tipo === 'textarea' ? (
          <textarea {...comun} rows={3} maxLength={LIMITES_FORMATO.textarea} />
        ) : campo.tipo === 'numero' ? (
          campo.decimales ? (
            <input {...comun} type="text" inputMode="decimal" maxLength={8} className={cn(comun.className, 'max-w-32')} />
          ) : (
            <input {...comun} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={4} className={cn(comun.className, 'max-w-32')} />
          )
        ) : campo.tipo === 'fecha' ? (
          <input {...comun} type="date" className={cn(comun.className, 'max-w-48')} />
        ) : (
          <input {...comun} type="text" maxLength={LIMITES_FORMATO.texto} />
        )}
        {campo.sensible && (
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              checked={noResponde}
              onChange={(e) => onChange(e.target.checked ? NO_RESPONDE : '')}
              className="size-4 accent-zinc-900"
            />
            {texts.noAnswer}
          </label>
        )}
        {errorNode}
      </div>
    );
  }

  // Casillas (p. ej. la declaración de aceptación).
  if (campo.tipo === 'casillas') {
    const marcadas = Array.isArray(valor) ? valor.filter((v): v is string => typeof v === 'string') : [];
    return (
      <fieldset id={domId} tabIndex={-1} className="flex flex-col gap-2 focus:outline-none" aria-describedby={describedBy} data-campo={campo.id}>
        <legend className="mb-1.5">
          <Etiqueta campo={campo} />
        </legend>
        {(campo.opciones ?? []).map((opcion) => {
          const checked = marcadas.includes(opcion.valor);
          return (
            <label key={opcion.valor} className={opcionClass(checked)}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onChange(checked ? marcadas.filter((v) => v !== opcion.valor) : [...marcadas, opcion.valor])}
                className="mt-0.5 size-4 shrink-0 accent-zinc-900"
              />
              <span className="text-pretty">{opcion.etiqueta}</span>
            </label>
          );
        })}
        {errorNode}
      </fieldset>
    );
  }

  // Selección, Sí/No y Sí/No + ¿cuál? (condicional).
  const opciones =
    campo.tipo === 'seleccion'
      ? (campo.opciones ?? [])
      : [
          { valor: 'si', etiqueta: texts.yes },
          { valor: 'no', etiqueta: texts.no },
        ];
  const elegido = noResponde ? NO_RESPONDE : esConCual(valor) ? valor.valor : typeof valor === 'string' ? valor : '';
  const cual = esConCual(valor) ? (valor.cual ?? '') : '';
  const pideCual =
    campo.tipo === 'si_no_cual' ? elegido === 'si' : (campo.opciones ?? []).some((o) => o.valor === elegido && o.pideCual === true);
  const elegir = (nuevo: string) => {
    if (nuevo === NO_RESPONDE) return onChange(NO_RESPONDE);
    if (campo.tipo === 'si_no') return onChange(nuevo);
    onChange({ valor: nuevo, ...(cual ? { cual } : {}) });
  };
  const enFila = campo.tipo !== 'seleccion' || opciones.length <= 3;
  const lista = campo.sensible ? [...opciones, { valor: NO_RESPONDE, etiqueta: texts.noAnswer }] : opciones;

  return (
    <fieldset id={domId} tabIndex={-1} className="flex flex-col gap-2 focus:outline-none" aria-describedby={describedBy} data-campo={campo.id}>
      <legend className="mb-1.5">
        <Etiqueta campo={campo} />
      </legend>
      <div className={cn('grid gap-2', enFila ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}>
        {lista.map((opcion) => (
          <label key={opcion.valor} className={opcionClass(elegido === opcion.valor)}>
            <input
              type="radio"
              name={domId}
              value={opcion.valor}
              checked={elegido === opcion.valor}
              onChange={() => elegir(opcion.valor)}
              className="mt-0.5 size-4 shrink-0 accent-zinc-900"
            />
            <span className="text-pretty">{opcion.etiqueta}</span>
          </label>
        ))}
      </div>
      {pideCual && (
        <div className="flex flex-col gap-1.5 border-l-2 border-line pl-3" data-campo-cual={campo.id}>
          <label htmlFor={`${domId}-cual`} className="text-sm font-medium text-ink">
            {campo.etiquetaCual ?? texts.cualFallback}
          </label>
          <textarea
            id={`${domId}-cual`}
            rows={2}
            maxLength={LIMITES_FORMATO.cual}
            value={cual}
            aria-invalid={error === 'cual_obligatorio' ? true : undefined}
            className={cn(inputClass, error === 'cual_obligatorio' && 'border-danger')}
            onChange={(e) => onChange({ valor: elegido, cual: e.target.value })}
          />
        </div>
      )}
      {errorNode}
    </fieldset>
  );
}

function Etiqueta({ campo, htmlFor }: { readonly campo: CampoFormato; readonly htmlFor?: string }) {
  const contenido = (
    <>
      {campo.etiqueta}
      {campo.obligatorio && (
        <span aria-hidden="true" className="ml-0.5 text-ink-subtle">
          *
        </span>
      )}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className="text-sm font-medium text-pretty text-ink">
      {contenido}
    </label>
  ) : (
    <span className="text-sm font-medium text-pretty text-ink">{contenido}</span>
  );
}

/** Texto legal completo en un bloque plegable con su propio scroll. */
function TextoLegal({ campo, texts }: { readonly campo: CampoFormato; readonly texts: CapacitacionFormatoTexts }) {
  const [open, setOpen] = useState(false);
  const lineas = (campo.texto ?? '').split('\n').filter((l) => l.trim() !== '');
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border border-line" data-texto-legal={campo.id}>
      <CollapsibleTrigger className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left', focusRing)}>
        <span className="flex items-center gap-2 text-sm font-medium text-ink">
          <Icon name="file-text" className="size-4 shrink-0 text-ink-subtle" />
          {campo.etiqueta}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-ink-subtle">
          {open ? texts.hideLegal : texts.readLegal}
          <Icon name="chevron-down" className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
        </span>
      </CollapsibleTrigger>
      <CollapseContent open={open}>
        <div tabIndex={0} className={cn('max-h-80 overflow-y-auto border-t border-line-soft px-3 py-3 text-sm text-pretty text-zinc-700', focusRing)}>
          {lineas.map((linea, i) =>
            linea.startsWith('## ') ? (
              <h3 key={i} className="mt-3 mb-1 text-sm font-semibold text-ink first:mt-0">
                {linea.slice(3)}
              </h3>
            ) : linea.startsWith('- ') ? (
              <p key={i} className="flex gap-2 pl-2">
                <span aria-hidden="true">•</span>
                <span>{linea.slice(2)}</span>
              </p>
            ) : (
              <p key={i} className="mb-2">
                {linea}
              </p>
            ),
          )}
        </div>
      </CollapseContent>
    </Collapsible>
  );
}

// ── Enviado (solo lectura) ───────────────────────────────────────────────────────────────────────────────────

interface EnviadoProps {
  readonly actividadId: string;
  readonly formato: FormatoTrabajador;
  readonly respuesta: FormatoEnviado;
  readonly texts: CapacitacionFormatoTexts;
  readonly accion?: ReactNode;
}

function Enviado({ actividadId, formato, respuesta, texts, accion }: EnviadoProps) {
  const { api } = useRecorrido();
  const [open, setOpen] = useState(false);
  const textos = { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.empty };
  const conValor = new Set(camposConValor(formato.formato.esquema).map((c) => c.id));
  return (
    <div className="flex flex-col gap-5" data-formato-enviado>
      <div className="flex flex-col items-start gap-4">
        <span className="flex size-9 items-center justify-center rounded-lg border border-success-line bg-success-soft text-success">
          <Icon name="circle-check" className="size-5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-ink">{texts.sentTitle}</h2>
          <p className="text-sm text-pretty text-ink-secondary">{formatTemplate(texts.sentMessage, { fecha: fechaCorta(respuesta.enviadoAt) })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button href={api.formatoPdf(actividadId, true)} external variant="outline" icon="file-pdf">
            {texts.viewSent}
          </Button>
          {accion}
        </div>
        <p className="flex max-w-full flex-col gap-1 text-xs text-ink-subtle">
          {texts.hashLabel}
          <Badge variant="mono" className="max-w-full truncate">
            {respuesta.hash}
          </Badge>
        </p>
      </div>

      <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border border-line">
        <CollapsibleTrigger className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left', focusRing)}>
          <span className="text-sm font-medium text-ink">{texts.answersTitle}</span>
          <Icon name="chevron-down" className={cn('size-4 text-ink-subtle transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
        </CollapsibleTrigger>
        <CollapseContent open={open}>
          <div className="flex flex-col gap-4 border-t border-line-soft px-3 py-3">
            {formato.formato.esquema.secciones.map((seccion) => {
              const campos = seccion.campos.filter((c) => conValor.has(c.id));
              if (campos.length === 0) return null;
              return (
                <div key={seccion.id} className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{seccion.titulo}</h3>
                  <dl className="flex flex-col divide-y divide-line-soft">
                    {campos.map((campo) => (
                      <div key={campo.id} className="flex flex-col gap-0.5 py-2">
                        <dt className="text-xs text-pretty text-ink-subtle">{campo.etiqueta}</dt>
                        <dd className="text-sm text-pretty text-ink">
                          {mostrarValor(campo, respuesta.datos[campo.id], textos)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        </CollapseContent>
      </Collapsible>
    </div>
  );
}

/** "Descargar formato en blanco": enlace secundario de consulta (no completa la actividad). */
function BlankDownload({ href, nombre, texts }: { readonly href: string; readonly nombre: string | null; readonly texts: CapacitacionFormatoTexts }) {
  return (
    <div className="flex flex-col gap-1 border-t border-line-soft pt-4">
      <a
        href={href}
        download={nombre ?? true}
        className={cn('inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-ink-secondary underline-offset-4 hover:text-ink hover:underline', focusRing)}
        data-formato-blanco
      >
        <Icon name="download" className="size-4" />
        {texts.blankDownload}
      </a>
      <p className="text-xs text-ink-subtle">{texts.blankHint}</p>
    </div>
  );
}
