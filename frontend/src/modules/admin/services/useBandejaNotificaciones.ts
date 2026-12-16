import { useRef, useState } from 'react';
import type { ListaNotificaciones, Notificacion } from '@volador/shared';
import type { EstadoCarga } from '@volador/shared/ui/estado-carga';
import type { PrioridadNotificacion } from '@volador/shared/notificaciones-reglas';
import { filtrosDeTab, trasLeer, trasLeerTodas, type TabBandeja } from '@modules/admin/lib/bandejaNotificaciones';
import { notificacionesApi } from '@modules/admin/services/notificacionesApi';

/**
 * Bandeja del admin por tabs: el primer tab llega con la página (SSR); cambiar de tab o de página pide la lista a
 * la API (`?categoria=` / `?noLeidas=1`) con su estado de carga. Un pedido nuevo deja sin efecto al anterior.
 */
export function useBandejaNotificaciones(
  inicial: ListaNotificaciones,
  tabInicial: TabBandeja,
  prioridad: PrioridadNotificacion | undefined,
) {
  const [tab, setTab] = useState<TabBandeja>(tabInicial);
  const [lista, setLista] = useState(inicial);
  const [estado, setEstado] = useState<EstadoCarga>(inicial.items.length > 0 ? 'listo' : 'vacio');
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const ultimo = useRef(0);

  const cargar = async (nuevoTab: TabBandeja, pagina = 1) => {
    const pedido = ++ultimo.current;
    setTab(nuevoTab);
    setEstado('cargando');
    const r = await notificacionesApi.listar(filtrosDeTab(nuevoTab, prioridad, pagina));
    if (pedido !== ultimo.current) return;
    if (!r.ok && r.status === 401) return window.location.reload();
    if (!r.ok) return setEstado('error');
    setLista(r.data);
    setEstado(r.data.items.length > 0 ? 'listo' : 'vacio');
  };

  const marcar = async (n: Notificacion): Promise<boolean> => {
    if (n.leidaEn !== null) return true;
    const r = await notificacionesApi.leer(n.id);
    setError(!r.ok);
    if (!r.ok) return false;
    setLista((l) => trasLeer(l, n, r.data.noLeidas, new Date().toISOString()));
    return true;
  };

  const abrir = async (n: Notificacion) => {
    const ok = await marcar(n);
    if (ok && n.enlace) window.location.assign(n.enlace);
  };

  const leerTodas = async () => {
    setOcupado(true);
    const r = await notificacionesApi.leerTodas();
    setOcupado(false);
    setError(!r.ok);
    if (r.ok) setLista((l) => trasLeerTodas(l, new Date().toISOString()));
  };

  return { tab, lista, estado, error, ocupado, cargar, marcar, abrir, leerTodas };
}
