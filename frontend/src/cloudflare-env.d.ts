/**
 * Bindings del Worker del frontend (`wrangler.jsonc`). Declaración mínima en lugar de `@cloudflare/workers-types`
 * para no mezclar los tipos globales de workerd con los del DOM de las islas React.
 */
declare module 'cloudflare:workers' {
  /** Service Binding: llamada interna a otro Worker, sin pasar por internet. */
  interface ServiceBinding {
    fetch(request: Request): Promise<Response>;
  }

  export const env: {
    /** Worker `volador-api` (backend/). Recibe las peticiones `/api/*` tal cual. */
    readonly API: ServiceBinding;
  };
}
