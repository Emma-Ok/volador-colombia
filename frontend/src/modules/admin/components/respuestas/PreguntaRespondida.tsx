import type { RespuestaPregunta } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Icon } from '@core/ui/icons/Icon';
import type { RespuestasEvaluacionTexts } from '@modules/admin/domain/types/respuestas';
import { formatTemplate } from '@modules/admin/lib/admin';

interface Props {
  readonly respuesta: RespuestaPregunta;
  readonly texts: RespuestasEvaluacionTexts;
}

function Resultado({ acerto, texts }: { readonly acerto: boolean | null; readonly texts: RespuestasEvaluacionTexts }) {
  if (acerto === null) return <Badge variant="default">{texts.sinCalificar}</Badge>;
  return acerto ? (
    <Badge variant="success">
      <Icon name="check" className="size-3" /> ✓ {texts.acerto}
    </Badge>
  ) : (
    <Badge variant="danger">
      <Icon name="x" className="size-3" /> ✗ {texts.fallo}
    </Badge>
  );
}

/**
 * Pregunta por grupos: el grupo de la opción y, si la persona la puso en otro grupo, en cuál (así se entiende un
 * «Falló» con dos opciones del mismo grupo).
 */
function GrupoDeOpcion({
  grupo,
  puestaEn,
  texts,
}: {
  readonly grupo: string | null | undefined;
  readonly puestaEn: string | undefined;
  readonly texts: RespuestasEvaluacionTexts;
}) {
  if (!grupo) return null;
  return (
    <>
      <Badge variant="mono">{formatTemplate(texts.grupoDeOpcion, { grupo })}</Badge>
      {puestaEn !== undefined && puestaEn !== grupo && (
        <Badge variant="danger">{formatTemplate(texts.puestaEn, { grupo: puestaEn })}</Badge>
      )}
    </>
  );
}

/** Una pregunta del intento: cada opción dice con texto si fue la elegida y si es la correcta (no solo color). */
export function PreguntaRespondida({ respuesta: r, texts }: Props) {
  const elegidas = new Set(r.opcionesElegidasIds);
  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3" data-pregunta={r.preguntaId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm text-pretty text-ink">
          <span className="mr-1 font-mono text-ink-subtle tabular-nums">{r.orden}.</span>
          {r.enunciado}
        </p>
        <Resultado acerto={r.acerto} texts={texts} />
      </div>
      {r.opciones.length > 0 && (
        <ul className="flex flex-col gap-1 pl-5">
          {r.opciones.map((o) => {
            const elegida = elegidas.has(o.id);
            return (
              <li
                key={o.id}
                className={cn('flex flex-wrap items-center gap-2 text-sm', elegida || o.correcta ? 'text-ink' : 'text-ink-secondary')}
              >
                <span>{o.texto}</span>
                <GrupoDeOpcion grupo={o.grupo} puestaEn={r.elegidasEnGrupo?.[o.id]} texts={texts} />
                {elegida && (
                  <Badge variant={o.correcta ? 'success' : 'danger'}>
                    {o.correcta ? '✓' : '✗'} {texts.elegida}
                  </Badge>
                )}
                {o.correcta && !elegida && <Badge variant="success">✓ {texts.correcta}</Badge>}
                {o.correcta && elegida && <span className="text-xs text-ink-subtle">({texts.correcta})</span>}
              </li>
            );
          })}
        </ul>
      )}
      {r.texto !== null && (
        <p className="pl-5 text-sm text-ink">
          <span className="text-xs text-ink-subtle">{texts.textoEscrito}: </span>
          {r.texto}
        </p>
      )}
      {r.opcionesElegidasIds.length === 0 && r.texto === null && <p className="pl-5 text-xs text-ink-subtle">{texts.sinRespuesta}</p>}
    </li>
  );
}
