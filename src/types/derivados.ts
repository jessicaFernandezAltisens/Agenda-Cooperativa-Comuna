/**
 * Cálculos derivados. Se calculan al vuelo y NUNCA se guardan.
 * Solo tipos: el cálculo llega con el motor de reglas.
 * Las organizaciones archivadas no entran en listas ni contadores activos.
 */
import type { EtapaId } from "@/config/etapas";
import type { CampoEditableOrganizacion, OrganizacionId } from "@/types/organizacion";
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

/** Exportación CSV: exactamente las organizaciones que muestra el filtro vigente. */
export interface ExportacionCsv {
  readonly revision: number;
  /** Filtro aplicado en el momento de exportar (los filtros llegan con las pantallas). */
  readonly filtro: Readonly<Record<string, string>>;
  readonly columnas: readonly ("id" | "etapa" | CampoEditableOrganizacion)[];
  readonly organizacionIds: readonly OrganizacionId[];
}

/**
 * Fuentes que la conciliación compara entre sí.
 * "eventos": estado reconstruido a partir de los eventos (implementación completa en su fase).
 */
export type FuenteConciliacion = "registros" | "eventos" | "fichas" | "contadores" | "exportacion";

export interface ComparacionConciliacion {
  readonly origen: FuenteConciliacion;
  readonly destino: FuenteConciliacion;
  readonly cuadra: boolean;
  readonly diferencias: readonly { readonly entidad: RefEntidad | null; readonly detalle: string }[];
}

/**
 * Estado inicial frente a movimientos posteriores (se deriva, no se guarda):
 * - revisionInicial = revision − comandos aplicados.
 * - Estado inicial de un registro = estadoAnterior de su primer evento, o el actual si no tiene eventos.
 * - Movimientos = eventos. En una copia migrada desde v1 no hay ninguno: nunca se inventan.
 */
export interface ResultadoConciliacion {
  readonly revision: number;
  readonly revisionInicial: number;
  readonly movimientos: number;
  readonly comparaciones: readonly ComparacionConciliacion[];
}
