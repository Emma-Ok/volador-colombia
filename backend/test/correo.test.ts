import { describe, expect, it, vi } from 'vitest';
import { crearCorreoResend } from '../src/adaptadores/resend/correo.ts';

/** Interruptor del correo: cargar los secretos de Resend no basta para que la API empiece a enviar. */

const SECRETOS = { apiKey: 're_prueba', remitente: 'SST <sst@example.com>' };
const MENSAJE = { para: ['persona@example.com'], asunto: 'Certificado', texto: 'Texto', html: '<p>Texto</p>' };

function montar(config: Partial<Parameters<typeof crearCorreoResend>[0]>) {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
  return { fetcher, correo: crearCorreoResend({ interruptor: undefined, ...SECRETOS, ...config }, fetcher) };
}

describe('EMAIL_ENABLED', () => {
  it.each([undefined, '', 'false', 'TRUE', '1', ' true '])('con %j y los secretos cargados no envía nada', async (interruptor) => {
    const { correo, fetcher } = montar({ interruptor });
    expect(correo.habilitado).toBe(false);
    await expect(correo.enviar(MENSAJE)).rejects.toThrow('correo deshabilitado');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([{ apiKey: undefined }, { apiKey: '  ' }, { remitente: undefined }])('con "true" y un secreto ausente (%j) tampoco', (falta) => {
    expect(montar({ interruptor: 'true', ...falta }).correo.habilitado).toBe(false);
  });

  it('con "true" y los dos secretos, envía por Resend', async () => {
    const { correo, fetcher } = montar({ interruptor: 'true' });
    expect(correo.habilitado).toBe(true);
    await correo.enviar(MENSAJE);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('https://api.resend.com/emails', expect.objectContaining({ method: 'POST' }));
  });
});
