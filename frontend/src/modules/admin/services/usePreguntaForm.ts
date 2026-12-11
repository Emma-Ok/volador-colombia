import { useState, type SubmitEvent } from 'react';
import type { PreguntaEditable, PreguntaPayload } from '@volador/shared';
import { erroresPregunta } from '@volador/shared/contenido-reglas';
import { REGLAS_CONTENIDO, TIPOS_PREGUNTA, type TipoPregunta } from '@volador/shared/reglas';

export interface OpcionForm {
  readonly texto: string;
  readonly esCorrecta: boolean;
  readonly grupo: string | null;
  readonly fija: boolean;
}

export interface GrupoForm {
  readonly id: string;
  readonly titulo: string;
  readonly seleccionar: number;
}

export interface Estado {
  readonly tipo: TipoPregunta;
  readonly enunciado: string;
  readonly ayuda: string;
  readonly califica: boolean;
  readonly puntos: number;
  readonly seleccionar: number;
  readonly grupos: readonly GrupoForm[];
  readonly opciones: readonly OpcionForm[];
}

const OPCION_VACIA: OpcionForm = { texto: '', esCorrecta: false, grupo: null, fija: false };

function inicialDe(p: PreguntaEditable | null): Estado {
  if (!p) {
    return {
      tipo: 'unica',
      enunciado: '',
      ayuda: '',
      califica: true,
      puntos: 1,
      seleccionar: 2,
      grupos: [],
      opciones: [OPCION_VACIA, OPCION_VACIA],
    };
  }
  return {
    tipo: p.tipo,
    enunciado: p.enunciado,
    ayuda: p.ayuda ?? '',
    califica: p.califica,
    puntos: p.puntos,
    seleccionar: p.seleccionar ?? 2,
    grupos: p.grupos ?? [],
    opciones: p.opciones.map(({ texto, esCorrecta, grupo, fija }) => ({ texto, esCorrecta, grupo, fija })),
  };
}

/** Estado del formulario → payload de la API (lo que no aplica al tipo se limpia). */
function aPayload(e: Estado): PreguntaPayload {
  const abierta = e.tipo === 'abierta';
  const grupos = e.tipo === 'grupos';
  return {
    tipo: e.tipo,
    enunciado: e.enunciado.trim(),
    ayuda: e.ayuda.trim() || null,
    califica: abierta ? false : e.califica,
    puntos: e.puntos,
    seleccionar: e.tipo === 'multiple_n' ? e.seleccionar : null,
    grupos: grupos ? e.grupos.map((g) => ({ ...g, titulo: g.titulo.trim() })) : null,
    opciones: abierta
      ? []
      : e.opciones.map((o) => ({ texto: o.texto.trim(), esCorrecta: o.esCorrecta, grupo: grupos ? o.grupo : null, fija: o.fija })),
  };
}

/** Al cambiar de tipo: la abierta no califica; al salir de la abierta vuelve a calificar. */
function calificaAlCambiar(tipo: TipoPregunta, anterior: Estado): boolean {
  if (tipo === 'abierta') return false;
  return anterior.tipo === 'abierta' ? true : anterior.califica;
}

/** Número entero ≥ 1 escrito en un campo numérico (vacío o inválido → 1). */
export function enteroPositivo(valor: string): number {
  return Math.max(1, Math.trunc(Number(valor)) || 1);
}

/**
 * Estado del formulario de una pregunta: cambios de tipo, opciones (selección única desmarca las demás) y grupos,
 * con la validación común (`erroresPregunta`) antes de enviar.
 */
export function usePreguntaForm(
  inicial: PreguntaEditable | null,
  enunciadoRequerido: string,
  onSubmit: (pregunta: PreguntaPayload) => void,
) {
  const [e, setE] = useState<Estado>(() => inicialDe(inicial));
  const [intentado, setIntentado] = useState(false);
  const payload = aPayload(e);
  const errores = [...(payload.enunciado ? [] : [enunciadoRequerido]), ...erroresPregunta(payload)];
  const vacias = payload.opciones.some((o) => o.texto === '');

  const cambiar = (parcial: Partial<Estado>) => setE((prev) => ({ ...prev, ...parcial }));
  const cambiarTipo = (valor: string) => {
    const tipo = TIPOS_PREGUNTA.find((x) => x === valor) ?? 'unica';
    setE((prev) => ({ ...prev, tipo, califica: calificaAlCambiar(tipo, prev) }));
  };
  const cambiarOpcion = (i: number, parcial: Partial<OpcionForm>) =>
    setE((prev) => ({
      ...prev,
      opciones: prev.opciones.map((o, j) => {
        if (j === i) return { ...o, ...parcial };
        // Selección única: marcar una desmarca las demás.
        return prev.tipo === 'unica' && parcial.esCorrecta ? { ...o, esCorrecta: false } : o;
      }),
    }));
  const quitarOpcion = (i: number) => setE((prev) => ({ ...prev, opciones: prev.opciones.filter((_, j) => j !== i) }));
  const agregarOpcion = () => setE((prev) => ({ ...prev, opciones: [...prev.opciones, OPCION_VACIA] }));
  const cambiarGrupo = (i: number, parcial: Partial<GrupoForm>) =>
    setE((prev) => ({ ...prev, grupos: prev.grupos.map((g, j) => (j === i ? { ...g, ...parcial } : g)) }));
  const agregarGrupo = () =>
    setE((prev) => {
      const n = Math.max(0, ...prev.grupos.map((g) => Number(g.id.replaceAll(/\D/g, '')) || 0)) + 1;
      return { ...prev, grupos: [...prev.grupos, { id: `g${n}`, titulo: '', seleccionar: 1 }] };
    });
  /** Quita el grupo y deja sin grupo sus opciones. */
  const quitarGrupo = (i: number, grupoId: string) =>
    setE((prev) => ({
      ...prev,
      grupos: prev.grupos.filter((_, j) => j !== i),
      opciones: prev.opciones.map((o) => (o.grupo === grupoId ? { ...o, grupo: null } : o)),
    }));

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setIntentado(true);
    if (errores.length === 0 && !vacias) onSubmit(payload);
  };

  const acciones = { cambiar, cambiarTipo, cambiarOpcion, quitarOpcion, agregarOpcion, cambiarGrupo, agregarGrupo, quitarGrupo };
  return { e, errores, vacias, intentado, enviar, acciones, puedeAgregarOpcion: e.opciones.length < REGLAS_CONTENIDO.maxOpciones };
}

export type AccionesPregunta = ReturnType<typeof usePreguntaForm>['acciones'];
