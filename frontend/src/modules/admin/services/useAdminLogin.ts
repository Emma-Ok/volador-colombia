import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import type { AdminContent } from '@modules/admin/domain/types';
import { solicitarCodigo, verificarCodigo } from '@modules/admin/services/adminApi';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CODIGO = /^\d{6,10}$/;

/** Estado del ingreso del admin: paso (correo → código), foco al cambiar de paso, pedir y verificar el código. */
export function useAdminLogin(next: string, texts: AdminContent['login'], networkError: string) {
  const [paso, setPaso] = useState<'email' | 'codigo'>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const codigoRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const primera = useRef(true);

  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    (paso === 'codigo' ? codigoRef : emailRef).current?.focus();
  }, [paso]);

  const mensaje = (status: number, message: string) => (status === 0 || !message ? networkError : message);

  const pedir = async (event?: SubmitEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const limpio = email.trim().toLowerCase();
    if (!EMAIL.test(limpio)) return setError(texts.invalidEmail);
    setEnviando(true);
    setError(null);
    const result = await solicitarCodigo(limpio);
    setEnviando(false);
    if (!result.ok) return setError(mensaje(result.status, result.message));
    setEmail(limpio);
    setCodigo('');
    setPaso('codigo');
  };

  const verificar = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const limpio = codigo.replace(/\s/g, '');
    if (!CODIGO.test(limpio)) return setError(texts.invalidCode);
    setEnviando(true);
    setError(null);
    const result = await verificarCodigo(email, limpio);
    if (result.ok) return window.location.assign(next);
    setEnviando(false);
    setError(mensaje(result.status, result.message));
  };

  const cambiarCorreo = () => {
    setPaso('email');
    setError(null);
  };

  return { paso, email, setEmail, codigo, setCodigo, error, setError, enviando, codigoRef, emailRef, pedir, verificar, cambiarCorreo };
}
