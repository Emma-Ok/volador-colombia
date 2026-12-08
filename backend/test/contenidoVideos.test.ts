import type { SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import { crearStreamCloudflare, estadoDeStream } from '../src/adaptadores/stream/cloudflareStream.ts';
import type { DetalleStream, StreamCliente } from '../src/puertos/stream.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { ADMIN, CODIGO, CONFIG_PRUEBAS, CURSO, EMPRESA, TRABAJADOR, crearRepositoriosEnMemoria, relojEn, esErr, valor } from './fakes.ts';

const admin = (rol: 'sst' | 'consulta'): AdminSesionActiva => ({
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol,
});
const SST = admin('sst');
const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const UID = 'a'.repeat(32);

/** Doble de Stream: los detalles por uid se pueden cambiar entre llamadas. */
function streamFalso() {
  const detalles = new Map<string, DetalleStream>();
  let subidas = 0;
  const cliente: StreamCliente = {
    async crearSubida() {
      subidas += 1;
      const uid = String(subidas).padStart(32, 'b');
      detalles.set(uid, { estado: 'subiendo', duracionSeg: null, miniaturaUrl: null });
      return { uploadUrl: `https://upload.videodelivery.net/${uid}`, uid };
    },
    async detalle(uid) {
      return detalles.get(uid) ?? null;
    },
  };
  return { cliente, detalles };
}

function montar(stream: StreamCliente | null) {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora, stream });
  return { memoria, services, contenido: services.contenido };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return `${error.status} ${error.codigo}`;
}

describe('cliente de Cloudflare Stream', () => {
  it('sin secretos no hay cliente ("Stream pendiente de configurar")', () => {
    expect(crearStreamCloudflare(undefined, 'x')).toBeNull();
    expect(crearStreamCloudflare('cuenta', '  ')).toBeNull();
  });

  it('pide la URL de subida con el token y lee uid y estado', async () => {
    const llamadas: { url: string; init: RequestInit | undefined }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      llamadas.push({ url, init });
      if (url.endsWith('/direct_upload')) {
        return Response.json({ success: true, result: { uploadURL: `https://upload.videodelivery.net/${UID}`, uid: UID } });
      }
      return Response.json({
        success: true,
        result: {
          readyToStream: true,
          duration: 51.4,
          thumbnail: `https://customer-x.cloudflarestream.com/${UID}/thumbnails/thumbnail.jpg`,
          status: { state: 'ready' },
        },
      });
    };
    const cliente = crearStreamCloudflare('cuenta-1', 'token-secreto', fetcher);
    expect(await cliente?.crearSubida({ maxDuracionSeg: 3600, nombre: 'Inducción' })).toEqual({
      uploadUrl: `https://upload.videodelivery.net/${UID}`,
      uid: UID,
    });
    expect(llamadas[0]?.url).toBe('https://api.cloudflare.com/client/v4/accounts/cuenta-1/stream/direct_upload');
    expect(JSON.parse(String(llamadas[0]?.init?.body))).toEqual({ maxDurationSeconds: 3600, meta: { name: 'Inducción' } });
    expect(new Headers(llamadas[0]?.init?.headers).get('authorization')).toBe('Bearer token-secreto');
    expect(await cliente?.detalle(UID)).toEqual({
      estado: 'listo',
      duracionSeg: 52,
      miniaturaUrl: `https://customer-x.cloudflarestream.com/${UID}/thumbnails/thumbnail.jpg`,
    });
  });

  it('estados de Stream', () => {
    expect(['pendingupload', 'queued', 'inprogress', 'ready', 'error'].map((s) => estadoDeStream(s, false))).toEqual([
      'subiendo',
      'procesando',
      'procesando',
      'listo',
      'error',
    ]);
  });
});

