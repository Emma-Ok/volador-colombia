import {
  CATEGORIAS_PELIGRO,
  FechaExpedicionSchema,
  NIVELES_PELIGRO,
  REGLAS_ADMIN,
  RUTA_INGRESO_TRABAJADOR,
  TIPOS_TRABAJADOR,
  TrabajadorPayloadSchema,
  type AdminSesion,
  type CategoriaPeligro,
  type ConsolidadoPeligros,
  type Actividad,
  type ActividadAdmin,
  type CursoAdmin,
  type EstadoActividad,
  type EnlaceFormato,
  type EstadoTrabajador,
  type FormatoAdmin,
  type ProgramaAdmin,
  type FiltrosTrabajadores,
  type ImportacionResultado,
  type ListaTrabajadores,
  type NivelPeligro,
  type ResumenAdmin,
  type TipoTrabajador,
  type TrabajadorBasico,
  type TrabajadorDetalle,
  type TrabajadorPayloadValidado,
  API_ADMIN,
  audienciaDeTipo,
  tieneDatosSensibles,
} from '@volador/shared';
import { hmacSha256Hex } from '../lib/crypto.ts';
import { leerCsv, escribirCsv } from '../lib/csv.ts';
import { AppError, errores } from '../lib/errors.ts';
import { qrSvg } from '../lib/qr.ts';
import type {
  AdminSesionActiva,
  AuditoriaRepository,
  ConsultasAdminRepository,
  FormatosRepository,
  DatosTrabajador,
  EmpresasContratistasRepository,
  EntradaAuditoria,
  FilaCumplimiento,
  FilaImportacion,
  IdentificacionConTrabajador,
  PeligrosRepository,
  ProgramaEmpresa,
  ProgramasRepository,
  RegistroActividad,
} from '../puertos/index.ts';
import type { Certificado, TrabajadorCertificado } from '../puertos/certificados.ts';
import type { EvaluacionVersion, EvaluacionRepository, Intento } from '../puertos/evaluacion.ts';
import type { Curso, CursosRepository, ProgresoRepository, RegistroProgreso } from '../puertos/cursos.ts';
import type { TrabajadoresRepository } from '../puertos/acceso.ts';
import type { CertificadoService, PdfCertificado } from '../aplicacion/certificados.ts';
import { enmascararCedula, fechaBogota } from '../dominio/certificados.ts';
import { PLANTILLA_SST011_XLSX_BASE64 } from '../assets/plantillaSst011.ts';
import { base64ABytes } from './formatoPdf.ts';
import { nombreArchivoFormato, type PdfFormato } from './formatosService.ts';
import { filasMatriz, generarMatrizXlsx } from './matrizSociodemografica.ts';
import { aIdentificacionResumen } from './peligrosService.ts';
import { actividadDeEvaluacion, actividadesEnOrden, type Persona, type ProgramaService } from './programaService.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Misma regla que la función SQL `admin_estado_trabajadores`: completado = certificado del programa vigente. */
export function estadoTrabajador(input: {
  /** Alguna actividad del programa con registro (o un video con avance). */
  readonly actividadIniciada: boolean;
  readonly progreso: RegistroProgreso | null;
  readonly intentos: readonly Intento[];
  readonly identificacion: boolean;
  readonly certificado: Certificado | null;
}): EstadoTrabajador {
  if (input.certificado && !input.certificado.revocado) return 'completado';
  const sinActividad =
    !input.actividadIniciada &&
    (input.progreso?.segundosVistos ?? 0) === 0 &&
    input.intentos.length === 0 &&
    !input.identificacion &&
    !input.certificado;
  return sinActividad ? 'sin_iniciar' : 'en_progreso';
}

export function porcentajeCumplimiento(completados: number, total: number): number {
  return total === 0 ? 0 : Math.round((completados / total) * 1000) / 10;
}

function tipoValido(valor: string | null): TipoTrabajador | null {
  return (TIPOS_TRABAJADOR as readonly (string | null)[]).includes(valor) ? (valor as TipoTrabajador) : null;
}

/** Encabezados aceptados (sin tildes ni mayúsculas): `cedula,nombre,cargo,tipo`. */
const COLUMNAS_IMPORTACION = [
  'cedula',
  'nombre',
  'cargo',
  'tipo',
  'fecha_expedicion',
  // Perfil laboral (opcional): prellena y bloquea la encuesta sociodemográfica.
  'tipo_documento',
  'area',
  'sede',
  'fecha_ingreso',
  'relacion_laboral',
  'forma_vinculacion',
  // Contratistas (0012): su empresa contratista (nombre y NIT; se crea si no existe).
  'empresa_contratista',
  'nit',
] as const;

/** Columnas de texto del perfil laboral → clave de `FilaImportacion.perfil`. */
const PERFIL_CSV = {
  tipo_documento: 'tipoDocumento',
  area: 'area',
  sede: 'sede',
  relacion_laboral: 'relacionLaboral',
  forma_vinculacion: 'formaVinculacion',
} as const;

const fechaCalendarioValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
type ColumnaImportacion = (typeof COLUMNAS_IMPORTACION)[number];

/** `Fecha de expedición` / `fecha_expedicion` / `FECHA EXPEDICION` → `fecha_expedicion`. */
function normalizarEncabezado(valor: string): string {
  const base = valor.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_');
  const alias: Record<string, string> = {
    fecha_de_expedicion: 'fecha_expedicion',
    tipo_de_documento: 'tipo_documento',
    tipo_de_identificacion: 'tipo_documento',
    fecha_de_ingreso: 'fecha_ingreso',
    fecha_inicio_contrato: 'fecha_ingreso',
    forma_de_vinculacion: 'forma_vinculacion',
    sede_de_trabajo: 'sede',
    // Sin `empresa` ni `nit_empresa`: en las nóminas suelen ser la empresa propia (no la contratista).
    empresa_contratista_nombre: 'empresa_contratista',
    nit_contratista: 'nit',
    nit_empresa_contratista: 'nit',
  };
  return alias[base] ?? base;
}

