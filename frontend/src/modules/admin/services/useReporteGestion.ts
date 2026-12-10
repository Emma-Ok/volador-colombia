import { useState } from 'react';
import type { ActualizarReportePayload, ReporteDetalle } from '@volador/shared';
import { erroresCambioReporte, type EstadoReporte } from '@volador/shared/reportes-reglas';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { reportesApi } from '@modules/admin/services/reportesApi';

/** Lo que se edita en la gestión; los textos vacíos equivalen a "sin valor". */
export interface BorradorGestion {
  readonly estado: EstadoReporte;
  readonly responsableAdminId: string;
  readonly fechaCompromiso: string;
  readonly accionCorrectiva: string;
  readonly comentario: string;
}

type Gestionable = Pick<ReporteDetalle, 'estado' | 'responsable' | 'fechaCompromiso' | 'accionCorrectiva'>;

export function borradorDeGestion(r: Gestionable): BorradorGestion {
  return {
    estado: r.estado,
    responsableAdminId: r.responsable?.id ?? '',
    fechaCompromiso: r.fechaCompromiso ?? '',
    accionCorrectiva: r.accionCorrectiva ?? '',
    comentario: '',
  };
}

/** Solo lo que cambió respecto al reporte guardado (así el historial no registra cambios que no hubo). */
export function cambiosDeGestion(r: Gestionable, b: BorradorGestion): ActualizarReportePayload {
  const antes = borradorDeGestion(r);
  const accion = b.accionCorrectiva.trim();
  const comentario = b.comentario.trim();
  return {
    ...(b.estado !== antes.estado ? { estado: b.estado } : {}),
    ...(b.responsableAdminId !== antes.responsableAdminId ? { responsableAdminId: b.responsableAdminId || null } : {}),
    ...(b.fechaCompromiso !== antes.fechaCompromiso ? { fechaCompromiso: b.fechaCompromiso || null } : {}),
    ...(accion !== antes.accionCorrectiva ? { accionCorrectiva: accion || null } : {}),
    ...(comentario ? { comentario } : {}),
  };
}

interface Aviso {
  readonly tipo: 'ok' | 'error';
  readonly texto: string;
  /** Otro admin lo cambió mientras tanto: hay que recargar para no pisar su cambio. */
  readonly recargar?: boolean;
}

/** Gestión del reporte (rol sst): borrador, las mismas reglas del servidor antes de enviar, y guardado. */
export function useReporteGestion(inicial: ReporteDetalle, texts: AdminReportesTexts) {
  const [reporte, setReporte] = useState(inicial);
  const [borrador, setBorrador] = useState(() => borradorDeGestion(inicial));
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  const cambiar = (cambios: Partial<BorradorGestion>) => {
    setBorrador((b) => ({ ...b, ...cambios }));
    setAviso(null);
  };

  const guardar = async () => {
    if (guardando) return;
    const cambio = cambiosDeGestion(reporte, borrador);
    const problema = erroresCambioReporte(reporte, cambio)[0];
    if (problema) return setAviso({ tipo: 'error', texto: problema.mensaje });
    setGuardando(true);
    const result = await reportesApi.actualizar(reporte.id, cambio);
    setGuardando(false);
    if (result.ok) {
      setReporte(result.data);
      setBorrador(borradorDeGestion(result.data));
      return setAviso({ tipo: 'ok', texto: texts.detalle.guardado });
    }
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    const texto = mensajeDeError(result, { respaldo: adminContent.errores.network });
    setAviso({ tipo: 'error', texto, recargar: result.codigo === 'reporte_cambio' });
  };

  return { reporte, borrador, guardando, aviso, cambiar, guardar };
}

export type ControlGestion = ReturnType<typeof useReporteGestion>;