describe('gestor de videos', () => {
  it('sin Stream: no hay subida directa; el Video ID a mano exige la duración y queda listo', async () => {
    const { contenido } = montar(null);
    const lista = await contenido.listarVideos(SST);
    expect(lista.streamConfigurado).toBe(false);
    expect(await codigoDeError(contenido.crearSubida(SST, 'Inducción'))).toBe('409 stream_no_configurado');
    expect(
      await codigoDeError(contenido.registrarManual(SST, { titulo: 'Inducción', streamUid: UID, duracionSeg: null, porcentajeMinimo: 90 })),
    ).toBe('400 duracion_requerida');
    const con = await valor(
      contenido.registrarManual(SST, { titulo: 'Inducción', streamUid: UID, duracionSeg: 120, porcentajeMinimo: 90 }),
    );
    expect(con.videos[0]).toMatchObject({ estado: 'listo', duracionSeg: 120, porcentajeMinimo: 90, origen: 'manual' });
    expect(
      await codigoDeError(contenido.registrarManual(SST, { titulo: 'Otra', streamUid: UID, duracionSeg: 10, porcentajeMinimo: 95 })),
    ).toBe('409 video_duplicado');
  });

  it('subida directa: el backend entrega la URL de Stream; la lista pasa de procesando a listo', async () => {
    const stream = streamFalso();
    const { contenido, memoria } = montar(stream.cliente);
    const subida = await valor(contenido.crearSubida(SST, 'Inducción'));
    expect(subida.uploadUrl).toMatch(/^https:\/\/upload\.videodelivery\.net\//);
    expect(subida.video).toMatchObject({ estado: 'subiendo', origen: 'subida' });
    // La URL de un solo uso no queda en la auditoría.
    expect(JSON.stringify(memoria.auditoria)).not.toContain('upload.videodelivery.net');

    stream.detalles.set(subida.video.streamUid, { estado: 'procesando', duracionSeg: null, miniaturaUrl: null });
    expect((await contenido.listarVideos(SST)).videos[0]?.estado).toBe('procesando');
    stream.detalles.set(subida.video.streamUid, { estado: 'listo', duracionSeg: 75, miniaturaUrl: 'https://x.test/t.jpg' });
    expect((await contenido.listarVideos(SST)).videos[0]).toMatchObject({
      estado: 'listo',
      duracionSeg: 75,
      miniaturaUrl: 'https://x.test/t.jpg',
    });
  });

  it('asignar el video al módulo: solo si está listo; el trabajador recibe el streamId, la duración y el % mínimo', async () => {
    const stream = streamFalso();
    const { contenido, services } = montar(stream.cliente);
    const subida = await valor(contenido.crearSubida(SST, 'Inducción'));
    expect(await codigoDeError(contenido.asignarVideo(SST, CURSO.id, subida.video.id))).toBe('409 video_no_listo');

    stream.detalles.set(subida.video.streamUid, { estado: 'listo', duracionSeg: 75, miniaturaUrl: null });
    await contenido.refrescarVideo(SST, subida.video.id);
    await contenido.editarVideo(SST, subida.video.id, { porcentajeMinimo: 80 });
    const asignado = await contenido.asignarVideo(SST, CURSO.id, subida.video.id);
    expect(asignado.modulos.find((m) => m.cursoId === CURSO.id)?.videoId).toBe(subida.video.id);
    expect(asignado.videos[0]?.cursos).toEqual([CURSO.id]);

    const detalle = await services.cursos.obtenerDetalle(SESION, CURSO.id);
    expect(detalle).toMatchObject({ streamId: subida.video.streamUid, duracionSeg: 75, porcentajeMinimo: 80 });

    // El módulo está en el programa publicado: no se puede dejar sin video (caería al de respaldo).
    expect(await codigoDeError(contenido.asignarVideo(SST, CURSO.id, null))).toBe('409 video_en_programa_publicado');
    expect(await services.cursos.obtenerDetalle(SESION, CURSO.id)).toMatchObject({ streamId: subida.video.streamUid, duracionSeg: 75 });
  });

  it('fuera de un programa publicado, quitar el video vuelve al de respaldo y el panel lo advierte', async () => {
    const stream = streamFalso();
    const { contenido, services, memoria } = montar(stream.cliente);
    const subida = await valor(contenido.crearSubida(SST, 'Inducción'));
    stream.detalles.set(subida.video.streamUid, { estado: 'listo', duracionSeg: 75, miniaturaUrl: null });
    await contenido.refrescarVideo(SST, subida.video.id);
    const asignado = await contenido.asignarVideo(SST, CURSO.id, subida.video.id);
    expect(asignado.modulos.find((m) => m.cursoId === CURSO.id)?.respaldo).toBe(false);
    // Sin programa publicado que use el curso (p. ej. todos archivados), sí se puede quitar.
    for (const [i, p] of memoria.programas.entries()) memoria.programas[i] = { ...p, estado: 'archivado' };
    const sin = await contenido.asignarVideo(SST, CURSO.id, null);
    expect(sin.modulos.find((m) => m.cursoId === CURSO.id)).toMatchObject({ videoId: null, respaldo: true });
    expect(await services.cursos.obtenerDetalle(SESION, CURSO.id)).toMatchObject({ streamId: null, duracionSeg: 100 });
  });

  it('refrescar no degrada un video listo: si Stream lo reprocesa, el módulo no cae al de respaldo', async () => {
    const stream = streamFalso();
    const { contenido, services } = montar(stream.cliente);
    const subida = await valor(contenido.crearSubida(SST, 'Inducción'));
    stream.detalles.set(subida.video.streamUid, { estado: 'listo', duracionSeg: 75, miniaturaUrl: null });
    await contenido.refrescarVideo(SST, subida.video.id);
    await contenido.asignarVideo(SST, CURSO.id, subida.video.id);

    stream.detalles.set(subida.video.streamUid, { estado: 'procesando', duracionSeg: null, miniaturaUrl: 'https://x.test/nueva.jpg' });
    const lista = await contenido.refrescarVideo(SST, subida.video.id);
    expect(lista.videos[0]).toMatchObject({ estado: 'listo', duracionSeg: 75, miniaturaUrl: 'https://x.test/nueva.jpg' });
    expect(lista.modulos.find((m) => m.cursoId === CURSO.id)?.respaldo).toBe(false);
    expect(await services.cursos.obtenerDetalle(SESION, CURSO.id)).toMatchObject({ streamId: subida.video.streamUid, duracionSeg: 75 });
  });

  it('refrescar el estado queda en audit_log con el antes y el después (solo si cambia)', async () => {
    const stream = streamFalso();
    const { contenido, memoria } = montar(stream.cliente);
    const subida = await valor(contenido.crearSubida(SST, 'Inducción'));
    const refrescos = () => memoria.auditoria.filter((a) => a.accion === 'contenido_video_refrescar');
    await contenido.refrescarVideo(SST, subida.video.id);
    expect(refrescos()).toHaveLength(0);
    stream.detalles.set(subida.video.streamUid, { estado: 'listo', duracionSeg: 75, miniaturaUrl: null });
    await contenido.refrescarVideo(SST, subida.video.id);
    expect(refrescos()).toHaveLength(1);
    expect(String(refrescos()[0]?.detalle['antes'])).toContain('"estado":"subiendo"');
    expect(String(refrescos()[0]?.detalle['despues'])).toContain('"duracionSeg":75');
  });

  it('el rol consulta ve la lista pero no sube, registra ni asigna', async () => {
    const { contenido } = montar(streamFalso().cliente);
    expect((await contenido.listarVideos(admin('consulta'))).editable).toBe(false);
    expect(await codigoDeError(contenido.crearSubida(admin('consulta'), 'x'))).toBe('403 solo_lectura');
    expect(await codigoDeError(contenido.asignarVideo(admin('consulta'), CURSO.id, null))).toBe('403 solo_lectura');
  });
});
