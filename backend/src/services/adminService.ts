import {
  CATEGORIAS_PELIGRO,
  NIVELES_PELIGRO,
  REGLAS_ADMIN,
  RUTA_INGRESO_TRABAJADOR,
  TIPOS_TRABAJADOR,
  TrabajadorPayloadSchema,
  type AdminSesion,
  type CategoriaPeligro,
  type ConsolidadoPeligros,
  type CursoAdmin,
  type EstadoTrabajador,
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
  IdentificacionConTrabajador,
  Intento,
  PeligrosRepository,
  ProgresoRepository,
  RegistroProgreso,
  TrabajadorCertificado,
  TrabajadoresRepository,
  CertificadosRepository,
} from '../repositories/types.ts';
import type { CertificadoService, PdfCertificado } from './certificadoService.ts';
import { fechaBogota } from './certificadoService.ts';
import { aIdentificacionResumen } from './peligrosService.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Misma regla que la función SQL `admin_estado_trabajadores`. */
export function estadoTrabajador(input: {
  readonly progreso: RegistroProgreso | null;
  readonly intentos: readonly Intento[];
  readonly identificacion: boolean;
  readonly certificado: Certificado | null;
}): EstadoTrabajador {
  if (input.certificado && !input.certificado.revocado) return 'completado';
  const sinActividad =
    (input.progreso?.segundosVistos ?? 0) === 0 && input.intentos.length === 0 && !input.identificacion && !input.certificado;
  return sinActividad ? 'sin_iniciar' : 'en_progreso';
}

export function porcentajeCumplimiento(completados: number, total: number): number {
  return total === 0 ? 0 : Math.round((completados / total) * 1000) / 10;
}

function tipoValido(valor: string | null): TipoTrabajador | null {
  return (TIPOS_TRABAJADOR as readonly (string | null)[]).includes(valor) ? (valor as TipoTrabajador) : null;
}

/** Encabezados aceptados (sin tildes ni mayúsculas): `cedula,nombre,cargo,tipo`. */
const COLUMNAS_IMPORTACION = ['cedula', 'nombre', 'cargo', 'tipo'] as const;
type ColumnaImportacion = (typeof COLUMNAS_IMPORTACION)[number];

