/**
 * Cálculos derivados. Se calculan al vuelo y NUNCA se guardan.
 * Solo tipos: el cálculo llega con el motor de reglas.
 * Las organizaciones archivadas no entran en listas ni contadores activos.
 */
import type { EtapaId } from "@/config/etapas";
import type { OrganizacionId } from "@/types/organizacion";
import type { EstadoDecisionComercial, PropuestaId } from "@/types/propuesta";
import type { RefEntidad } from "@/types/registro";

/** «Sin contacto»: diasSinContacto > limiteDias, contados en la zona horaria de referencia. */
export interface EstadoContacto {
  readonly organizacionId: OrganizacionId;
  readonly diasSinContacto: number;
  readonly limiteDias: number | null;
  readonly sinContacto: boolean;
}

/** Estado comercial = decisión de la revisión con mayor número. */
export interface EstadoPropuesta {
  readonly propuestaId: PropuestaId;
  readonly numeroVigente: number;
  readonly estado: EstadoDecisionComercial;
}

/** Cantidad de organizaciones activas por etapa. */
export type ConteoPorEtapa = Readonly<Record<EtapaId, number>>;

/** Fuentes que la conciliación compara entre sí. */
export type FuenteConciliacion =
  | "registros" // estado guardado
  | "eventos" // estado reconstruido a partir de los eventos
  | "fichas" // vista por organización
  | "contadores" // conteos derivados
  | "exportacion"; // formato pendiente de definición

export interface ComparacionConciliacion {
  readonly origen: FuenteConciliacion;
  readonly destino: FuenteConciliacion;
  readonly cuadra: boolean;
  readonly diferencias: readonly { readonly entidad: RefEntidad | null; readonly detalle: string }[];
}

export interface ResultadoConciliacion {
  readonly revisionGlobal: number;
  readonly comparaciones: readonly ComparacionConciliacion[];
}
