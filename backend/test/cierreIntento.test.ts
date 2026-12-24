import type { SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import type { Db } from '../src/adaptadores/supabase/cliente.ts';
import { evaluacionRepository } from '../src/adaptadores/supabase/evaluacion.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { CierreIntento } from '../src/puertos/evaluacion.ts';
import { CONFIG_PRUEBAS, CURSO, TRABAJADOR, crearRepositoriosEnMemoria, relojEn, respuestasPara, uuid } from './fakes.ts';

const INTENTO = uuid(900);
const CIERRE: CierreIntento = {
  respuestas: [
    { preguntaId: uuid(1), opcionIds: [uuid(11)], grupos: null, texto: null, correcta: true },
    { preguntaId: uuid(2), opcionIds: [uuid(21), uuid(22)], grupos: null, texto: null, correcta: false },
    { preguntaId: uuid(3), opcionIds: [], grupos: null, texto: 'abierta', correcta: null },
  ],
  puntaje: 1,
  total: 2,
  aprobado: false,
  finalizadoAt: '2026-12-05T15:00:00.000Z',
};

/** Cliente que solo admite `rpc`: tocar una tabla directamente (el cierre en dos pasos) rompe la prueba. */
function repositorioCon(respuesta: { data: boolean | null; error: { code: string; message: string } | null }) {
  const llamadas: { nombre: string; params: Record<string, unknown> }[] = [];
  const db = {
    rpc(nombre: string, params: Record<string, unknown>) {
      llamadas.push({ nombre, params });
      return Promise.resolve(respuesta);
    },
  } as unknown as Db;
  return { repo: evaluacionRepository(db, () => Promise.reject(new Error('no debe pedir el ciclo'))), llamadas };
}

describe('cerrarIntento: una sola llamada transaccional (0043)', () => {
  it('manda respuestas y resultado juntos', async () => {
    const { repo, llamadas } = repositorioCon({ data: true, error: null });
    expect(await repo.cerrarIntento(INTENTO, CIERRE)).toBe(true);
    expect(llamadas).toEqual([
      {
        nombre: 'evaluacion_cerrar_intento',
        params: {
          p_intento_id: INTENTO,
          p_respuestas: [
            { pregunta_id: uuid(1), opcion_id: uuid(11), detalle: { opcionIds: [uuid(11)] }, correcta: true },
            { pregunta_id: uuid(2), opcion_id: null, detalle: { opcionIds: [uuid(21), uuid(22)] }, correcta: false },
            { pregunta_id: uuid(3), opcion_id: null, detalle: { opcionIds: [], texto: 'abierta' }, correcta: null },
          ],
          p_puntaje: 1,
          p_total: 2,
          p_aprobado: false,
          p_finalizado_at: CIERRE.finalizadoAt,
        },
      },
    ]);
  });

  it('ya cerrado → false; un error de la base → 500, nunca "ya cerrado"', async () => {
    expect(await repositorioCon({ data: false, error: null }).repo.cerrarIntento(INTENTO, CIERRE)).toBe(false);
    const falla = repositorioCon({ data: null, error: { code: '57014', message: 'timeout' } });
    await expect(falla.repo.cerrarIntento(INTENTO, CIERRE)).rejects.toMatchObject({ status: 500 });
  });
});

it('un intento que quedó a medias (respuestas guardadas, sin cerrar) se puede volver a enviar', async () => {
  const sesion: SesionTrabajador = {
    trabajadorId: TRABAJADOR.id,
    empresaId: TRABAJADOR.empresaId,
    nombre: TRABAJADOR.nombre,
    audiencia: 'trabajador',
  };
  const memoria = crearRepositoriosEnMemoria(relojEn('2026-12-05T15:00:00.000Z').ahora);
  const { evaluacion } = createServices(memoria.repos, CONFIG_PRUEBAS);
  await memoria.completarVideo(TRABAJADOR.id, CURSO.id);
  const { intentoId, ...intento } = await evaluacion.iniciarIntento(sesion, CURSO.id);
  const envio = respuestasPara({ intentoId, ...intento }, 8);
  memoria.respuestas.push(...envio.respuestas.map((r) => ({ intentoId, ...r, grupos: null, texto: null, correcta: false })));

  expect(await evaluacion.enviarRespuestas(sesion, intentoId, envio)).toMatchObject({ aprobado: true, puntaje: 8 });
  const guardadas = memoria.respuestas.filter((r) => r.intentoId === intentoId);
  expect(guardadas).toHaveLength(envio.respuestas.length);
  expect(guardadas.filter((r) => r.correcta)).toHaveLength(8);
});
