import { Component, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';

/** Lo único que ve la persona si una isla se cae al dibujarse (el resto de la página sigue funcionando). */
export const TEXTOS_FALLO_ISLA = {
  titulo: 'No pudimos mostrar esta sección.',
  detalle: 'Recarga la página para intentarlo de nuevo. Lo que ya guardaste no se pierde.',
  recargar: 'Recargar la página',
} as const;

interface LimiteDeErrorProps {
  /** Nombre de la isla, para el registro en la consola. */
  readonly isla: string;
  readonly children: ReactNode;
}

/**
 * Límite de error de React para una isla: un fallo al dibujar no deja la isla en blanco ni rompe las demás; muestra
 * un aviso con "Recargar la página". Los errores de red NO llegan aquí (el cliente API los devuelve como datos).
 */
export class LimiteDeError extends Component<LimiteDeErrorProps, { readonly fallo: boolean }> {
  override state = { fallo: false };

  static getDerivedStateFromError(): { fallo: boolean } {
    return { fallo: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Sin datos de la persona: solo el nombre de la isla, el tipo de error y el componente.
    const nombre = error instanceof Error ? error.name : typeof error;
    console.error(`[isla ${this.props.isla}] ${nombre}`, info.componentStack?.split('\n')[1]?.trim() ?? '');
  }

  // eslint-disable-next-line sonarjs/function-return-type -- un límite de error dibuja a sus hijos o el aviso: ambos son `ReactNode`.
  override render(): ReactNode {
    if (!this.state.fallo) return this.props.children;
    return (
      <div
        role="alert"
        data-fallo-isla={this.props.isla}
        className="flex flex-col items-start gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-sm"
      >
        <p className="flex items-start gap-2 font-medium text-danger">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {TEXTOS_FALLO_ISLA.titulo}
        </p>
        <p className="text-ink-secondary">{TEXTOS_FALLO_ISLA.detalle}</p>
        <Button variant="outline" size="sm" icon="refresh" onClick={() => window.location.reload()}>
          {TEXTOS_FALLO_ISLA.recargar}
        </Button>
      </div>
    );
  }
}

/** Isla envuelta en su `LimiteDeError` (se exporta en lugar del componente: Astro hidrata esta). */
export function conLimiteDeError<P extends object>(Isla: ComponentType<P>, nombre: string): ComponentType<P> {
  function IslaConLimite(props: P) {
    return (
      <LimiteDeError isla={nombre}>
        <Isla {...props} />
      </LimiteDeError>
    );
  }
  IslaConLimite.displayName = nombre;
  return IslaConLimite;
}
