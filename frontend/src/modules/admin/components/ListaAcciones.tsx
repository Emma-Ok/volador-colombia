import { useId, useState, type SubmitEvent } from 'react';
import { toast } from 'sonner';
import type { ImportacionResultado } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { focusRing } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { EVENTO_PERSONA_CREADA, formatTemplate } from '@modules/admin/lib/admin';
import { TrabajadorForm } from '@modules/admin/components/TrabajadorForm';
import { Modal } from '@core/ui/molecules/Modal';
import { importarCsv } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface ListaAccionesProps {
  readonly texts: Pick<AdminContent, 'lista' | 'importar' | 'form' | 'tipos'>;
  readonly networkError: string;
}

/**
 * "Nuevo trabajador": el formulario de siempre en un Modal. Sin cerrar con el fondo (un toque fuera no borra lo
 * escrito); si el servidor responde error, queda adentro. Al guardar se avisa con un toast y la lista (otra isla) se refresca.
 */
function NuevoTrabajador({ texts, networkError }: ListaAccionesProps) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button size="lg" icon="plus" aria-haspopup="dialog" onClick={() => setAbierto(true)}>
        {texts.lista.nuevo}
      </Button>
      <Modal
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        titulo={texts.form.nuevoTitle}
        descripcion={texts.form.nuevoIntro}
        cerrarConFondo={false}
      >
        <TrabajadorForm
          texts={texts.form}
          tipos={texts.tipos}
          networkError={networkError}
          onCancel={() => setAbierto(false)}
          onSaved={(trabajador) => {
            setAbierto(false);
            toast.success(formatTemplate(texts.lista.creado, { nombre: trabajador.nombre }), { id: 'persona-creada' });
            window.dispatchEvent(new CustomEvent(EVENTO_PERSONA_CREADA));
          }}
        />
      </Modal>
    </>
  );
}

/** Límite del cuerpo que acepta el backend (`ImportarPayloadSchema`). */
const MAX_BYTES = 1_000_000;

/**
 * Acciones de la lista (isla, solo rol sst): "Nuevo trabajador" en un Modal con el formulario de siempre (al guardar
 * se cierra y la lista se refresca) y el modal "Importar CSV" con plantilla y reporte por fila.
 */
function ListaAccionesIsla({ texts, networkError }: ListaAccionesProps) {
  const t = texts.importar;
  const [open, setOpen] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ImportacionResultado | null>(null);

  // Plantilla con BOM (Excel en español la abre con tildes) y `;`.
  const plantillaCsv = `﻿${t.plantillaCsv}`;
  const plantillaHref = `data:text/csv;charset=utf-8,${encodeURIComponent(plantillaCsv)}`;

  const cerrar = (abierto: boolean) => {
    setOpen(abierto);
    if (abierto) return;
    // Si se importó algo, la lista y el resumen cambian: se recargan del servidor.
    if (resultado && resultado.creados + resultado.actualizados > 0) window.location.reload();
    setArchivo(null);
    setError(null);
    setResultado(null);
  };

  const enviar = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!archivo) return setError(t.sinArchivo);
    if (archivo.size > MAX_BYTES) return setError(t.archivoGrande);
    setEnviando(true);
    setError(null);
    const csv = await archivo.text();
    const result = await importarCsv(csv);
    setEnviando(false);
    if (result.ok) return setResultado(result.data);
    if (result.status === 401) return window.location.reload();
    setError(mensajeDeError(result, { respaldo: t.archivoGrande }));
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="lg" icon="upload" onClick={() => setOpen(true)}>
        {texts.lista.importar}
      </Button>
      <NuevoTrabajador texts={texts} networkError={networkError} />

      <Dialog open={open} onOpenChange={cerrar}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-lg">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{t.intro}</DialogDescription>
          </DialogHeader>

          {resultado ? (
            <ResultadoImportacion resultado={resultado} t={t} onCerrar={() => cerrar(false)} />
          ) : (
            <FormularioImportacion
              t={t}
              plantillaHref={plantillaHref}
              enviando={enviando}
              error={error}
              onArchivo={(f) => {
                setArchivo(f);
                setError(null);
              }}
              onEnviar={enviar}
              onCerrar={() => cerrar(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type TextosImportar = ListaAccionesProps['texts']['importar'];

/** Reporte de la importación: creados, actualizados y una tabla con los errores por fila. */
function ResultadoImportacion({
  resultado,
  t,
  onCerrar,
}: {
  readonly resultado: ImportacionResultado;
  readonly t: TextosImportar;
  readonly onCerrar: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="font-mono text-sm text-ink tabular-nums">
        {formatTemplate(t.resultado, {
          creados: resultado.creados,
          actualizados: resultado.actualizados,
          errores: resultado.errores.length,
        })}
      </p>
      {resultado.errores.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-danger">{t.erroresTitle}</h3>
          <div className="max-h-64 overflow-y-auto rounded-lg border border-danger-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-danger-soft text-red-800">
                <tr>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    {t.fila}
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    {t.cedula}
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    {t.mensaje}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100">
                {resultado.errores.map((e) => (
                  <tr key={e.fila}>
                    <td className="px-2 py-1.5 font-mono tabular-nums">{e.fila}</td>
                    <td className="px-2 py-1.5 font-mono">{e.cedula ?? '—'}</td>
                    <td className="px-2 py-1.5 text-zinc-700">{e.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCerrar}>
          {t.cerrar}
        </Button>
      </DialogFooter>
    </div>
  );
}

interface FormularioImportacionProps {
  readonly t: TextosImportar;
  readonly plantillaHref: string;
  readonly enviando: boolean;
  readonly error: string | null;
  readonly onArchivo: (archivo: File | null) => void;
  readonly onEnviar: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
  readonly onCerrar: () => void;
}

/** Plantilla, selector del archivo CSV y botones del modal. */
function FormularioImportacion({ t, plantillaHref, enviando, error, onArchivo, onEnviar, onCerrar }: FormularioImportacionProps) {
  const id = useId();
  return (
    <form onSubmit={(e) => void onEnviar(e)} noValidate className="flex flex-col gap-4">
      <div>
        <Button href={plantillaHref} variant="ghost" size="sm" icon="download" download={t.plantillaNombre}>
          {t.plantilla}
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-archivo`} className="text-sm font-medium text-ink">
          {t.archivoLabel}
        </label>
        <input
          id={`${id}-archivo`}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onArchivo(e.target.files?.[0] ?? null)}
          aria-describedby={`${id}-hint`}
          className={cn(
            'block w-full rounded-lg border border-line-strong bg-surface text-sm text-zinc-700',
            'file:mr-3 file:h-10 file:border-0 file:border-r file:border-line file:bg-surface-subtle file:px-3 file:text-sm file:font-medium file:text-ink',
            focusRing,
          )}
        />
        <p id={`${id}-hint`} className="text-xs text-ink-subtle">
          {t.archivoHint}
        </p>
      </div>
      <p role="alert" className={cn('text-sm text-danger', !error && 'sr-only')}>
        {error}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCerrar} disabled={enviando}>
          {t.cerrar}
        </Button>
        <Button type="submit" icon="upload" cargando={enviando}>
          {enviando ? t.importando : t.importar}
        </Button>
      </DialogFooter>
    </form>
  );
}

export const ListaAcciones = conLimiteDeError(ListaAccionesIsla, 'ListaAcciones');
