import type { ActividadModulo, ProgramaTrabajador } from '@volador/shared';
import { RUTA_INDUCCION } from '@volador/shared/reglas';
import type { ReactNode } from 'react';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { Icon } from '@core/ui/icons/Icon';
import { CertificadoViewer } from '@modules/sst/components/capacitacion/CertificadoViewer';
import { ModuloPanel } from '@modules/sst/components/programa/ModuloPanel';
import { EstadoCard } from '@modules/sst/components/programa/ActividadPaneles';
import { induccionGeneralTexts as t } from '@modules/sst/data/induccionGeneral.data';
import { induccionTrabajadoresContent as content } from '@modules/sst/data/induccionTrabajadores.data';
import type { CapacitacionContent } from '@modules/sst/domain/types';
import { verificarHref } from '@modules/sst/lib/capacitacion';
import { estadoDe } from '@modules/sst/lib/programa';
import type { DatosInduccion } from '@modules/sst/lib/programaVista';
import { RECORRIDOS, RecorridoContext, useRecorrido } from '@modules/sst/lib/recorrido';
import { useHidratado, useProgramaEnVivo } from '@modules/sst/services/useProgramaEnVivo';

export interface DetalleInduccionProps {
  readonly datos: DatosInduccion;
  readonly capacitacion: CapacitacionContent;
  readonly loginHref: string;
  /** El programa del recorrido vuelve a pedirse (el sidebar muestra el estado nuevo de la inducción). */
  readonly onLogro: () => void;
  /** "Continuar: …" del programa del recorrido. */
  readonly accion: ReactNode;
}

const moduloDe = (programa: ProgramaTrabajador): ActividadModulo | undefined =>
  programa.programa.secciones.flatMap((s) => s.actividades).find((a): a is ActividadModulo => a.tipo === 'modulo');

/**
 * Panel derecho de la inducción general: el módulo del programa de la audiencia `induccion` (video → evaluación →
 * identificación de peligros → certificado) dentro del layout del recorrido. Es la misma API y los mismos componentes
 * de la audiencia `induccion` (`/api/induccion`), sin lógica propia: solo cambia dónde se ve.
 */
export function DetalleInduccion(props: DetalleInduccionProps) {
  const { audiencia } = useRecorrido();
  const href = RUTA_INDUCCION[audiencia === 'contratista' ? 'contratista' : 'trabajador'];
  return (
    <RecorridoContext.Provider value={RECORRIDOS.induccion}>
      <ModuloInduccion {...props} href={href} />
    </RecorridoContext.Provider>
  );
}

function ModuloInduccion({ datos, capacitacion, loginHref, onLogro, accion, href }: DetalleInduccionProps & { readonly href: string }) {
  const { programa, refrescar } = useProgramaEnVivo(datos.programa, loginHref, content.programa);
  const hidratado = useHidratado();
  const modulo = moduloDe(programa);
  if (!modulo) return null;
  const estado = estadoDe(programa, modulo.id);
  const alCargar = estadoDe(datos.programa, modulo.id);
  return (
    <>
      <header className="flex flex-col gap-2" data-induccion-encabezado>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>
            <Icon name="layers" className="size-3" />
            {t.encabezado}
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink sm:text-3xl">{t.item}</h1>
        {modulo.descripcion && <p className="text-sm text-pretty text-ink-secondary">{modulo.descripcion}</p>}
      </header>
      {!hidratado && <Cargando tamano="sm" conTexto etiqueta={content.programa.hydrating} className="text-sm" />}
      <fieldset disabled={!hidratado} aria-busy={!hidratado} className="m-0 min-w-0 border-0 p-0" data-detalle data-induccion-general>
        <ModuloPanel
          modulo={modulo}
          pasos={estado.pasos ?? []}
          pasosAlCargar={alCargar.pasos ?? []}
          curso={datos.curso}
          texts={content.programa.modulo}
          capacitacion={capacitacion}
          loginHref={loginHref}
          moduloHref={href}
          onLogro={() => {
            void refrescar();
            onLogro();
          }}
          continuar={accion}
          cierre={<CertificadoInduccion codigo={programa.progreso.certificado.codigo} capacitacion={capacitacion} />}
        />
      </fieldset>
    </>
  );
}

/** Paso 4: el certificado IND- (vista previa y descarga), separado del certificado del programa. */
function CertificadoInduccion({ codigo, capacitacion }: { readonly codigo: string | null; readonly capacitacion: CapacitacionContent }) {
  const { api } = useRecorrido();
  if (!codigo)
    return <EstadoCard icon="clock" tone="neutral" title={t.certificado.pendienteTitulo} message={t.certificado.pendienteMensaje} />;
  return (
    <div className="flex flex-col gap-5" data-induccion-certificado>
      <p className="text-sm text-pretty text-ink-secondary">{capacitacion.certificado.intro}</p>
      <p className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
        {capacitacion.certificado.codeLabel}
        <span data-certificado-codigo>
          <Badge variant="mono">{codigo}</Badge>
        </span>
      </p>
      <CertificadoViewer
        previewUrl={api.certificadoPdf(codigo, true)}
        downloadUrl={api.certificadoPdf(codigo)}
        texts={capacitacion.certificado}
      />
      <div>
        <Button href={verificarHref(codigo)} variant="ghost" icon="shield">
          {capacitacion.certificado.verifyLink}
        </Button>
      </div>
    </div>
  );
}
