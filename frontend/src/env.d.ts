declare namespace App {
  interface Locals {
    /** Admin del panel, puesto por `src/middleware.ts` en `/admin/**` (validado por el backend). */
    admin?: import('@volador/shared').AdminSesion;
  }
}

interface ImportMetaEnv {
  /** Ambiente del despliegue (`production` | `qa`), de `vars` de wrangler.jsonc según `CLOUDFLARE_ENV` al compilar. */
  readonly PUBLIC_DEPLOY_ENV?: string;
  /** URL pública del portal en ese ambiente. */
  readonly PUBLIC_SITE_URL?: string;
  /** `true`: registra el service worker también en `astro dev` (por defecto solo en el build). */
  readonly PUBLIC_PWA_DEV?: string;
}
