import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Button, type ButtonAsButtonProps } from '@core/ui/atoms/Button';

export interface BotonConCargaProps extends Omit<ButtonAsButtonProps, 'onClick'> {
  /** Si devuelve una promesa, el botón queda ocupado hasta que termine (y no acepta otro clic). */
  readonly onClick?: ((evento: MouseEvent<HTMLButtonElement>) => unknown) | undefined;
}

/**
 * Botón que se deshabilita y muestra el spinner mientras corre su acción: evita el doble envío aunque se toque dos
 * veces seguidas (el candado es una ref, no espera al siguiente dibujo). En formularios, `cargando` lo controla el
 * hook que envía (`type="submit"`).
 */
export function BotonConCarga({ onClick, cargando = false, ...props }: Readonly<BotonConCargaProps>) {
  const [corriendo, setCorriendo] = useState(false);
  const candado = useRef(false);
  const montado = useRef(true);
  useEffect(
    () => () => {
      montado.current = false;
    },
    [],
  );

  const alTocar = async (evento: MouseEvent<HTMLButtonElement>) => {
    if (!onClick) return;
    if (candado.current || cargando) {
      evento.preventDefault();
      return;
    }
    const resultado = onClick(evento);
    if (!(resultado instanceof Promise)) return;
    candado.current = true;
    setCorriendo(true);
    try {
      await resultado;
    } finally {
      candado.current = false;
      if (montado.current) setCorriendo(false);
    }
  };

  return <Button {...props} cargando={cargando || corriendo} onClick={(e) => void alTocar(e)} />;
}
