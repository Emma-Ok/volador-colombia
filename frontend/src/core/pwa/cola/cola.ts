import { esTransitorio } from '@core/api/cliente';
import { nuevoUuid } from '@core/lib/uuid';
import type { AlmacenCola, DatosPendiente, Desenlace, Ejecutor, EsDuplicado, Pendiente, ResumenProceso } from '@core/pwa/cola/tipos';

/** Espera antes del reintento n (por falta de red): 5 s, 15 s, 30 s, 1 min, 2 min y luego cada 5 min. */
export const ESPERAS_COLA_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000] as const;

export function esperaTrasIntentos(intentos: number): number {
  return ESPERAS_COLA_MS[Math.min(Math.max(intentos - 1, 0), ESPERAS_COLA_MS.length - 1)] ?? 300_000;
}

export interface OpcionesCola<D extends DatosPendiente> {
  readonly almacen: AlmacenCola<D>;
  readonly ejecutar: Ejecutor<D>;
  readonly esDuplicado: EsDuplicado<D>;
  readonly ahora?: () => number;
  readonly nuevoId?: () => string;
}

export interface NuevaPendiente<D extends DatosPendiente> {
  readonly datos: D;
  readonly ref: string;
  readonly etiqueta: string;
  /** Clave de idempotencia ya usada en un intento con red (subidas): se conserva para no duplicar. */
  readonly id?: string;
}

export interface Cola<D extends DatosPendiente> {
  /** Guarda un envío; si ya hay una pendiente con la misma `ref`, devuelve esa (no duplica). `null` sin dueño. */
  encolar(nueva: NuevaPendiente<D>): Promise<Pendiente<D> | null>;
  pendientes(): Promise<Pendiente<D>[]>;
  /** `trabajadorId` con el que se encola ahora (`null` si no se conoce). */
  dueno(): Promise<string | null>;
  /**
   * Envía en orden lo que toca (`proximoIntento` vencido, o todo con `forzar`) con la sesión de `duenoActual`.
   * Se corta en la primera falla de red (lo demás tampoco saldría) o sin sesión.
   */
  procesar(duenoActual: string, opciones?: { readonly forzar?: boolean }): Promise<ResumenProceso<D>>;
  /** Login correcto: fija el dueño y borra lo que era de otra persona. */
  iniciarSesion(dueno: string): Promise<void>;
  /** Cierre de sesión: nada queda en el celular. */
  cerrarSesion(): Promise<void>;
}

/** Desenlace de un envío; `null` = cortar la vuelta (sin red o sin sesión). */
async function enviarUna<D extends DatosPendiente>(
  p: Pendiente<D>,
  { almacen, ejecutar, esDuplicado }: OpcionesCola<D>,
  ahora: number,
): Promise<Desenlace<D> | 'sin_red' | 'sin_sesion'> {
  const resultado = await ejecutar(p);
  if (resultado.ok) {
    await almacen.borrar(p.id);
    return { tipo: 'enviado', pendiente: p, data: resultado.data };
  }
  if (resultado.status === 401) return 'sin_sesion';
  if (esTransitorio(resultado)) {
    const intentos = p.intentos + 1;
    await almacen.guardar({ ...p, intentos, proximoIntento: ahora + esperaTrasIntentos(intentos) });
    return 'sin_red';
  }
  await almacen.borrar(p.id);
  return esDuplicado(p, resultado) ? { tipo: 'ya_enviado', pendiente: p } : { tipo: 'rechazado', pendiente: p, error: resultado };
}

const porCreacion = <D extends DatosPendiente>(a: Pendiente<D>, b: Pendiente<D>) => a.creado - b.creado;

export function crearCola<D extends DatosPendiente>(opciones: OpcionesCola<D>): Cola<D> {
  const { almacen } = opciones;
  const ahora = opciones.ahora ?? (() => Date.now());
  const nuevoId = opciones.nuevoId ?? nuevoUuid;

  return {
    async encolar({ datos, ref, etiqueta, id }) {
      const dueno = await almacen.leerDueno();
      if (!dueno) return null;
      const existente = (await almacen.todos()).find((p) => p.ref === ref && p.dueno === dueno);
      if (existente) return existente;
      const pendiente: Pendiente<D> = { id: id ?? nuevoId(), ref, dueno, etiqueta, creado: ahora(), intentos: 0, proximoIntento: 0, datos };
      await almacen.guardar(pendiente);
      return pendiente;
    },

    async pendientes() {
      return (await almacen.todos()).sort(porCreacion);
    },

    dueno: () => almacen.leerDueno(),

    async procesar(duenoActual, { forzar = false } = {}) {
      const desenlaces: Desenlace<D>[] = [];
      const momento = ahora();
      for (const p of (await almacen.todos()).sort(porCreacion)) {
        if (p.dueno !== duenoActual) {
          await almacen.borrar(p.id);
          desenlaces.push({ tipo: 'descartado', pendiente: p });
          continue;
        }
        if (!forzar && p.proximoIntento > momento) continue;
        const desenlace = await enviarUna(p, opciones, momento);
        if (typeof desenlace === 'string') return { desenlaces, detenido: desenlace };
        desenlaces.push(desenlace);
      }
      return { desenlaces, detenido: null };
    },

    async iniciarSesion(dueno) {
      const ajenas = (await almacen.todos()).filter((p) => p.dueno !== dueno);
      await Promise.all(ajenas.map((p) => almacen.borrar(p.id)));
      await almacen.guardarDueno(dueno);
    },

    async cerrarSesion() {
      await almacen.vaciar();
      await almacen.guardarDueno(null);
    },
  };
}
