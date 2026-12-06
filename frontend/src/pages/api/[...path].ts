import type { APIRoute } from 'astro';
import { forwardToApi } from '@core/api/apiBinding';

/** `/api/*` (cualquier método) → Worker `volador-api` por Service Binding. Mismo origen: sin CORS. */
export const prerender = false;

export const ALL: APIRoute = ({ request }) => forwardToApi(request);
