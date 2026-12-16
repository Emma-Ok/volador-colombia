import { z } from 'zod';

/**
 * Estado de cualquier dato que una vista pide al backend: lo comparten los hooks del frontend para hablar igual
 * (`EstadoCarga` en `@core/ui/molecules/EstadoCarga`). En las islas: `import type` (no cargar zod en el bundle).
 */
export const EstadoCarga = z.enum(['cargando', 'error', 'vacio', 'listo']);
export type EstadoCarga = z.infer<typeof EstadoCarga>;
