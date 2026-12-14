import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { ListaTrabajadores } from '@volador/shared';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import { EVENTO_PERSONA_CREADA, listaHref, type FiltrosLista } from '@modules/admin/lib/admin';
import { listarPersonas } from '@modules/admin/services/adminApi';

/** Espera tras la última tecla del buscador antes de filtrar. */
export const ESPERA_BUSCAR_MS = 300;

export const SIN_FILTROS: FiltrosLista = {
  buscar: '',
  estado: undefined,
  tipo: undefined,
  formatosPendientes: false,
  situacion: undefined,
  pagina: 1,
};

export interface EstadoPersonas {
  /** Lo escrito en el buscador (se aplica a `filtros.buscar` tras la espera). */
  readonly texto: string;
  readonly filtros: FiltrosLista;
  readonly lista: ListaTrabajadores;
  readonly cargando: boolean;
  readonly error: string | null;
  /** Aviso corto tras registrar a alguien desde el modal. */
  readonly aviso: string | null;
}

export type AccionPersonas =
  | { readonly tipo: 'escribir'; readonly texto: string }
  | { readonly tipo: 'filtrar'; readonly filtros: FiltrosLista }
  | { readonly tipo: 'cargada'; readonly lista: ListaTrabajadores }
  | { readonly tipo: 'fallida'; readonly error: string }
  | { readonly tipo: 'avisar'; readonly aviso: string | null };

export function reducirPersonas(estado: EstadoPersonas, accion: AccionPersonas): EstadoPersonas {
  switch (accion.tipo) {
    case 'escribir':
      return { ...estado, texto: accion.texto };
    case 'filtrar':
      return { ...estado, filtros: accion.filtros, cargando: true, error: null, aviso: null };
    case 'cargada':
      return { ...estado, lista: accion.lista, cargando: false };
    case 'fallida':
      return { ...estado, cargando: false, error: accion.error };
    case 'avisar':
      return { ...estado, aviso: accion.aviso };
  }
}

/**
 * Lista de personas del panel: filtra al cambiar un control (el buscador, con espera), deja los filtros en la URL
 * (se comparten y sobreviven a recargar) y trae la lista de la API. Un filtro nuevo cancela el pedido anterior.
 */
export function usePersonasLista(inicial: ListaTrabajadores, filtrosIniciales: FiltrosLista) {
  const [estado, despachar] = useReducer(reducirPersonas, {
    texto: filtrosIniciales.buscar,
    filtros: filtrosIniciales,
    lista: inicial,
    cargando: false,
    error: null,
    aviso: null,
  });
  // Lo último pedido y escrito: lo leen el temporizador y los controles sin esperar al siguiente dibujo.
  const vigente = useRef({ filtros: filtrosIniciales, texto: filtrosIniciales.buscar });
  const reloj = useRef<number | undefined>(undefined);
  const pedido = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      window.clearTimeout(reloj.current);
      pedido.current?.abort();
    },
    [],
  );

  const aplicar = useCallback(async (filtros: FiltrosLista) => {
    window.clearTimeout(reloj.current);
    pedido.current?.abort();
    const control = new AbortController();
    pedido.current = control;
    vigente.current.filtros = filtros;
    despachar({ tipo: 'filtrar', filtros });
    window.history.replaceState(window.history.state, '', listaHref(filtros, filtros.pagina));

    const r = await listarPersonas(filtros, control.signal);
    if (control.signal.aborted) return;
    if (r.ok) return despachar({ tipo: 'cargada', lista: r.data });
    // Sesión vencida: al recargar, el panel lleva a ingresar y vuelve con los mismos filtros.
    if (r.status === 401) return window.location.reload();
    despachar({ tipo: 'fallida', error: mensajeDeError(r, { respaldo: adminContent.lista.errorLista }) });
  }, []);

  /** Aplica un cambio junto con lo que haya escrito en el buscador; siempre desde la primera página. */
  const filtrar = useCallback(
    (cambio: Partial<FiltrosLista> = {}) => {
      const { filtros, texto } = vigente.current;
      void aplicar({ ...filtros, buscar: texto.trim(), ...cambio, pagina: 1 });
    },
    [aplicar],
  );

  const escribir = (texto: string) => {
    vigente.current.texto = texto;
    despachar({ tipo: 'escribir', texto });
    window.clearTimeout(reloj.current);
    if (texto.trim() === vigente.current.filtros.buscar) return;
    reloj.current = window.setTimeout(() => filtrar(), ESPERA_BUSCAR_MS);
  };

  const limpiar = () => {
    vigente.current.texto = '';
    despachar({ tipo: 'escribir', texto: '' });
    void aplicar(SIN_FILTROS);
  };

  const reintentar = () => void aplicar(vigente.current.filtros);

  // Alta desde el modal "Nuevo trabajador" (otra isla): se vuelve a pedir la lista y se avisa.
  useEffect(() => {
    const alCrear = (evento: Event) => {
      const nombre = evento instanceof CustomEvent && typeof evento.detail === 'string' ? evento.detail : '';
      void aplicar(vigente.current.filtros).then(() =>
        despachar({ tipo: 'avisar', aviso: adminContent.lista.creado.replace('{nombre}', () => nombre) }),
      );
    };
    window.addEventListener(EVENTO_PERSONA_CREADA, alCrear);
    return () => window.removeEventListener(EVENTO_PERSONA_CREADA, alCrear);
  }, [aplicar]);

  return { ...estado, escribir, filtrar, limpiar, reintentar };
}
