/**
 * SOLICITUD DE CORRECCIÓN (propuesta de ajuste): corrige un antecedente confirmado.
 * La crea Operación y la decide un Revisor, nunca su propio creador.
 * Decisión de REVISIÓN (aprobada / rechazada), no comercial.
 * Aprobada ⇒ evento de ajuste vinculado (solicitudId + motivo). Pendiente ⇒ ajuste no aplicado.
 * La edición ordinaria de organizaciones NO pasa por aquí.
 */
import type { ActorId } from "@/config/perfiles";
import type { Id, Instante } from "@/types/comun";
import type { RefEntidad } from "@/types/registro";

export type SolicitudId = Id<"sol">;

/** Registro y versión de partida: lo que el creador tenía a la vista. Se conserva siempre. */
export interface Partida {
  readonly entidad: RefEntidad;
  readonly versionPartida: number;
}

export type EstadoDecisionRevision = "pendiente" | "aprobada" | "rechazada";

export interface DecisionRevision {
  /** Una sola vez. Nunca se sobrescribe. */
  readonly estado: EstadoDecisionRevision;
  /** Actor con perfil Revisor y distinto de `creadaPor`. */
  readonly decisor: ActorId | null;
  readonly decididaEn: Instante | null;
}

export interface SolicitudCorreccion {
  readonly id: SolicitudId;
  /** Versión del registro de la propia solicitud. */
  readonly version: number;
  readonly partida: Partida;
  /** Solo los campos que cambian. Qué campos admite cada entidad: punto 12. */
  readonly cambiosSolicitados: Readonly<Record<string, unknown>>;
  readonly motivo: string;
  readonly creadaPor: ActorId;
  readonly creadaEn: Instante;
  readonly decision: DecisionRevision;
}
