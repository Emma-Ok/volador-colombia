import { useEffect, useState, type SubmitEvent } from 'react';
import type {
  ConfigEvaluacion,
  EvaluacionContenido,
  PreguntaEditable,
  PreguntaPayload,
  ResumenCambios,
  VistaPreviaEvaluacion,
} from '@volador/shared';
import type { EstadoVersion } from '@volador/shared/reglas';
import type { AdminEvaluacionesTexts } from '@modules/admin/domain/types';
import { contenidoApi, type AdminResult } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';

export type TextsEvaluacionEditor = AdminEvaluacionesTexts & {
  readonly estados: Readonly<Record<EstadoVersion, string>>;
  readonly version: string;
};

export type Modal =
  | { readonly tipo: 'pregunta'; readonly pregunta: PreguntaEditable | null }
  | { readonly tipo: 'quitar'; readonly pregunta: PreguntaEditable }
  | { readonly tipo: 'vista'; readonly datos: VistaPreviaEvaluacion | null }
  | { readonly tipo: 'publicar'; readonly resumen: ResumenCambios | null }
  | { readonly tipo: 'descartar' }
  | null;

/** Puntaje total de la versión según el modo de nota (por aciertos, cada pregunta que califica vale 1). */
export function totalPuntos(preguntas: readonly PreguntaEditable[], config: ConfigEvaluacion | null): number {
  const porAciertos = config?.modoNota === 'aciertos';
  return preguntas.reduce((s, p) => {
    if (!p.califica) return s;
    return s + (porAciertos ? 1 : p.puntos);
  }, 0);
}

/**
 * Estado del editor de una evaluación: detalle (fuente de verdad: lo que devuelve el servidor tras cada acción),
 * diálogo abierto, reglas en edición, ocupado, error y aviso.
 */
export function useEvaluacionEditor(inicial: EvaluacionContenido, t: TextsEvaluacionEditor, networkError: string) {
  const [datos, setDatos] = useState(inicial);
  const [modal, setModal] = useState<Modal>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const { borrador, publicada, editable, curso } = datos;
  const version = borrador ?? publicada;
  const [config, setConfig] = useState<ConfigEvaluacion | null>(version?.config ?? null);
  useEffect(() => setConfig(version?.config ?? null), [version?.id, version?.config]);

  /** Ejecuta una acción; con éxito reemplaza el detalle. 401 → la sesión venció: recarga (lleva al ingreso). */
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

  const actualizar = (mensaje: string | null) => (d: EvaluacionContenido) => {
    setDatos(d);
    setModal(null);
    setAviso(mensaje);
  };

  const guardarConfig = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (config) void ejecutar(() => contenidoApi.configurar(curso.id, config), actualizar(t.guardado));
  };

  const guardarPregunta = (pregunta: PreguntaPayload) => {
    if (modal?.tipo !== 'pregunta') return;
    const editada = modal.pregunta;
    void ejecutar(
      () => (editada ? contenidoApi.editarPregunta(curso.id, editada.id, pregunta) : contenidoApi.agregarPregunta(curso.id, pregunta)),
      actualizar(t.guardado),
    );
  };

  const abrirVista = () => {
    setModal({ tipo: 'vista', datos: null });
    void ejecutar(
      () => contenidoApi.vistaPrevia(curso.id),
      (d) => setModal({ tipo: 'vista', datos: d }),
    );
  };

  const abrirPublicar = () => {
    setModal({ tipo: 'publicar', resumen: null });
    void ejecutar(
      () => contenidoApi.resumen(curso.id),
      (r) => setModal({ tipo: 'publicar', resumen: r }),
    );
  };

  const cerrar = () => {
    if (ocupado) return;
    setModal(null);
    setError(null);
  };

  const acciones = {
    setModal,
    setConfig,
    guardarConfig,
    guardarPregunta,
    abrirVista,
    abrirPublicar,
    cerrar,
    crearBorrador: () => void ejecutar(() => contenidoApi.crearBorrador(curso.id), actualizar(null)),
    mover: (preguntaId: string, direccion: 'subir' | 'bajar') =>
      void ejecutar(() => contenidoApi.moverPregunta(curso.id, preguntaId, direccion), actualizar(null)),
    quitar: (preguntaId: string) => void ejecutar(() => contenidoApi.quitarPregunta(curso.id, preguntaId), actualizar(t.guardado)),
    publicar: () => void ejecutar(() => contenidoApi.publicar(curso.id), actualizar(t.publicado)),
    descartar: () => void ejecutar(() => contenidoApi.descartar(curso.id), actualizar(null)),
  };

  return { datos, version, enEdicion: editable && borrador !== null, config, modal, ocupado, error, aviso, acciones };
}

export type EditorEvaluacion = ReturnType<typeof useEvaluacionEditor>;
