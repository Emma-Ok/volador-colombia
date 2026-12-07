import { CODIGO_CERTIFICADO_REGEX, type CertificadoPublico, type SesionTrabajador } from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type {
  ArchivosRepository,
  Certificado,
  CertificadosRepository,
  DatosCertificado,
  EmpresaCertificado,
} from '../puertos/index.ts';
import type { EmpresasRepository, TrabajadoresRepository } from '../puertos/acceso.ts';
import { generarPdfCertificado } from './certificadoPdf.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** 32 símbolos sin ambiguos (sin 0/O/1/I). 256 es múltiplo de 32: cada byte da un símbolo sin sesgo. */
const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `aaaa-mm-dd` del instante en Colombia (America/Bogota). */
export function fechaBogota(momento: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    momento,
  );
}

/** 'VC-' + año (Bogotá) + '-' + 8 caracteres aleatorios (Web Crypto). */
export function generarCodigoCertificado(momento: Date, bytesAleatorios: (n: number) => Uint8Array = bytesSeguros): string {
  const sufijo = Array.from(bytesAleatorios(8), (b) => ALFABETO_CODIGO[b % ALFABETO_CODIGO.length]).join('');
  return `VC-${fechaBogota(momento).slice(0, 4)}-${sufijo}`;
}

function bytesSeguros(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Solo los últimos 4 dígitos: "1020300777" → "****0777". */
export function enmascararCedula(cedula: string): string {
  return `****${cedula.slice(-4)}`;
}

/**
 * Último día de vigencia: la misma fecha `meses` después, menos un día (2026-12-06 + 12 → 2027-12-05). Si el mes
 * de destino es más corto, se toma su último día (2026-01-31 + 1 → 2026-02-27).
 */
export function venceTras(fechaIso: string, meses: number): string {
  const [anio, mes, dia] = fechaIso.split('-').map(Number) as [number, number, number];
  const ultimoDelMes = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
  const destino = new Date(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimoDelMes)));
  destino.setUTCDate(destino.getUTCDate() - 1);
  return destino.toISOString().slice(0, 10);
}

/** Días de `desde` a `hasta` (ambos `aaaa-mm-dd`); negativo si `hasta` ya pasó. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

export function rutaPdf(empresaId: string, codigo: string): string {
  return `${empresaId}/${codigo}.pdf`;
}

export function urlVerificacion(publicSiteUrl: string, codigo: string): string {
  return `${publicSiteUrl.replace(/\/+$/, '')}/verificar/${encodeURIComponent(codigo)}`;
}

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface CertificadoServiceDeps {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly certificados: CertificadosRepository;
  readonly archivos: ArchivosRepository;
  readonly ahora: () => Date;
  /** URL pública del portal (QR de verificación). */
  readonly publicSiteUrl: string;
  /** Descarga una imagen (logo/firmas) o `null` si falla. */
  readonly cargarImagen: (url: string) => Promise<Uint8Array | null>;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

export interface EmisionCertificado {
  readonly trabajadorId: string;
  /** Programa completado (el certificado es uno por trabajador y programa). */
  readonly programa: {
    readonly id: string;
    readonly nombre: string;
    readonly proyecto: string | null;
    /** Versión del programa con la que se completó (queda en el snapshot). */
    readonly version?: number;
  };
  /** Versión de la evaluación con la que aprobó (queda en el snapshot). */
  readonly evaluacionVersion?: number | null;
  /** Curso de la evaluación del programa (de él sale el puntaje). */
  readonly cursoId: string;
  readonly intento: { readonly id: string; readonly puntaje: number; readonly total: number };
  /** El programa incluye la identificación de peligros (cambia el texto del certificado). */
  readonly requierePeligros: boolean;
  /** Certificado de ingreso de contratistas (lo genera el responsable SST): vigencia y empresa contratista. */
  readonly ingreso?: {
    readonly vigenciaMeses: number;
    readonly empresaContratista: { readonly nombre: string; readonly nit: string } | null;
  };
}

/** Nombre que lleva el certificado: "Inducción SG-SST · Proyecto Cobrasco". */
export function tituloPrograma(programa: EmisionCertificado['programa']): string {
  return programa.proyecto ? `${programa.nombre} · ${programa.proyecto}` : programa.nombre;
}

