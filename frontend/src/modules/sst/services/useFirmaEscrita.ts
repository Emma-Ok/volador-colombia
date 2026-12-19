import { nombreCoincide } from '@volador/shared/formatos-reglas';
import { useState } from 'react';

/** Estado de la firma escrita: el nombre debe ser el registrado y la casilla de aceptación, marcada. */
export function useFirmaEscrita(nombreRegistrado: string, avisar: (valida: boolean) => void, hayTrazo: boolean) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const [aceptada, setAceptada] = useState(false);

  const valida = (abierta: boolean, escrito: string, acepta: boolean) => abierta && acepta && nombreCoincide(escrito, nombreRegistrado);
  const nombreOk = nombreCoincide(nombre, nombreRegistrado);

  return {
    abierto,
    nombre,
    aceptada,
    nombreOk,
    /** Hay un nombre escrito y no es el registrado. */
    noCoincide: nombre.trim() !== '' && !nombreOk,
    /** La firma escrita está lista para enviarse. */
    valida: valida(abierto, nombre, aceptada),
    alternar: () => {
      setAbierto(!abierto);
      avisar(hayTrazo || valida(!abierto, nombre, aceptada));
    },
    escribir: (valor: string) => {
      setNombre(valor);
      avisar(hayTrazo || valida(abierto, valor, aceptada));
    },
    aceptar: (valor: boolean) => {
      setAceptada(valor);
      avisar(hayTrazo || valida(abierto, nombre, valor));
    },
  };
}
