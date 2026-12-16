import { useCallback, useEffect, useState } from 'react';
import type { Notificacion } from '@volador/shared';
import { LIMITES_NOTIFICACION } from '@volador/shared/notificaciones-reglas';
import { notificacionesApi } from '@modules/admin/services/notificacionesApi';

type EstadoLista = 'inactiva' | 'cargando' | 'lista' | 'error';

const marcarLeidas = (items: readonly Notificacion[], id?: string): Notificacion[] =>
  items.map((n) => (n.leidaEn === null && (id === undefined || n.id === id) ? { ...n, leidaEn: new Date().toISOString() } : n));

/**
 * Campana del panel: cuenta las no leídas al cargar, cada 60 s (con la pestaña visible) y al volver a la pestaña;
 * al abrir trae las últimas 10. Abrir una notificación la marca como leída y lleva a su enlace.
 */
export function useCampana() {
  const [noLeidas, setNoLeidas] = useState(0);
  const [abierta, setAbierta] = useState(false);
  const [estado, setEstado] = useState<EstadoLista>('inactiva');
  const [items, setItems] = useState<Notificacion[]>([]);

  const contar = useCallback(async () => {
    const r = await notificacionesApi.conteo();
    if (r.ok) setNoLeidas(r.data.noLeidas);
  }, []);

  useEffect(() => {
    const siVisible = () => {
      if (document.visibilityState === 'visible') void contar();
    };
    siVisible();
    const intervalo = window.setInterval(siVisible, LIMITES_NOTIFICACION.sondeoSegundos * 1000);
    document.addEventListener('visibilitychange', siVisible);
    window.addEventListener('focus', siVisible);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', siVisible);
      window.removeEventListener('focus', siVisible);
    };
  }, [contar]);

  const cargar = useCallback(async () => {
    setEstado('cargando');
    const r = await notificacionesApi.ultimas();
    if (!r.ok) {
      setEstado('error');
      return;
    }
    setItems(r.data.items);
    setNoLeidas(r.data.noLeidas);
    setEstado('lista');
  }, []);

  const cambiarAbierta = (valor: boolean) => {
    setAbierta(valor);
    if (valor) void cargar();
  };

  /** Marca como leída (si hacía falta) y navega a su enlace. */
  const abrir = async (n: Notificacion) => {
    if (n.leidaEn === null) {
      const r = await notificacionesApi.leer(n.id);
      if (r.ok) setNoLeidas(r.data.noLeidas);
      setItems((actuales) => marcarLeidas(actuales, n.id));
    }
    if (n.enlace) window.location.assign(n.enlace);
  };

  const leerTodas = async () => {
    const r = await notificacionesApi.leerTodas();
    if (!r.ok) return;
    setNoLeidas(r.data.noLeidas);
    setItems((actuales) => marcarLeidas(actuales));
  };

  return { noLeidas, abierta, estado, items, cambiarAbierta, abrir, leerTodas, reintentar: () => void cargar() };
}
