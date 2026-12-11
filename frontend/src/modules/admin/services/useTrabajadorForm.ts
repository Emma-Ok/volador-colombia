import { useState, type SubmitEvent } from 'react';
import type { TrabajadorBasico } from '@volador/shared';
import type { TipoTrabajador } from '@volador/shared/reglas';
import { isRealDate } from '@core/ui/molecules/DateSelects';
import type { AdminContent } from '@modules/admin/domain/types';
import { normalizarCedula, trabajadorHref } from '@modules/admin/lib/admin';
import { crearTrabajador, editarTrabajador } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';

export type CampoTrabajador = 'cedula' | 'nombre' | 'tipo' | 'fecha';

const CEDULA = /^\d{5,15}$/;

/** `aaaa-mm-dd` de hoy (hora local): la fecha de expedición no puede ser futura. */
function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Campos inválidos (cédula ya normalizada) y, si la fecha falla, su mensaje (incompleta o inválida/futura). */
export function validarTrabajador(
  datos: { readonly cedula: string; readonly nombre: string; readonly tipo: TipoTrabajador | ''; readonly fecha: string },
  texts: AdminContent['form'],
): { malos: Set<CampoTrabajador>; mensajeFecha: string | null } {
  const malos = new Set<CampoTrabajador>();
  if (!CEDULA.test(datos.cedula)) malos.add('cedula');
  if (datos.nombre.trim() === '') malos.add('nombre');
  if (datos.tipo === '') malos.add('tipo');
  const mensajeFecha = problemaFecha(datos.fecha, texts);
  if (mensajeFecha) malos.add('fecha');
  return { malos, mensajeFecha };
}

function problemaFecha(fecha: string, texts: AdminContent['form']): string | null {
  if (fecha === '') return texts.fechaIncompleta;
  return !isRealDate(fecha) || fecha > hoyIso() ? texts.fechaInvalida : null;
}

/** Estado del formulario de trabajador y su envío (crear o editar). */
export function useTrabajadorForm(
  inicial: TrabajadorBasico | undefined,
  texts: AdminContent['form'],
  networkError: string,
  onSaved: ((trabajador: TrabajadorBasico) => void) | undefined,
) {
  const [cedula, setCedula] = useState(inicial?.cedula ?? '');
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [cargo, setCargo] = useState(inicial?.cargo ?? '');
  const [tipo, setTipo] = useState<TipoTrabajador | ''>(inicial?.tipo ?? '');
  // Obligatoria: sin ella el trabajador no puede ingresar (segundo factor del login).
  const [fecha, setFecha] = useState(inicial?.fechaExpedicion ?? '');
  const [fechaMensaje, setFechaMensaje] = useState(texts.fechaIncompleta);
  const [invalidos, setInvalidos] = useState<ReadonlySet<CampoTrabajador>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardado = (trabajador: TrabajadorBasico) => {
    if (!onSaved) return window.location.assign(trabajadorHref(trabajador.id));
    setGuardando(false);
    onSaved(trabajador);
  };

  const quitarInvalido = (campo: CampoTrabajador) => {
    if (invalidos.has(campo)) setInvalidos(new Set([...invalidos].filter((c) => c !== campo)));
  };

  const enviar = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cedulaLimpia = normalizarCedula(cedula);
    const { malos, mensajeFecha } = validarTrabajador({ cedula: cedulaLimpia, nombre, tipo, fecha }, texts);
    if (mensajeFecha) setFechaMensaje(mensajeFecha);
    setInvalidos(malos);
    if (malos.size > 0 || tipo === '') return;

    setGuardando(true);
    setError(null);
    const datos = { cedula: cedulaLimpia, nombre: nombre.trim(), cargo: cargo.trim(), tipo, fechaExpedicion: fecha };
    const result = inicial ? await editarTrabajador(inicial.id, datos) : await crearTrabajador(datos);
    if (result.ok) return guardado(result.data);
    setGuardando(false);
    if (result.status === 401) return window.location.reload();
    setError(mensajeDeError(result, { respaldo: networkError }));
  };

  return {
    cedula,
    setCedula,
    nombre,
    setNombre,
    cargo,
    setCargo,
    tipo,
    setTipo,
    fecha,
    setFecha,
    fechaMensaje,
    invalidos,
    quitarInvalido,
    error,
    guardando,
    enviar,
  };
}
