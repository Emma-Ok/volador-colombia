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
  type EstadoTrabajador,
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
} from '@volador/shared';
import { leerCsv, escribirCsv } from '../lib/csv.ts';
import { AppError, errores } from '../lib/errors.ts';
import { qrSvg } from '../lib/qr.ts';
import type {
  AdminSesionActiva,
  AuditoriaRepository,
  Certificado,
  ConsultasAdminRepository,
  Curso,
  CursosRepository,
  DatosTrabajador,
  EntradaAuditoria,
  EvaluacionRepository,
  FilaCumplimiento,
  FilaImportacion,
  IdentificacionConTrabajador,
  Intento,
  PeligrosRepository,
  ProgramaEmpresa,
  ProgramasRepository,
  ProgresoRepository,
  RegistroActividad,
  RegistroProgreso,
  TrabajadorCertificado,
  TrabajadoresRepository,
} from '../repositories/types.ts';
import type { CertificadoService, PdfCertificado } from './certificadoService.ts';
import { enmascararCedula, fechaBogota } from './certificadoService.ts';
import { aIdentificacionResumen } from './peligrosService.ts';
import { actividadDeEvaluacion, actividadesEnOrden, type ProgramaService } from './programaService.ts';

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
const COLUMNAS_IMPORTACION = ['cedula', 'nombre', 'cargo', 'tipo', 'fecha_expedicion'] as const;
type ColumnaImportacion = (typeof COLUMNAS_IMPORTACION)[number];

/** `Fecha de expedición` / `fecha_expedicion` / `FECHA EXPEDICION` → `fecha_expedicion`. */
function normalizarEncabezado(valor: string): string {
  const base = valor.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_');
  return base === 'fecha_de_expedicion' ? 'fecha_expedicion' : base;
}

/** `aaaa-mm-dd` o `dd/mm/aaaa` (como la muestra Excel en español) → `aaaa-mm-dd`; otro formato queda igual. */
export function normalizarFechaCsv(valor: string): string {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(valor.trim());
  return m ? `${m[3]}-${(m[2] ?? '').padStart(2, '0')}-${(m[1] ?? '').padStart(2, '0')}` : valor.trim();
}

const FilaImportacionSchema = TrabajadorPayloadSchema.omit({ fechaExpedicion: true });

export interface ImportacionPreparada {
  readonly validas: readonly FilaImportacion[];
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

  const validas: FilaImportacion[] = [];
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
    const repetida = vistas.get(parsed.data.cedula);
    if (repetida !== undefined) {
      erroresFila.push({ fila: linea, cedula: parsed.data.cedula, mensaje: `Cédula repetida (ya está en la fila ${repetida}).` });
      continue;
    }
    vistas.set(parsed.data.cedula, linea);
    validas.push(fecha?.success ? { ...parsed.data, fechaExpedicion: fecha.data } : parsed.data);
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
  readonly ahora: () => Date;
  readonly publicSiteUrl: string;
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
  consolidadoPeligros(admin: AdminSesionActiva): Promise<ConsolidadoPeligros>;
  qrAcceso(admin: AdminSesionActiva): string;
}

function aCursoAdmin(curso: Curso | null): CursoAdmin | null {
  return (
    curso && {
      id: curso.id,
      titulo: curso.titulo,
      maxIntentos: curso.maxIntentos,
      notaMinima: curso.notaMinima,
      preguntasPorIntento: curso.preguntasPorIntento,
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
  const { cursos, trabajadores, progreso, evaluacion, peligros, consultas, auditoria, certificado, programas, programa, ahora } = deps;

  /**
   * El panel mide el programa activo de la empresa. Su "curso principal" es el de la evaluación del programa: de
   * él salen el % del video, los intentos, la identificación de peligros y el reinicio.
   */
  async function contexto(empresaId: string): Promise<{ programa: ProgramaEmpresa | null; curso: Curso | null }> {
    const activo = await programas.findActivoDeEmpresa(empresaId);
    const evaluacionDelPrograma = activo && actividadDeEvaluacion(actividadesEnOrden(activo));
    const curso = evaluacionDelPrograma ? await cursos.findActivoDeEmpresa(evaluacionDelPrograma.cursoId, empresaId) : null;
    return { programa: activo, curso };
  }

  async function cursoPrincipal(empresaId: string): Promise<Curso | null> {
    return (await contexto(empresaId)).curso;
  }

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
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
    const { curso } = await contexto(admin.empresaId);
    const [calculo, registro, intentos, identificacion, revision] = await Promise.all([
      programa.consultar(trabajador.id, admin.empresaId),
      curso ? progreso.find(trabajador.id, curso.id) : Promise.resolve(null),
      curso ? evaluacion.listIntentos(trabajador.id, curso.id) : Promise.resolve([]),
      curso ? peligros.findIdentificacion(trabajador.id, curso.id) : Promise.resolve(null),
      curso ? evaluacion.listRespuestasParaRevision(trabajador.id, curso.id) : Promise.resolve([]),
    ]);
    const emitido = calculo?.certificado ?? null;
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
      curso: aCursoAdmin(curso),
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
        urlAcceso: urlAcceso(admin),
      };
    },

    async resumen(admin) {
      const { programa: activo, curso } = await contexto(admin.empresaId);
      const [conteos, sinFechaExpedicion] = await Promise.all([
        consultas.resumen(admin.empresaId, activo?.id ?? null),
        trabajadores.contarSinFechaExpedicion(admin.empresaId),
      ]);
      return {
        programa: aProgramaAdmin(activo),
        curso: aCursoAdmin(curso),
        ...conteos,
        porcentajeCumplimiento: porcentajeCumplimiento(conteos.completados, conteos.trabajadores),
        sinFechaExpedicion,
      };
    },

    async listar(admin, filtros) {
      const activo = await programas.findActivoDeEmpresa(admin.empresaId);
      const porPagina = REGLAS_ADMIN.porPagina;
      const { filas, total } = await consultas.listar({
        empresaId: admin.empresaId,
        programaId: activo?.id ?? null,
        buscar: filtros.buscar,
        estado: filtros.estado,
        tipo: filtros.tipo,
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
      const creado = await trabajadores.crear(admin.empresaId, payload);
      if (creado === 'cedula_duplicada') throw errores.cedulaDuplicada();
      await auditar(admin, { accion: 'crear_trabajador', entidad: 'trabajador', entidadId: creado.id, detalle: { cedula: enmascararCedula(creado.cedula) } });
      return aBasico(creado);
    },

    async editar(admin, trabajadorId, cambios) {
      const anterior = await trabajadorDe(admin, trabajadorId);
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
      const { validas, errores: erroresFila } = prepararImportacion(csv);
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
      await programa.sincronizar(trabajador.id, admin.empresaId);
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
      const activo = await programas.findActivoDeEmpresa(admin.empresaId);
      const actividades = activo ? actividadesEnOrden(activo) : [];
      const [{ filas }, registros] = await Promise.all([
        consultas.listar({ empresaId: admin.empresaId, programaId: activo?.id ?? null }),
        actividades.length > 0 ? programas.listProgresoDeActividades(actividades.map((a) => a.id)) : Promise.resolve([]),
      ]);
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

    async consolidadoPeligros(admin) {
      const curso = await cursoPrincipal(admin.empresaId);
      const identificaciones = curso ? await peligros.listIdentificaciones(admin.empresaId, curso.id) : [];
      return { curso: aCursoAdmin(curso), ...consolidarPeligros(identificaciones) };
    },

    qrAcceso(admin) {
      return qrSvg(urlAcceso(admin), `Acceso a la capacitación de ${admin.empresaNombre}`);
    },
  };
}
