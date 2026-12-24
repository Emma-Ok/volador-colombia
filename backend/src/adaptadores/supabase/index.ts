import type { Db } from './cliente.ts';
import type { Repositories } from '../../puertos/index.ts';
import { empresasRepository, trabajadoresRepository, sesionesRepository, loginEventosRepository } from './acceso.ts';
import { crearLectorCiclos } from './ciclos.ts';
import { plazosRepository } from './plazos.ts';
import { plazoCapacitacionRepository } from './plazoCapacitacion.ts';
import { avisosRepository } from './avisos.ts';
import { tareasRepository } from './tareas.ts';
import { vacunasRepository } from './vacunas.ts';
import { situacionesRepository } from './situacion.ts';
import { cursosRepository, progresoRepository } from './cursos.ts';
import { evaluacionRepository } from './evaluacion.ts';
import { respuestasEvaluacionRepository } from './respuestasEvaluacion.ts';
import { certificadosRepository, archivosRepository } from './certificados.ts';
import { peligrosRepository } from './peligros.ts';
import { programasRepository } from './programa.ts';
import { contenidoRepository } from './contenido.ts';
import { videosRepository } from './videos.ts';
import { formatosRepository } from './formatos.ts';
import { empresasContratistasRepository, contratistasRepository } from './contratistas.ts';
import { notificacionesRepository } from './notificaciones.ts';
import { reportesRepository } from './reportes.ts';
import { asistenciaRepository, empresasOrigenRepository } from './asistencia.ts';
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
  const { cicloDe, recordar } = crearLectorCiclos(db);
  return {
    empresas: empresasRepository(db),
    trabajadores: trabajadoresRepository(db),
    situaciones: situacionesRepository(db),
    sesiones: sesionesRepository(db, recordar),
    cursos: cursosRepository(db),
    progreso: progresoRepository(db, cicloDe),
    evaluacion: evaluacionRepository(db, cicloDe),
    plazoCapacitacion: plazoCapacitacionRepository(db),
    respuestasEvaluacion: respuestasEvaluacionRepository(db),
    certificados: certificadosRepository(db, cicloDe),
    archivos: archivosRepository(db),
    peligros: peligrosRepository(db, cicloDe),
    admins: adminsRepository(db),
    adminSesiones: adminSesionesRepository(db),
    otpEventos: otpEventosRepository(db),
    loginEventos: loginEventosRepository(db),
    codigoCorreo: codigoCorreoRepository(db, clienteAuth),
    enlacesAdmin: enlacesAdminRepository(db),
    auditoria: auditoriaRepository(db),
    consultasAdmin: consultasAdminRepository(db),
    programas: programasRepository(db, cicloDe),
    contenido: contenidoRepository(db),
    videos: videosRepository(db),
    formatos: formatosRepository(db, cicloDe),
    empresasContratistas: empresasContratistasRepository(db),
    contratistas: contratistasRepository(db),
    notificaciones: notificacionesRepository(db),
    reportes: reportesRepository(db),
    asistencias: asistenciaRepository(db, cicloDe),
    empresasOrigen: empresasOrigenRepository(db),
    marca: marcaRepository(db),
    plazos: plazosRepository(db),
    avisos: avisosRepository(db),
    tareas: tareasRepository(db),
    vacunas: vacunasRepository(db),
  };
}
