import { useState } from 'react';
import type { DosisVacuna, EstadoDosis, EstadoVacuna, RequisitoEstado, VacunaContratista } from '@volador/shared';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { fechaLocal } from '@modules/sst/lib/programa';
import { botonDosis, mensajeDosis } from '@modules/sst/lib/vacunas';
import { usePendienteDe } from '@modules/sst/services/cola/usePendienteDe';
import { formatTemplate } from '@modules/sst/services/progress';
import { refSubida, type Aplicar } from '@modules/sst/services/useSubidaDocumento';
import { ArchivoFila } from './ArchivoFila';
import { SubirForm } from './SubirForm';

export const variantesVacuna: Readonly<Record<EstadoVacuna, BadgeVariant>> = {
  completa: 'success',
  al_dia: 'success',
  por_revisar: 'default',
  atrasada: 'danger',
  rechazada: 'danger',
  pendiente: 'default',
};

const variantesDosis: Readonly<Record<EstadoDosis, BadgeVariant>> = {
  por_revisar: 'default',
  aprobada: 'success',
  rechazada: 'danger',
  programada: 'default',
  atrasada: 'danger',
};

interface VacunaDosisProps {
  readonly estado: RequisitoEstado;
  readonly vacuna: VacunaContratista;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
}

/** Cada dosis con su estado, su carné y, si no está aprobada, cómo cargarla. */
export function VacunaDosis({ estado, vacuna, texts, aplicar }: VacunaDosisProps) {
  const total = vacuna.dosis.length;
  return (
    <ol className="flex flex-col gap-3">
      {vacuna.dosis.map((d) => {
        const archivo = estado.archivos.find((a) => a.id === d.archivoId);
        const detalle = archivo?.fecha ? formatTemplate(texts.dosisConSoporte, { fecha: fechaLocal(archivo.fecha) }) : null;
        const mensaje = mensajeDosis(d, texts);
        // La primera sin cargar es lo que falta hacer ya: sin la etiqueta "Programada".
        const porCargar = d.dosis === 1 && d.archivoId === null;
        return (
          <li
            key={d.dosis}
            className="flex flex-col gap-2 rounded-lg border border-line p-3"
            data-dosis={d.dosis}
            data-estado-dosis={d.estado}
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm font-medium text-ink">{formatTemplate(texts.dosisTitulo, { n: d.dosis, total })}</p>
              <Badge variant={variantesDosis[d.estado]}>{porCargar ? texts.estados.pendiente : texts.vacunas.estadosDosis[d.estado]}</Badge>
            </div>
            {mensaje && <p className="text-sm text-ink-secondary">{mensaje}</p>}
            {archivo && <ArchivoFila archivo={archivo} texts={texts} detalle={detalle} />}
            <CargarDosis dosis={d} requisito={estado.requisito} texts={texts} aplicar={aplicar} abiertaAlInicio={porCargar} />
          </li>
        );
      })}
    </ol>
  );
}

interface CargarDosisProps extends Pick<VacunaDosisProps, 'texts' | 'aplicar'> {
  readonly dosis: DosisVacuna;
  readonly requisito: RequisitoEstado['requisito'];
  readonly abiertaAlInicio: boolean;
}

/** Botón que abre el formulario; con una subida en espera de señal, el formulario sigue a la vista con su aviso. */
function CargarDosis({ dosis: d, requisito, texts, aplicar, abiertaAlInicio }: CargarDosisProps) {
  const [abierto, setAbierto] = useState(abiertaAlInicio);
  const enCola = usePendienteDe(refSubida(requisito, d.dosis));
  const boton = botonDosis(d, texts);
  if (boton === null) return null;
  if (!abierto && !enCola) {
    return (
      <div>
        <Button variant="outline" size="sm" icon="upload" onClick={() => setAbierto(true)}>
          {boton}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <SubirForm requisito={requisito} dosis={d.dosis} texts={texts} aplicar={aplicar} onEnviado={() => setAbierto(false)} />
      {!abiertaAlInicio && !enCola && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setAbierto(false)}>
            {texts.cancelar}
          </Button>
        </div>
      )}
    </div>
  );
}
