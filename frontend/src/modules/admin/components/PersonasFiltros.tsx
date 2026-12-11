import type { ReactNode, Ref } from 'react';
import { FILTROS_ESTADO_TRABAJADOR, FILTROS_SITUACION, TIPOS_TRABAJADOR } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { fieldControl, filterControl } from '@core/ui/tokens';
import { adminContent } from '@modules/admin/data/admin.data';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import type { FiltrosLista } from '@modules/admin/lib/admin';

export interface PersonasFiltrosProps {
  readonly ref?: Ref<HTMLInputElement>;
  readonly texto: string;
  readonly filtros: FiltrosLista;
  readonly onEscribir: (texto: string) => void;
  readonly onFiltrar: (cambio?: Partial<FiltrosLista>) => void;
}

const { lista: texts, estados, tipos, routes } = adminContent;
const { lista: textosSituacion } = situacionContent;

/**
 * Barra de filtros: una fila en escritorio; en el celular, el buscador a lo ancho y los filtros en una fila que se
 * desliza. Sigue siendo un formulario GET: antes de hidratar, Enter en el buscador filtra igual.
 */
export function PersonasFiltros({ ref, texto, filtros, onEscribir, onFiltrar }: PersonasFiltrosProps) {
  return (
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
      className="flex flex-col gap-3 desk:flex-row desk:items-center"
    >
      <div className="relative desk:max-w-90 desk:min-w-0 desk:flex-1">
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
          className={cn(fieldControl, 'h-11 pl-9 desk:h-10 desk:text-label')}
        />
      </div>
      {/* El margen negativo lleva la fila hasta el borde de la pantalla; el relleno deja ver el anillo de foco. */}
      <div
        className="-mx-5 -my-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-5 py-1 md:-mx-8 md:px-8 desk:m-0 desk:overflow-visible desk:p-0"
        data-filtros
      >
        <FiltroSelect
          name="situacion"
          label={textosSituacion.label}
          valor={filtros.situacion}
          opciones={FILTROS_SITUACION}
          nombres={textosSituacion.opciones}
          sinValor={textosSituacion.activas}
          onCambiar={(situacion) => onFiltrar({ situacion })}
        />
        <FiltroSelect
          name="estado"
          label={texts.estadoLabel}
          valor={filtros.estado}
          opciones={FILTROS_ESTADO_TRABAJADOR}
          nombres={estados}
          onCambiar={(estado) => onFiltrar({ estado })}
        />
        <FiltroSelect
          name="tipo"
          label={texts.tipoLabel}
          valor={filtros.tipo}
          opciones={TIPOS_TRABAJADOR}
          nombres={tipos}
          onCambiar={(tipo) => onFiltrar({ tipo })}
        />
        <FiltroFormatos activo={filtros.formatosPendientes} onCambiar={(formatosPendientes) => onFiltrar({ formatosPendientes })} />
      </div>
    </form>
  );
}

/** El control nativo cubre la ficha sin verse: conserva teclado, lector de pantalla y la rueda del celular. */
const controlInvisible = 'absolute inset-0 size-full cursor-pointer appearance-none text-body opacity-0';

/** Ficha de un filtro: mismo alto, radio y borde que el buscador; el anillo de foco sigue al control que contiene. */
function Filtro({ activo, children }: { readonly activo: boolean; readonly children: ReactNode }) {
  return (
    <div className={cn(filterControl, 'h-11 desk:h-10', activo && 'border-ink bg-surface-subtle ring-1 ring-ink hover:border-ink')}>
      {children}
    </div>
  );
}

/** Casilla "Formatos pendientes". */
function FiltroFormatos({ activo, onCambiar }: { readonly activo: boolean; readonly onCambiar: (activo: boolean) => void }) {
  return (
    <Filtro activo={activo}>
      <input
        type="checkbox"
        name="formatosPendientes"
        value="1"
        checked={activo}
        onChange={(e) => onCambiar(e.target.checked)}
        aria-label={texts.formatosPendientes}
        className={controlInvisible}
      />
      <span
        aria-hidden="true"
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-sm border',
          activo ? 'border-ink bg-ink text-white' : 'border-line-control',
        )}
      >
        {activo && <Icon name="check" className="size-3" />}
      </span>
      <span aria-hidden="true">{texts.formatosPendientes}</span>
    </Filtro>
  );
}

interface FiltroSelectProps<T extends string> {
  readonly name: string;
  readonly label: string;
  readonly valor: T | undefined;
  readonly opciones: readonly T[];
  readonly nombres: Readonly<Record<T, string>>;
  /** Texto de la opción vacía (por defecto, "Todos"). */
  readonly sinValor?: string;
  readonly onCambiar: (valor: T | undefined) => void;
}

/** Select con la etiqueta adentro ("Estado: Todos"). */
function FiltroSelect<T extends string>({
  name,
  label,
  valor,
  opciones,
  nombres,
  sinValor = texts.todos,
  onCambiar,
}: FiltroSelectProps<T>) {
  return (
    <Filtro activo={valor !== undefined}>
      <span aria-hidden="true">
        <span className="text-ink-secondary">{label}:</span> {valor ? nombres[valor] : sinValor}
      </span>
      <Icon name="chevron-down" className="text-ink-subtle" />
      <select
        name={name}
        aria-label={label}
        value={valor ?? ''}
        onChange={(e) => onCambiar(opciones.find((o) => o === e.target.value))}
        className={controlInvisible}
      >
        <option value="">{sinValor}</option>
        {opciones.map((o) => (
          <option key={o} value={o}>
            {nombres[o]}
          </option>
        ))}
      </select>
    </Filtro>
  );
}