/** `aaaa-mm-dd` o `dd/mm/aaaa` (como la muestra Excel en español) → `aaaa-mm-dd`; otro formato queda igual. */
export function normalizarFechaCsv(valor: string): string {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(valor.trim());
  return m ? `${m[3]}-${(m[2] ?? '').padStart(2, '0')}-${(m[1] ?? '').padStart(2, '0')}` : valor.trim();
}

const FilaImportacionSchema = TrabajadorPayloadSchema.omit({ fechaExpedicion: true });

/** Fila válida con su empresa contratista aún por resolver (nombre + NIT → id). */
export type FilaImportacionPreparada = FilaImportacion & {
  readonly empresaContratista?: { readonly nombre: string; readonly nit: string } | undefined;
  /** Línea del archivo (para reportar un error posterior a la validación, p. ej. sin programa de contratistas). */
  readonly linea: number;
};

/** NIT con dígitos, puntos y guion ("900.123.456-7"); los espacios se quitan. */
export function normalizarNit(valor: string): string | null {
  const nit = valor.replace(/\s+/g, '');
  return /^[0-9][0-9.-]{4,19}$/.test(nit) ? nit : null;
}

export interface ImportacionPreparada {
  readonly validas: readonly FilaImportacionPreparada[];
  readonly errores: ImportacionResultado['errores'];
}

/**
 * Valida un CSV `cedula,nombre,cargo,tipo` fila por fila (el número de fila es la línea del archivo). Una cédula
 * repetida dentro del archivo es error en la segunda aparición. El tipo acepta mayúsculas/minúsculas.
 */
export function prepararImportacion(csv: string): ImportacionPreparada {
  const filas = leerCsv(csv);
  const [encabezado, ...datos] = filas;
  if (!encabezado) throw new AppError(400, 'csv_vacio', 'El archivo no tiene filas.');

  const indices = new Map<ColumnaImportacion, number>();
  encabezado.campos.forEach((campo, i) => {
    const nombre = normalizarEncabezado(campo);
    if ((COLUMNAS_IMPORTACION as readonly string[]).includes(nombre)) indices.set(nombre as ColumnaImportacion, i);
  });
  if (!indices.has('cedula') || !indices.has('nombre') || !indices.has('tipo')) {
    throw new AppError(
      400,
      'csv_encabezado',
      'La primera fila debe ser el encabezado cedula,nombre,cargo,tipo (descarga la plantilla).',
    );
  }
  if (datos.length === 0) throw new AppError(400, 'csv_vacio', 'El archivo no tiene trabajadores (solo el encabezado).');
  if (datos.length > REGLAS_ADMIN.maxFilasCsv) {
    throw new AppError(400, 'csv_grande', `Máximo ${REGLAS_ADMIN.maxFilasCsv} trabajadores por archivo.`);
  }

  const valor = (fila: readonly string[], columna: ColumnaImportacion): string => {
    const i = indices.get(columna);
    return i === undefined ? '' : (fila[i] ?? '').trim();
  };

  const validas: FilaImportacionPreparada[] = [];
  const erroresFila: { fila: number; cedula: string | null; mensaje: string }[] = [];
  const vistas = new Map<string, number>();
  for (const { linea, campos } of datos) {
    const tipoTexto = valor(campos, 'tipo');
    const tipo = TIPOS_TRABAJADOR.find((t) => t.toLowerCase() === tipoTexto.toLowerCase()) ?? tipoTexto;
    const parsed = FilaImportacionSchema.safeParse({
      cedula: valor(campos, 'cedula'),
      nombre: valor(campos, 'nombre'),
      cargo: valor(campos, 'cargo'),
      tipo,
    });
    const cedulaTexto = valor(campos, 'cedula') || null;
    if (!parsed.success) {
      erroresFila.push({ fila: linea, cedula: cedulaTexto, mensaje: parsed.error.issues[0]?.message ?? 'Fila inválida.' });
      continue;
    }
    // Fecha opcional: vacía no cambia la registrada; con valor, debe ser válida.
    const fechaTexto = valor(campos, 'fecha_expedicion');
    const fecha = fechaTexto ? FechaExpedicionSchema.safeParse(normalizarFechaCsv(fechaTexto)) : null;
    if (fecha && !fecha.success) {
      erroresFila.push({
        fila: linea,
        cedula: cedulaTexto,
        mensaje: `Fecha de expedición inválida (usa aaaa-mm-dd o dd/mm/aaaa). ${fecha.error.issues[0]?.message ?? ''}`.trim(),
      });
      continue;
    }
    // Perfil laboral (opcional): texto de hasta 120 caracteres; la fecha de ingreso, una fecha válida.
    const perfil: { -readonly [K in keyof NonNullable<FilaImportacion['perfil']>]?: string } = {};
    let errorPerfil: string | null = null;
    for (const [columna, clave] of Object.entries(PERFIL_CSV) as [keyof typeof PERFIL_CSV, (typeof PERFIL_CSV)[keyof typeof PERFIL_CSV]][]) {
      const texto = valor(campos, columna);
      if (texto.length > 120) errorPerfil = `El campo ${columna} es muy largo (máx. 120 caracteres).`;
      else if (texto) perfil[clave] = texto;
    }
    const ingresoTexto = valor(campos, 'fecha_ingreso');
    if (ingresoTexto) {
      const ingreso = normalizarFechaCsv(ingresoTexto);
      if (fechaCalendarioValida(ingreso)) perfil.fechaIngreso = ingreso;
      else errorPerfil = 'Fecha de ingreso inválida (usa aaaa-mm-dd o dd/mm/aaaa).';
    }
    if (errorPerfil) {
      erroresFila.push({ fila: linea, cedula: cedulaTexto, mensaje: errorPerfil });
      continue;
    }
    // Empresa contratista (solo contratistas): nombre y NIT juntos. En una fila de tipo Trabajador se ignoran
    // (no se rechaza la fila: la columna puede venir llena para toda la nómina).
    const esContratista = parsed.data.tipo === 'Contratista';
    const empresaTexto = esContratista ? valor(campos, 'empresa_contratista') : '';
    const nitTexto = esContratista ? valor(campos, 'nit') : '';
    let empresaContratista: FilaImportacionPreparada['empresaContratista'];
    if (empresaTexto || nitTexto) {
      const nit = normalizarNit(nitTexto);
      const error =
        !empresaTexto || !nitTexto
            ? 'La empresa contratista necesita nombre y NIT.'
            : empresaTexto.length > 160
              ? 'El nombre de la empresa contratista es muy largo (máx. 160 caracteres).'
              : !nit
                ? 'NIT inválido (solo números, puntos y guion; p. ej. 900.123.456-7).'
                : null;
      if (error || !nit) {
        erroresFila.push({ fila: linea, cedula: cedulaTexto, mensaje: error ?? 'NIT inválido.' });
        continue;
      }
      empresaContratista = { nombre: empresaTexto, nit };
    }
    const repetida = vistas.get(parsed.data.cedula);
    if (repetida !== undefined) {
      erroresFila.push({ fila: linea, cedula: parsed.data.cedula, mensaje: `Cédula repetida (ya está en la fila ${repetida}).` });
      continue;
    }
    vistas.set(parsed.data.cedula, linea);
    validas.push({
      linea,
      ...parsed.data,
      ...(empresaContratista ? { empresaContratista } : {}),
      ...(fecha?.success ? { fechaExpedicion: fecha.data } : {}),
      ...(Object.keys(perfil).length > 0 ? { perfil } : {}),
    });
  }
  return { validas, errores: erroresFila };
}

