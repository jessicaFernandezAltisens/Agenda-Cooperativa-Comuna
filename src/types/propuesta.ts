/**
 * PROPUESTA COMERCIAL: oferta de Cooperativa Comuna a una organización.
 * Decisión COMERCIAL (aceptada / rechazada). Nunca cambia la etapa de la organización.
 * No confundir con Solicitud (decisión de REVISIÓN interna).
 * Decisiones, motivos e importes confirmados son históricos: nunca se corrigen ni se sobrescriben.
 *
 * Es un agregado: la propuesta contiene sus revisiones y tiene UNA versión de registro.
 * Cualquier cambio (nueva revisión, decisión) sube `version` de la propuesta.
 */
import type { ActorId } from "@/config/perfiles";
import type { Id, Instante } from "@/types/comun";
import type { OrganizacionId } from "@/types/organizacion";

export type PropuestaId = Id<"prp">;
export type RevisionPropuestaId = Id<"rpc">;

/** Importe opcional en pesos uruguayos ($U), en centésimos enteros ≥ 0. */
export interface ImporteUYU {
  readonly moneda: "UYU";
  readonly centesimos: number;
}

export type EstadoDecisionComercial = "pendiente" | "aceptada" | "rechazada";

export interface DecisionComercial {
  /** Una sola vez: de "pendiente" a "aceptada" o "rechazada". Nunca se sobrescribe. */
  readonly estado: EstadoDecisionComercial;
  /** Actor Revisor que registra la respuesta; siempre distinto del creador de la revisión. */
  readonly registradaPor: ActorId | null;
  readonly registradaEn: Instante | null;
  /** Motivo de la decisión comercial, si se indicó. Se conserva siempre. */
  readonly motivo: string | null;
}

/**
 * Revisión comercial: inmutable salvo el registro único de su decisión.
 * Solo una revisión rechazada admite una nueva revisión vinculada.
 */
export interface RevisionPropuestaComercial {
  readonly id: RevisionPropuestaId;
  /** Número de revisión comercial: 1, 2, 3… dentro de la propuesta. */
  readonly numero: number;
  /** null solo en la revisión 1. */
  readonly revisionAnteriorId: RevisionPropuestaId | null;
  /** Opcional. Una vez confirmado, no se modifica. */
  readonly importe: ImporteUYU | null;
  readonly creadaPor: ActorId;
  readonly creadaEn: Instante;
  readonly decision: DecisionComercial;
}

export interface PropuestaComercial {
  readonly id: PropuestaId;
  /** Versión del registro (del agregado completo). */
  readonly version: number;
  readonly organizacionId: OrganizacionId;
  readonly creadaPor: ActorId;
  readonly creadaEn: Instante;
  /** Ordenadas por `numero`. Solo se agregan. */
  readonly revisiones: readonly RevisionPropuestaComercial[];
}
