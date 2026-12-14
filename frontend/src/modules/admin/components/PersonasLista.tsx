import { useRef } from 'react';
import type { ListaTrabajadores } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Cargando } from '@core/ui/atoms/Cargando';
import { Icon } from '@core/ui/icons/Icon';
import { EstadoCarga } from '@core/ui/molecules/EstadoCarga';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { focusRing } from '@core/ui/tokens';
import { PersonasFiltros } from '@modules/admin/components/PersonasFiltros';
import { PersonasPaginacion, PersonasResultados } from '@modules/admin/components/PersonasResultados';
import { adminContent } from '@modules/admin/data/admin.data';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';
import { formatTemplate, hayFiltros, type FiltrosLista } from '@modules/admin/lib/admin';
import { usePersonasLista } from '@modules/admin/services/usePersonasLista';

export interface PersonasListaProps {
  readonly inicial: ListaTrabajadores;
  readonly filtrosIniciales: FiltrosLista;
}

const { lista: texts } = adminContent;

/** Por qué no hay filas: nadie registrado, nadie con esos filtros o ninguna retirada / de prueba. */
function textoVacio(filtros: FiltrosLista): string {
  if (!hayFiltros(filtros)) return texts.vacio;
  const { situacion } = filtros;
  const soloSituacion = situacion !== undefined && !hayFiltros({ ...filtros, situacion: undefined });
  return soloSituacion ? situacionContent.lista.vacio[situacion] : texts.vacioFiltros;
}

/** Lista de personas (isla): barra de filtros, contador y resultados. El primer dibujo llega del servidor. */
function PersonasListaIsla({ inicial, filtrosIniciales }: PersonasListaProps) {
  const p = usePersonasLista(inicial, filtrosIniciales);
  const buscador = useRef<HTMLInputElement>(null);
  const conFiltros = hayFiltros(p.filtros);
  const { total } = p.lista;

  const limpiar = () => {
    p.limpiar();
    // El enlace desaparece: el foco pasa al buscador en vez de perderse.
    buscador.current?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <PersonasFiltros ref={buscador} texto={p.texto} filtros={p.filtros} onEscribir={p.escribir} onFiltrar={p.filtrar} />

      <div className="flex min-h-11 items-center gap-3 text-label desk:min-h-6">
        <p role="status" className="text-ink-secondary tabular-nums" data-contador>
          {total === 1 ? texts.contadorUno : formatTemplate(texts.contadorVarios, { n: total })}
        </p>
        {/* Filtrar en obra puede tardar: el giro dice que la lista se está actualizando (la anterior queda atenuada). */}
        {p.cargando && <Cargando tamano="sm" />}
        {p.aviso && !p.cargando && (
          <p role="status" className="flex items-center gap-1.5 font-medium text-success" data-aviso-creado>
            <Icon name="check" />
            {p.aviso}
          </p>
        )}
        {(conFiltros || p.texto !== '') && (
          <button
            type="button"
            onClick={limpiar}
            className={cn(
              'min-h-11 cursor-pointer rounded-md font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink desk:min-h-6',
              focusRing,
            )}
          >
            {texts.limpiar}
          </button>
        )}
      </div>

      {p.error && !p.cargando && (
        <EstadoCarga estado="error" mensajeError={p.error} onReintentar={p.reintentar} textoReintentar={texts.reintentar} />
      )}

      <div
        aria-busy={p.cargando}
        className={cn('flex flex-col gap-4 transition-opacity duration-150 motion-reduce:transition-none', p.cargando && 'opacity-60')}
      >
        <PersonasResultados filas={p.lista.filas} vacio={textoVacio(p.filtros)} />
        <PersonasPaginacion lista={p.lista} filtros={p.filtros} />
      </div>
    </div>
  );
}

export const PersonasLista = conLimiteDeError(PersonasListaIsla, 'PersonasLista');