const PESO_NIVEL: Record<NivelPeligro, number> = { bajo: 1, medio: 2, alto: 3 };

/** El más reportado; en empate, el más alto (criterio conservador para la matriz). */
export function nivelPredominante(niveles: Readonly<Record<NivelPeligro, number>>): NivelPeligro {
  return [...NIVELES_PELIGRO].sort((a, b) => niveles[b] - niveles[a] || PESO_NIVEL[b] - PESO_NIVEL[a])[0] ?? 'bajo';
}

/** Consolidado por categoría (orden GTC 45) y peligro (más reportado primero), y la lista de reportes. */
export function consolidarPeligros(
  identificaciones: readonly IdentificacionConTrabajador[],
): Omit<ConsolidadoPeligros, 'curso'> {
  const porPeligro = new Map<
    string,
    { categoria: CategoriaPeligro; nombre: string; conteo: number; niveles: Record<NivelPeligro, number> }
  >();
  for (const identificacion of identificaciones) {
    for (const item of identificacion.items) {
      const actual = porPeligro.get(item.peligroId) ?? {
        categoria: item.categoria,
        nombre: item.peligro,
        conteo: 0,
        niveles: { bajo: 0, medio: 0, alto: 0 },
      };
      actual.conteo++;
      actual.niveles[item.nivelPercibido]++;
      porPeligro.set(item.peligroId, actual);
    }
  }
  const categorias = CATEGORIAS_PELIGRO.map((categoria) => {
    const peligros = [...porPeligro.entries()]
      .filter(([, p]) => p.categoria === categoria)
      .map(([peligroId, p]) => ({
        peligroId,
        nombre: p.nombre,
        conteo: p.conteo,
        niveles: p.niveles,
        nivelPredominante: nivelPredominante(p.niveles),
      }))
      .sort((a, b) => b.conteo - a.conteo || a.nombre.localeCompare(b.nombre, 'es'));
    return { categoria, total: peligros.reduce((suma, p) => suma + p.conteo, 0), peligros };
  }).filter((c) => c.total > 0);

  return {
    totalReportes: identificaciones.length,
    categorias,
    reportes: identificaciones.map((i) => ({
      trabajadorId: i.trabajadorId,
      nombre: i.trabajador.nombre,
      cedula: i.trabajador.cedula,
      cargo: i.trabajador.cargo,
      area: i.area,
      actividad: i.actividad,
      fecha: i.createdAt,
      peligros: i.items.length,
      nivelMaximo: i.items.reduce<NivelPeligro>(
        (max, item) => (PESO_NIVEL[item.nivelPercibido] > PESO_NIVEL[max] ? item.nivelPercibido : max),
        'bajo',
      ),
    })),
  };
}

const ETIQUETA_ESTADO: Record<EstadoTrabajador, string> = {
  sin_iniciar: 'Sin iniciar',
  en_progreso: 'En progreso',
  completado: 'Completado',
};

const ETIQUETA_ACTIVIDAD: Record<Exclude<EstadoActividad['estado'], 'completada'>, string> = {
  pendiente: 'Pendiente',
  en_progreso: 'En progreso',
};

/** Encabezado de la columna de una actividad: "SST-FOR-093 Formato de evaluación". */
export function columnaActividad(actividad: Pick<Actividad, 'codigo' | 'titulo'>): string {
  return actividad.codigo ? `${actividad.codigo} ${actividad.titulo}` : actividad.titulo;
}

/**
 * Exportación de cumplimiento: una fila por trabajador y una columna por actividad del programa (fecha de
 * completado en Bogotá, "En progreso" o "Pendiente").
 */
