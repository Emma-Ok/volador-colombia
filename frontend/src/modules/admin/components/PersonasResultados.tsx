import type { ListaTrabajadores } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, focusRing, tableBody, tableHead, tableRoot, tableRow } from '@core/ui/tokens';
import { EstadoBadge } from '@modules/admin/components/EstadoBadge';
import { SituacionBadges } from '@modules/admin/components/SituacionBadges';
import { adminContent } from '@modules/admin/data/admin.data';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import {
  contratistaHref,
  formatFecha,
  formatPercent,
  formatTemplate,
  listaHref,
  trabajadorHref,
  yaVencio,
  type FiltrosLista,
} from '@modules/admin/lib/admin';

type Fila = ListaTrabajadores['filas'][number];

const { lista: texts, estados, tipos } = adminContent;

const registro = (f: Fila) => (f.registradoEl ? formatFecha(f.registradoEl) : '—');
const tipoDe = (f: Fila) => (f.tipo ? tipos[f.tipo] : '—');
// El contratista se revisa en su propia ficha (soportes y certificado de ingreso); el trabajador, en la suya.
const detalleHref = (f: Fila) => (f.tipo === 'Contratista' ? contratistaHref(f.id) : trabajadorHref(f.id));
const evaluacion = (f: Fila) => (f.mejorPuntaje !== null && f.totalPreguntas !== null ? `${f.mejorPuntaje}/${f.totalPreguntas}` : '—');

export interface PersonasResultadosProps {
  readonly filas: readonly Fila[];
  /** Mensaje cuando no hay filas. */
  readonly vacio: string;
}

