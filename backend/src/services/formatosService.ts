import {
  LIMITES_FORMATO,
  MODALIDADES_VINCULACION,
  camposConValor,
  validarDatosFormato,
  type DatosFormato,
  type EnviarFormatoPayload,
  type EsquemaFormato,
  type FormatoTrabajador,
  type ModalidadVinculacion,
  type ResultadoEnvioFormato,
  type SesionTrabajador,
  type ValorCampo,
  type VistaPreviaFormatoPayload,
} from '@volador/shared';
import { hmacSha256Hex } from '../lib/crypto.ts';
import { errores } from '../lib/errors.ts';
import type {
  EmpresasRepository,
  FormatoDefinicion,
  FormatosRepository,
  RespuestaFormato,
  TrabajadoresRepository,
} from '../repositories/types.ts';
import { fechaBogota } from './certificadoService.ts';
import { enmascararIp, generarPdfFormato } from './formatoPdf.ts';
import type { ProgramaService } from './programaService.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Datos del perfil que pueden prellenar un formato. */
export interface PerfilFormato {
  readonly nombre: string;
  readonly cedula: string;
  readonly empresa: string;
  readonly cargo: string | null;
  readonly modalidad: ModalidadVinculacion | null;
  /** `aaaa-mm-dd` (Colombia). */
  readonly hoy: string;
}

export interface Prellenado {
  readonly valores: Readonly<Record<string, ValorCampo>>;
  /** Campos que el trabajador no puede cambiar: el servidor los reescribe al validar. */
  readonly bloqueados: readonly string[];
}

/**
 * Valores del perfil para los campos con `prellenarDesde`. La modalidad solo se prellena (y bloquea) si está en el
 * perfil, es una opción del campo y no pide "¿cuál?"; si no, el trabajador la elige.
 */
export function calcularPrellenado(esquema: EsquemaFormato, perfil: PerfilFormato): Prellenado {
  const valores: Record<string, ValorCampo> = {};
  const bloqueados: string[] = [];
  for (const campo of camposConValor(esquema)) {
    let valor: ValorCampo | null = null;
    switch (campo.prellenarDesde) {
      case 'nombre':
        valor = perfil.nombre;
        break;
      case 'cedula':
        valor = perfil.cedula;
        break;
      case 'empresa':
        valor = perfil.empresa;
        break;
      case 'cargo':
        valor = perfil.cargo;
        break;
      case 'fecha_hoy':
        valor = perfil.hoy;
        break;
      case 'modalidad_vinculacion': {
        const opcion = campo.opciones?.find((o) => o.valor === perfil.modalidad);
        valor = campo.tipo === 'seleccion' && opcion && !opcion.pideCual ? { valor: opcion.valor } : null;
        break;
      }
      case undefined:
        break;
    }
    if (valor !== null && valor !== '') {
      valores[campo.id] = valor;
      bloqueados.push(campo.id);
    }
  }
  return { valores, bloqueados };
}

/** Respuestas del trabajador con los campos bloqueados reescritos desde el perfil, validadas contra el esquema. */
export function prepararDatos(esquema: EsquemaFormato, datos: Readonly<Record<string, unknown>>, prellenado: Prellenado): DatosFormato {
  const combinados: Record<string, unknown> = { ...datos };
  for (const id of prellenado.bloqueados) combinados[id] = prellenado.valores[id];
  const resultado = validarDatosFormato(esquema, combinados);
  if (resultado.ok) return resultado.datos;
  const [primero] = Object.keys(resultado.errores);
  const campo = camposConValor(esquema).find((c) => c.id === primero);
  throw errores.formatoInvalido(campo?.etiqueta ?? primero ?? '');
}