export function csvCumplimiento(
  filas: readonly FilaCumplimiento[],
  programa: Pick<ProgramaEmpresa, 'nombre' | 'proyecto'> | null,
  actividades: readonly Actividad[],
  registros: readonly RegistroActividad[],
): string {
  const porTrabajador = new Map<string, Map<string, RegistroActividad>>();
  for (const r of registros) {
    const propios = porTrabajador.get(r.trabajadorId) ?? new Map<string, RegistroActividad>();
    propios.set(r.actividadId, r);
    porTrabajador.set(r.trabajadorId, propios);
  }
  const nombrePrograma = programa ? [programa.nombre, programa.proyecto].filter(Boolean).join(' · ') : '';
  return escribirCsv(
    [
      'Cédula',
      'Nombre',
      'Cargo',
      'Tipo',
      'Programa',
      'Estado',
      'Actividades completadas',
      ...actividades.map(columnaActividad),
      '% video',
      'Intentos usados',
      'Mejor puntaje',
      'Identificación de peligros',
      'Código certificado',
      'Fecha certificado',
      'Certificado revocado',
    ],
    filas.map((f) => {
      const propios = porTrabajador.get(f.trabajadorId);
      return [
        f.cedula,
        f.nombre,
        f.cargo,
        f.tipo,
        nombrePrograma,
        ETIQUETA_ESTADO[f.estado],
        `${f.actividadesCompletadas}/${f.actividadesTotal}`,
        ...actividades.map((a) => {
          const r = propios?.get(a.id);
          if (r?.estado === 'completada' && r.completadaAt) return fechaBogota(new Date(r.completadaAt));
          return ETIQUETA_ACTIVIDAD[r?.estado === 'en_progreso' ? 'en_progreso' : 'pendiente'];
        }),
        // Coma decimal, como lo espera Excel en español.
        String(f.porcentajeVideo).replace('.', ','),
        f.intentosUsados,
        f.mejorPuntaje !== null && f.totalPreguntas !== null ? `${f.mejorPuntaje}/${f.totalPreguntas}` : '',
        f.peligros,
        f.certificadoCodigo,
        f.certificadoFecha,
        f.certificadoCodigo ? f.certificadoRevocado : '',
      ];
    }),
  );
}

/** Exportación de peligros (una fila por peligro reportado): insumo para la matriz de peligros (GTC 45). */
export function csvPeligros(identificaciones: readonly IdentificacionConTrabajador[]): string {
  return escribirCsv(
    [
      'Fecha',
      'Cédula',
      'Nombre',
      'Cargo',
      'Área',
      'Actividad',
      'Categoría (GTC 45)',
      'Peligro',
      'Descripción',
      'Nivel percibido',
      'Control sugerido',
      'Observaciones',
    ],
    identificaciones.flatMap((i) =>
      i.items.map((item) => [
        fechaBogota(new Date(i.createdAt)),
        i.trabajador.cedula,
        i.trabajador.nombre,
        i.trabajador.cargo,
        i.area,
        i.actividad,
        item.categoria,
        item.peligro,
        item.descripcion,
        item.nivelPercibido,
        item.controlSugerido,
        i.observaciones,
      ]),
    ),
  );
}

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdminServiceDeps {
  readonly cursos: CursosRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  readonly consultas: ConsultasAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly certificado: CertificadoService;
  readonly programas: ProgramasRepository;
  readonly programa: ProgramaService;
  readonly formatos: FormatosRepository;
  readonly empresasContratistas: EmpresasContratistasRepository;
  readonly ahora: () => Date;
  readonly publicSiteUrl: string;
  /** Clave de los enlaces firmados a los formatos (secreto del backend). */
  readonly claveEnlaces: string;
}

/** Código del formato de la encuesta cuya matriz descarga el panel. */
export const CODIGO_MATRIZ_SOCIODEMOGRAFICA = 'SST-FOR-011';

