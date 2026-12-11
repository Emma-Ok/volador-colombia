import { useReducer } from 'react';
import type { SituacionPersona } from '@volador/shared';
import { REGLAS_ADMIN } from '@volador/shared/reglas';
import { mensajeDeError } from '@core/api/mensajes';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import { marcarPrueba, reactivarPersona, retirarPersona, type AdminResult } from '@modules/admin/services/adminApi';

export type DialogoSituacion = 'retirar' | 'reactivar';

export interface EstadoSituacion {
  readonly dialogo: DialogoSituacion | null;
  readonly motivo: string;
  readonly enviando: boolean;
  readonly error: string | null;
}

export type AccionSituacion =
  | { readonly tipo: 'abrir'; readonly dialogo: DialogoSituacion }
  | { readonly tipo: 'cerrar' }
  | { readonly tipo: 'escribir'; readonly motivo: string }
  | { readonly tipo: 'enviar' }
  | { readonly tipo: 'fallar'; readonly error: string };

export const SITUACION_INICIAL: EstadoSituacion = { dialogo: null, motivo: '', enviando: false, error: null };

export function reducirSituacion(estado: EstadoSituacion, accion: AccionSituacion): EstadoSituacion {
  switch (accion.tipo) {
    case 'abrir':
      return { ...SITUACION_INICIAL, dialogo: accion.dialogo };
    case 'cerrar':
      // Con el cambio en camino no se cierra: la página se recarga al terminar.
      return estado.enviando ? estado : SITUACION_INICIAL;
    case 'escribir':
      return { ...estado, motivo: accion.motivo, error: null };
    case 'enviar':
      return { ...estado, enviando: true, error: null };
    case 'fallar':
      return { ...estado, enviando: false, error: accion.error };
  }
}

/**
 * Retirar, reactivar y marcar como prueba. Al terminar se recarga la ficha: el servidor decide qué queda editable.
 */
export function useSituacion(personaId: string) {
  const [estado, despachar] = useReducer(reducirSituacion, SITUACION_INICIAL);

  const guardar = async (pedido: Promise<AdminResult<SituacionPersona>>) => {
    despachar({ tipo: 'enviar' });
    const r = await pedido;
    // Sesión vencida: al recargar, el panel lleva a ingresar.
    if (r.ok || r.status === 401) return window.location.reload();
    despachar({ tipo: 'fallar', error: mensajeDeError(r, { respaldo: situacionContent.error }) });
  };

  const retirar = () => {
    const motivo = estado.motivo.trim();
    if (motivo.length < REGLAS_ADMIN.minMotivoRetiro) {
      return despachar({ tipo: 'fallar', error: situacionContent.retirar.motivoHint });
    }
    void guardar(retirarPersona(personaId, motivo));
  };

  return {
    ...estado,
    abrir: (dialogo: DialogoSituacion) => despachar({ tipo: 'abrir', dialogo }),
    cerrar: () => despachar({ tipo: 'cerrar' }),
    escribir: (motivo: string) => despachar({ tipo: 'escribir', motivo }),
    retirar,
    reactivar: () => void guardar(reactivarPersona(personaId)),
    cambiarPrueba: (esPrueba: boolean) => void guardar(marcarPrueba(personaId, esPrueba)),
  };
}
