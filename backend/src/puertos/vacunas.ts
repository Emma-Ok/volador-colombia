import type { ConfigVacunas, RevisarDosis, VacunaId } from '@volador/shared';

/** Archivo de una dosis con su revisión (`null`: por revisar). */
export interface DosisRegistrada {
  readonly trabajadorId: string;
  readonly vacuna: VacunaId;
  readonly archivoId: string;
  readonly dosis: number;
  /** `aaaa-mm-dd`. */
  readonly fechaAplicacion: string | null;
  readonly subidoAt: string;
  readonly revision: { readonly estado: RevisarDosis['estado']; readonly motivo: string | null } | null;
}

export interface RevisionNueva {
  readonly archivoId: string;
  readonly empresaId: string;
  readonly adminId: string;
  /** Estado que vio quien revisa: si cambió, no se guarda. */
  readonly antes: 'por_revisar' | RevisarDosis['estado'];
  readonly estado: RevisarDosis['estado'];
  readonly motivo: string | null;
  readonly detalle: Readonly<Record<string, string | null>>;
}

/** Vacunas por dosis (0037). Las escrituras guardan su fila de `audit_log` en la misma transacción. */
export interface VacunasRepository {
  /** Esquema y margen de la empresa; lo que no tenga guardado, el de por defecto. */
  config(empresaId: string): Promise<ConfigVacunas>;
  guardarConfig(
    empresaId: string,
    adminId: string,
    config: ConfigVacunas,
    detalle: Readonly<Record<'antes' | 'despues', string>>,
  ): Promise<void>;
  /** Dosis cargadas de la persona, de la más reciente a la más antigua. */
  listDosis(trabajadorId: string): Promise<readonly DosisRegistrada[]>;
  /** Las de todos los contratistas vigentes de la empresa, en el mismo orden. */
  listDosisEmpresa(empresaId: string): Promise<readonly DosisRegistrada[]>;
  /** `false` si otra persona la revisó antes o ya hay un archivo más reciente de esa dosis. */
  revisar(revision: RevisionNueva): Promise<boolean>;
}
