import { useState, type Ref } from 'react';
import {
  CLAVES_FILTRO_ADMINISTRADOS,
  contarFiltrosActivos,
  filtroActivo,
  SIN_FILTROS_ADMINISTRADOS,
  type ClaveFiltroAdministrados,
} from '@volador/shared/administrados/filtros';
import type { FiltrosAdministrados } from '@volador/shared/administrados/filtros';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { fieldControl, focusRing } from '@core/ui/tokens';
import { adminContent } from '@modules/admin/data/admin.data';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import type { FiltrosLista } from '@modules/admin/lib/admin';
import { PanelFiltros } from '@modules/admin/components/PanelFiltros';

export interface PersonasFiltrosProps {
  readonly ref?: Ref<HTMLInputElement>;
  readonly texto: string;
  readonly filtros: FiltrosLista;
  readonly onEscribir: (texto: string) => void;
  readonly onFiltrar: (cambio?: Partial<FiltrosLista>) => void;
  readonly puedeIncluirPrueba?: boolean;
}

const { lista: texts, estados, tipos, routes } = adminContent;
const { lista: textosSituacion } = situacionContent;

/** Texto del chip de un filtro aplicado ("Estado: Completado"). */
export function textoChip(f: FiltrosAdministrados, clave: ClaveFiltroAdministrados): string {
  switch (clave) {
    case 'situacion':
      return f.situacion ? `${textosSituacion.label}: ${textosSituacion.opciones[f.situacion]}` : '';
    case 'estado':
      return f.estado ? `${texts.estadoLabel}: ${estados[f.estado]}` : '';
    case 'tipo':
      return f.tipo ? `${texts.tipoLabel}: ${tipos[f.tipo]}` : '';
    case 'formatosPendientes':
      return texts.formatosPendientes;
    case 'incluirPrueba':
      return texts.incluirPrueba;
    case 'induccion':
      return f.induccion ? `${texts.induccionLabel}: ${texts.induccionOpciones[f.induccion]}` : '';
  }
}

function ChipsFiltros({
  filtros,
  activos,
  onFiltrar,
}: {
  readonly filtros: FiltrosLista;
  readonly activos: readonly ClaveFiltroAdministrados[];
  readonly onFiltrar: PersonasFiltrosProps['onFiltrar'];
}) {
  if (activos.length === 0) return null;
  return (
    <ul aria-label={texts.filtrosActivos} className="flex flex-wrap gap-2" data-filtros-chips>
      {activos.map((clave) => {
        const etiqueta = textoChip(filtros, clave);
        return (
          <li key={clave}>
            <span className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-lg border border-ink bg-surface-subtle py-0.5 pr-0.5 pl-3 text-label font-medium text-ink">
              <span className="min-w-0 truncate">{etiqueta}</span>
              <button
                type="button"
                onClick={() => onFiltrar({ [clave]: SIN_FILTROS_ADMINISTRADOS[clave] })}
                aria-label={texts.quitarFiltro.replace('{filtro}', () => etiqueta)}
                className={cn(
                  'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-surface-muted',
                  focusRing,
                )}
              >
                <Icon name="x" />
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Barra de filtros (igual en el celular y en escritorio): buscador + "Filtros (n)", que abre todos los filtros en un
 * Modal (hoja desde abajo en el celular), y debajo un chip por filtro aplicado con su X. Nada se desliza de lado.
 * El buscador sigue siendo un formulario GET: antes de hidratar, Enter filtra igual.
 */
export function PersonasFiltros({ ref, texto, filtros, onEscribir, onFiltrar, puedeIncluirPrueba = false }: PersonasFiltrosProps) {
  const [abierto, setAbierto] = useState(false);
  const n = contarFiltrosActivos(filtros);
  const activos = CLAVES_FILTRO_ADMINISTRADOS.filter((clave) => filtroActivo(filtros, clave));

  return (
    <div className="flex flex-col gap-3">
      <form
        method="get"
        action={routes.inicio}
        role="search"
        aria-label={texts.filtrosLabel}
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          onFiltrar();
        }}
        className="flex items-center gap-2"
      >
        <div className="relative min-w-0 flex-1 desk:max-w-90">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" />
          <input
            ref={ref}
            type="search"
            name="buscar"
            value={texto}
            onChange={(e) => onEscribir(e.target.value)}
            aria-label={texts.buscarLabel}
            placeholder={texts.buscarLabel}
            maxLength={100}
            className={cn(fieldControl, 'h-11 pl-9 desk:h-10 desk:min-h-10 desk:text-label')}
          />
        </div>
        <Button
          variant="outline"
          icon="filter"
          aria-haspopup="dialog"
          onClick={() => setAbierto(true)}
          className={cn('shrink-0', n > 0 && 'border-ink ring-1 ring-ink')}
          data-filtros-boton
        >
          {n > 0 ? texts.filtrosConteo.replace('{n}', () => String(n)) : texts.filtros}
        </Button>
      </form>

      <ChipsFiltros filtros={filtros} activos={activos} onFiltrar={onFiltrar} />

      <PanelFiltros
        abierto={abierto}
        filtros={filtros}
        puedeIncluirPrueba={puedeIncluirPrueba}
        onCerrar={() => setAbierto(false)}
        onAplicar={(elegidos) => {
          setAbierto(false);
          onFiltrar(elegidos);
        }}
      />
    </div>
  );
}
