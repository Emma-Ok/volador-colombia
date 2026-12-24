import type { ReactNode } from 'react';
import { Button } from '@core/ui/atoms/Button';
import type { IconName } from '@core/ui/icons/Icon';
import { Modal } from '@core/ui/molecules/Modal';

export interface ConfirmacionProps {
  readonly abierto: boolean;
  readonly onCerrar: () => void;
  readonly titulo: string;
  readonly mensaje: string;
  /** Texto del botón que cierra sin hacer nada. */
  readonly cancelar: string;
  /** Texto del botón que hace la acción. */
  readonly confirmar: string;
  readonly onConfirmar: () => void;
  readonly icono?: IconName;
  /** Acción destructiva: botón rojo. */
  readonly peligro?: boolean;
  /** Acción en curso: spinner en el botón, y nada cierra el diálogo hasta que termine. */
  readonly ocupado?: boolean;
  /** Falta algo para poder confirmar (un campo, un dato que aún carga). */
  readonly deshabilitado?: boolean;
  readonly error?: string | null;
  /** Lo que se pide o se muestra antes de confirmar (un motivo, un resumen). */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** Pregunta antes de una acción: título, mensaje, cancelar y confirmar, sobre `Modal`. */
export function Confirmacion({
  abierto,
  onCerrar,
  titulo,
  mensaje,
  cancelar,
  confirmar,
  onConfirmar,
  icono,
  peligro = false,
  ocupado = false,
  deshabilitado = false,
  error,
  children,
  className = 'sm:max-w-md',
}: ConfirmacionProps) {
  const cuerpo = (children || error) && (
    <div className="flex flex-col gap-4">
      {children}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
  return (
    <Modal
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={titulo}
      descripcion={mensaje}
      ocupado={ocupado}
      className={className}
      pie={
        <>
          <Button variant="outline" onClick={onCerrar} disabled={ocupado}>
            {cancelar}
          </Button>
          <Button
            variant={peligro ? 'danger' : 'primary'}
            {...(icono ? { icon: icono } : {})}
            onClick={onConfirmar}
            cargando={ocupado}
            disabled={deshabilitado}
          >
            {confirmar}
          </Button>
        </>
      }
    >
      {cuerpo}
    </Modal>
  );
}
