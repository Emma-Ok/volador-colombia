import { recortarFinal } from '@volador/shared/utilidades';

/** Token de sesión opaco: 32 bytes aleatorios (Web Crypto) en base64url. */
export function generarToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return recortarFinal(btoa(binary).replaceAll('+', '-').replaceAll('/', '_'), (c) => c === '=');
}

/** SHA-256 en hexadecimal (64 caracteres). Es lo único que se guarda del token. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * HMAC-SHA256 en hexadecimal (64 caracteres). Para identificar datos de poca entropía (una cédula) sin poder
 * revertirlos con un diccionario: sin la clave, el hash no sirve.
 */
export async function hmacSha256Hex(clave: string, value: string): Promise<string> {
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(firma), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function bytesSeguros(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Comparación en tiempo constante de dos hex de igual largo. */
export function igualesHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  // eslint-disable-next-line unicorn/prefer-code-point -- comparación de tiempo constante: unidad por unidad, sin ramas por sustitutos.
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferencia === 0;
}
