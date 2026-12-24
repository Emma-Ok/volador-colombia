import { useState } from 'react';
import type { CategoriaReporte } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { cardSurface } from '@core/ui/tokens';
import { Interruptor } from '@modules/admin/components/Interruptor';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import { reportesApi } from '@modules/admin/services/reportesApi';
import { mover, type AvisoConfig } from '@modules/admin/services/useConfigReportes';
import { ResultadoGuardado } from './ResultadoGuardado';
import type { TarjetaConfigProps } from './CanalTarjeta';
import { CategoriaForm, type DatosCategoria } from './CategoriaForm';

/** Qué formulario está abierto: el de una categoría, el de una nueva o ninguno. */
type Abierto = { readonly tipo: 'editar'; readonly id: string } | { readonly tipo: 'nueva' } | null;

/** Categorías del formulario: agregar, renombrar, activar o desactivar y ordenar (no se borran: los reportes las usan). */
export function CategoriasTarjeta({ control, editable, texts }: TarjetaConfigProps) {
  const { config, ocupado, aplicar } = control;
  const { categorias } = config;
  const t = texts.categorias;
  const [abierto, setAbierto] = useState<Abierto>(null);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);

  const guardar = async (pedido: Parameters<typeof aplicar>[0]) => {
    const resultado = await aplicar(pedido);
    setAviso(resultado);
    if (resultado.tipo === 'ok') setAbierto(null);
  };
  const ordenar = (indice: number, paso: -1 | 1) =>
    void guardar(reportesApi.ordenarCategorias(mover(categorias, indice, paso).map((c) => c.id)));

  return (
    <section aria-labelledby="categorias-titulo" className={cn(cardSurface, 'p-4 sm:p-6')} data-config-categorias>
      <h2 id="categorias-titulo" className="text-heading font-semibold text-ink">
        {t.title}
      </h2>
      <p className="mt-1 text-label text-ink-secondary">{t.intro}</p>
      <ul className="mt-4 divide-y divide-line-soft border-y border-line-soft">
        {categorias.map((c, i) => (
          <li key={c.id} className="py-3" data-categoria={c.nombre}>
            {abierto?.tipo === 'editar' && abierto.id === c.id ? (
              <CategoriaForm
                inicial={c}
                ocupado={ocupado}
                texts={t}
                onGuardar={(datos) => void guardar(reportesApi.actualizarCategoria(c.id, datos))}
                onCancelar={() => setAbierto(null)}
              />
            ) : (
              <CategoriaFila
                categoria={c}
                editable={editable}
                ocupado={ocupado}
                esPrimera={i === 0}
                esUltima={i === categorias.length - 1}
                texts={t}
                onActivar={(activa) => void guardar(reportesApi.actualizarCategoria(c.id, { activa }))}
                onMover={(paso) => ordenar(i, paso)}
                onEditar={() => setAbierto({ tipo: 'editar', id: c.id })}
              />
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-3">
        <ResultadoGuardado aviso={aviso} />
        {editable && (
          <NuevaCategoria
            abierta={abierto?.tipo === 'nueva'}
            ocupado={ocupado}
            texts={t}
            onAbrir={() => setAbierto({ tipo: 'nueva' })}
            onCerrar={() => setAbierto(null)}
            onCrear={(datos) => void guardar(reportesApi.crearCategoria(datos))}
          />
        )}
      </div>
    </section>
  );
}

type TextosCategorias = AdminReportesTexts['config']['categorias'];

interface NuevaCategoriaProps {
  readonly abierta: boolean;
  readonly ocupado: boolean;
  readonly texts: TextosCategorias;
  readonly onAbrir: () => void;
  readonly onCerrar: () => void;
  readonly onCrear: (datos: DatosCategoria) => void;
}

function NuevaCategoria({ abierta, ocupado, texts, onAbrir, onCerrar, onCrear }: NuevaCategoriaProps) {
  if (abierta) {
    return <CategoriaForm inicial={null} ocupado={ocupado} texts={texts} onGuardar={onCrear} onCancelar={onCerrar} />;
  }
  return (
    <div>
      <Button variant="outline" icon="plus" onClick={onAbrir}>
        {texts.nueva}
      </Button>
    </div>
  );
}

interface CategoriaFilaProps {
  readonly categoria: CategoriaReporte;
  readonly editable: boolean;
  readonly ocupado: boolean;
  readonly esPrimera: boolean;
  readonly esUltima: boolean;
  readonly texts: TextosCategorias;
  readonly onActivar: (activa: boolean) => void;
  readonly onMover: (paso: -1 | 1) => void;
  readonly onEditar: () => void;
}

function CategoriaFila(props: CategoriaFilaProps) {
  const { categoria: c, editable, ocupado, esPrimera, esUltima, texts } = props;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className={cn('text-label font-medium break-words', c.activa ? 'text-ink' : 'text-ink-subtle')}>{c.nombre}</p>
        {c.descripcion && <p className="text-label break-words text-ink-secondary">{c.descripcion}</p>}
      </div>
      {editable ? (
        <div className="flex shrink-0 items-center gap-2">
          <Interruptor
            id={`categoria-${c.id}`}
            activo={c.activa}
            disabled={ocupado}
            nombre={c.nombre}
            textos={texts}
            onCambiar={props.onActivar}
          />
          <IconButton
            icon="arrow-up"
            label={formatTemplate(texts.subir, { nombre: c.nombre })}
            tooltipSide="top"
            disabled={ocupado || esPrimera}
            onClick={() => props.onMover(-1)}
          />
          <IconButton
            icon="arrow-down"
            label={formatTemplate(texts.bajar, { nombre: c.nombre })}
            tooltipSide="top"
            disabled={ocupado || esUltima}
            onClick={() => props.onMover(1)}
          />
          <Button variant="ghost" size="sm" icon="pencil" disabled={ocupado} onClick={props.onEditar}>
            {texts.editar}
          </Button>
        </div>
      ) : (
        <span className={cn('text-label font-medium', c.activa ? 'text-success' : 'text-ink-secondary')}>
          {c.activa ? texts.activa : texts.inactiva}
        </span>
      )}
    </div>
  );
}
