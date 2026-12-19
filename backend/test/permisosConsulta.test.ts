import type { Actividad } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { CorreoService } from '../src/puertos/correo.ts';
import type { DetalleStream, StreamCliente } from '../src/puertos/stream.ts';
import {
  ADMIN,
  CEDULA,
  CEDULA_CONTRATISTA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR_FORMATOS,
  PROGRAMA_INDUCCION,
  CURSO,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
  uuid,
  valor,
} from './fakes.ts';
import { aprobarDosis } from './fakesVacunas.ts';

/**
 * El rol `consulta` solo lee: cada ruta de escritura del panel le responde 403 sin cambiar nada, y la misma petición
 * funciona con el rol `sst`. La última prueba recorre las rutas registradas: una ruta nueva sin su caso aquí falla.
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const PDF = new TextEncoder().encode('%PDF-1.7\n');
const SST = {
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol: 'sst',
} as const;

function streamFalso(): StreamCliente {
  const detalle: DetalleStream = { estado: 'listo', duracionSeg: 75, miniaturaUrl: null };
  return {
    crearSubida: () => Promise.resolve({ uploadUrl: 'https://upload.videodelivery.net/x', uid: 'b'.repeat(32) }),
    detalle: () => Promise.resolve(detalle),
  };
}

async function montar() {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, rol: 'consulta' });
  const correo: CorreoService = { habilitado: true, enviar: () => Promise.resolve() };
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora, correo, stream: streamFalso() });
  const app = createApp(() => services);
  const pedir = (method: string, path: string, cookie: string, body?: unknown) =>
    app.request(
      path,
      { method, headers: { cookie, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
      ENV,
    );
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const ingresarAdmin = async (email: string) => {
    await pedir('POST', '/api/admin/login/solicitar', '', { email });
    return cookieDe(await pedir('POST', '/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO }));
  };
  const ingresar = async (cedula: string) =>
    cookieDe(await pedir('POST', '/api/sst/login', '', { cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: CODIGO }));
  const sst = await ingresarAdmin(ADMIN.email);
  const consulta = await ingresarAdmin(CONSULTA.email);

  const subir = async (requisito: string, query = '') => {
    const cookie = await ingresar(CEDULA_CONTRATISTA);
    const res = await app.request(
      `/api/contratistas/documentos/${requisito}${query}`,
      { method: 'POST', headers: { cookie, 'content-type': 'application/pdf' }, body: PDF },
      ENV,
    );
    if (res.status >= 300) throw new Error(`no se subió ${requisito}: ${res.status}`);
  };
  const revisar = (requisito: string, accion: string) =>
    pedir('POST', `/api/admin/contratistas/${CONTRATISTA.id}/requisitos/${requisito}/${accion}`, sst, {});
  const sinFiebreAmarilla = async () =>
    pedir('POST', '/api/contratistas/documentos/vacuna_fiebre_amarilla/no-posee', await ingresar(CEDULA_CONTRATISTA), {
      motivo: 'Lo perdí',
    });

  /** Contratista con todo aprobado: solo falta generar su certificado. */
  async function contratistaListo() {
    await subir('cedula');
    await subir('seguridad_social', '?vigencia=2027-06-15');
    for (const n of [1, 2, 3]) await subir('vacuna_tetano', `?dosis=${n}&fecha=2020-01-0${n}`);
    await sinFiebreAmarilla();
    for (const r of ['cedula', 'seguridad_social']) await revisar(r, 'aprobar');
    await aprobarDosis((ruta, init) => app.request(ruta, init, ENV), memoria.archivosContratistas, ['vacuna_tetano'], sst);
    await revisar('vacuna_fiebre_amarilla', 'aceptar-novedad');
    await memoria.aprobarEvaluacion(CONTRATISTA.id, CURSO_VISITANTES.id);
    for (const f of CTR_FORMATOS) {
      await memoria.repos.formatos.crearRespuesta({
        trabajadorId: CONTRATISTA.id,
        formatoId: f.formatoId,
        datos: {},
        firmaPath: null,
        pdfPath: `x/${f.codigo}.pdf`,
        enviadoAt: reloj.ahora().toISOString(),
        ipHash: '0'.repeat(64),
        userAgent: null,
        hashSha256: 'a'.repeat(64),
      });
    }
  }

  const certificar = () =>
    services.certificado.emitir({
      trabajadorId: TRABAJADOR.id,
      programa: { id: PROGRAMA.id, nombre: PROGRAMA.nombre, proyecto: PROGRAMA.proyecto },
      cursoId: CURSO.id,
      requierePeligros: false,
      intento: { id: uuid(9000), puntaje: 9, total: 10 },
    });
  const reportar = async () => {
    const res = await pedir('POST', '/api/reportes', await ingresar(CEDULA), {
      tipo: 'condicion',
      categoriaId: memoria.reportes.categorias.find((c) => c.empresaId === EMPRESA.id)?.id,
      lugar: 'Bodega',
      descripcion: 'Cable pelado',
    });
    return ((await res.json()) as { id: string }).id;
  };
  return { ...memoria, services, app, pedir, sst, consulta, subir, sinFiebreAmarilla, revisar, contratistaListo, certificar, reportar };
}

