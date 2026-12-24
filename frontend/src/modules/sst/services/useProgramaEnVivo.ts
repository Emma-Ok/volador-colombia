import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProgramaTrabajador } from '@volador/shared';
import { toast } from 'sonner';
import { hasModifier, hasOpenModal, isTypingTarget } from '@core/lib/keyboard';
import { celebrate } from '@core/ui/celebrate';
import type { ProgramaTexts } from '@modules/sst/domain/types';
import { destinoDeTecla, type Atajos } from '@modules/sst/lib/programaVista';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { completarActividad, fetchPrograma } from '@modules/sst/services/capacitacionApi';
import { formatTemplate } from '@modules/sst/services/progress';
import { mensajeDeError } from '@core/api/mensajes';
import { olvidarPaginaGuardada } from '@core/pwa/cacheUsuario';
import { almacenDeSesion, liberarRecarga, reservarRecarga } from '@core/pwa/recargaUnica';
import { buscarActividad, cambioLaActividad } from '@modules/sst/lib/programa';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { encolarSst, olvidarRechazadoSst } from '@modules/sst/services/cola/colaSst';

/**
 * El programa del trabajador tal como lo calcula el servidor: se vuelve a pedir tras cada logro automático
 * (video, evaluación, peligros) y lo devuelve "Marcar como firmado / leído". Avisa cada actividad nueva con un
 * toast y celebra (una vez) al completar el programa.
 */
export function useProgramaEnVivo(inicial: ProgramaTrabajador, loginHref: string, texts: ProgramaTexts, actividadAbierta?: string) {
  const { api, audiencia } = useRecorrido();
  const [programa, setPrograma] = useState(inicial);
  const [saving, setSaving] = useState(false);

  const previo = useRef(inicial.progreso);
  useEffect(() => {
    const antes = previo.current;
    const ahora = programa.progreso;
    previo.current = ahora;
    if (!antes.certificado.disponible && ahora.certificado.disponible) {
      toast.success(texts.toastComplete, { id: 'programa-progreso' });
      void celebrate();
    } else if (ahora.completadas > antes.completadas) {
      toast.success(formatTemplate(texts.toastDone, { completed: ahora.completadas, total: ahora.total }), { id: 'programa-progreso' });
    }
  }, [programa.progreso, texts.toastComplete, texts.toastDone]);

  const irAIngresar = useCallback(() => window.location.assign(loginHref), [loginHref]);

  const refrescar = useCallback(async () => {
    const result = await fetchPrograma(api);
    if (result.ok) setPrograma(result.data);
    else if (result.status === 401) irAIngresar();
  }, [api, irAIngresar]);

  useCopiaGuardadaAlDia(inicial, actividadAbierta, setPrograma, previo, irAIngresar);

  const confirmar = useCallback(
    async (actividadId: string) => {
      if (saving) return;
      setSaving(true);
      const result = await completarActividad(api, actividadId);
      setSaving(false);
      const ref = `completar:${actividadId}`;
      if (result.ok) {
        void olvidarRechazadoSst(ref);
        setPrograma(result.data);
        return;
      }
      if (result.status === 401) return irAIngresar();
      // Sin señal: queda en la cola; al llegar, el aviso de la cola refresca el programa.
      if (result.codigo === 'sin_red') {
        const etiqueta = buscarActividad(programa, actividadId)?.titulo ?? sinConexionContent.etiquetaActividad;
        const pendiente = await encolarSst({
          datos: { tipo: 'completar', audiencia, actividadId },
          ref,
          etiqueta,
        });
        if (pendiente) {
          toast(sinConexionContent.encolado, { id: `completar-${actividadId}` });
          return;
        }
      }
      toast.error(mensajeDeError(result, { respaldo: texts.saveError }));
    },
    [api, audiencia, programa, saving, irAIngresar, texts.saveError],
  );

  return { programa, saving, refrescar, confirmar };
}

/**
 * La página pudo venir de la copia sin conexión (el service worker la usa si la red tarda): con red, el programa
 * se vuelve a pedir al montar y reemplaza al de la copia sin toasts (no son logros nuevos). Si cambió el estado de
 * la actividad abierta, su panel también está viejo: se olvida la copia y se recarga (ya desde la red) **una sola
 * vez** por ruta (`reservarRecarga`); si después sigue distinto, se queda con el programa nuevo sin recargar.
 */
function useCopiaGuardadaAlDia(
  inicial: ProgramaTrabajador,
  actividadId: string | undefined,
  setPrograma: (programa: ProgramaTrabajador) => void,
  previo: { current: ProgramaTrabajador['progreso'] },
  irAIngresar: () => void,
) {
  const { api } = useRecorrido();
  const montaje = useRef({ inicial, actividadId, setPrograma, previo, irAIngresar, api });
  useEffect(() => {
    const { inicial, actividadId, setPrograma, previo, irAIngresar, api } = montaje.current;
    if (!navigator.onLine) return;
    let vigente = true;
    void fetchPrograma(api).then(async (result) => {
      if (!vigente) return;
      if (!result.ok) return result.status === 401 ? irAIngresar() : undefined;
      const ruta = window.location.pathname;
      const almacen = almacenDeSesion();
      // En la inducción general esta ruta tiene dos programas: solo el que abre la actividad maneja la marca.
      if (!cambioLaActividad(inicial, result.data, actividadId)) {
        if (actividadId) liberarRecarga(ruta, almacen);
      } else if (reservarRecarga(ruta, almacen)) {
        await olvidarPaginaGuardada(window.location.href);
        return window.location.reload();
      }
      previo.current = result.data.progreso;
      setPrograma(result.data);
    });
    return () => {
      vigente = false;
    };
    // Solo al montar (valores de ese momento en `montaje`): después lo mantienen al día los logros.
  }, []);
}

/**
 * Hasta que la isla se hidrata (con poca señal tarda: ~230 KB gzip de JS), el detalle va en un `<fieldset
 * disabled>`: sus formularios no hacen un envío nativo (sin JS) y se ve "Cargando la actividad…".
 */
export function useHidratado(): boolean {
  const [hidratado, setHidratado] = useState(false);
  useEffect(() => setHidratado(true), []);
  return hidratado;
}

/** Formatos con cambios o archivos elegidos sin subir: mientras haya alguno, no se muestra "Continuar" abajo. */
export function useEnCurso() {
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set());
  const marcarEnCurso = useCallback((id: string, activo: boolean) => {
    setEnCurso((previo) => {
      if (previo.has(id) === activo) return previo;
      const siguiente = new Set(previo);
      if (activo) siguiente.add(id);
      else siguiente.delete(id);
      return siguiente;
    });
  }, []);
  return { hayEnCurso: enCurso.size > 0, marcarEnCurso };
}

/** Atajos de escritorio: ←/→ (o j/k) cambian de actividad, salvo escribiendo, con modificadores o un modal abierto. */
export function useAtajosActividad(activo: boolean, atajos: Atajos) {
  const actuales = useRef(atajos);
  actuales.current = atajos;
  useEffect(() => {
    if (!activo) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasModifier(event) || isTypingTarget(event.target) || hasOpenModal(document)) return;
      const destino = destinoDeTecla(event.key, actuales.current);
      if (!destino) return;
      event.preventDefault();
      window.location.assign(destino);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activo]);
}
