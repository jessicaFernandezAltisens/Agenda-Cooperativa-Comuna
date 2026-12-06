/**
 * SOLICITUD: cambio interno que necesita la autorización de un Revisor.
 * La crea Operación y la decide un Revisor, siempre un actor distinto del creador.
 * Decisión de REVISIÓN (aprobada / rechazada), no comercial.
 *
 * Dos tipos, sin módulo aparte de cierres:
 * - "correccion": corrige un antecedente confirmado de una organización, solo en campos autorizados.
 *   Aprobada ⇒ evento de AJUSTE vinculado (solicitudId + motivo).
 * - "paso-a-finalizado": [decisión técnica provisional] único camino hacia la etapa Finalizado.
 *   Aprobada ⇒ evento de cambio de etapa vinculado (solicitudId + motivo).
 */
import type { ActorId } from "@/config/perfiles";
import type { Id, Instante } from "@/types/comun";
import type { CambiosOrganizacion, OrganizacionId } from "@/types/organizacion";

export type SolicitudId = Id<"sol">;

/** Registro y versión de partida: lo que el creador tenía a la vista. Se conserva siempre. */
export interface Partida {
  readonly entidad: { readonly tipo: "organizacion"; readonly id: OrganizacionId };
  readonly versionPartida: number;
}

/** Solo campos explícitamente autorizados. Nunca etapa, ids, versiones, eventos ni antecedentes. */
export type CambiosSolicitados =
  | { readonly tipo: "correccion"; readonly campos: CambiosOrganizacion }
  | { readonly tipo: "paso-a-finalizado" };

export type EstadoDecisionRevision = "pendiente" | "aprobada" | "rechazada";

export interface DecisionRevision {
  /** Una sola vez. Nunca se sobrescribe. */
  readonly estado: EstadoDecisionRevision;
  /** Actor con perfil Revisor y distinto de `creadaPor`. */
  readonly decisor: ActorId | null;
  readonly decididaEn: Instante | null;
  /**
   * Motivo de la DECISIÓN (p. ej. por qué se rechaza). Opcional: null si no se indicó; siempre null
   * mientras está pendiente. Distinto de `Solicitud.motivo`, que es el motivo de los cambios solicitados.
   */
  readonly motivo: string | null;
}

export interface Solicitud {
  readonly id: SolicitudId;
  /** Versión del registro de la propia solicitud. */
  readonly version: number;
  readonly partida: Partida;
  readonly cambios: CambiosSolicitados;
  readonly motivo: string;
  readonly creadaPor: ActorId;
  readonly creadaEn: Instante;
  readonly decision: DecisionRevision;
}