type Montaje = Awaited<ReturnType<typeof montar>>;
interface Peticion {
  readonly ruta: string;
  readonly cuerpo?: unknown;
}
/** Deja listo lo que la escritura necesita (con el rol `sst`) y dice qué pedir. */
type Preparar = (m: Montaje) => Peticion | Promise<Peticion>;

const P = `/api/admin/trabajadores/${TRABAJADOR.id}`;
const C = `/api/admin/contratistas/${CONTRATISTA.id}`;
const EV = `/api/admin/contenido/evaluaciones/${CURSO.id}/borrador`;
const PR = '/api/admin/contenido/programas/contratista/borrador';
const PREGUNTA = {
  tipo: 'unica',
  enunciado: '¿Qué EPP es obligatorio?',
  califica: true,
  puntos: 1,
  opciones: [
    { texto: 'Casco', esCorrecta: true },
    { texto: 'Gorra', esCorrecta: false },
  ],
};
const VACUNAS = {
  esquema: { vacuna_tetano: [null, 28], vacuna_fiebre_amarilla: [null] },
  margenDias: 15,
};
const PLAZOS = { diasSinAvance: 5, repetirCadaDias: 7, vigenciaMeses: 12, avisoVencimientoDias: 30, refirmarFormatos: true };
const REGLA = {
  evento: 'formato_firmado',
  activa: false,
  prioridad: 'alta',
  tituloPlantilla: '{formato} firmado por {nombre}',
  mensajePlantilla: '{nombre} firmó {formato}.',
  parametros: {},
  destinatarios: 'todos_sst',
  adminsDestino: [],
};

const categorias = (m: Montaje) => m.reportes.categorias.filter((c) => c.empresaId === EMPRESA.id);

async function conEvaluacion(m: Montaje) {
  const { borrador } = await m.services.contenido.crearBorrador(SST, CURSO.id);
  if (!borrador) throw new Error('sin borrador');
  return borrador;
}
const unaPregunta = async (m: Montaje) => `${EV}/preguntas/${(await conEvaluacion(m)).preguntas[0]?.id}`;

async function conPrograma(m: Montaje) {
  const { borrador } = await m.services.contenidoProgramas.crearBorrador(SST, 'contratista');
  return (borrador?.secciones ?? []).flatMap((s): readonly Actividad[] => s.actividades);
}
async function documento(m: Montaje, requisito: string): Promise<Actividad> {
  const actividad = (await conPrograma(m)).find((a) => a.tipo === 'documento' && a.config.requisito === requisito);
  if (!actividad) throw new Error(`sin ${requisito}`);
  return actividad;
}
async function unVideo(m: Montaje): Promise<string> {
  const { videos } = await valor(
    m.services.contenido.registrarManual(SST, { titulo: 'Inducción', streamUid: 'a'.repeat(32), duracionSeg: 60, porcentajeMinimo: 90 }),
  );
  return videos[0]?.id ?? '';
}

