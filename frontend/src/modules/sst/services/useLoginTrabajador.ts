import { useState, type SubmitEvent } from 'react';
import { isRealDate } from '@core/ui/molecules/DateSelects';
import type { CapacitacionLoginTexts } from '@modules/sst/domain/types';
import { destinoTrasLogin } from '@modules/sst/lib/capacitacion';
import { login } from '@modules/sst/services/capacitacionApi';
import { mensajeDeError } from '@core/api/mensajes';
import { limpiarCacheUsuario } from '@core/pwa/cacheUsuario';
import { iniciarSesionCola } from '@modules/sst/services/cola/colaSst';

/** Fecha de expedición sin elegir o inexistente (31 de febrero): el mensaje; válida: `null`. */
function problemaDeFecha(fecha: string, texts: CapacitacionLoginTexts): string | null {
  if (fecha === '') return texts.fechaIncompleta;
  return isRealDate(fecha) ? null : texts.fechaInvalida;
}

/** Estado del ingreso del trabajador (cédula, fecha de expedición y código de empresa) y su envío. */
export function useLoginTrabajador(texts: CapacitacionLoginTexts, initialCodigo: string, destination: string) {
  const [cedula, setCedula] = useState('');
  const [fecha, setFecha] = useState('');
  const [fechaError, setFechaError] = useState<string | null>(null);
  const [codigo, setCodigo] = useState(initialCodigo);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fromQr = initialCodigo !== '' && codigo === initialCodigo;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const problemaFecha = problemaDeFecha(fecha, texts);
    setFechaError(problemaFecha);
    if (problemaFecha) return;
    setSubmitting(true);
    setError(null);
    const result = await login({ cedula, fechaExpedicion: fecha, codigoEmpresa: codigo });
    if (result.ok) {
      // Copias sin conexión de quien usó antes el celular (sesión vencida sin "Salir"): fuera.
      await limpiarCacheUsuario();
      // La cola sin conexión es de quien entra: lo pendiente de otra persona se borra sin enviarse.
      await iniciarSesionCola(result.data.trabajadorId);
      // Cada audiencia a su recorrido: un contratista que llegó con `?next=/sst` va a `/contratistas` (y al revés).
      window.location.assign(destinoTrasLogin(destination, result.data.audiencia));
      return;
    }
    setSubmitting(false);
    setError(mensajeDeError(result, { respaldo: texts.networkError }));
  };

  return {
    cedula,
    setCedula,
    fecha,
    setFecha,
    fechaError,
    setFechaError,
    codigo,
    setCodigo,
    error,
    setError,
    submitting,
    fromQr,
    onSubmit,
  };
}
