import { useState } from 'react';
import { mensajeDeError } from '@core/api/mensajes';
import { confirmarSalida, olvidarPersona } from '@core/navigation/cerrarSesion';
import { logout } from '@modules/sst/services/capacitacionApi';

/**
 * Cierra la sesión y lleva a `destino` (el ingreso). Si el servidor no confirma la salida (sin señal) no se va ni
 * borra nada: con la sesión viva, el ingreso devolvería a la persona a su recorrido sin explicarle por qué.
 */
export function useCambiarCuenta(destino: string, textoPendientes: string) {
  const [saliendo, setSaliendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiarCuenta = async () => {
    if (!(await confirmarSalida(textoPendientes))) return;
    setSaliendo(true);
    setError(null);
    const resultado = await logout();
    if (!resultado.ok) {
      setError(mensajeDeError(resultado));
      setSaliendo(false);
      return;
    }
    await olvidarPersona();
    window.location.assign(destino);
  };

  return { saliendo, error, cambiarCuenta };
}