/** Personas encontradas: filas apiladas en el celular y tabla desde `md`. */
export function PersonasResultados({ filas, vacio }: PersonasResultadosProps) {
  if (filas.length === 0) {
    return <p className={cn(cardSurface, 'p-6 text-center text-sm text-ink-secondary')}>{vacio}</p>;
  }
  return (
    <div className={cn(cardSurface, 'overflow-hidden')}>
      <ul className="divide-y divide-line-soft md:hidden">
        {filas.map((f) => (
          <FilaMovil key={f.id} f={f} />
        ))}
      </ul>
      <table className={cn(tableRoot, 'hidden md:table')}>
        <Cabecera />
        <tbody className={tableBody}>
          {filas.map((f) => (
            <FilaTabla key={f.id} f={f} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SinFecha() {
  return (
    <span title={texts.sinFechaTitulo} data-sin-fecha>
      <Badge variant="warning">{texts.sinFecha}</Badge>
    </span>
  );
}

/** "Vence 05/12/2027" / "Venció …" y "Por vencer" dentro del plazo de aviso (no aplica a uno revocado). */
function Vencimiento({ f }: { readonly f: Fila }) {
  if (!f.certificadoVenceEl || f.certificadoRevocado) return null;
  const plantilla = yaVencio(f.certificadoVenceEl) ? texts.vencioEl : texts.venceEl;
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary" data-vence>
      <span className="whitespace-nowrap tabular-nums">{formatTemplate(plantilla, { fecha: formatFecha(f.certificadoVenceEl) })}</span>
      {f.porVencer && <Badge variant="warning">{estados.por_vencer}</Badge>}
    </span>
  );
}

/** "Reinducción" desde el segundo ciclo. */
function Reinduccion({ f }: { readonly f: Fila }) {
  return f.ciclo > 1 ? <Badge>{texts.reinduccion}</Badge> : null;
}

/** "Retiro 05/12/2026 · Terminó el contrato" (solo una persona retirada). */
function Retiro({ f }: { readonly f: Fila }) {
  if (!f.fechaRetiro) return null;
  return (
    <span className="mt-1 block text-xs break-words text-ink-secondary" data-retiro>
      {formatTemplate(situacionContent.lista.retiro, { fecha: formatFecha(f.fechaRetiro), motivo: f.motivoRetiro ?? '—' })}
    </span>
  );
}

function FilaMovil({ f }: { readonly f: Fila }) {
  return (
    <li>
      <a
        href={detalleHref(f)}
        className={cn('flex items-start justify-between gap-3 px-4 py-3 hover:bg-surface-subtle', focusRing, 'focus-visible:ring-inset')}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{f.nombre}</span>
          <span className="block font-mono text-xs text-ink-subtle tabular-nums">{f.cedula}</span>
          <span className="block text-xs text-ink-subtle" data-registro>
            {tipoDe(f)}
            {f.empresaContratista && <span data-empresa> · {f.empresaContratista}</span>} ·{' '}
            {texts.registradoEl.replace('{fecha}', () => registro(f))}
          </span>
          <span className="mt-1 block text-xs text-ink-subtle">
            <span className="font-mono tabular-nums">
              {f.actividadesCompletadas}/{f.actividadesTotal}
            </span>{' '}
            · {evaluacion(f)} · {f.peligros ? texts.peligrosSi : texts.peligrosNo}
          </span>
          <Vencimiento f={f} />
          <Retiro f={f} />
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <SituacionBadges situacion={f.situacion} esPrueba={f.esPrueba} />
          <EstadoBadge estado={f.estado} labels={estados} />
          <Reinduccion f={f} />
          {f.sinFechaExpedicion && <SinFecha />}
          {f.certificadoRevocado && <Badge variant="danger">{texts.revocado}</Badge>}
        </span>
      </a>
    </li>
  );
}

function Cabecera() {
  const c = texts.columnas;
  return (
    <thead className={tableHead}>
      <tr>
        <th scope="col" className="px-4 py-3 font-medium">
          {c.trabajador}
        </th>
        {[c.tipo, c.empresa, c.registro, c.estado].map((nombre) => (
          <th key={nombre} scope="col" className="px-3 py-3 font-medium">
            {nombre}
          </th>
        ))}
        {[c.actividades, c.video, c.evaluacion].map((nombre) => (
          <th key={nombre} scope="col" className="px-3 py-3 text-right font-medium">
            {nombre}
          </th>
        ))}
        <th scope="col" className="px-3 py-3 font-medium">
          {c.peligros}
        </th>
        <th scope="col" className="px-4 py-3 font-medium">
          {c.certificado}
        </th>
      </tr>
    </thead>
  );
}

function FilaTabla({ f }: { readonly f: Fila }) {
  const completas = f.actividadesTotal > 0 && f.actividadesCompletadas === f.actividadesTotal;
  return (
    <tr className={tableRow}>
      <td className="px-4 py-3">
        <a
          href={detalleHref(f)}
          className={cn('rounded-md font-medium text-ink hover:underline', focusRing)}
          aria-label={`${texts.verDetalle} ${f.nombre}`}
        >
          {f.nombre}
        </a>
        <span className="block font-mono text-xs text-ink-subtle tabular-nums">
          {f.cedula}
          {f.cargo ? ` · ${f.cargo}` : ''}
        </span>
        <Retiro f={f} />
      </td>
      <td className="px-3 py-3 text-ink-secondary" data-tipo>
        {tipoDe(f)}
      </td>
      <td className="px-3 py-3 text-ink" data-empresa>
        {f.empresaContratista ?? (
          <>
            <span aria-hidden="true" className="text-ink-subtle">
              —
            </span>
            <span className="sr-only">{texts.sinEmpresa}</span>
          </>
        )}
      </td>
      <td className="px-3 py-3 font-mono whitespace-nowrap text-ink-secondary tabular-nums" data-registro>
        {registro(f)}
      </td>
      <td className="px-3 py-3">
        <span className="flex flex-wrap items-center gap-1.5">
          <SituacionBadges situacion={f.situacion} esPrueba={f.esPrueba} />
          <EstadoBadge estado={f.estado} labels={estados} />
          <Reinduccion f={f} />
          {f.sinFechaExpedicion && <SinFecha />}
        </span>
      </td>
      <td className={cn('px-3 py-3 text-right font-mono tabular-nums', completas ? 'text-success' : 'text-zinc-700')} data-actividades>
        {f.actividadesCompletadas}/{f.actividadesTotal}
      </td>
      <td className={cn('px-3 py-3 text-right font-mono tabular-nums', f.videoCompletado ? 'text-success' : 'text-zinc-700')}>
        {formatPercent(f.porcentajeVideo)}%
      </td>
      <td className="px-3 py-3 text-right font-mono text-zinc-700 tabular-nums">{evaluacion(f)}</td>
      <td className={cn('px-3 py-3', f.peligros ? 'text-zinc-700' : 'text-ink-subtle')}>
        {f.peligros ? texts.peligrosSi : texts.peligrosNo}
      </td>
      <td className="px-4 py-3">
        <Certificado f={f} />
      </td>
    </tr>
  );
}

function Certificado({ f }: { readonly f: Fila }) {
  if (!f.certificadoCodigo) return <span className="text-ink-subtle">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-mono text-xs text-zinc-700">{f.certificadoFecha ? formatFecha(f.certificadoFecha) : ''}</span>
      {f.certificadoRevocado && <Badge variant="danger">{texts.revocado}</Badge>}
      <Vencimiento f={f} />
    </span>
  );
}

/** Rango visible y enlaces a la página anterior y siguiente (conservan los filtros). */
export function PersonasPaginacion({ lista, filtros }: { readonly lista: ListaTrabajadores; readonly filtros: FiltrosLista }) {
  if (lista.total === 0) return null;
  const desde = (lista.pagina - 1) * lista.porPagina + 1;
  const hasta = Math.min(lista.total, lista.pagina * lista.porPagina);
  const anterior = { variant: 'outline', size: 'sm', icon: 'chevron-left' } as const;
  const siguiente = { variant: 'outline', size: 'sm', icon: 'chevron-right', iconPosition: 'end' } as const;
  return (
    <nav aria-label={texts.paginacion} className="flex flex-wrap items-center justify-between gap-3">
      <p className="font-mono text-xs text-ink-secondary tabular-nums">
        {formatTemplate(texts.rango, { desde, hasta, total: lista.total })}
      </p>
      <div className="flex gap-2">
        {lista.pagina > 1 ? (
          <Button {...anterior} href={listaHref(filtros, lista.pagina - 1)}>
            {texts.anterior}
          </Button>
        ) : (
          <Button {...anterior} disabled>
            {texts.anterior}
          </Button>
        )}
        {hasta < lista.total ? (
          <Button {...siguiente} href={listaHref(filtros, lista.pagina + 1)}>
            {texts.siguiente}
          </Button>
        ) : (
          <Button {...siguiente} disabled>
            {texts.siguiente}
          </Button>
        )}
      </div>
    </nav>
  );
}
