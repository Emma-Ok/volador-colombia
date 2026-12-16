import { useState, type ReactNode } from 'react';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Modal } from '@core/ui/molecules/Modal';

export interface VerEnModalProps {
  readonly boton: string;
  readonly titulo: string;
  /** Detalle ya dibujado por el servidor (slot de Astro). */
  readonly children?: ReactNode;
}

/** Botón que abre en un `Modal` un detalle largo de la ficha, en vez de expandirlo en la página. */
function VerEnModalIsla({ boton, titulo, children }: VerEnModalProps) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" icon="eye" className="mt-2" aria-haspopup="dialog" onClick={() => setAbierto(true)}>
        {boton}
      </Button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo={titulo}>
        {children}
      </Modal>
    </>
  );
}

export const VerEnModal = conLimiteDeError(VerEnModalIsla, 'VerEnModal');
