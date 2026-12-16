import type { ResumenAdmin, ResumenPlazos } from '@volador/shared';
import { adminContent } from '@modules/admin/data/admin.data';
import { plazoCapacitacionContent } from '@modules/admin/data/admin.plazoCapacitacion.data';
import { formatPercent, formatTemplate, listaHref } from '@modules/admin/lib/admin';
import { SIN_FILTROS } from '@modules/admin/services/usePersonasLista';

/** Una cifra del panel; con `href` abre la lista ya filtrada. */
export interface TarjetaResumen {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly tone?: string | undefined;
  readonly href?: string | undefined;
  readonly note?: string | undefined;
  readonly noteTone?: string | undefined;
}

const { cards: t, revocados } = adminContent.resumen;
const textosPlazo = plazoCapacitacionContent.resumen;

/** Las tarjetas del vencimiento abren la lista (primer tab del panel) ya filtrada. */
const enLista = (estado: 'por_vencer' | 'vencido' | 'plazo_por_vencer' | 'plazo_vencido') =>
  `${listaHref({ ...SIN_FILTROS, estado }, 1)}#lista-titulo`;
const siHay = (n: number, tono: string) => (n > 0 ? tono : undefined);

/** Los cuatro indicadores que se ven siempre, arriba del panel. */
export function tarjetasClave(r: ResumenAdmin): readonly TarjetaResumen[] {
  return [
    { id: 'personas', label: t.personas, value: String(r.personas) },
    { id: 'cumplimiento', label: t.cumplimiento, value: `${formatPercent(r.porcentajeCumplimiento)}%` },
    { id: 'completados', label: t.completados, value: String(r.completados), tone: 'text-success' },
    { id: 'vencidos', label: t.vencidos, value: String(r.vencidos), tone: siHay(r.vencidos, 'text-danger'), href: enLista('vencido') },
  ];
}

export function tarjetasCapacitacion(r: ResumenAdmin): readonly TarjetaResumen[] {
  return [
    { id: 'en-progreso', label: t.enProgreso, value: String(r.enProgreso), tone: 'text-amber-700' },
    { id: 'sin-iniciar', label: t.sinIniciar, value: String(r.sinIniciar) },
    {
      id: 'certificados',
      label: t.certificados,
      value: String(r.certificadosEmitidos),
      note: r.certificadosRevocados > 0 ? formatTemplate(revocados, { n: r.certificadosRevocados }) : undefined,
      noteTone: 'text-danger',
    },
  ];
}

/** Certificados por vencer y, si se pudieron cargar, los plazos de la capacitación. */
export function tarjetasVencimientos(r: ResumenAdmin, plazos: ResumenPlazos | undefined): readonly TarjetaResumen[] {
  const porVencer: TarjetaResumen = {
    id: 'por-vencer',
    label: t.porVencer,
    value: String(r.porVencer),
    tone: siHay(r.porVencer, 'text-amber-700'),
    href: enLista('por_vencer'),
  };
  if (!plazos) return [porVencer];
  return [
    porVencer,
    {
      id: 'plazo-por-vencer',
      label: textosPlazo.porVencer,
      value: String(plazos.porVencer),
      tone: siHay(plazos.porVencer, 'text-amber-700'),
      href: enLista('plazo_por_vencer'),
      note: textosPlazo.porVencerAyuda,
    },
    {
      id: 'plazo-vencido',
      label: textosPlazo.vencidos,
      value: String(plazos.vencidos),
      tone: siHay(plazos.vencidos, 'text-danger'),
      href: enLista('plazo_vencido'),
      note: textosPlazo.vencidosAyuda,
    },
  ];
}
