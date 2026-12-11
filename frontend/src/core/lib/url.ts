const PRIVATE_IPV4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0$)/;

/**
 * `true` si el portal corre en este equipo o en la red local (desarrollo, `astro preview`, Docker o un celular
 * en la misma Wi-Fi): un servicio en internet no puede leer archivos de ese origen.
 */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replaceAll(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(host) || host.startsWith('fe80:')) return true;
  return PRIVATE_IPV4.test(host);
}

/** URL absoluta de `path` sobre `base` (`https://…`), o `undefined` si `base` falta o no es http(s). */
export function absoluteUrl(path: string, base: string | undefined): string | undefined {
  if (!base) return undefined;
  try {
    const url = new URL(path, base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
