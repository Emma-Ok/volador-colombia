import type { IntentoActivo } from '@volador/shared';
import type {
  Certificado,
  Curso,
  EmpresaCertificado,
  Intento,
  PreguntaConOpciones,
  RegistroProgreso,
  Repositories,
  TrabajadorCertificado,
} from '../src/repositories/types.ts';

export const EMPRESA: EmpresaCertificado = {
  id: '11111111-1111-4111-8111-111111111111',
  nombre: 'Volador Colombia SAS',
  nit: '900.123.456-7',
  responsableSst: 'Carolina Muñoz Peña',
  representanteLegal: 'Jorge Iván Rodríguez',
  logoUrl: null,
  firmaSstUrl: null,
  firmaRepresentanteUrl: null,
};
export const OTRA_EMPRESA_ID = '99999999-9999-4999-8999-999999999999';
export const CODIGO = 'VOLADOR';
export const CEDULA = '123456789';
export const CEDULA_OTRO = '1020300777';
export const TRABAJADOR: TrabajadorCertificado = {
  id: '22222222-2222-4222-8222-222222222222',
  empresaId: EMPRESA.id,
  nombre: 'Andrés Felipe Castañeda',
  cedula: CEDULA,
  cargo: 'Auxiliar de Gestión SST',
  tipo: 'Trabajador',
};
export const OTRO_TRABAJADOR: TrabajadorCertificado = {
  id: '44444444-4444-4444-8444-444444444444',
  empresaId: EMPRESA.id,
  nombre: 'Laura Peña Ruiz',
  cedula: CEDULA_OTRO,
  cargo: 'Auxiliar de obra',
  tipo: 'Contratista',
};
const TRABAJADORES = [TRABAJADOR, OTRO_TRABAJADOR];

export const CURSO: Curso = {
  id: '33333333-3333-4333-8333-333333333333',
  empresaId: EMPRESA.id,
  titulo: 'Tu trabajo tiene riesgos.',
  subtitulo: 'Tu voz puede evitar el próximo accidente.',
  videoUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
  duracionSeg: 100,
  porcentajeMinimo: 95,
  preguntasPorIntento: 10,
  notaMinima: 8,
  maxIntentos: 3,
  requierePeligros: false,
};

/** UUID v4 válido y legible para pruebas: `uuid(5, 2)` → 00000005-0000-4000-8000-000000000002. */
export function uuid(pregunta: number, opcion = 0): string {
  return `${String(pregunta).padStart(8, '0')}-0000-4000-8000-${String(opcion).padStart(12, '0')}`;
}

/** 12 preguntas de 4 opciones (más que las 10 por intento); la correcta de cada una es `uuid(n, 1)`. */
export const PREGUNTAS: readonly PreguntaConOpciones[] = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
  id: uuid(n),
  enunciado: `Pregunta ${n}`,
  opciones: [1, 2, 3, 4].map((o) => ({ id: uuid(n, o), texto: `Opción ${n}.${o}`, esCorrecta: o === 1 })),
}));

const CORRECTA = new Map(PREGUNTAS.map((p) => [p.id, p.opciones.find((o) => o.esCorrecta)?.id ?? '']));
const INCORRECTA = new Map(PREGUNTAS.map((p) => [p.id, p.opciones.find((o) => !o.esCorrecta)?.id ?? '']));

/** Respuestas para el intento con `aciertos` correctas (las primeras) y el resto incorrectas. */
export function respuestasPara(intento: IntentoActivo, aciertos: number) {
  return {
    intentoId: intento.intentoId,
    respuestas: intento.preguntas.map((p, i) => ({
      preguntaId: p.id,
      opcionId: (i < aciertos ? CORRECTA : INCORRECTA).get(p.id) ?? '',
    })),
  };
}

/** Reloj controlable para las pruebas. */
export function relojEn(iso: string) {
  let actual = new Date(iso);
  return {
    ahora: () => new Date(actual),
    avanzar(segundos: number) {
      actual = new Date(actual.getTime() + segundos * 1000);
    },
  };
}