function normalizarEncabezado(valor: string): string {
  return valor.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export interface ImportacionPreparada {
  readonly validas: readonly DatosTrabajador[];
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

  const validas: DatosTrabajador[] = [];
  const erroresFila: { fila: number; cedula: string | null; mensaje: string }[] = [];
  const vistas = new Map<string, number>();
  for (const { linea, campos } of datos) {
    const tipoTexto = valor(campos, 'tipo');
    const tipo = TIPOS_TRABAJADOR.find((t) => t.toLowerCase() === tipoTexto.toLowerCase()) ?? tipoTexto;
    const parsed = TrabajadorPayloadSchema.safeParse({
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
    const repetida = vistas.get(parsed.data.cedula);
    if (repetida !== undefined) {
      erroresFila.push({ fila: linea, cedula: parsed.data.cedula, mensaje: `Cédula repetida (ya está en la fila ${repetida}).` });
      continue;
    }
    vistas.set(parsed.data.cedula, linea);
    validas.push(parsed.data);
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

/** Exportación de cumplimiento (una fila por trabajador). */
export function csvCumplimiento(filas: readonly FilaCumplimiento[], curso: Curso | null): string {
  return escribirCsv(
    [
      'Cédula',
      'Nombre',
      'Cargo',
      'Tipo',
      'Capacitación',
      'Estado',
      '% video',
      'Intentos usados',
      'Mejor puntaje',
      'Identificación de peligros',
      'Código certificado',
      'Fecha certificado',
      'Certificado revocado',
    ],
    filas.map((f) => [
      f.cedula,
      f.nombre,
      f.cargo,
      f.tipo,
      curso?.titulo ?? '',
      ETIQUETA_ESTADO[f.estado],
      // Coma decimal, como lo espera Excel en español.
      String(f.porcentajeVideo).replace('.', ','),
      f.intentosUsados,
      f.mejorPuntaje !== null && f.totalPreguntas !== null ? `${f.mejorPuntaje}/${f.totalPreguntas}` : '',
      f.peligros,
      f.certificadoCodigo,
      f.certificadoFecha,
      f.certificadoCodigo ? f.certificadoRevocado : '',
    ]),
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
  readonly certificados: CertificadosRepository;
  readonly consultas: ConsultasAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly certificado: CertificadoService;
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
  /** Reinducción: video en cero e intentos archivados. NO borra el certificado ni la identificación de peligros. */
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

function aBasico(t: TrabajadorCertificado): TrabajadorBasico {
  return { id: t.id, cedula: t.cedula, nombre: t.nombre, cargo: t.cargo, tipo: tipoValido(t.tipo) };
}

export function createAdminService(deps: AdminServiceDeps): AdminService {
  const { cursos, trabajadores, progreso, evaluacion, peligros, certificados, consultas, auditoria, certificado, ahora } = deps;

  /** F3: el panel mide el primer curso activo de la empresa (F4: varios cursos). */
  async function cursoPrincipal(empresaId: string): Promise<Curso | null> {
    return (await cursos.listActivosDeEmpresa(empresaId))[0] ?? null;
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
    const curso = await cursoPrincipal(admin.empresaId);
    const [registro, intentos, identificacion, emitido] = curso
      ? await Promise.all([
          progreso.find(trabajador.id, curso.id),
          evaluacion.listIntentos(trabajador.id, curso.id),
          peligros.findIdentificacion(trabajador.id, curso.id),
          certificados.findByTrabajadorCurso(trabajador.id, curso.id),
        ])
      : [null, [], null, null];
    return {
      trabajador: aBasico(trabajador),
      curso: aCursoAdmin(curso),
      estado: estadoTrabajador({ progreso: registro, intentos, identificacion: identificacion !== null, certificado: emitido }),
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
      const curso = await cursoPrincipal(admin.empresaId);
      const conteos = await consultas.resumen(admin.empresaId, curso?.id ?? null);
      return {
        curso: aCursoAdmin(curso),
        ...conteos,
        porcentajeCumplimiento: porcentajeCumplimiento(conteos.completados, conteos.trabajadores),
      };
    },

    async listar(admin, filtros) {
      const curso = await cursoPrincipal(admin.empresaId);
      const porPagina = REGLAS_ADMIN.porPagina;
      const { filas, total } = await consultas.listar({
        empresaId: admin.empresaId,
        cursoId: curso?.id ?? null,
        buscar: filtros.buscar,
        estado: filtros.estado,
        tipo: filtros.tipo,
        limite: porPagina,
        offset: (filtros.pagina - 1) * porPagina,
      });
      return {
        filas: filas.map((f) => ({
          id: f.trabajadorId,
          cedula: f.cedula,
          nombre: f.nombre,
          cargo: f.cargo,
          tipo: f.tipo,
          estado: f.estado,
          porcentajeVideo: f.porcentajeVideo,
          videoCompletado: f.videoCompletado,
          intentosUsados: f.intentosUsados,
          mejorPuntaje: f.mejorPuntaje,
          totalPreguntas: f.totalPreguntas,
          peligros: f.peligros,
          certificadoCodigo: f.certificadoCodigo,
          certificadoFecha: f.certificadoFecha,
          certificadoRevocado: f.certificadoRevocado,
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
      await auditar(admin, { accion: 'crear_trabajador', entidad: 'trabajador', entidadId: creado.id, detalle: { cedula: creado.cedula } });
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
        detalle: { campos: Object.keys(cambios).join(','), cedulaAnterior: anterior.cedula, cedula: actualizado.cedula },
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
      await auditar(admin, { accion: 'reiniciar_trabajador', entidad: 'trabajador', entidadId: trabajador.id, detalle: { cursoId: curso.id } });
      return detalle(admin, trabajador.id);
    },

    async revocar(admin, codigo, motivo) {
      const revocado = await certificado.revocar(admin.empresaId, codigo, motivo);
      await auditar(admin, {
        accion: 'revocar_certificado',
        entidad: 'certificado',
        entidadId: revocado.codigo,
        detalle: { motivo, trabajadorId: revocado.trabajadorId },
      });
    },

    pdf(admin, codigo) {
      return certificado.pdfDeEmpresa(admin.empresaId, codigo);
    },

    async exportarCumplimiento(admin) {
      const curso = await cursoPrincipal(admin.empresaId);
      const { filas } = await consultas.listar({ empresaId: admin.empresaId, cursoId: curso?.id ?? null });
      await auditar(admin, { accion: 'exportar_cumplimiento', entidad: 'exportacion', entidadId: null, detalle: { filas: filas.length } });
      return { contenido: csvCumplimiento(filas, curso), nombreArchivo: `cumplimiento-${sufijoArchivo(admin)}.csv` };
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
