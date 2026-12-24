import { CACHE_USUARIO, clavePagina, esPaginaDeAudiencia, type AudienciaRuta } from '../core/pwa/rutas';
import { esGuardable, guardadaYActualizada, paginaOffline, primeroCache, redConRespaldo } from './estrategias';

/**
 * Lo que es de la persona con sesión (caché `CACHE_USUARIO`): páginas del recorrido, sus datos y sus PDFs.
 *
 * La caché se borra al salir y al entrar (desde la página, `core/pwa/cacheUsuario.ts`). Una respuesta que ya iba
 * en camino cuando se borró no debe quedar: cada guardado comprueba que la **generación** no haya cambiado
 * (sube con cada mensaje de limpieza).
 */
let generacion = 0;

export async function limpiar(): Promise<void> {
  generacion += 1;
  await caches.delete(CACHE_USUARIO);
}

/** Captura la generación actual: el guardado solo vale si nadie limpió mientras tanto. */
function guardiaDeGeneracion(): () => boolean {
  const inicial = generacion;
  return () => generacion === inicial;
}

const claveUltima = (origen: string, audiencia: AudienciaRuta) => `${origen}/__pwa/ultima-actividad-${audiencia}`;

/** Recuerda la última actividad abierta de la audiencia (para entrar al recorrido sin red). */
async function recordarUltima(url: URL, audiencia: AudienciaRuta, puedeGuardar: () => boolean): Promise<void> {
  if (!esPaginaDeAudiencia(url, audiencia) || !puedeGuardar()) return;
  const cache = await caches.open(CACHE_USUARIO);
  await cache.put(claveUltima(url.origin, audiencia), new Response(clavePagina(url)));
}

/**
 * Página del recorrido: primero la red (su HTML nombra los archivos del despliegue actual) y, sin señal o con poca, la
 * copia. Si la red redirige (sesión vencida) o niega (otra audiencia), se olvida la copia.
 */
export async function paginaUsuario(event: FetchEvent, audiencia: AudienciaRuta): Promise<Response> {
  const url = new URL(event.request.url);
  const puedeGuardar = guardiaDeGeneracion();
  try {
    const res = await redConRespaldo(event, CACHE_USUARIO, { clave: clavePagina(url), puedeGuardar, olvidarSiNoCorresponde: true });
    if (res.status === 200) event.waitUntil(recordarUltima(url, audiencia, puedeGuardar));
    return res;
  } catch {
    return paginaOffline();
  }
}

/**
 * Entrada del recorrido (`/sst`, `/contratistas`): con red, el servidor decide a dónde ir (redirige). Sin red, a la
 * última actividad guardada de esa audiencia; si no hay ninguna, "Sin conexión".
 */
export async function entrada(event: FetchEvent, audiencia: AudienciaRuta): Promise<Response> {
  try {
    return await fetch(event.request);
  } catch {
    const cache = await caches.open(CACHE_USUARIO);
    const ultima = await cache.match(claveUltima(new URL(event.request.url).origin, audiencia));
    const destino = ultima ? await ultima.text() : null;
    if (destino && (await cache.match(destino))) return Response.redirect(destino, 302);
    return paginaOffline();
  }
}

/**
 * Datos del recorrido: manda la red (la verdad la calcula el servidor; con stale-while-revalidate una isla que
 * pide el programa tras un logro vería el de antes). Solo sin red, la última copia; sin copia, falla como sin red.
 */
export async function apiRedPrimero(event: FetchEvent): Promise<Response> {
  const puedeGuardar = guardiaDeGeneracion();
  const cache = await caches.open(CACHE_USUARIO);
  try {
    const res = await fetch(event.request);
    if (esGuardable(res) && puedeGuardar()) await cache.put(event.request, res.clone());
    return res;
  } catch {
    return (await cache.match(event.request)) ?? Response.error();
  }
}

/** PDF inmutable (formato enviado, soporte subido): caché primero. */
export async function pdfCachePrimero(event: FetchEvent): Promise<Response> {
  try {
    return await primeroCache(event.request, CACHE_USUARIO, guardiaDeGeneracion());
  } catch {
    return Response.error();
  }
}

/** PDF que puede cambiar (certificado: revocación): copia al instante y se actualiza por detrás. */
export async function pdfSwr(event: FetchEvent): Promise<Response> {
  try {
    return await guardadaYActualizada(event, CACHE_USUARIO, { puedeGuardar: guardiaDeGeneracion() });
  } catch {
    return Response.error();
  }
}
