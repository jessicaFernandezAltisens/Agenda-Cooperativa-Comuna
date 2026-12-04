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

/** Datos editables de la organización. */
export interface DatosOrganizacion {
  /** Único sin distinguir mayúsculas ni tildes, incluidas las archivadas. */
  nombre: string;
  tipo: TipoOrganizacion;
  localidad: string;
  /** Un único contacto, identificado por su rol. Nunca un nombre de persona. */
  contactoRol: string;
  /** Una única área, del catálogo cerrado. */
  areaTrabajo: AreaTrabajoId;
  /** Selección manual. Al crear: siempre "consulta". */
  etapa: EtapaId;
  /** Al crear: hoy. Editable. Nunca posterior a «hoy» en la zona horaria de referencia. */
  fechaUltimoContacto: Fecha;
}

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