/** Cada ruta de escritura del panel (método y patrón de Hono) con sus casos. */
const ESCRITURAS: Readonly<Record<string, readonly Preparar[]>> = {
  // Personas y certificados
  'POST /api/admin/trabajadores': [
    () => ({
      ruta: '/api/admin/trabajadores',
      cuerpo: { cedula: '55667788', nombre: 'Persona Nueva', cargo: 'Ayudante', tipo: 'Trabajador', fechaExpedicion: '2012-03-04' },
    }),
  ],
  'POST /api/admin/trabajadores/importar': [
    () => ({
      ruta: '/api/admin/trabajadores/importar',
      cuerpo: { csv: 'cedula,nombre,cargo,tipo\n55667788,Persona Nueva,Ayudante,Trabajador' },
    }),
  ],
  'PATCH /api/admin/trabajadores/:id': [() => ({ ruta: P, cuerpo: { cargo: 'Oficial' } })],
  'POST /api/admin/trabajadores/:id/reiniciar': [() => ({ ruta: `${P}/reiniciar`, cuerpo: {} })],
  'POST /api/admin/certificados/:codigo/revocar': [
    async (m) => {
      const { codigo } = await m.certificar();
      return { ruta: `/api/admin/certificados/${codigo}/revocar`, cuerpo: { motivo: 'Datos equivocados' } };
    },
  ],
  'POST /api/admin/trabajadores/:id/retirar': [() => ({ ruta: `${P}/retirar`, cuerpo: { motivo: 'Terminó el contrato' } })],
  'POST /api/admin/trabajadores/:id/reactivar': [
    async (m) => {
      await m.services.situacion.retirar(SST, TRABAJADOR.id, 'Terminó el contrato');
      return { ruta: `${P}/reactivar`, cuerpo: {} };
    },
  ],
  'PATCH /api/admin/trabajadores/:id/prueba': [() => ({ ruta: `${P}/prueba`, cuerpo: { esPrueba: true } })],

  // Contratistas
  'POST /api/admin/contratistas/:id/requisitos/:requisito/:accion': [
    async (m) => {
      await m.subir('cedula');
      return { ruta: `${C}/requisitos/cedula/aprobar`, cuerpo: {} };
    },
    async (m) => {
      await m.subir('cedula');
      return { ruta: `${C}/requisitos/cedula/rechazar`, cuerpo: { motivo: 'La foto está borrosa' } };
    },
    async (m) => {
      await m.sinFiebreAmarilla();
      return { ruta: `${C}/requisitos/vacuna_fiebre_amarilla/aceptar-novedad`, cuerpo: {} };
    },
  ],
  'POST /api/admin/contratistas/:id/vacunas/dosis/:archivoId/revision': [
    async (m) => {
      await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
      return { ruta: `${C}/vacunas/dosis/${m.archivosContratistas[0]?.id}/revision`, cuerpo: { estado: 'aprobada' } };
    },
  ],
  'POST /api/admin/contratistas/:id/certificado': [
    async (m) => {
      await m.contratistaListo();
      return { ruta: `${C}/certificado`, cuerpo: { vigenciaMeses: 6 } };
    },
  ],
  'POST /api/admin/contratistas/:id/certificado/enviar': [
    async (m) => {
      await m.contratistaListo();
      await m.services.adminContratistas.generarCertificado(SST, CONTRATISTA.id, 6);
      return { ruta: `${C}/certificado/enviar`, cuerpo: { correos: ['porteria@volador.test'] } };
    },
  ],
  // Abre un soporte con datos de identidad o de salud: no escribe, pero también es solo del rol `sst`.
  'POST /api/admin/contratistas/archivos/:archivoId/enlace': [
    async (m) => {
      await m.subir('cedula');
      return { ruta: `/api/admin/contratistas/archivos/${m.archivosContratistas[0]?.id}/enlace`, cuerpo: {} };
    },
  ],
  'POST /api/admin/contratistas/archivos/:archivoId/concepto': [
    async (m) => {
      const archivo = await m.repos.contratistas.crearArchivo({
        trabajadorId: CONTRATISTA.id,
        requisito: 'aptitud_medica',
        dosis: null,
        fechaDosis: null,
        path: 'sensibles/x.pdf',
        mime: 'application/pdf',
        bytes: 9,
        sha256: 'a'.repeat(64),
        nombreOriginal: 'aptitud.pdf',
        claveIdempotencia: null,
        metadatos: {
          requisito: 'aptitud_medica',
          fechaExamen: '2026-11-20',
          tipoExamen: 'ingreso',
          concepto: 'apto',
          autorizacion: { version: '2026-12', fecha: '2026-12-06T15:00:00.000Z' },
        },
      });
      if (archivo === 'clave_duplicada') throw new Error('sin archivo');
      return { ruta: `/api/admin/contratistas/archivos/${archivo.id}/concepto`, cuerpo: {} };
    },
  ],

  // Reportes de actos y condiciones inseguras
  'PATCH /api/admin/reportes/:id': [
    async (m) => ({ ruta: `/api/admin/reportes/${await m.reportar()}`, cuerpo: { estado: 'en_gestion', comentario: 'Se revisa hoy' } }),
  ],
  'POST /api/admin/reportes/categorias': [() => ({ ruta: '/api/admin/reportes/categorias', cuerpo: { nombre: 'Excavaciones' } })],
  'PATCH /api/admin/reportes/categorias/:id': [
    (m) => ({ ruta: `/api/admin/reportes/categorias/${categorias(m)[0]?.id}`, cuerpo: { nombre: 'Otro nombre' } }),
  ],
  'PUT /api/admin/reportes/categorias/orden': [
    (m) => ({
      ruta: '/api/admin/reportes/categorias/orden',
      cuerpo: {
        ids: categorias(m)
          .map((c) => c.id)
          .reverse(),
      },
    }),
  ],
  'PUT /api/admin/reportes/canal': [() => ({ ruta: '/api/admin/reportes/canal', cuerpo: { canal: 'interno', url: null } })],

  // Configuración
  'PUT /api/admin/configuracion/vacunas': [() => ({ ruta: '/api/admin/configuracion/vacunas', cuerpo: VACUNAS })],
  'PUT /api/admin/plazos': [() => ({ ruta: '/api/admin/plazos', cuerpo: PLAZOS })],
  'PUT /api/admin/plazos/capacitacion': [
    () => ({ ruta: '/api/admin/plazos/capacitacion', cuerpo: { diasParaCompletar: 20, avisoDiasAntes: 3 } }),
  ],
  'POST /api/admin/plazos/capacitacion/aplicar': [
    async (m) => {
      await m.services.plazoCapacitacion.guardar(SST, { diasParaCompletar: 20, avisoDiasAntes: 3 });
      return { ruta: '/api/admin/plazos/capacitacion/aplicar', cuerpo: {} };
    },
  ],
  'POST /api/admin/trabajadores/:id/plazo': [
    async (m) => {
      await m.repos.programas.inscribir(TRABAJADOR.id, 'trabajador', PROGRAMA.id);
      return { ruta: `${P}/plazo`, cuerpo: { fechaLimite: '2027-01-31' } };
    },
  ],
  'PUT /api/admin/notificaciones/reglas': [() => ({ ruta: '/api/admin/notificaciones/reglas', cuerpo: { reglas: [REGLA] } })],
  'PUT /api/admin/empresa': [() => ({ ruta: '/api/admin/empresa', cuerpo: { cargoResponsableSst: 'Coordinación SST' } })],
  'POST /api/admin/empresa/vista-previa': [
    () => ({ ruta: '/api/admin/empresa/vista-previa', cuerpo: { cargoResponsableSst: 'Coordinación SST' } }),
  ],
  'PATCH /api/admin/personas/:id/preregistro': [
    () => ({ ruta: `/api/admin/personas/${TRABAJADOR.id}/preregistro`, cuerpo: { correo: 'nuevo@volador.test' } }),
  ],
  'POST /api/admin/empresas-origen': [() => ({ ruta: '/api/admin/empresas-origen', cuerpo: { nombre: 'Proyectamos' } })],
  'PATCH /api/admin/empresas-origen/:id': [
    (m) => ({ ruta: `/api/admin/empresas-origen/${m.asistencias.empresas[0]?.id ?? ''}`, cuerpo: { activo: false } }),
  ],

  // Evaluaciones
  'POST /api/admin/contenido/evaluaciones/:cursoId/borrador': [() => ({ ruta: EV, cuerpo: {} })],
  'PATCH /api/admin/contenido/evaluaciones/:cursoId/borrador': [
    async (m) => {
      const { config } = await conEvaluacion(m);
      return { ruta: EV, cuerpo: { ...config, maxIntentos: config.maxIntentos + 1 } };
    },
  ],
  'DELETE /api/admin/contenido/evaluaciones/:cursoId/borrador': [
    async (m) => {
      await conEvaluacion(m);
      return { ruta: EV };
    },
  ],
  'POST /api/admin/contenido/evaluaciones/:cursoId/borrador/preguntas': [
    async (m) => {
      await conEvaluacion(m);
      return { ruta: `${EV}/preguntas`, cuerpo: PREGUNTA };
    },
  ],
  'PATCH /api/admin/contenido/evaluaciones/:cursoId/borrador/preguntas/:preguntaId': [
    async (m) => ({ ruta: await unaPregunta(m), cuerpo: PREGUNTA }),
  ],
  'DELETE /api/admin/contenido/evaluaciones/:cursoId/borrador/preguntas/:preguntaId': [async (m) => ({ ruta: await unaPregunta(m) })],
  'POST /api/admin/contenido/evaluaciones/:cursoId/borrador/preguntas/:preguntaId/mover': [
    async (m) => ({ ruta: `${await unaPregunta(m)}/mover`, cuerpo: { direccion: 'bajar' } }),
  ],
  'POST /api/admin/contenido/evaluaciones/:cursoId/borrador/publicar': [
    async (m) => {
      await conEvaluacion(m);
      return { ruta: `${EV}/publicar`, cuerpo: {} };
    },
  ],

  // Programas
  'POST /api/admin/contenido/programas/:audiencia/borrador': [() => ({ ruta: PR, cuerpo: {} })],
  'DELETE /api/admin/contenido/programas/:audiencia/borrador': [
    async (m) => {
      await conPrograma(m);
      return { ruta: PR };
    },
  ],
  'POST /api/admin/contenido/programas/:audiencia/borrador/actividades': [
    async (m) => ({
      ruta: `${PR}/actividades`,
      cuerpo: { tipo: 'documento', seccionId: (await documento(m, 'cedula')).seccionId, requisito: 'entrega_epp' },
    }),
  ],
  'PATCH /api/admin/contenido/programas/:audiencia/borrador/actividades/:actividadId': [
    async (m) => {
      const a = await documento(m, 'cedula');
      return { ruta: `${PR}/actividades/${a.id}`, cuerpo: { titulo: 'Cédula (copia)', descripcion: a.descripcion, obligatoria: true } };
    },
  ],
  'DELETE /api/admin/contenido/programas/:audiencia/borrador/actividades/:actividadId': [
    async (m) => ({ ruta: `${PR}/actividades/${(await documento(m, 'seguridad_social')).id}` }),
  ],
  'POST /api/admin/contenido/programas/:audiencia/borrador/actividades/:actividadId/mover': [
    async (m) => ({ ruta: `${PR}/actividades/${(await documento(m, 'cedula')).id}/mover`, cuerpo: { direccion: 'bajar' } }),
  ],
  'PUT /api/admin/contenido/programas/:audiencia/borrador/actividades/:actividadId/formulario-asistencia': [
    async (m) => {
      await conPrograma(m);
      const borrador = m.programas.find((p) => p.estado === 'borrador' && p.audiencia === 'contratista');
      const modulo = borrador?.secciones.flatMap((s) => s.actividades).find((a) => a.tipo === 'modulo');
      return { ruta: `${PR}/actividades/${modulo?.id ?? ''}/formulario-asistencia`, cuerpo: { formulario: null } };
    },
  ],
  'POST /api/admin/contenido/programas/:audiencia/asignar': [
    (m) => {
      m.programas.push(PROGRAMA_INDUCCION);
      return { ruta: '/api/admin/contenido/programas/induccion/asignar', cuerpo: {} };
    },
  ],
  'POST /api/admin/contenido/programas/:audiencia/borrador/publicar': [
    async (m) => {
      await conPrograma(m);
      return { ruta: `${PR}/publicar`, cuerpo: {} };
    },
  ],
  'PATCH /api/admin/contenido/formatos/:formatoId/ayudas': [
    (m) => {
      const [{ formatoId, codigo }] = CTR_FORMATOS;
      const campo = { id: 'nombre', etiqueta: 'Nombre completo', tipo: 'texto', obligatorio: true } as const;
      m.formatos.push({
        id: formatoId,
        empresaId: EMPRESA.id,
        codigo,
        titulo: 'Autorización de datos personales',
        proceso: 'Talento humano',
        version: '1',
        fechaVersion: '2026-01-01',
        esquema: { secciones: [{ id: 'datos', titulo: 'Datos', campos: [campo] }] },
      });
      return {
        ruta: `/api/admin/contenido/formatos/${formatoId}/ayudas`,
        cuerpo: { ayudas: [{ campoId: 'nombre', ayuda: 'Como aparece en tu cédula.' }] },
      };
    },
  ],

  // Videos
  'POST /api/admin/contenido/videos/subida': [() => ({ ruta: '/api/admin/contenido/videos/subida', cuerpo: { titulo: 'Inducción' } })],
  'POST /api/admin/contenido/videos/manual': [
    () => ({
      ruta: '/api/admin/contenido/videos/manual',
      cuerpo: { titulo: 'Inducción', streamUid: 'a'.repeat(32), duracionSeg: 60, porcentajeMinimo: 90 },
    }),
  ],
  'PATCH /api/admin/contenido/videos/:videoId': [
    async (m) => ({ ruta: `/api/admin/contenido/videos/${await unVideo(m)}`, cuerpo: { titulo: 'Otro título' } }),
  ],
  'POST /api/admin/contenido/videos/:videoId/actualizar': [
    async (m) => ({ ruta: `/api/admin/contenido/videos/${await unVideo(m)}/actualizar`, cuerpo: {} }),
  ],
  'PUT /api/admin/contenido/modulos/:cursoId/video': [
    async (m) => ({ ruta: `/api/admin/contenido/modulos/${CURSO.id}/video`, cuerpo: { videoId: await unVideo(m) } }),
  ],
};

