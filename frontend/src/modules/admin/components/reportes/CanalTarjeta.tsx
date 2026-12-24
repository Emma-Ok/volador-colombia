import { useState } from 'react';
import { CANALES_REPORTE, LIMITES_REPORTE, RUTAS_REPORTE, type CanalReporte } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { reportesApi } from '@modules/admin/services/reportesApi';
import { problemaCanal, type AvisoConfig, type ControlConfig } from '@modules/admin/services/useConfigReportes';
import { ResultadoGuardado } from './ResultadoGuardado';
import { Opcion } from '@core/ui/molecules/Opcion';

export interface TarjetaConfigProps {
  readonly control: ControlConfig;
  readonly editable: boolean;
  readonly texts: AdminReportesTexts['config'];
}

/** Canal de "Reportar ahora" y del QR: el formulario del portal o una dirección externa. */
export function CanalTarjeta({ control, editable, texts }: TarjetaConfigProps) {
  const { config, ocupado, aplicar } = control;
  const t = texts.canal;
  const [canal, setCanal] = useState<CanalReporte>(config.canal.canal);
  const [url, setUrl] = useState(config.canal.url ?? '');
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);

  const guardar = async () => {
    const problema = problemaCanal(canal, url, t);
    if (problema) return setAviso({ tipo: 'error', texto: problema });
    setAviso(await aplicar(reportesApi.actualizarCanal({ canal, url: url.trim() || null })));
  };

  return (
    <section aria-labelledby="canal-titulo" className={cn(cardSurface, 'p-4 sm:p-6')} data-config-canal>
      <h2 id="canal-titulo" className="text-heading font-semibold text-ink">
        {t.title}
      </h2>
      <p className="mt-1 text-label text-ink-secondary">{t.intro}</p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
        className="mt-4 flex flex-col gap-5"
      >
        <fieldset disabled={!editable} className="flex flex-col gap-2">
          <legend className={cn(fieldLabel, 'mb-2')}>{t.legend}</legend>
          {CANALES_REPORTE.map((c) => (
            <OpcionCanal key={c} canal={c} elegido={canal === c} editable={editable} texts={t} onElegir={setCanal} />
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="canal-url" className={fieldLabel}>
            {t.url}
          </label>
          <p id="canal-url-ayuda" className={fieldHint}>
            {t.urlHint}
          </p>
          <input
            id="canal-url"
            type="url"
            inputMode="url"
            value={url}
            disabled={!editable}
            maxLength={LIMITES_REPORTE.urlCanal}
            placeholder="https://"
            aria-describedby="canal-url-ayuda"
            onChange={(e) => setUrl(e.target.value)}
            className={cn(fieldControl, 'h-11')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {editable && (
            <Button type="submit" icon="check" cargando={ocupado}>
              {t.guardar}
            </Button>
          )}
          <Button href={RUTAS_REPORTE.pagina} external variant="outline" icon="arrow-up-right" iconPosition="end">
            {t.verPagina}
          </Button>
          <ResultadoGuardado aviso={aviso} />
        </div>
      </form>
    </section>
  );
}

interface OpcionCanalProps {
  readonly canal: CanalReporte;
  readonly elegido: boolean;
  readonly editable: boolean;
  readonly texts: AdminReportesTexts['config']['canal'];
  readonly onElegir: (canal: CanalReporte) => void;
}

function OpcionCanal({ canal, elegido, editable, texts, onElegir }: OpcionCanalProps) {
  const { titulo, ayuda } = texts.opciones[canal];
  return (
    <Opcion
      tipo="radio"
      name="canal"
      value={canal}
      checked={elegido}
      onChange={() => onElegir(canal)}
      ayuda={ayuda}
      className={editable ? undefined : 'cursor-not-allowed opacity-80'}
    >
      {titulo}
    </Opcion>
  );
}