export interface ArchivoXlsx {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

export interface ArchivoCsv {
  readonly contenido: string;
  readonly nombreArchivo: string;
}

export interface AdminService {
  me(admin: AdminSesionActiva): AdminSesion;
  resumen(admin: AdminSesionActiva): Promise<ResumenAdmin>;
  listar(admin: AdminSesionActiva, filtros: FiltrosTrabajadores): Promise<ListaTrabajadores>;
  detalle(admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle>;
  crear(admin: AdminSesionActiva, payload: TrabajadorPayloadValidado): Promise<TrabajadorBasico>;
  editar(admin: AdminSesionActiva, trabajadorId: string, cambios: Partial<DatosTrabajador>): Promise<TrabajadorBasico>;
  importar(admin: AdminSesionActiva, csv: string): Promise<ImportacionResultado>;
  /**
   * Reinducción: video de la evaluación en cero e intentos archivados (esas actividades y su asistencia vuelven a
   * pendiente). NO borra el certificado, los formatos firmados ni la identificación de peligros.
   */
  reiniciar(admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle>;
  revocar(admin: AdminSesionActiva, codigo: string, motivo: string): Promise<void>;
  pdf(admin: AdminSesionActiva, codigo: string): Promise<PdfCertificado>;
  exportarCumplimiento(admin: AdminSesionActiva): Promise<ArchivoCsv>;
  exportarPeligros(admin: AdminSesionActiva): Promise<ArchivoCsv>;
  /**
   * Matriz SST-FOR-011 (.xlsx sobre la plantilla oficial), una fila por trabajador de la empresa. Lleva datos
   * sensibles: solo el rol `sst` (la negación también queda en audit_log).
   */
  matrizSociodemografica(admin: AdminSesionActiva): Promise<ArchivoXlsx>;
  consolidadoPeligros(admin: AdminSesionActiva): Promise<ConsolidadoPeligros>;
  qrAcceso(admin: AdminSesionActiva): string;
  /**
   * Enlace firmado de vida corta al PDF de un formato enviado. Si el formato tiene datos de salud, solo el rol
   * `sst` (los demás → 403). Toda consulta, permitida o negada, queda en `audit_log`.
   */
  enlaceFormato(admin: AdminSesionActiva, trabajadorId: string, formatoId: string): Promise<EnlaceFormato>;
  /** El PDF de un enlace firmado: vigente, del mismo admin y de su empresa (si no, 404). */
  archivoFormato(admin: AdminSesionActiva, token: string): Promise<PdfFormato>;
}

/** Comparación en tiempo constante de dos hex de igual largo. */
export function igualesHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferencia === 0;
}

/** Curso de la evaluación con la configuración de una versión (la publicada o la del trabajador). */
function aCursoAdmin(curso: Curso | null, version: EvaluacionVersion | null): CursoAdmin | null {
  return (
    curso && {
      id: curso.id,
      titulo: curso.titulo,
      maxIntentos: version?.maxIntentos ?? 0,
      notaMinima: version?.notaMinima ?? 0,
      preguntasPorIntento: version?.preguntasPorIntento ?? 0,
      requierePeligros: curso.requierePeligros,
    }
  );
}

function aProgramaAdmin(programa: ProgramaEmpresa | null): ProgramaAdmin | null {
  return (
    programa && {
      id: programa.id,
      nombre: programa.nombre,
      proyecto: programa.proyecto,
      actividades: programa.secciones.reduce((n, s) => n + s.actividades.length, 0),
    }
  );
}

/** El trabajador visto desde el panel, con su audiencia (programa) según su tipo. */
function personaDe(t: TrabajadorCertificado): Persona {
  return { trabajadorId: t.id, empresaId: t.empresaId, audiencia: audienciaDeTipo(t.tipo) };
}

function aBasico(t: TrabajadorCertificado): TrabajadorBasico {
  return {
    id: t.id,
    cedula: t.cedula,
    nombre: t.nombre,
    cargo: t.cargo,
    tipo: tipoValido(t.tipo),
    fechaExpedicion: t.fechaExpedicion,
  };
}

export function createAdminService(deps: AdminServiceDeps): AdminService {
  const { cursos, trabajadores, progreso, evaluacion, peligros, consultas, auditoria, certificado, programas, programa, formatos, ahora } = deps;
  const { empresasContratistas } = deps;

  /**
   * El panel mide el programa activo de la empresa. Su "curso principal" es el de la evaluación del programa: de
   * él salen el % del video, los intentos, la identificación de peligros y el reinicio.
   */
  async function contexto(
    empresaId: string,
  ): Promise<{ programa: ProgramaEmpresa | null; curso: Curso | null; version: EvaluacionVersion | null }> {
    const activo = await programas.findActivoDeEmpresa(empresaId, 'trabajador');
    const evaluacionDelPrograma = activo && actividadDeEvaluacion(actividadesEnOrden(activo));
    const curso = evaluacionDelPrograma ? await cursos.findActivoDeEmpresa(evaluacionDelPrograma.cursoId, empresaId) : null;
    const version = curso ? await evaluacion.findVersionPublicada(curso.id) : null;
    return { programa: activo, curso, version };
  }

  /** Versión de la evaluación del trabajador (la asignada; si no empezó, la publicada). */
  async function versionDe(trabajadorId: string, curso: Curso | null, publicada: EvaluacionVersion | null) {
    if (!curso) return null;
    const asignada = await evaluacion.findAsignacion(trabajadorId, curso.id);
    return asignada && asignada !== publicada?.id ? evaluacion.findVersion(asignada) : publicada;
  }

  async function cursoPrincipal(empresaId: string): Promise<Curso | null> {
    return (await contexto(empresaId)).curso;
  }

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
  }

  /** Marcar a alguien como Contratista exige el programa de contratistas publicado (si no, queda sin recorrido). */
  async function exigirProgramaContratistas(admin: AdminSesionActiva): Promise<void> {
    if (!(await programas.findActivoDeEmpresa(admin.empresaId, 'contratista'))) throw errores.sinProgramaContratistas();
  }

  async function trabajadorDe(admin: AdminSesionActiva, id: string): Promise<TrabajadorCertificado> {
    const trabajador = await trabajadores.findDeEmpresa(id, admin.empresaId);
    if (!trabajador) throw errores.trabajadorNoEncontrado();
    return trabajador;
  }

  function urlAcceso(admin: AdminSesionActiva): string {
    return `${deps.publicSiteUrl.replace(/\/+$/, '')}${RUTA_INGRESO_TRABAJADOR}?empresa=${encodeURIComponent(admin.codigoEmpresa)}`;
  }

