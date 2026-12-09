import { describe, expect, it } from 'vitest';
import { ProgramaTrabajadorSchema, type ProgramaTrabajador } from '@volador/shared';
import { cambioLaActividad } from '../src/modules/sst/lib/programa';
import { liberarRecarga, reservarRecarga } from '../src/core/pwa/recargaUnica';

/**
 * Bucle de recargas en `/sst/actividad/:id` (QA): la página trae el programa validado con zod en el SSR (zod lo
 * reconstruye en el orden del esquema) y la isla lo vuelve a pedir y recibe el JSON del backend tal cual (otro
 * orden de claves). Compararlos con `JSON.stringify` daba "cambió" siempre → recarga → otra vez.
 */
const ACTIVIDAD = '6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const MODULO = '7a2c3d4e-5f60-4b7c-8d9e-0f1a2b3c4d5e';

const PASO_VIDEO = { paso: 'video', completadaAt: '2026-12-08T10:00:00.000Z', estado: 'completada' } as const;
const PASO_EVALUACION = { paso: 'evaluacion', completadaAt: null, estado: 'pendiente' } as const;
const MODULO_EN_CURSO = {
  actividadId: MODULO,
  estado: 'en_progreso',
  completadaAt: null,
  bloqueada: false,
  pasos: [PASO_VIDEO, PASO_EVALUACION],
} as const satisfies ProgramaTrabajador['estados'][number];

/** Respuesta de `GET /api/sst/programa` con las claves en el orden en que las arma el backend (`dominio/programa.ts`). */
function delBackend(estado: 'pendiente' | 'completada' = 'pendiente'): ProgramaTrabajador {
  return {
    programa: { id: '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d', nombre: 'Inducción', proyecto: null, secciones: [] },
    estados: [
      {
        actividadId: ACTIVIDAD,
        estado,
        completadaAt: estado === 'completada' ? '2026-12-09T15:00:00.000Z' : null,
        bloqueada: false,
        pasos: null,
      },
      MODULO_EN_CURSO,
    ],
    progreso: {
      completadas: 0,
      total: 2,
      porcentaje: 0,
      siguienteActividadId: ACTIVIDAD,
      certificado: { disponible: false, codigo: null },
    },
  };
}

/** Lo mismo como llega a la isla desde el SSR (`loadPrograma` → `ProgramaTrabajadorSchema.safeParse`). */
const delSsr = (pt: ProgramaTrabajador): ProgramaTrabajador => ProgramaTrabajadorSchema.parse(pt);

describe('cambioLaActividad: copia de la página frente al servidor', () => {
  it('el mismo estado con otro orden de claves no es un cambio (si no, la página se recarga en bucle)', () => {
    expect(cambioLaActividad(delSsr(delBackend()), delBackend(), ACTIVIDAD)).toBe(false);
    expect(cambioLaActividad(delSsr(delBackend()), delBackend(), MODULO)).toBe(false);
  });

  it('un cambio real del estado o de un paso del módulo sí cuenta', () => {
    expect(cambioLaActividad(delSsr(delBackend('pendiente')), delBackend('completada'), ACTIVIDAD)).toBe(true);
    const conPaso = delBackend();
    conPaso.estados[1] = { ...MODULO_EN_CURSO, pasos: [PASO_VIDEO, { ...PASO_EVALUACION, estado: 'completada' }] };
    expect(cambioLaActividad(delSsr(delBackend()), conPaso, MODULO)).toBe(true);
  });

  it('sin actividad abierta no hay nada que comparar', () => {
    expect(cambioLaActividad(delBackend('pendiente'), delBackend('completada'), undefined)).toBe(false);
  });
});

function almacenEnMemoria() {
  const datos = new Map<string, string>();
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
    removeItem: (k: string) => void datos.delete(k),
  };
}

describe('reservarRecarga: la copia vieja se recarga una sola vez', () => {
  const ruta = `/sst/actividad/${ACTIVIDAD}`;

  it('la primera vez recarga; la segunda (aunque siga "distinta") ya no', () => {
    const almacen = almacenEnMemoria();
    expect(reservarRecarga(ruta, almacen)).toBe(true);
    expect(reservarRecarga(ruta, almacen)).toBe(false);
    expect(reservarRecarga(ruta, almacen)).toBe(false);
  });

  it('al quedar al día se libera y otra ruta tiene su propia marca', () => {
    const almacen = almacenEnMemoria();
    expect(reservarRecarga(ruta, almacen)).toBe(true);
    expect(reservarRecarga(`/sst/actividad/${MODULO}`, almacen)).toBe(true);
    liberarRecarga(ruta, almacen);
    expect(reservarRecarga(ruta, almacen)).toBe(true);
  });

  it('sin sessionStorage no recarga nunca', () => {
    expect(reservarRecarga(ruta, null)).toBe(false);
  });
});
