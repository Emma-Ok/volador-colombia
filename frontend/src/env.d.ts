declare namespace App {
  interface Locals {
    /** Admin del panel, puesto por `src/middleware.ts` en `/admin/**` (validado por el backend). */
    admin?: import('@volador/shared').AdminSesion;
  }
}
