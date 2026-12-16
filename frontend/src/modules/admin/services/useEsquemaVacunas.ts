import { useState } from 'react';
import type { ConfigVacunas } from '@volador/shared';
import { API_ADMIN, LIMITES_VACUNAS, type VacunaId } from '@volador/shared/reglas';
import { json, pedir } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import type { EsquemaVacunasTexts } from '@modules/admin/data/admin.vacunas.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { borradorValido, borradorVacunas, configVacunasDe, esConfigVacunas, hayCambiosVacunas } from '@modules/admin/lib/vacunas';
import type { AvisoConfig } from '@modules/admin/services/useConfigReportes';

/** Esquema de vacunas de la empresa: dosis, días entre ellas y margen se guardan juntos (`PUT /configuracion/vacunas`). */
export function useEsquemaVacunas(inicial: ConfigVacunas, texts: EsquemaVacunasTexts) {
  const [guardado, setGuardado] = useState(inicial);
  const [borrador, setBorrador] = useState(() => borradorVacunas(inicial));
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);
  const puedeGuardar = borradorValido(borrador) && hayCambiosVacunas(guardado, borrador) && !ocupado;

  const cambiarDias = (vacuna: VacunaId, cambio: (dias: readonly string[]) => readonly string[]) => {
    setBorrador((b) => ({ ...b, esquema: { ...b.esquema, [vacuna]: cambio(b.esquema[vacuna]) } }));
    setAviso(null);
  };
  const escribir = (vacuna: VacunaId, indice: number, valor: string) =>
    cambiarDias(vacuna, (dias) => dias.map((d, i) => (i === indice ? valor : d)));
  const agregar = (vacuna: VacunaId) => cambiarDias(vacuna, (dias) => [...dias, '']);
  const quitar = (vacuna: VacunaId) => cambiarDias(vacuna, (dias) => dias.slice(0, -1));
  const cambiarMargen = (margen: string) => {
    setBorrador((b) => ({ ...b, margen }));
    setAviso(null);
  };
  /** La primera dosis no está en el borrador. */
  const puedeAgregar = (vacuna: VacunaId) => borrador.esquema[vacuna].length + 1 < LIMITES_VACUNAS.dosis.max;

  const guardar = async () => {
    if (!puedeGuardar) return;
    setOcupado(true);
    const r = await pedir(API_ADMIN.configVacunas, json('PUT', configVacunasDe(borrador)), esConfigVacunas);
    setOcupado(false);
    if (r.ok) {
      setGuardado(r.data);
      setBorrador(borradorVacunas(r.data));
      return setAviso({ tipo: 'ok', texto: texts.guardado });
    }
    if (r.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(r, { respaldo: adminContent.errores.network }) });
  };

  return { borrador, ocupado, aviso, puedeGuardar, puedeAgregar, escribir, agregar, quitar, cambiarMargen, guardar };
}
