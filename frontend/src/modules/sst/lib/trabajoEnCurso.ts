import { createContext, useContext, useEffect, useId } from 'react';

/** Registra (o retira) un trabajo a medias del panel: un formato con cambios o un archivo elegido sin subir. */
export type MarcarEnCurso = (id: string, activo: boolean) => void;

/**
 * El recorrido oculta la barra fija "Continuar: …" del celular mientras haya algo a medias (para no salir del
 * formato o de la subida con un toque). `ProgramaShell` provee el registro; fuera de él no hace nada.
 */
export const TrabajoEnCursoContext = createContext<MarcarEnCurso>(() => undefined);

/** Declara que el componente tiene trabajo a medias mientras `activo` sea verdadero (se retira al desmontarse). */
export function useTrabajoEnCurso(activo: boolean): void {
  const marcar = useContext(TrabajoEnCursoContext);
  const id = useId();
  useEffect(() => {
    marcar(id, activo);
  }, [marcar, id, activo]);
  useEffect(() => () => marcar(id, false), [marcar, id]);
}