  async function detalle(admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle> {
    const trabajador = await trabajadorDe(admin, trabajadorId);
    const { curso, version: publicada } = await contexto(admin.empresaId);
    const [calculo, registro, intentos, identificacion, revision, version] = await Promise.all([
      programa.consultar(personaDe(trabajador)),
      curso ? progreso.find(trabajador.id, curso.id) : Promise.resolve(null),
      curso ? evaluacion.listIntentos(trabajador.id, curso.id) : Promise.resolve([]),
      curso ? peligros.findIdentificacion(trabajador.id, curso.id) : Promise.resolve(null),
      curso ? evaluacion.listRespuestasParaRevision(trabajador.id, curso.id) : Promise.resolve([]),
      versionDe(trabajador.id, curso, publicada),
    ]);
    const emitido = calculo?.certificado ?? null;
    const formatosDelPrograma = await formatosDe(trabajador.id, admin.empresaId, calculo?.actividades ?? []);
    const seccionDe = new Map(calculo?.programa.secciones.flatMap((s) => s.actividades.map((a) => [a.id, s.nombre] as const)));
    const estadoDe = new Map(calculo?.estados.map((e) => [e.actividadId, e]));
    const actividades: ActividadAdmin[] = (calculo?.actividades ?? []).map((a) => {
      const e = estadoDe.get(a.id);
      return {
        id: a.id,
        seccion: seccionDe.get(a.id) ?? '',
        codigo: a.codigo,
        titulo: a.titulo,
        tipo: a.tipo,
        estado: e?.estado ?? 'pendiente',
        bloqueada: e?.bloqueada ?? false,
        completadaAt: e?.completadaAt ?? null,
        pasos: e?.pasos ?? null,
      };
    });
    return {
      trabajador: aBasico(trabajador),
      programa: aProgramaAdmin(calculo?.programa ?? null),
      actividades,
      curso: aCursoAdmin(curso, version),
      estado: estadoTrabajador({
        actividadIniciada: actividades.some((a) => a.estado !== 'pendiente'),
        progreso: registro,
        intentos,
        identificacion: identificacion !== null,
        certificado: emitido,
      }),
      progreso: registro && {
        porcentaje: registro.porcentaje,
        segundosVistos: registro.segundosVistos,
        completadoAt: registro.completadoAt,
        actualizadoAt: registro.updatedAt,
      },
      intentos: intentos
        .filter((i) => i.finalizadoAt !== null || !i.archivado)
        .map((i) => ({
          id: i.id,
          iniciadoAt: i.iniciadoAt,
          finalizadoAt: i.finalizadoAt,
          puntaje: i.puntaje,
          total: i.total,
          aprobado: i.aprobado,
          archivado: i.archivado,
        })),
      revision: revision.map(({ preguntaId, enunciado, texto, opciones, respondidaAt }) => ({
        preguntaId,
        enunciado,
        texto,
        opciones: [...opciones],
        respondidaAt,
      })),
      identificacion: identificacion && aIdentificacionResumen(identificacion),
      formatos: formatosDelPrograma,
      certificado: emitido && {
        codigo: emitido.codigo,
        fecha: emitido.datos.fecha,
        emitidoAt: emitido.emitidoAt,
        puntaje: emitido.datos.puntaje,
        total: emitido.datos.total,
        revocado: emitido.revocado,
        revocadoAt: emitido.revocadoAt,
        revocadoMotivo: emitido.revocadoMotivo,
      },
    };
  }

  /** Formatos digitales del programa con la fecha de envío (nunca las respuestas: esas van solo en el PDF). */
  async function formatosDe(trabajadorId: string, empresaId: string, actividades: readonly Actividad[]): Promise<FormatoAdmin[]> {
    const ids = [...new Set(actividades.flatMap((a) => (a.tipo === 'formato' && a.formatoId ? [a.formatoId] : [])))];
    const enviados = new Map((ids.length > 0 ? await formatos.listEnviados(trabajadorId) : []).map((e) => [e.formatoId, e]));
    const filas = await Promise.all(
      ids.map(async (id) => {
        const [definicion, respuesta] = await Promise.all([
          formatos.findFormato(id, empresaId),
          enviados.has(id) ? formatos.findRespuesta(trabajadorId, id) : Promise.resolve(null),
        ]);
        return definicion && {
          formatoId: definicion.id,
          codigo: definicion.codigo,
          titulo: definicion.titulo,
          sensible: tieneDatosSensibles(definicion.esquema),
          enviadoAt: respuesta?.enviadoAt ?? null,
          hash: respuesta?.hashSha256 ?? null,
        };
      }),
    );
    return filas.filter((f): f is FormatoAdmin => f !== null);
  }

  /** Enlace firmado: `<trabajador>.<formato>.<vence (s)>.<HMAC>`; el HMAC incluye al admin (no sirve a otro). */
  async function firmaEnlace(adminId: string, trabajadorId: string, formatoId: string, vence: number): Promise<string> {
    return hmacSha256Hex(deps.claveEnlaces, `formato:${adminId}:${trabajadorId}:${formatoId}:${vence}`);
  }

  /** Respuesta enviada de un trabajador y formato de la empresa del admin (404 si algo no es de su empresa). */
  async function respuestaDe(admin: AdminSesionActiva, trabajadorId: string, formatoId: string) {
    const trabajador = await trabajadorDe(admin, trabajadorId);
    const formato = await formatos.findFormato(formatoId, admin.empresaId);
    if (!formato) throw errores.formatoNoEnviado();
    const respuesta = await formatos.findRespuesta(trabajador.id, formato.id);
    if (!respuesta) throw errores.formatoNoEnviado();
    return { trabajador, formato, respuesta };
  }

  const sufijoArchivo = (admin: AdminSesionActiva) => `${admin.codigoEmpresa.toLowerCase()}-${fechaBogota(ahora())}`;

  return {
    me(admin) {
      return {
        adminId: admin.adminId,
        email: admin.email,
        nombre: admin.nombre,
        empresaId: admin.empresaId,
        empresaNombre: admin.empresaNombre,
        codigoEmpresa: admin.codigoEmpresa,
        rol: admin.rol,
        urlAcceso: urlAcceso(admin),
      };
    },

    async resumen(admin) {
      const { programa: activo, curso, version } = await contexto(admin.empresaId);
      const [conteos, sinFechaExpedicion] = await Promise.all([
        consultas.resumen(admin.empresaId, activo?.id ?? null),
        trabajadores.contarSinFechaExpedicion(admin.empresaId),
      ]);
      return {
        programa: aProgramaAdmin(activo),
        curso: aCursoAdmin(curso, version),
        ...conteos,
        porcentajeCumplimiento: porcentajeCumplimiento(conteos.completados, conteos.trabajadores),
        sinFechaExpedicion,
      };
    },

    async listar(admin, filtros) {
      const activo = await programas.findActivoDeEmpresa(admin.empresaId, 'trabajador');
      const porPagina = REGLAS_ADMIN.porPagina;
      const { filas, total } = await consultas.listar({
        empresaId: admin.empresaId,
        programaId: activo?.id ?? null,
        buscar: filtros.buscar,
        estado: filtros.estado,
        tipo: filtros.tipo,
        formatosPendientes: filtros.formatosPendientes,
        limite: porPagina,
        offset: (filtros.pagina - 1) * porPagina,
      });
      const sinFecha = await trabajadores.idsSinFechaExpedicion(
        admin.empresaId,
        filas.map((f) => f.trabajadorId),
      );
      return {
        filas: filas.map((f) => ({
          id: f.trabajadorId,
          cedula: f.cedula,
          nombre: f.nombre,
          cargo: f.cargo,
          tipo: f.tipo,
          estado: f.estado,
          actividadesCompletadas: f.actividadesCompletadas,
          actividadesTotal: f.actividadesTotal,
          porcentajeVideo: f.porcentajeVideo,
          videoCompletado: f.videoCompletado,
          intentosUsados: f.intentosUsados,
          mejorPuntaje: f.mejorPuntaje,
          totalPreguntas: f.totalPreguntas,
          peligros: f.peligros,
          certificadoCodigo: f.certificadoCodigo,
          certificadoFecha: f.certificadoFecha,
          certificadoRevocado: f.certificadoRevocado,
          sinFechaExpedicion: sinFecha.has(f.trabajadorId),
        })),
        total,
        pagina: filtros.pagina,
        porPagina,
      };
    },

    detalle,

    async crear(admin, payload) {
      if (payload.tipo === 'Contratista') await exigirProgramaContratistas(admin);
      const creado = await trabajadores.crear(admin.empresaId, payload);
      if (creado === 'cedula_duplicada') throw errores.cedulaDuplicada();
      await auditar(admin, { accion: 'crear_trabajador', entidad: 'trabajador', entidadId: creado.id, detalle: { cedula: enmascararCedula(creado.cedula) } });
      return aBasico(creado);
    },

    async editar(admin, trabajadorId, cambios) {
      const anterior = await trabajadorDe(admin, trabajadorId);
      if (cambios.tipo === 'Contratista' && anterior.tipo !== 'Contratista') await exigirProgramaContratistas(admin);
      const actualizado = await trabajadores.actualizar(anterior.id, admin.empresaId, cambios);
      if (actualizado === 'cedula_duplicada') throw errores.cedulaDuplicada();
      if (!actualizado) throw errores.trabajadorNoEncontrado();
      await auditar(admin, {
        accion: 'editar_trabajador',
        entidad: 'trabajador',
        entidadId: actualizado.id,
        detalle: {
          campos: Object.keys(cambios).join(','),
          cedulaAnterior: enmascararCedula(anterior.cedula),
          cedula: enmascararCedula(actualizado.cedula),
        },
      });
      return aBasico(actualizado);
    },

    async importar(admin, csv) {
      const preparacion = prepararImportacion(csv);
      // Sin programa de contratistas publicado, las filas Contratista no se importan (cada una con su error).
      const sinPrograma =
        preparacion.validas.some((f) => f.tipo === 'Contratista') && !(await programas.findActivoDeEmpresa(admin.empresaId, 'contratista'));
      const preparadas = sinPrograma ? preparacion.validas.filter((f) => f.tipo !== 'Contratista') : preparacion.validas;
      const erroresFila = sinPrograma
        ? [
            ...preparacion.errores,
            ...preparacion.validas
              .filter((f) => f.tipo === 'Contratista')
              .map((f) => ({ fila: f.linea, cedula: f.cedula, mensaje: errores.sinProgramaContratistas().message })),
          ].sort((a, b) => a.fila - b.fila)
        : preparacion.errores;
      // Empresas contratistas nuevas (por NIT; manda el nombre de la primera fila) y el id de cada una.
      const porNit = new Map<string, { readonly nombre: string; readonly nit: string }>();
      for (const f of preparadas) if (f.empresaContratista && !porNit.has(f.empresaContratista.nit)) porNit.set(f.empresaContratista.nit, f.empresaContratista);
      const ids = porNit.size > 0 ? await empresasContratistas.asegurar(admin.empresaId, [...porNit.values()]) : new Map<string, string>();
      const validas: FilaImportacion[] = preparadas.map(({ empresaContratista, linea: _linea, ...fila }) => {
        const id = empresaContratista && ids.get(empresaContratista.nit);
        return id ? { ...fila, empresaContratistaId: id } : fila;
      });
      const existentes = await trabajadores.listCedulas(admin.empresaId);
      if (validas.length > 0) await trabajadores.upsertMuchos(admin.empresaId, validas);
      const actualizados = validas.filter((v) => existentes.has(v.cedula)).length;
      const resultado = { creados: validas.length - actualizados, actualizados, errores: erroresFila };
      await auditar(admin, {
        accion: 'importar_trabajadores',
        entidad: 'trabajador',
        entidadId: null,
        detalle: { creados: resultado.creados, actualizados, errores: erroresFila.length },
      });
      return resultado;
    },

    async reiniciar(admin, trabajadorId) {
      const trabajador = await trabajadorDe(admin, trabajadorId);
      const curso = await cursoPrincipal(admin.empresaId);
      if (!curso) throw errores.sinCurso();
      await progreso.reiniciar(trabajador.id, curso.id, ahora().toISOString());
      await evaluacion.archivarIntentos(trabajador.id, curso.id);
      // El video y la evaluación (y la asistencia que depende del video) vuelven a pendiente en el programa.
      await programa.sincronizar(personaDe(trabajador));
      await auditar(admin, { accion: 'reiniciar_trabajador', entidad: 'trabajador', entidadId: trabajador.id, detalle: { cursoId: curso.id } });
      return detalle(admin, trabajador.id);
    },

    async revocar(admin, codigo, motivo) {
      const revocado = await certificado.revocar(admin.empresaId, codigo, motivo);
      await auditar(admin, {
        accion: 'revocar_certificado',
        entidad: 'certificado',
        // El id, no el código: la auditoría no guarda códigos de certificado.
        entidadId: revocado.id,
        detalle: { motivo, trabajadorId: revocado.trabajadorId },
      });
    },

    pdf(admin, codigo) {
      return certificado.pdfDeEmpresa(admin.empresaId, codigo);
    },

    async exportarCumplimiento(admin) {
      const activo = await programas.findActivoDeEmpresa(admin.empresaId, 'trabajador');
      const actividades = activo ? actividadesEnOrden(activo) : [];
      // Columnas = actividades publicadas; el avance se lee por su clave (estable entre versiones) para incluir a
      // quienes siguen en una versión anterior.
      const claves = actividades.flatMap((a) => {
        const clave = activo?.claves[a.id];
        return clave ? [clave] : [];
      });
      const idPorClave = new Map(actividades.map((a) => [activo?.claves[a.id] ?? a.id, a.id]));
      const [{ filas }, porClave] = await Promise.all([
        consultas.listar({ empresaId: admin.empresaId, programaId: activo?.id ?? null }),
        claves.length > 0 ? programas.listProgresoDeClaves(claves) : Promise.resolve([]),
      ]);
      const registros = porClave.flatMap(({ clave, ...r }) => {
        const actividadId = idPorClave.get(clave);
        return actividadId ? [{ ...r, actividadId }] : [];
      });
      await auditar(admin, { accion: 'exportar_cumplimiento', entidad: 'exportacion', entidadId: null, detalle: { filas: filas.length } });
      return {
        contenido: csvCumplimiento(filas, activo, actividades, registros),
        nombreArchivo: `cumplimiento-${sufijoArchivo(admin)}.csv`,
      };
    },

    async exportarPeligros(admin) {
      const curso = await cursoPrincipal(admin.empresaId);
      const identificaciones = curso ? await peligros.listIdentificaciones(admin.empresaId, curso.id) : [];
      await auditar(admin, {
        accion: 'exportar_peligros',
        entidad: 'exportacion',
        entidadId: null,
        detalle: { reportes: identificaciones.length },
      });
      return { contenido: csvPeligros(identificaciones), nombreArchivo: `peligros-${sufijoArchivo(admin)}.csv` };
    },

    async matrizSociodemografica(admin) {
      if (admin.rol !== 'sst') {
        await auditar(admin, { accion: 'matriz_denegada', entidad: 'exportacion', entidadId: null, detalle: { rol: admin.rol } });
        throw errores.datosSensibles();
      }
      const formato = await formatos.findFormatoPorCodigo(admin.empresaId, CODIGO_MATRIZ_SOCIODEMOGRAFICA);
      if (!formato) throw errores.matrizNoDisponible();
      const [trabajadoresEmpresa, respuestas] = await Promise.all([
        formatos.listTrabajadoresConPerfil(admin.empresaId),
        formatos.listRespuestasDeFormato(formato.id),
      ]);
      const filas = filasMatriz(
        formato.esquema,
        trabajadoresEmpresa,
        new Map(respuestas.map((r) => [r.trabajadorId, r.datos])),
        admin.empresaNombre,
        fechaBogota(ahora()),
      );
      const contenido = generarMatrizXlsx(base64ABytes(PLANTILLA_SST011_XLSX_BASE64), formato.esquema, filas);
      await auditar(admin, {
        accion: 'exportar_matriz_sociodemografica',
        entidad: 'exportacion',
        entidadId: null,
        detalle: { filas: filas.length, respondidas: respuestas.length },
      });
      return { contenido, nombreArchivo: `SST-FOR-011-matriz-sociodemografica-${sufijoArchivo(admin)}.xlsx` };
    },

    async consolidadoPeligros(admin) {
      const { curso, version } = await contexto(admin.empresaId);
      const identificaciones = curso ? await peligros.listIdentificaciones(admin.empresaId, curso.id) : [];
      return { curso: aCursoAdmin(curso, version), ...consolidarPeligros(identificaciones) };
    },

    qrAcceso(admin) {
      return qrSvg(urlAcceso(admin), `Acceso a la capacitación de ${admin.empresaNombre}`);
    },

    async enlaceFormato(admin, trabajadorId, formatoId) {
      const { trabajador, formato, respuesta } = await respuestaDe(admin, trabajadorId, formatoId);
      const sensible = tieneDatosSensibles(formato.esquema);
      const detalle = { codigo: formato.codigo, sensible, rol: admin.rol };
      if (sensible && admin.rol !== 'sst') {
        await auditar(admin, { accion: 'formato_denegado', entidad: 'formatos_respuestas', entidadId: respuesta.id, detalle });
        throw errores.datosSensibles();
      }
      const segundos = REGLAS_ADMIN.segundosEnlaceFormato;
      const vence = Math.floor(ahora().getTime() / 1000) + segundos;
      const token = `${trabajador.id}.${formato.id}.${vence}.${await firmaEnlace(admin.adminId, trabajador.id, formato.id, vence)}`;
      await auditar(admin, { accion: 'formato_consultado', entidad: 'formatos_respuestas', entidadId: respuesta.id, detalle });
      return { url: API_ADMIN.formatoArchivo(token), expiraEnSegundos: segundos };
    },

    async archivoFormato(admin, token) {
      const [trabajadorId, formatoId, venceTexto, firma] = token.split('.');
      const vence = Number(venceTexto);
      const vigente =
        trabajadorId !== undefined &&
        formatoId !== undefined &&
        firma !== undefined &&
        Number.isInteger(vence) &&
        vence >= Math.floor(ahora().getTime() / 1000) &&
        igualesHex(firma, await firmaEnlace(admin.adminId, trabajadorId, formatoId, vence));
      if (!vigente) throw errores.enlaceVencido();
      const { trabajador, formato, respuesta } = await respuestaDe(admin, trabajadorId, formatoId);
      // El rol se vuelve a comprobar: un enlace no sobrevive a un cambio de rol.
      if (tieneDatosSensibles(formato.esquema) && admin.rol !== 'sst') throw errores.datosSensibles();
      const contenido = await formatos.descargarArchivo(respuesta.pdfPath);
      if (!contenido) throw errores.formatoNoEnviado();
      return { contenido, nombreArchivo: nombreArchivoFormato(formato.codigo, trabajador.cedula) };
    },
  };
}