/** Repositorios en memoria con el mismo contrato que los de Supabase. */
export function crearRepositoriosEnMemoria(
  ahora: () => Date,
  cursos: readonly Curso[] = [CURSO],
  preguntas: readonly PreguntaConOpciones[] = PREGUNTAS,
) {
  const sesiones = new Map<string, { trabajadorId: string; expiresAt: string }>();
  const progresos = new Map<string, RegistroProgreso>();
  const intentos: Intento[] = [];
  const respuestas: { intentoId: string; preguntaId: string; opcionId: string }[] = [];
  const certificados: Certificado[] = [];
  const archivos = new Map<string, Uint8Array>();
  let secuencia = 0;

  const actualizarIntento = (id: string, cambios: Partial<Intento>) => {
    const i = intentos.findIndex((x) => x.id === id);
    const actual = intentos[i];
    if (actual) intentos[i] = { ...actual, ...cambios };
  };

  const repos: Repositories = {
    empresas: {
      async findByCodigoAcceso(codigo) {
        return codigo === CODIGO ? { id: EMPRESA.id, nombre: EMPRESA.nombre } : null;
      },
      async findParaCertificado(empresaId) {
        return empresaId === EMPRESA.id ? EMPRESA : null;
      },
    },
    trabajadores: {
      async findByEmpresaYCedula(empresaId, cedula) {
        const t = TRABAJADORES.find((x) => x.empresaId === empresaId && x.cedula === cedula);
        return t ? { id: t.id, empresaId: t.empresaId, nombre: t.nombre } : null;
      },
      async findParaCertificado(trabajadorId) {
        return TRABAJADORES.find((t) => t.id === trabajadorId) ?? null;
      },
    },
    sesiones: {
      async create({ trabajadorId, tokenHash, expiresAt }) {
        sesiones.set(tokenHash, { trabajadorId, expiresAt });
      },
      async findActivaPorHash(tokenHash, momento) {
        const s = sesiones.get(tokenHash);
        const t = s && TRABAJADORES.find((x) => x.id === s.trabajadorId);
        if (!s || !t || s.expiresAt <= momento) return null;
        return { trabajadorId: t.id, empresaId: t.empresaId, nombre: t.nombre };
      },
      async deleteByHash(tokenHash) {
        sesiones.delete(tokenHash);
      },
      async deleteVencidas(trabajadorId, momento) {
        for (const [hash, s] of sesiones) if (s.trabajadorId === trabajadorId && s.expiresAt <= momento) sesiones.delete(hash);
      },
    },
    cursos: {
      async findActivoDeEmpresa(cursoId, empresaId) {
        return cursos.find((c) => c.id === cursoId && c.empresaId === empresaId) ?? null;
      },
      async listActivosDeEmpresa(empresaId) {
        return cursos.filter((c) => c.empresaId === empresaId);
      },
    },
    progreso: {
      async find(trabajadorId, cursoId) {
        return progresos.get(`${trabajadorId}:${cursoId}`) ?? null;
      },
      async ensure(trabajadorId, cursoId) {
        const clave = `${trabajadorId}:${cursoId}`;
        const existente = progresos.get(clave);
        if (existente) return existente;
        const nuevo: RegistroProgreso = {
          id: `progreso-${++secuencia}`,
          trabajadorId,
          cursoId,
          segundosVistos: 0,
          maxPosicion: 0,
          porcentaje: 0,
          completadoAt: null,
          updatedAt: ahora().toISOString(),
        };
        progresos.set(clave, nuevo);
        return nuevo;
      },
      async updateSiNoCambio(id, versionLeida, cambios) {
        const [clave, actual] = [...progresos].find(([, p]) => p.id === id) ?? [];
        if (!clave || !actual || actual.updatedAt !== versionLeida) return null;
        const actualizado: RegistroProgreso = { ...actual, ...cambios };
        progresos.set(clave, actualizado);
        return actualizado;
      },
      async reiniciar(trabajadorId, cursoId, updatedAt) {
        const clave = `${trabajadorId}:${cursoId}`;
        const actual = progresos.get(clave);
        if (actual) {
          progresos.set(clave, { ...actual, segundosVistos: 0, maxPosicion: 0, porcentaje: 0, completadoAt: null, updatedAt });
        }
      },
    },
    evaluacion: {
      async listPreguntasActivas(cursoId) {
        return cursos.some((c) => c.id === cursoId) ? preguntas : [];
      },
      async findPreguntas(ids) {
        return preguntas.filter((p) => ids.includes(p.id));
      },
      async listIntentosVigentes(trabajadorId, cursoId) {
        return intentos.filter((i) => i.trabajadorId === trabajadorId && i.cursoId === cursoId && !i.archivado);
      },
      async findIntento(id) {
        return intentos.find((i) => i.id === id) ?? null;
      },
      async crearIntento({ trabajadorId, cursoId, preguntasIds }) {
        const abierto = intentos.some(
          (i) => i.trabajadorId === trabajadorId && i.cursoId === cursoId && !i.archivado && i.finalizadoAt === null,
        );
        if (abierto) return null;
        const nuevo: Intento = {
          id: uuid(9000 + intentos.length),
          trabajadorId,
          cursoId,
          preguntasIds: [...preguntasIds],
          iniciadoAt: ahora().toISOString(),
          finalizadoAt: null,
          puntaje: null,
          total: null,
          aprobado: null,
          archivado: false,
        };
        intentos.push(nuevo);
        return nuevo;
      },
      async cerrarIntento(intentoId, cierre) {
        if (respuestas.some((r) => r.intentoId === intentoId)) return false;
        const intento = intentos.find((i) => i.id === intentoId);
        if (!intento || intento.finalizadoAt !== null || intento.archivado) return false;
        respuestas.push(...cierre.respuestas.map((r) => ({ intentoId, ...r })));
        actualizarIntento(intentoId, {
          finalizadoAt: cierre.finalizadoAt,
          puntaje: cierre.puntaje,
          total: cierre.total,
          aprobado: cierre.aprobado,
        });
        return true;
      },
      async archivarIntentos(trabajadorId, cursoId) {
        for (const i of intentos) {
          if (i.trabajadorId === trabajadorId && i.cursoId === cursoId) actualizarIntento(i.id, { archivado: true });
        }
      },
    },
    certificados: {
      async findByTrabajadorCurso(trabajadorId, cursoId) {
        return certificados.find((c) => c.trabajadorId === trabajadorId && c.cursoId === cursoId) ?? null;
      },
      async findByCodigo(codigo) {
        return certificados.find((c) => c.codigo === codigo) ?? null;
      },
      async crear(nuevo) {
        if (certificados.some((c) => c.codigo === nuevo.codigo)) return { kind: 'codigo_repetido' };
        if (certificados.some((c) => c.trabajadorId === nuevo.trabajadorId && c.cursoId === nuevo.cursoId)) {
          return { kind: 'ya_existe' };
        }
        const certificado: Certificado = { ...nuevo, id: uuid(8000 + certificados.length), pdfPath: null, revocado: false };
        certificados.push(certificado);
        return { kind: 'creado', certificado };
      },
      async setPdfPath(id, pdfPath) {
        const i = certificados.findIndex((c) => c.id === id);
        const actual = certificados[i];
        if (actual) certificados[i] = { ...actual, pdfPath };
      },
    },
    archivos: {
      async subirPdf(path, contenido) {
        archivos.set(path, contenido);
      },
      async descargarPdf(path) {
        return archivos.get(path) ?? null;
      },
    },
  };

  /** Deja el video completado (requisito de la evaluación). */
  async function completarVideo(trabajadorId: string, cursoId: string) {
    const registro = await repos.progreso.ensure(trabajadorId, cursoId);
    progresos.set(`${trabajadorId}:${cursoId}`, {
      ...registro,
      segundosVistos: 100,
      maxPosicion: 100,
      porcentaje: 100,
      completadoAt: ahora().toISOString(),
    });
  }

  return { repos, sesiones, progresos, intentos, respuestas, certificados, archivos, completarVideo };
}

/** Configuración de servicios para pruebas: sin red (las imágenes no se descargan). */
export const CONFIG_PRUEBAS = {
  publicSiteUrl: 'http://localhost:4321',
  cargarImagen: async () => null,
} as const;
