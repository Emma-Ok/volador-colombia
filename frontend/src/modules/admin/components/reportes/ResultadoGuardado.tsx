import { fieldError } from '@core/ui/tokens';
import type { AvisoConfig } from '@modules/admin/services/useConfigReportes';

/** Resultado del último cambio, junto a lo que se cambió. */
export function ResultadoGuardado({ aviso }: { readonly aviso: AvisoConfig | null }) {
  if (!aviso) return null;
  const error = aviso.tipo === 'error';
  return (
    <p role={error ? 'alert' : 'status'} className={error ? fieldError : 'text-label text-success'}>
      {aviso.texto}
    </p>
  );
}
