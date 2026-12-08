import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, focusRing } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { TextosOffline } from '@core/pwa/textos';
import { usePaginasGuardadas, type PaginaGuardada } from '@core/pwa/usePaginasGuardadas';

function ListaGuardadas({ paginas, textos }: { readonly paginas: readonly PaginaGuardada[]; readonly textos: TextosOffline }) {
  return (
    <section
      aria-labelledby="guardadas-titulo"
      className={cn(cardSurface, 'flex w-full max-w-xl flex-col gap-3 p-5')}
      data-paginas-guardadas
    >
      <h2 id="guardadas-titulo" className="text-base font-semibold text-ink">
        {textos.guardadasTitulo}
      </h2>
      <p className="text-sm text-ink-secondary">{textos.guardadasIntro}</p>
      <ul className="flex flex-col gap-1">
        {paginas.map((p) => (
          <li key={p.href}>
            <a
              href={p.href}
              className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-ink underline', focusRing)}
            >
              <Icon name="arrow-right" className="size-4" />
              {p.titulo}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Acciones de la página "Sin conexión". El service worker la muestra en lugar de la página pedida (la URL sigue
 * siendo la original), así que recargar vuelve a intentar esa misma página. Debajo, lo que se puede abrir sin red.
 */
function SinConexionIsla({ textos }: { readonly textos: TextosOffline }) {
  const paginas = usePaginasGuardadas();
  return (
    <div className="flex w-full flex-col items-start gap-6">
      <Button icon="refresh" onClick={() => window.location.reload()}>
        {textos.reintentar}
      </Button>
      {paginas && paginas.length > 0 && <ListaGuardadas paginas={paginas} textos={textos} />}
    </div>
  );
}

export const SinConexion = conLimiteDeError(SinConexionIsla, 'SinConexion');