/** Rutas que no son GET y que el rol `consulta` sí puede usar, con su motivo. */
const PERMITIDAS: Readonly<Record<string, string>> = {
  'POST /api/admin/login/solicitar': 'ingreso, sin sesión',
  'POST /api/admin/login/verificar': 'ingreso, sin sesión',
  'POST /api/admin/login/enlace': 'ingreso, sin sesión',
  'POST /api/admin/logout': 'cierra su propia sesión',
  'POST /api/admin/auth/salir': 'cierra su propia sesión',
  'POST /api/admin/notificaciones/leer-todas': 'marca leída su propia bandeja',
  'POST /api/admin/notificaciones/:id/leer': 'marca leída su propia bandeja',
  'POST /api/admin/trabajadores/:id/formatos/:formatoId/enlace': 'abre un PDF para leerlo; los de datos sensibles dan 403',
  'POST /api/admin/reportes/:id/foto/enlace': 'abre la foto de un reporte para leerla',
};

const CASOS = Object.entries(ESCRITURAS).flatMap(([patron, casos]) =>
  casos.map((preparar, i) => ({ patron, nombre: casos.length > 1 ? `${patron} (${i + 1})` : patron, preparar })),
);

describe('escrituras del panel: 403 para consulta y éxito para sst', () => {
  it.each(CASOS)('$nombre', async ({ patron, preparar }) => {
    const m = await montar();
    const { ruta, cuerpo } = await preparar(m);
    const metodo = patron.split(' ')[0] ?? '';
    const previas = m.auditoria.length;

    const negada = await m.pedir(metodo, ruta, m.consulta, cuerpo);
    const { codigo } = (await negada.json()) as { codigo: string };
    expect([negada.status, codigo]).toEqual([403, expect.stringMatching(/^(solo_responsable_sst|solo_lectura)$/)]);
    // Nada cambió: lo único que puede quedar registrado es la negación.
    expect(m.auditoria.slice(previas).filter((a) => !/_denegad[ao]$/.test(a.accion))).toEqual([]);

    const permitida = await m.pedir(metodo, ruta, m.sst, cuerpo);
    expect(permitida.status, permitida.ok ? '' : await permitida.text()).toBeLessThan(300);
  });

  it('las cinco de personas y certificados no cambian nada y dejan el intento en la auditoría', async () => {
    const m = await montar();
    const { codigo } = await m.certificar();
    const antes = JSON.stringify([m.trabajadores, m.certificados]);
    const intentos: [string, string, unknown][] = [
      [
        'POST',
        '/api/admin/trabajadores',
        { cedula: '55667788', nombre: 'Nueva', cargo: 'Ayudante', tipo: 'Trabajador', fechaExpedicion: '2012-03-04' },
      ],
      ['POST', '/api/admin/trabajadores/importar', { csv: 'cedula,nombre,cargo,tipo\n55667788,Nueva,Ayudante,Trabajador' }],
      ['PATCH', P, { cargo: 'Oficial' }],
      ['POST', `${P}/reiniciar`, {}],
      ['POST', `/api/admin/certificados/${codigo}/revocar`, { motivo: 'Datos equivocados' }],
    ];
    for (const [metodo, ruta, cuerpo] of intentos) expect((await m.pedir(metodo, ruta, m.consulta, cuerpo)).status).toBe(403);
    expect(JSON.stringify([m.trabajadores, m.certificados])).toBe(antes);
    const negadas = m.auditoria.filter((a) => a.accion === 'trabajador_denegado');
    expect(negadas.map((a) => [a.adminId, a.detalle['accion'], a.detalle['rol']])).toEqual(
      ['crear', 'importar', 'editar', 'reiniciar', 'revocar'].map((accion) => [CONSULTA.id, accion, 'consulta']),
    );
  });

  it('toda ruta del panel que no es GET está cubierta aquí (una nueva sin su caso falla)', async () => {
    const { app } = await montar();
    const registradas = app.routes
      .filter((r) => r.path.startsWith('/api/admin') && !['GET', 'ALL'].includes(r.method))
      .map((r) => `${r.method} ${r.path.replace(/\/$/, '')}`);
    expect([...new Set(registradas)].sort()).toEqual([...Object.keys(ESCRITURAS), ...Object.keys(PERMITIDAS)].sort());
  });
});

describe('lecturas del panel: la ficha y el acceso al panel para los dos roles', () => {
  it('la ficha del trabajador y la del contratista responden 200 a sst y a consulta', async () => {
    const m = await montar();
    for (const cookie of [m.sst, m.consulta]) {
      for (const ruta of [P, C, `${P}/plazo`]) {
        const res = await m.pedir('GET', ruta, cookie);
        expect(res.status, `${ruta}: ${await res.clone().text()}`).toBe(200);
      }
      const trabajador = (await (await m.pedir('GET', P, cookie)).json()) as { trabajador: { id: string } };
      expect(trabajador.trabajador.id).toBe(TRABAJADOR.id);
    }
  });

  it('/cuenta trae el admin con los dos roles: el header muestra "Panel SST"', async () => {
    const m = await montar();
    for (const [cookie, nombre] of [
      [m.sst, ADMIN.nombre],
      [m.consulta, CONSULTA.nombre],
    ] as const) {
      const cuenta = (await (await m.pedir('GET', '/api/sst/cuenta', cookie)).json()) as { admin: { nombre: string } | null };
      expect(cuenta.admin).toEqual({ nombre });
    }
  });
});
