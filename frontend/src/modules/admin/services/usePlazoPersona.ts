import { useState } from 'react';
import type { PlazoPersona } from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import { json, pedir } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { esPlazoPersona } from '@modules/admin/lib/plazoCapacitacion';

const DIA_BOGOTA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Mañana en Bogotá (`aaaa-mm-dd`): la fecha más temprana que acepta el servidor al ampliar. */
export const mananaBogota = () => DIA_BOGOTA.format(new Date(Date.now() + 86_400_000));

/** Plazo de la persona en su ficha y el diálogo "Ampliar plazo" (solo rol sst; el servidor lo audita). */
export function usePlazoPersona(personaId: string, inicial: PlazoPersona) {
  const [plazo, setPlazo] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abrir = () => {
    setFecha(inicial.fechaLimite && inicial.fechaLimite >= mananaBogota() ? inicial.fechaLimite : mananaBogota());
    setError(null);
    setAbierto(true);
  };

  const ampliar = async () => {
    if (enviando || !fecha) return;
    setEnviando(true);
    const r = await pedir(API_ADMIN.plazoPersona(personaId), json('POST', { fechaLimite: fecha }), esPlazoPersona);
    setEnviando(false);
    if (r.ok) {
      setPlazo(r.data);
      return setAbierto(false);
    }
    if (r.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setError(mensajeDeError(r, { respaldo: adminContent.errores.network }));
  };

  return { plazo, abierto, setAbierto, fecha, setFecha, enviando, error, abrir, ampliar };
}
