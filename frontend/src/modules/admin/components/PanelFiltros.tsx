import { useEffect, useId, useState } from 'react';
import { SIN_FILTROS_ADMINISTRADOS, type FiltrosAdministrados } from '@volador/shared/administrados/filtros';
import { FILTROS_INDUCCION } from '@volador/shared/administrados/filtros';
import { FILTROS_ESTADO_TRABAJADOR, FILTROS_SITUACION, TIPOS_TRABAJADOR } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Modal } from '@core/ui/molecules/Modal';
import { fieldControl, fieldLabel } from '@core/ui/tokens';
import { adminContent } from '@modules/admin/data/admin.data';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';

export interface PanelFiltrosProps {
  readonly abierto: boolean;
  readonly filtros: FiltrosAdministrados;
  /** Solo el rol sst ve el interruptor «Incluir personas de prueba». */
  readonly puedeIncluirPrueba?: boolean;
  readonly onCerrar: () => void;
  readonly onAplicar: (filtros: FiltrosAdministrados) => void;
}

const { lista: texts, estados, tipos } = adminContent;
const { lista: textosSituacion } = situacionContent;

const elegir = <T extends string>(opciones: readonly T[], valor: string): T | undefined => opciones.find((o) => o === valor);

interface SelectProps<T extends string> {
  readonly id: string;
  readonly label: string;
  readonly valor: T | undefined;
  readonly opciones: readonly T[];
  readonly nombres: Readonly<Record<T, string>>;
  readonly sinValor: string;
  readonly onCambiar: (valor: T | undefined) => void;
}

function Select<T extends string>({ id, label, valor, opciones, nombres, sinValor, onCambiar }: SelectProps<T>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      <select
        id={id}
        value={valor ?? ''}
        onChange={(e) => onCambiar(elegir(opciones, e.target.value))}
        className={cn(fieldControl, 'h-11')}
      >
        <option value="">{sinValor}</option>
        {opciones.map((o) => (
          <option key={o} value={o}>
            {nombres[o]}
          </option>
        ))}
      </select>
    </div>
  );
}

function Casilla({
  marcada,
  etiqueta,
  onCambiar,
  dato,
}: {
  readonly marcada: boolean;
  readonly etiqueta: string;
  readonly onCambiar: (marcada: boolean) => void;
  readonly dato?: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label font-medium text-ink">
      <input
        type="checkbox"
        checked={marcada}
        onChange={(e) => onCambiar(e.target.checked)}
        className="size-5 shrink-0 accent-ink"
        {...(dato ? { [dato]: true } : {})}
      />
      {etiqueta}
    </label>
  );
}

/**
 * Todos los filtros de la lista en una columna (Modal: hoja desde abajo en el celular). Se elige en un borrador y
 * nada cambia hasta "Aplicar"; "Limpiar" quita los filtros (el buscador queda como está).
 */
export function PanelFiltros({ abierto, filtros, puedeIncluirPrueba = false, onCerrar, onAplicar }: PanelFiltrosProps) {
  const id = useId();
  const [borrador, setBorrador] = useState<FiltrosAdministrados>(filtros);
  const { estado, tipo, situacion, formatosPendientes, induccion, incluirPrueba } = filtros;
  // Cada vez que se abre, parte de lo aplicado (descarta lo que quedó sin aplicar).
  useEffect(() => {
    if (abierto) setBorrador({ estado, tipo, situacion, formatosPendientes, induccion, incluirPrueba });
  }, [abierto, estado, tipo, situacion, formatosPendientes, induccion, incluirPrueba]);
  const cambiar = (cambio: Partial<FiltrosAdministrados>) => setBorrador((b) => ({ ...b, ...cambio }));

  return (
    <Modal
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={texts.filtrosTitulo}
      descripcion={texts.filtrosIntro}
      pie={
        <>
          <Button variant="ghost" onClick={() => onAplicar(SIN_FILTROS_ADMINISTRADOS)}>
            {texts.limpiarPanel}
          </Button>
          <Button icon="check" onClick={() => onAplicar(borrador)}>
            {texts.aplicar}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-panel-filtros>
        <Select
          id={`${id}-situacion`}
          label={textosSituacion.label}
          valor={borrador.situacion}
          opciones={FILTROS_SITUACION}
          nombres={textosSituacion.opciones}
          sinValor={textosSituacion.activas}
          onCambiar={(v) => cambiar({ situacion: v })}
        />
        <Select
          id={`${id}-estado`}
          label={texts.estadoLabel}
          valor={borrador.estado}
          opciones={FILTROS_ESTADO_TRABAJADOR}
          nombres={estados}
          sinValor={texts.todos}
          onCambiar={(v) => cambiar({ estado: v })}
        />
        <Select
          id={`${id}-tipo`}
          label={texts.tipoLabel}
          valor={borrador.tipo}
          opciones={TIPOS_TRABAJADOR}
          nombres={tipos}
          sinValor={texts.todos}
          onCambiar={(v) => cambiar({ tipo: v })}
        />
        <Select
          id={`${id}-induccion`}
          label={texts.induccionLabel}
          valor={borrador.induccion}
          opciones={FILTROS_INDUCCION}
          nombres={texts.induccionOpciones}
          sinValor={texts.todos}
          onCambiar={(v) => cambiar({ induccion: v })}
        />
        <Casilla
          marcada={borrador.formatosPendientes}
          etiqueta={texts.formatosPendientes}
          onCambiar={(v) => cambiar({ formatosPendientes: v })}
        />
        {puedeIncluirPrueba && (
          <Casilla
            marcada={borrador.incluirPrueba}
            etiqueta={texts.incluirPrueba}
            onCambiar={(v) => cambiar({ incluirPrueba: v })}
            dato="data-incluir-prueba"
          />
        )}
      </div>
    </Modal>
  );
}
