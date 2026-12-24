import { esTransitorio, type ErrorApi } from '@core/api/cliente';
import { nuevoUuid } from '@core/lib/uuid';
import { omitir } from '@volador/shared/utilidades';
import type { AlmacenCola, DatosPendiente, Desenlace, Ejecutor, EsDuplicado, Pendiente, ResumenProceso } from '@core/pwa/cola/tipos';

/** Espera antes del reintento n (sin red o falla del servidor): 5 s, 15 s, 30 s, 1 min, 2 min y luego cada 5 min. */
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
  /**
   * Guarda un envío; si ya hay una pendiente con la misma `ref`, devuelve esa (no duplica), salvo que el servidor la
   * hubiera rechazado: la nueva la reemplaza. `null` sin dueño.
   */
  encolar(nueva: NuevaPendiente<D>): Promise<Pendiente<D> | null>;
  pendientes(): Promise<Pendiente<D>[]>;
  /** `trabajadorId` con el que se encola ahora (`null` si no se conoce). */
  dueno(): Promise<string | null>;
  /**
   * Envía en orden lo que toca (`proximoIntento` vencido, o todo con `forzar`, también lo rechazado) con la sesión de
   * `duenoActual`. Se corta en la primera falla de red (lo demás tampoco saldría) o sin sesión; una falla del servidor
   * aplaza ese envío y sigue con los demás.
   */
  procesar(duenoActual: string, opciones?: { readonly forzar?: boolean }): Promise<ResumenProceso<D>>;
  /** Quita lo que el servidor rechazó de esa `ref` (la persona lo descartó o ya lo envió bien). */
  olvidarRechazado(ref: string): Promise<boolean>;
  /** Login correcto: fija el dueño y borra lo que era de otra persona. */
  iniciarSesion(dueno: string): Promise<void>;
  /** Cierre de sesión: nada queda en el celular. */
  cerrarSesion(): Promise<void>;
}

/**
 * El servidor no llegó a decidir: falló (5xx), pidió esperar (408, 429) o aceptó con un cuerpo ilegible (2xx: el
 * reintento lo confirma). El envío se conserva y se repite con la misma clave.
 */
function sinVeredicto({ status }: ErrorApi): boolean {
  return status >= 500 || status === 429 || status === 408 || (status >= 200 && status < 300);
}

type Paso<D extends DatosPendiente> = Desenlace<D> | 'sin_red' | 'sin_sesion' | 'aplazado';

/**
 * Envía una pendiente y deja la cola al día. `trasOtra`: una anterior sigue en espera, así que un 409 puede ser por
 * ella (la actividad que esa completa la tiene bloqueada) y no es un rechazo definitivo.
 */
async function enviarUna<D extends DatosPendiente>(
  p: Pendiente<D>,
  { almacen, ejecutar, esDuplicado }: OpcionesCola<D>,
  { ahora, trasOtra }: { readonly ahora: number; readonly trasOtra: boolean },
): Promise<Paso<D>> {
  const resultado = await ejecutar(p);
  if (resultado.ok) {
    await almacen.borrar(p.id);
    return { tipo: 'enviado', pendiente: p, data: resultado.data };
  }
  if (resultado.status === 401) return 'sin_sesion';
  /** Salvo que se haya cerrado la sesión mientras se enviaba: nada debe volver a quedar en el celular. */
  const conservar = async (cambios: Partial<Pendiente<D>>) => {
    if ((await almacen.leerDueno()) === p.dueno) await almacen.guardar({ ...omitir(p, 'rechazo'), ...cambios });
  };
  const intentos = p.intentos + 1;
  const otroIntento = { intentos, proximoIntento: ahora + esperaTrasIntentos(intentos) };
  if (esTransitorio(resultado)) {
    await conservar(otroIntento);
    return 'sin_red';
  }
  if (esDuplicado(p, resultado)) {
    await almacen.borrar(p.id);
    return { tipo: 'ya_enviado', pendiente: p };
  }
  if (sinVeredicto(resultado) || (trasOtra && resultado.status === 409)) {
    await conservar(otroIntento);
    return 'aplazado';
  }
  const { status, codigo, mensaje } = resultado;
  await conservar({ rechazo: { status, codigo, mensaje } });
  return { tipo: 'rechazado', pendiente: p, error: resultado };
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
      if (existente && !existente.rechazo) return existente;
      const pendiente: Pendiente<D> = { id: id ?? nuevoId(), ref, dueno, etiqueta, creado: ahora(), intentos: 0, proximoIntento: 0, datos };
      await almacen.guardar(pendiente);
      // La rechazada se quita después de guardar la nueva: si esto falla, no se pierde ninguna.
      if (existente && existente.id !== pendiente.id) await almacen.borrar(existente.id);
      return pendiente;
    },

    async pendientes() {
      return (await almacen.todos()).sort(porCreacion);
    },

    dueno: () => almacen.leerDueno(),

    async procesar(duenoActual, { forzar = false } = {}) {
      const desenlaces: Desenlace<D>[] = [];
      const momento = ahora();
      let trasOtra = false;
      for (const p of (await almacen.todos()).sort(porCreacion)) {
        if (p.dueno !== duenoActual) {
          await almacen.borrar(p.id);
          desenlaces.push({ tipo: 'descartado', pendiente: p });
          continue;
        }
        if (!forzar && p.rechazo) continue;
        if (!forzar && p.proximoIntento > momento) {
          trasOtra = true;
          continue;
        }
        const paso = await enviarUna(p, opciones, { ahora: momento, trasOtra });
        if (paso === 'sin_red' || paso === 'sin_sesion') return { desenlaces, detenido: paso };
        if (paso === 'aplazado') trasOtra = true;
        else desenlaces.push(paso);
      }
      return { desenlaces, detenido: null };
    },

    async olvidarRechazado(ref) {
      const rechazadas = (await almacen.todos()).filter((p) => p.ref === ref && p.rechazo);
      await Promise.all(rechazadas.map((p) => almacen.borrar(p.id)));
      return rechazadas.length > 0;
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
