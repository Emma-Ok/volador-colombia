import { useReducer } from 'react';
import type { ActualizacionRegla, ReglaNotificacion } from '@volador/shared';
import {
  EJEMPLO_VARIABLES,
  LIMITES_NOTIFICACION,
  erroresPlantilla,
  renderizarPlantilla,
  type DestinatariosNotificacion,
  type PrioridadNotificacion,
  type VariablePlantilla,
} from '@volador/shared/notificaciones-reglas';
import { mensajeDeError } from '@core/api/mensajes';
import { notificacionesApi } from '@modules/admin/services/notificacionesApi';

export type CampoPlantilla = 'tituloPlantilla' | 'mensajePlantilla';

/** Lo que se edita de una regla (forma de `ActualizacionRegla`). */
export type BorradorRegla = ActualizacionRegla;

export type ErroresRegla = Partial<Record<CampoPlantilla | 'adminsDestino' | 'dias', string>>;

interface Estado {
  readonly guardada: ReglaNotificacion;
  readonly borrador: BorradorRegla;
  readonly confirmando: boolean;
  readonly guardando: boolean;
  readonly aviso: { readonly tipo: 'ok' | 'error'; readonly texto: string } | null;
}

type Accion =
  | { readonly tipo: 'cambiar'; readonly cambios: Partial<BorradorRegla> }
  | { readonly tipo: 'alternarAdmin'; readonly id: string }
  | { readonly tipo: 'confirmar'; readonly abierto: boolean }
  | { readonly tipo: 'guardando' }
  | { readonly tipo: 'guardada'; readonly regla: ReglaNotificacion; readonly texto: string }
  | { readonly tipo: 'fallo'; readonly texto: string }
  | { readonly tipo: 'descartar' };

export function borradorDe(regla: ReglaNotificacion): BorradorRegla {
  const { evento, activa, prioridad, tituloPlantilla, mensajePlantilla, parametros, destinatarios, adminsDestino } = regla;
  return { evento, activa, prioridad, tituloPlantilla, mensajePlantilla, parametros, destinatarios, adminsDestino };
}

function reducir(estado: Estado, accion: Accion): Estado {
  switch (accion.tipo) {
    case 'cambiar':
      return { ...estado, borrador: { ...estado.borrador, ...accion.cambios }, aviso: null };
    case 'alternarAdmin': {
      const actuales = estado.borrador.adminsDestino;
      const adminsDestino = actuales.includes(accion.id) ? actuales.filter((id) => id !== accion.id) : [...actuales, accion.id];
      return { ...estado, borrador: { ...estado.borrador, adminsDestino }, aviso: null };
    }
    case 'confirmar':
      return { ...estado, confirmando: accion.abierto };
    case 'guardando':
      return { ...estado, guardando: true };
    case 'guardada':
      return {
        guardada: accion.regla,
        borrador: borradorDe(accion.regla),
        confirmando: false,
        guardando: false,
        aviso: { tipo: 'ok', texto: accion.texto },
      };
    case 'fallo':
      return { ...estado, confirmando: false, guardando: false, aviso: { tipo: 'error', texto: accion.texto } };
    case 'descartar':
      return { ...estado, borrador: borradorDe(estado.guardada), aviso: null };
  }
}

/** Primer problema de una plantilla (vacía, variable inválida, llave suelta o demasiado larga). */
function errorPlantilla(evento: BorradorRegla['evento'], valor: string, maximo: number): string | undefined {
  const texto = valor.trim();
  if (texto.length === 0) return 'Este campo es obligatorio.';
  return erroresPlantilla(evento, texto)[0] ?? (texto.length > maximo ? `Máximo ${maximo} caracteres.` : undefined);
}

function errorDias(b: BorradorRegla): string | undefined {
  if (b.evento !== 'inscripcion_estancada') return undefined;
  const dias = b.parametros.dias;
  const valido =
    dias !== undefined && Number.isInteger(dias) && dias >= LIMITES_NOTIFICACION.diasMin && dias <= LIMITES_NOTIFICACION.diasMax;
  return valido ? undefined : `Escribe un número de días entre ${LIMITES_NOTIFICACION.diasMin} y ${LIMITES_NOTIFICACION.diasMax}.`;
}

