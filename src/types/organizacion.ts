import type { AreaTrabajoId } from "@/config/areas";
import type { EtapaId } from "@/config/etapas";
import type { Fecha, Id, Instante } from "@/types/comun";

export type OrganizacionId = Id<"org">;

export type TipoOrganizacion =
  | "sindicato"
  | "cooperativa-primer-grado"
  | "cooperativa-segundo-grado"
  | "organizacion-social"
  | "gremial"
  | "otra-institucion";

export const TIPOS_ORGANIZACION: Record<TipoOrganizacion, string> = {
  sindicato: "Sindicato",
  "cooperativa-primer-grado": "Cooperativa de primer grado",
  "cooperativa-segundo-grado": "Cooperativa de segundo grado",
  "organizacion-social": "Organización social",
  gremial: "Gremial",
  "otra-institucion": "Otra institución",
};

/** Datos de la organización. Solo cambian mediante eventos: nunca se mutan en el sitio. */
export interface DatosOrganizacion {
  /** Único sin distinguir mayúsculas ni tildes, incluidas las archivadas. */
  readonly nombre: string;
  readonly tipo: TipoOrganizacion;
  /** Opcional. null = sin localidad. */
  readonly localidad: string | null;
  /** Un único contacto, identificado por su rol. Nunca un nombre de persona. */
  readonly contactoRol: string;
  /** Una única área, del catálogo cerrado. */
  readonly areaTrabajo: AreaTrabajoId;
  /**
   * Selección manual. Al crear: "consulta".
   * "finalizado" solo se alcanza con una solicitud de paso a Finalizado autorizada.
   */
  readonly etapa: EtapaId;
  /** Al crear: hoy. Editable. Nunca posterior a «hoy» en la zona horaria de referencia. */
  readonly fechaUltimoContacto: Fecha;
}

/** Campos que la edición ordinaria y las correcciones pueden cambiar (nunca etapa, ids ni versiones). */
export type CampoEditableOrganizacion =
  | "nombre"
  | "tipo"
  | "localidad"
  | "contactoRol"
  | "areaTrabajo"
  | "fechaUltimoContacto";

export type CambiosOrganizacion = Partial<Pick<DatosOrganizacion, CampoEditableOrganizacion>>;

/**
 * Organización cliente: entidad principal. Nada derivado se guarda aquí.
 * La edición ordinaria genera eventos: el historial nunca se sobrescribe.
 */
export interface Organizacion extends DatosOrganizacion {
  readonly id: OrganizacionId;
  /** Versión del registro: 1 al crear, +1 por cada evento de esta organización. */
  readonly version: number;
  readonly creadaEn: Instante;
  /** null = activa. Sin desarchivado ni borrado físico. */
  readonly archivadaEn: Instante | null;
}