/** Modalidad diligenciada en el formato (para guardarla en el perfil la primera vez). */
export function modalidadDiligenciada(esquema: EsquemaFormato, datos: DatosFormato): ModalidadVinculacion | null {
  for (const campo of camposConValor(esquema)) {
    if (campo.prellenarDesde !== 'modalidad_vinculacion') continue;
    const valor = datos[campo.id];
    const elegido = typeof valor === 'object' && valor !== null && !Array.isArray(valor) && 'valor' in valor ? valor.valor : null;
    const modalidad = MODALIDADES_VINCULACION.find((m) => m === elegido);
    if (modalidad) return modalidad;
  }
  return null;
}

const PNG_FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Firma en data URL → bytes PNG (firma PNG válida, tamaño acotado, dimensiones razonables). */
export function decodificarFirma(dataUrl: string): Uint8Array {
  const prefijo = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefijo)) throw errores.firmaInvalida();
  let binario: string;
  try {
    binario = atob(dataUrl.slice(prefijo.length));
  } catch {
    throw errores.firmaInvalida();
  }
  if (binario.length < 64 || binario.length > LIMITES_FORMATO.firmaBytes) throw errores.firmaInvalida();
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  if (!PNG_FIRMA.every((b, i) => bytes[i] === b)) throw errores.firmaInvalida();
  // IHDR: ancho y alto (big-endian) en los bytes 16–23.
  const vista = new DataView(bytes.buffer);
  const ancho = vista.getUint32(16);
  const alto = vista.getUint32(20);
  if (ancho < 50 || alto < 20 || ancho > 2000 || alto > 1000) throw errores.firmaInvalida();
  return bytes;
}

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** JSON con las claves ordenadas (la huella no depende del orden en que llegaron los campos). */
function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (typeof valor === 'object' && valor !== null) {
    const entradas = Object.entries(valor)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entradas.map(([k, v]) => `${JSON.stringify(k)}:${canonico(v)}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}

/** Huella SHA-256 de lo firmado: formato, firmante, fecha, datos y la firma (su SHA-256). */
export async function huellaEnvio(entrada: {
  readonly codigo: string;
  readonly version: string;
  readonly cedula: string;
  readonly enviadoAt: string;
  readonly datos: DatosFormato;
  readonly firma: Uint8Array;
}): Promise<string> {
  const { firma, ...resto } = entrada;
  const texto = canonico({ ...resto, firma: await sha256Bytes(firma) });
  return sha256Bytes(new TextEncoder().encode(texto));
}

export { sha256Bytes };

// ── Aviso al responsable SST (preparado, apagado con EMAIL_ENABLED=false) ───────────────────────────────────

export interface AvisoFormatoEnviado {
  readonly empresaId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly trabajador: string;
  readonly enviadoAt: string;
  /** SHA-256 del PDF. El aviso nunca lleva respuestas ni el PDF: el responsable lo consulta en el panel. */
  readonly hash: string;
}

export interface NotificadorFormatos {
  formatoEnviado(aviso: AvisoFormatoEnviado): Promise<void>;
}

/**
 * Notificador por correo. Con `habilitado = false` (EMAIL_ENABLED=false, el valor por defecto) no envía nada: solo
 * deja una línea en el log. Para activarlo falta elegir el proveedor y guardar su clave como secreto.
 */
export function crearNotificadorCorreo(habilitado: boolean): NotificadorFormatos {
  return {
    async formatoEnviado(aviso) {
      if (!habilitado) {
        console.info(`[correo] EMAIL_ENABLED=false: no se avisa del ${aviso.codigo} enviado (${aviso.enviadoAt}).`);
        return;
      }
      console.warn(`[correo] EMAIL_ENABLED=true sin proveedor configurado: aviso del ${aviso.codigo} no enviado.`);
    },
  };
}

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface OrigenEnvio {
  readonly ip: string;
  readonly userAgent: string | null;
}

export interface PdfFormato {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

export interface FormatosService {
  /** `GET /api/sst/formatos/:actividadId`. */
  obtener(sesion: SesionTrabajador, actividadId: string): Promise<FormatoTrabajador>;
  /** PDF sin guardar (marca "VISTA PREVIA"). La firma es opcional. */
  vistaPrevia(sesion: SesionTrabajador, actividadId: string, payload: VistaPreviaFormatoPayload): Promise<PdfFormato>;
  /** Valida, genera el PDF, lo guarda en Storage y registra la respuesta (inmutable). 409 si ya lo envió. */
  enviar(sesion: SesionTrabajador, actividadId: string, payload: EnviarFormatoPayload, origen: OrigenEnvio): Promise<ResultadoEnvioFormato>;
  /** PDF enviado (solo su dueño: se busca por su sesión). */
  pdf(sesion: SesionTrabajador, actividadId: string): Promise<PdfFormato>;
}

export interface FormatosServiceDeps {
  readonly formatos: FormatosRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly empresas: EmpresasRepository;
  readonly programa: ProgramaService;
  readonly notificador: NotificadorFormatos;
  /** Clave del HMAC de la IP (`ip_hash`). */
  readonly claveHmac: string;
  readonly ahora: () => Date;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

const bytesSeguros = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export function nombreArchivoFormato(codigo: string, cedula: string): string {
  return `${codigo}-${cedula}.pdf`.replace(/[^A-Za-z0-9._-]/g, '');
}

export function createFormatosService(deps: FormatosServiceDeps): FormatosService {
  const { formatos, trabajadores, empresas, programa, notificador, claveHmac, ahora } = deps;
  const aleatorios = deps.bytesAleatorios ?? bytesSeguros;

  async function contexto(sesion: SesionTrabajador, actividadId: string) {
    const { formatoId } = await programa.formatoDisponible(sesion, actividadId);
    const [formato, trabajador, empresa, modalidad, respuesta] = await Promise.all([
      formatos.findFormato(formatoId, sesion.empresaId),
      trabajadores.findParaCertificado(sesion.trabajadorId),
      empresas.findParaCertificado(sesion.empresaId),
      formatos.findModalidad(sesion.trabajadorId),
      formatos.findRespuesta(sesion.trabajadorId, formatoId),
    ]);
    if (!formato || !trabajador || !empresa) throw errores.actividadNoEncontrada();
    const perfil: PerfilFormato = {
      nombre: trabajador.nombre,
      cedula: trabajador.cedula,
      empresa: empresa.nombre,
      cargo: trabajador.cargo,
      modalidad,
      hoy: fechaBogota(ahora()),
    };
    return { formato, perfil, prellenado: calcularPrellenado(formato.esquema, perfil), respuesta };
  }

  function aPublico(actividadId: string, formato: FormatoDefinicion, prellenado: Prellenado, respuesta: RespuestaFormato | null): FormatoTrabajador {
    return {
      actividadId,
      formato: {
        id: formato.id,
        codigo: formato.codigo,
        titulo: formato.titulo,
        proceso: formato.proceso,
        version: formato.version,
        fechaVersion: formato.fechaVersion,
        esquema: formato.esquema,
      },
      prellenado: { ...prellenado.valores },
      bloqueados: [...prellenado.bloqueados],
      respuesta: respuesta ? { enviadoAt: respuesta.enviadoAt, hash: respuesta.hashSha256, datos: { ...respuesta.datos } } : null,
    };
  }

  return {
    async obtener(sesion, actividadId) {
      const { formato, prellenado, respuesta } = await contexto(sesion, actividadId);
      return aPublico(actividadId, formato, prellenado, respuesta);
    },

    async vistaPrevia(sesion, actividadId, payload) {
      const { formato, perfil, prellenado, respuesta } = await contexto(sesion, actividadId);
      if (respuesta) throw errores.formatoEnviado();
      const datos = prepararDatos(formato.esquema, payload.datos, prellenado);
      const contenido = await generarPdfFormato({
        formato,
        datos,
        firmante: { nombre: perfil.nombre, cedula: perfil.cedula },
        empresa: perfil.empresa,
        firma: payload.firma ? decodificarFirma(payload.firma) : null,
        envio: null,
      });
      return { contenido, nombreArchivo: `vista-previa-${nombreArchivoFormato(formato.codigo, perfil.cedula)}` };
    },

    async enviar(sesion, actividadId, payload, origen) {
      const { formato, perfil, prellenado, respuesta } = await contexto(sesion, actividadId);
      // Inmutable: una vez enviado no se reemplaza (el trigger de la base también lo impide).
      if (respuesta) throw errores.formatoEnviado();
      const datos = prepararDatos(formato.esquema, payload.datos, prellenado);
      const firma = decodificarFirma(payload.firma);
      const enviadoAt = ahora().toISOString();

      const huella = await huellaEnvio({ codigo: formato.codigo, version: formato.version, cedula: perfil.cedula, enviadoAt, datos, firma });
      const pdf = await generarPdfFormato({
        formato,
        datos,
        firmante: { nombre: perfil.nombre, cedula: perfil.cedula },
        empresa: perfil.empresa,
        firma,
        envio: { enviadoAt, ipEnmascarada: enmascararIp(origen.ip), huella },
      });
      const hash = await sha256Bytes(pdf);

      // Paths únicos por envío (el bucket no sobrescribe): <empresa>/<trabajador>/<código>-<aleatorio>.
      const sufijo = Array.from(aleatorios(12), (b) => b.toString(16).padStart(2, '0')).join('');
      const base = `${sesion.empresaId}/${sesion.trabajadorId}/${formato.codigo}-${sufijo}`;
      await formatos.subirArchivo(`${base}.png`, firma, 'image/png');
      await formatos.subirArchivo(`${base}.pdf`, pdf, 'application/pdf');

      const creada = await formatos.crearRespuesta({
        trabajadorId: sesion.trabajadorId,
        formatoId: formato.id,
        datos,
        firmaPath: `${base}.png`,
        pdfPath: `${base}.pdf`,
        enviadoAt,
        ipHash: await hmacSha256Hex(claveHmac, `ip:${origen.ip}`),
        userAgent: origen.userAgent ? origen.userAgent.slice(0, 500) : null,
        hashSha256: hash,
      });
      // Dos envíos a la vez: gana el primero (unique); los archivos del segundo quedan huérfanos y sin uso.
      if (creada === 'duplicada') throw errores.formatoEnviado();

      const modalidad = modalidadDiligenciada(formato.esquema, datos);
      if (modalidad) await formatos.guardarModalidadSiVacia(sesion.trabajadorId, modalidad);

      const certificadoCodigo = await programa.sincronizar(sesion.trabajadorId, sesion.empresaId);
      try {
        await notificador.formatoEnviado({
          empresaId: sesion.empresaId,
          codigo: formato.codigo,
          titulo: formato.titulo,
          trabajador: perfil.nombre,
          enviadoAt,
          hash,
        });
      } catch (error) {
        console.error('[correo] aviso de formato enviado falló', error);
      }
      return { enviadoAt, hash, certificadoCodigo };
    },

    async pdf(sesion, actividadId) {
      const { formatoId } = await programa.formatoDisponible(sesion, actividadId);
      const [formato, respuesta, trabajador] = await Promise.all([
        formatos.findFormato(formatoId, sesion.empresaId),
        formatos.findRespuesta(sesion.trabajadorId, formatoId),
        trabajadores.findParaCertificado(sesion.trabajadorId),
      ]);
      if (!formato || !trabajador) throw errores.actividadNoEncontrada();
      if (!respuesta) throw errores.formatoNoEnviado();
      const contenido = await formatos.descargarArchivo(respuesta.pdfPath);
      if (!contenido) throw errores.formatoNoEnviado();
      return { contenido, nombreArchivo: nombreArchivoFormato(formato.codigo, trabajador.cedula) };
    },
  };
}
