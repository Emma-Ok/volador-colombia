/**
 * Ciclo de cada persona en memoria (0032). Las claves de los mapas del ciclo 1 quedan como siempre
 * (`trabajador:curso`); las de una reinducción llevan `#2`, `#3`… Los registros con id se anotan con su ciclo.
 */
export function crearCiclosEnMemoria() {
  const personas = new Map<string, { ciclo: number; cicloFormatos: number }>();
  const registros = new Map<string, number>();
  const de = (trabajadorId: string) => personas.get(trabajadorId) ?? { ciclo: 1, cicloFormatos: 1 };
  const sufijo = (ciclo: number) => (ciclo === 1 ? '' : `#${ciclo}`);
  const cicloDeClave = (clave: string) => Number(clave.split('#')[1] ?? 1);
  const cicloDeRegistro = (id: string) => registros.get(id) ?? 1;

  return {
    personas,
    de,
    cicloDeRegistro,
    clave: (trabajadorId: string, resto: string) => `${trabajadorId}:${resto}${sufijo(de(trabajadorId).ciclo)}`,
    /** La clave es de esta persona y de su ciclo actual. */
    claveActual: (clave: string, trabajadorId: string) =>
      clave.startsWith(`${trabajadorId}:`) && cicloDeClave(clave) === de(trabajadorId).ciclo,
    anotar(trabajadorId: string, id: string) {
      registros.set(id, de(trabajadorId).ciclo);
    },
    /** El registro es del ciclo actual de la persona. */
    esActual: (trabajadorId: string, id: string) => cicloDeRegistro(id) === de(trabajadorId).ciclo,
    /** El formato firmado cuenta en el ciclo actual. */
    cuentaFormato: (trabajadorId: string, id: string) => cicloDeRegistro(id) >= de(trabajadorId).cicloFormatos,
  };
}

export type CiclosEnMemoria = ReturnType<typeof crearCiclosEnMemoria>;