export interface PdfCertificado {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

export interface CertificadoService {
  /** Idempotente: si ya existe uno para el trabajador y el programa, lo devuelve. */
  emitir(input: EmisionCertificado): Promise<Certificado>;
  /** PDF del certificado, solo para su dueño (lo regenera desde el snapshot si aún no está en Storage). */
  pdfDelDueno(sesion: SesionTrabajador, codigo: string): Promise<PdfCertificado>;
  /** Verificación pública (sin sesión). */
  verificar(codigo: string): Promise<CertificadoPublico>;
  /** Certificado de un trabajador de la empresa (panel admin); 404 si no existe o es de otra empresa. */
  deEmpresa(empresaId: string, codigo: string): Promise<Certificado>;
  /** PDF para el admin de la empresa (también si está revocado: es parte del historial). */
  pdfDeEmpresa(empresaId: string, codigo: string): Promise<PdfCertificado>;
  /** Revoca (irreversible). 409 si ya estaba revocado. */
  revocar(empresaId: string, codigo: string, motivo: string): Promise<Certificado>;
}

const MAX_REINTENTOS_CODIGO = 5;

export function createCertificadoService(deps: CertificadoServiceDeps): CertificadoService {
  const { empresas, trabajadores, certificados, archivos, ahora, publicSiteUrl, cargarImagen } = deps;
  const bytesAleatorios = deps.bytesAleatorios ?? bytesSeguros;

  async function empresaDeTrabajador(trabajadorId: string): Promise<EmpresaCertificado> {
    const trabajador = await trabajadores.findParaCertificado(trabajadorId);
    const empresa = trabajador && (await empresas.findParaCertificado(trabajador.empresaId));
    if (!empresa) throw errores.baseDeDatos();
    return empresa;
  }

  async function imagen(url: string | null): Promise<Uint8Array | null> {
    return url ? cargarImagen(url) : null;
  }

  /** Genera el PDF desde el snapshot, lo sube a Storage y guarda la ruta. */
  async function publicarPdf(certificado: Certificado, empresa: EmpresaCertificado): Promise<Uint8Array> {
    const [logo, firmaSst, firmaRepresentante] = await Promise.all([
      imagen(empresa.logoUrl),
      imagen(empresa.firmaSstUrl),
      imagen(empresa.firmaRepresentanteUrl),
    ]);
    const contenido = await generarPdfCertificado({
      codigo: certificado.codigo,
      datos: certificado.datos,
      urlVerificacion: urlVerificacion(publicSiteUrl, certificado.codigo),
      imagenes: { logo, firmaSst, firmaRepresentante },
    });
    const ruta = rutaPdf(empresa.id, certificado.codigo);
    await archivos.subirPdf(ruta, contenido);
    if (certificado.pdfPath !== ruta) await certificados.setPdfPath(certificado.id, ruta);
    return contenido;
  }

  async function buscarPorCodigo(codigo: string): Promise<Certificado> {
    if (!CODIGO_CERTIFICADO_REGEX.test(codigo)) throw errores.certificadoNoEncontrado();
    const certificado = await certificados.findByCodigo(codigo);
    if (!certificado) throw errores.certificadoNoEncontrado();
    return certificado;
  }

  async function deEmpresa(empresaId: string, codigo: string): Promise<Certificado> {
    const certificado = await buscarPorCodigo(codigo);
    const trabajador = await trabajadores.findParaCertificado(certificado.trabajadorId);
    // Mismo 404 que un código inexistente: no revela certificados de otras empresas.
    if (trabajador?.empresaId !== empresaId) throw errores.certificadoNoEncontrado();
    return certificado;
  }

  async function pdfDe(certificado: Certificado): Promise<PdfCertificado> {
    const guardado = certificado.pdfPath ? await archivos.descargarPdf(certificado.pdfPath) : null;
    const contenido = guardado ?? (await publicarPdf(certificado, await empresaDeTrabajador(certificado.trabajadorId)));
    return { contenido, nombreArchivo: `certificado-${certificado.datos.cedula}.pdf` };
  }

  return {
    async emitir({ trabajadorId, programa, cursoId, intento, requierePeligros, ingreso, evaluacionVersion }) {
      const existente = await certificados.findByTrabajadorPrograma(trabajadorId, programa.id);
      if (existente) return existente;

      const trabajador = await trabajadores.findParaCertificado(trabajadorId);
      const empresa = trabajador && (await empresas.findParaCertificado(trabajador.empresaId));
      if (!trabajador || !empresa) throw errores.baseDeDatos();

      const momento = ahora();
      const fecha = fechaBogota(momento);
      const venceEl = ingreso ? venceTras(fecha, ingreso.vigenciaMeses) : null;
      const base: DatosCertificado = {
        empresa: empresa.nombre,
        nit: empresa.nit,
        nombre: trabajador.nombre,
        cedula: trabajador.cedula,
        cargo: trabajador.cargo,
        tipo: trabajador.tipo,
        curso: tituloPrograma(programa),
        puntaje: intento.puntaje,
        total: intento.total,
        fecha,
        responsable_sst: empresa.responsableSst,
        representante_legal: empresa.representanteLegal,
        requiere_peligros: requierePeligros,
        ...(programa.version !== undefined ? { programa_version: programa.version } : {}),
        ...(evaluacionVersion !== undefined ? { evaluacion_version: evaluacionVersion } : {}),
      };
      const datos: DatosCertificado = ingreso
        ? {
            ...base,
            clase: 'ingreso_contratista',
            empresa_contratista: ingreso.empresaContratista?.nombre ?? null,
            nit_contratista: ingreso.empresaContratista?.nit ?? null,
            vence_el: venceEl,
          }
        : base;

      for (let i = 0; i < MAX_REINTENTOS_CODIGO; i++) {
        const resultado = await certificados.crear({
          codigo: generarCodigoCertificado(momento, bytesAleatorios),
          trabajadorId,
          cursoId,
          programaId: programa.id,
          intentoId: intento.id,
          emitidoAt: momento.toISOString(),
          venceEl,
          datos,
        });
        if (resultado.kind === 'codigo_repetido') continue;
        if (resultado.kind === 'ya_existe') {
          // Otra petición lo emitió a la vez: se devuelve ese (unique trabajador + programa).
          const ganador = await certificados.findByTrabajadorPrograma(trabajadorId, programa.id);
          if (!ganador) throw errores.baseDeDatos();
          return ganador;
        }
        try {
          await publicarPdf(resultado.certificado, empresa);
          return { ...resultado.certificado, pdfPath: rutaPdf(empresa.id, resultado.certificado.codigo) };
        } catch (error) {
          // El certificado ya está emitido (es la evidencia); el PDF se regenera al descargarlo.
          // Sin el código en el log: identifica el certificado por su id interno.
          console.error(`[certificado] ${resultado.certificado.id}: no se pudo publicar el PDF`, error);
          return resultado.certificado;
        }
      }
      console.error('[certificado] no se encontró un código libre');
      throw errores.baseDeDatos();
    },

    async pdfDelDueno(sesion, codigo) {
      const certificado = await buscarPorCodigo(codigo);
      if (certificado.trabajadorId !== sesion.trabajadorId) throw errores.certificadoAjeno();
      if (certificado.revocado) throw errores.certificadoRevocado();
      return pdfDe(certificado);
    },

    async verificar(codigo) {
      const { datos, revocado, revocadoAt, venceEl } = await buscarPorCodigo(codigo);
      const vencido = venceEl !== null && venceEl < fechaBogota(ahora());
      return {
        codigo,
        valido: !revocado && !vencido,
        nombre: datos.nombre,
        cedulaEnmascarada: enmascararCedula(datos.cedula),
        curso: datos.curso,
        empresa: datos.empresa,
        fecha: datos.fecha,
        revocadoFecha: revocado && revocadoAt ? fechaBogota(new Date(revocadoAt)) : null,
        venceEl,
        empresaContratista: datos.empresa_contratista ?? null,
      };
    },

    deEmpresa,

    async pdfDeEmpresa(empresaId, codigo) {
      return pdfDe(await deEmpresa(empresaId, codigo));
    },

    async revocar(empresaId, codigo, motivo) {
      const certificado = await deEmpresa(empresaId, codigo);
      if (certificado.revocado) throw errores.certificadoYaRevocado();
      const revocadoAt = ahora().toISOString();
      if (!(await certificados.revocar(certificado.id, revocadoAt, motivo))) throw errores.certificadoYaRevocado();
      return { ...certificado, revocado: true, revocadoAt, revocadoMotivo: motivo };
    },
  };
}
