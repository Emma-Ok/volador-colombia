import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import type { TextosOffline } from '@core/pwa/textos';

/**
 * Acciones de la página "Sin conexión". El service worker la muestra en lugar de la página pedida (la URL sigue
 * siendo la original), así que recargar vuelve a intentar esa misma página.
 */
function SinConexionIsla({ textos }: { readonly textos: TextosOffline }) {
  return (
    <Button icon="refresh" onClick={() => window.location.reload()}>
      {textos.reintentar}
    </Button>
  );
}

export const SinConexion = conLimiteDeError(SinConexionIsla, 'SinConexion');
