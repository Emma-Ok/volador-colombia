import { useState } from 'react';
import type {
  Actividad,
  ActividadCambios,
  ActividadModulo,
  AgregarActividadPayload,
  FormatoAyudas,
  ProgramaContenido,
  ResumenCambios,
} from '@volador/shared';
import type { EstadoVersion } from '@volador/shared/reglas';
import type { AdminProgramasTexts } from '@modules/admin/domain/types';
import { programasApi, type AdminResult } from '@modules/admin/services/adminApi';
import { asistenciaAdminApi } from '@modules/admin/services/asistenciaAdminApi';
import { mensajeDeError } from '@core/api/mensajes';
import { formatTemplate } from '@modules/admin/lib/admin';

export type TextsProgramaEditor = AdminProgramasTexts & {
  readonly estados: Readonly<Record<EstadoVersion, string>>;
  readonly version: string;
};

export type Modal =
  | { readonly tipo: 'editar'; readonly actividad: Actividad }
  | { readonly tipo: 'quitar'; readonly actividad: Actividad }
  | { readonly tipo: 'agregar' }
  | { readonly tipo: 'formulario'; readonly actividad: ActividadModulo }
  | { readonly tipo: 'asistencias'; readonly actividad: ActividadModulo }
  | { readonly tipo: 'ayudas'; readonly formato: FormatoAyudas }
  | { readonly tipo: 'publicar'; readonly resumen: ResumenCambios | null }
  | { readonly tipo: 'descartar' }
  | null;

export type AyudasCambiadas = readonly { readonly campoId: string; readonly ayuda: string }[];

/**
 * Estado del editor del programa de una audiencia: detalle (fuente de verdad: lo que devuelve el servidor tras cada
 * acción), diálogo abierto, ocupado, error y aviso; una acción por botón.
 */
export function useProgramaEditor(inicial: ProgramaContenido, t: TextsProgramaEditor, networkError: string) {
  const [datos, setDatos] = useState(inicial);
  const [modal, setModal] = useState<Modal>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const { audiencia, borrador, publicada, editable } = datos;

  async function ejecutar<T>(accion: () => Promise<AdminResult<T>>, alTerminar: (data: T) => void): Promise<boolean> {
    setOcupado(true);
    setError(null);
    setAviso(null);
    const r = await accion();
    setOcupado(false);
    if (r.ok) {
      alTerminar(r.data);
      return true;
    }
    if (r.status === 401) window.location.reload();
    setError(mensajeDeError(r, { respaldo: networkError }));
    return false;
  }

  const actualizar = (mensaje: string | null) => (d: ProgramaContenido) => {
    setDatos(d);
    setModal(null);
    setAviso(mensaje);
  };

  /** Las ayudas no son versionadas: se reemplaza solo ese formato en el detalle. */
  const ayudasGuardadas = (f: FormatoAyudas) => {
    setDatos((d) => ({ ...d, formatos: d.formatos.map((x) => (x.formatoId === f.formatoId ? f : x)) }));
    setModal(null);
    setAviso(t.ayudasDialog.guardado);
  };

  const acciones = {
    setModal,
    cerrar: () => {
      if (ocupado) return;
      setModal(null);
      setError(null);
    },
    abrirPublicar: () => {
      setModal({ tipo: 'publicar', resumen: null });
      void ejecutar(
        () => programasApi.resumen(audiencia),
        (r) => setModal({ tipo: 'publicar', resumen: r }),
      );
    },
    crearBorrador: () => void ejecutar(() => programasApi.crearBorrador(audiencia), actualizar(null)),
    mover: (actividadId: string, direccion: 'subir' | 'bajar') =>
      void ejecutar(() => programasApi.mover(audiencia, actividadId, direccion), actualizar(null)),
    editar: (actividadId: string, cambios: ActividadCambios) =>
      void ejecutar(() => programasApi.editar(audiencia, actividadId, cambios), actualizar(t.guardado)),
    agregar: (payload: AgregarActividadPayload) => void ejecutar(() => programasApi.agregar(audiencia, payload), actualizar(t.guardado)),
    guardarAyudas: (formatoId: string, ayudas: AyudasCambiadas) =>
      void ejecutar(() => programasApi.ayudas(formatoId, ayudas), ayudasGuardadas),
    guardarFormulario: (actividadId: string, formulario: unknown) =>
      void ejecutar(() => asistenciaAdminApi.guardarFormulario(audiencia, actividadId, formulario), actualizar(t.guardado)),
    quitar: (actividadId: string) => void ejecutar(() => programasApi.quitar(audiencia, actividadId), actualizar(t.guardado)),
    publicar: () => void ejecutar(() => programasApi.publicar(audiencia), actualizar(t.publicado)),
    descartar: () => void ejecutar(() => programasApi.descartar(audiencia), actualizar(null)),
    /** Inscribe a las personas activas en la inducción publicada (solo `sst`; idempotente). */
    asignar: () => {
      if (!window.confirm(t.asignar.confirmar)) return;
      void ejecutar(
        () => programasApi.asignar(audiencia),
        (r) => setAviso(r.asignadas === 0 ? t.asignar.nadie : formatTemplate(t.asignar.hecho, { n: r.asignadas })),
      );
    },
  };

  const version = borrador ?? publicada;
  return { datos, version, enEdicion: editable && borrador !== null, modal, ocupado, error, aviso, acciones };
}

export type EditorPrograma = ReturnType<typeof useProgramaEditor>;
