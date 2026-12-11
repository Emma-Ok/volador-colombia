import type { Db } from './cliente.ts';
import type { Repositories } from '../../puertos/index.ts';
import { empresasRepository, trabajadoresRepository, sesionesRepository, loginEventosRepository } from './acceso.ts';
import { situacionesRepository } from './situacion.ts';
import { cursosRepository, progresoRepository } from './cursos.ts';
import { evaluacionRepository } from './evaluacion.ts';
import { certificadosRepository, archivosRepository } from './certificados.ts';
import { peligrosRepository } from './peligros.ts';
import { programasRepository } from './programa.ts';
import { contenidoRepository } from './contenido.ts';
import { videosRepository } from './videos.ts';
import { formatosRepository } from './formatos.ts';
import { empresasContratistasRepository, contratistasRepository } from './contratistas.ts';
import { notificacionesRepository } from './notificaciones.ts';
import { reportesRepository } from './reportes.ts';
import { marcaRepository } from './marca.ts';
import {
  adminsRepository,
  adminSesionesRepository,
  otpEventosRepository,
  codigoCorreoRepository,
  enlacesAdminRepository,
  auditoriaRepository,
  consultasAdminRepository,
} from './admin.ts';
import type { ClienteAuth } from './admin.ts';

export function createSupabaseRepositories(db: Db, clienteAuth: ClienteAuth): Repositories {
  return {
    empresas: empresasRepository(db),
    trabajadores: trabajadoresRepository(db),
    situaciones: situacionesRepository(db),
    sesiones: sesionesRepository(db),
    cursos: cursosRepository(db),
    progreso: progresoRepository(db),
    evaluacion: evaluacionRepository(db),
    certificados: certificadosRepository(db),
    archivos: archivosRepository(db),
    peligros: peligrosRepository(db),
    admins: adminsRepository(db),
    adminSesiones: adminSesionesRepository(db),
    otpEventos: otpEventosRepository(db),
    loginEventos: loginEventosRepository(db),
    codigoCorreo: codigoCorreoRepository(db, clienteAuth),
    enlacesAdmin: enlacesAdminRepository(db),
    auditoria: auditoriaRepository(db),
    consultasAdmin: consultasAdminRepository(db),
    programas: programasRepository(db),
    contenido: contenidoRepository(db),
    videos: videosRepository(db),
    formatos: formatosRepository(db),
    empresasContratistas: empresasContratistasRepository(db),
    contratistas: contratistasRepository(db),
    notificaciones: notificacionesRepository(db),
    reportes: reportesRepository(db),
    marca: marcaRepository(db),
  };
}