/** Validación del cliente (las mismas reglas que aplica el servidor con `ActualizacionReglaSchema`). */
export function erroresRegla(b: BorradorRegla): ErroresRegla {
  const candidatos: Record<keyof ErroresRegla, string | undefined> = {
    tituloPlantilla: errorPlantilla(b.evento, b.tituloPlantilla, LIMITES_NOTIFICACION.titulo),
    mensajePlantilla: errorPlantilla(b.evento, b.mensajePlantilla, LIMITES_NOTIFICACION.mensaje),
    adminsDestino: b.destinatarios === 'especificos' && b.adminsDestino.length === 0 ? 'Elige al menos un administrador.' : undefined,
    dias: errorDias(b),
  };
  return Object.fromEntries(Object.entries(candidatos).filter(([, v]) => v !== undefined));
}

/** Inserta `{variable}` en la posición del cursor (o al final). */
export function insertarVariable(texto: string, variable: VariablePlantilla, posicion: number | null): { texto: string; cursor: number } {
  const etiqueta = `{${variable}}`;
  const en = posicion === null ? texto.length : Math.min(Math.max(posicion, 0), texto.length);
  return { texto: `${texto.slice(0, en)}${etiqueta}${texto.slice(en)}`, cursor: en + etiqueta.length };
}

const mismo = (a: BorradorRegla, b: BorradorRegla) => JSON.stringify(a) === JSON.stringify(b);

/** Editor de una regla: borrador, validación, vista previa, confirmación y guardado (PUT de esa sola regla). */
export function useReglaNotificacion(regla: ReglaNotificacion, textoGuardado: string) {
  const [estado, despachar] = useReducer(reducir, {
    guardada: regla,
    borrador: borradorDe(regla),
    confirmando: false,
    guardando: false,
    aviso: null,
  });
  const { borrador } = estado;
  const errores = erroresRegla(borrador);
  const valido = Object.keys(errores).length === 0;
  const sucio = !mismo(borrador, borradorDe(estado.guardada));
  const vistaPrevia = {
    titulo: renderizarPlantilla(borrador.tituloPlantilla, EJEMPLO_VARIABLES, LIMITES_NOTIFICACION.tituloRenderizado),
    mensaje: renderizarPlantilla(borrador.mensajePlantilla, EJEMPLO_VARIABLES, LIMITES_NOTIFICACION.mensajeRenderizado),
  };

  const guardar = async () => {
    despachar({ tipo: 'guardando' });
    const r = await notificacionesApi.guardarRegla(borrador);
    if (!r.ok) {
      despachar({ tipo: 'fallo', texto: mensajeDeError(r) });
      return;
    }
    const nueva = r.data.reglas.find((x) => x.evento === borrador.evento);
    if (nueva) despachar({ tipo: 'guardada', regla: nueva, texto: textoGuardado });
  };

  return {
    ...estado,
    errores,
    valido,
    sucio,
    vistaPrevia,
    cambiar: (cambios: Partial<BorradorRegla>) => despachar({ tipo: 'cambiar', cambios }),
    activar: (activa: boolean) => despachar({ tipo: 'cambiar', cambios: { activa } }),
    prioridad: (prioridad: PrioridadNotificacion) => despachar({ tipo: 'cambiar', cambios: { prioridad } }),
    destinatarios: (destinatarios: DestinatariosNotificacion) =>
      despachar({
        tipo: 'cambiar',
        cambios: { destinatarios, adminsDestino: destinatarios === 'todos_sst' ? [] : borrador.adminsDestino },
      }),
    alternarAdmin: (id: string) => despachar({ tipo: 'alternarAdmin', id }),
    dias: (dias: number) => despachar({ tipo: 'cambiar', cambios: { parametros: { dias } } }),
    confirmar: (abierto: boolean) => despachar({ tipo: 'confirmar', abierto }),
    descartar: () => despachar({ tipo: 'descartar' }),
    guardar,
  };
}

export type EditorRegla = ReturnType<typeof useReglaNotificacion>;
