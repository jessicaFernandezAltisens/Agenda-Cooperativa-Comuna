import type { ActorId, PerfilId } from "@/config/perfiles";
import type { Id, Instante } from "@/types/comun";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PropuestaComercial, PropuestaId } from "@/types/propuesta";
import type { SolicitudCorreccion, SolicitudId } from "@/types/solicitud";

export type ComandoId = Id<"cmd">;
export type EventoId = Id<"evt">;

/** Registros con versión propia. Las revisiones comerciales van dentro de la propuesta. */
export type RefEntidad =
  | { readonly tipo: "organizacion"; readonly id: OrganizacionId }
  | { readonly tipo: "propuesta"; readonly id: PropuestaId }
  | { readonly tipo: "solicitud"; readonly id: SolicitudId };

/** Únicos cambios posibles. Sin borrado, desarchivado, retirada ni edición genérica de decisiones. */
export type TipoComando =
  // Flujos originales (Operación)
  | "crear-organizacion" // etapa inicial: consulta
  | "editar-organizacion" // datos editables salvo etapa
  | "cambiar-etapa" // selección manual; a Finalizado solo la autoriza Revisor
  | "registrar-contacto" // actualiza fechaUltimoContacto, no toca la etapa
  | "archivar-organizacion" // Operación, con confirmación
  | "crear-propuesta" // crea la propuesta y su revisión 1
  | "crear-revision-propuesta"
  | "registrar-decision-comercial" // Revisor
  // Corrección
  | "crear-solicitud-correccion" // Operación
  | "decidir-solicitud-correccion"; // Revisor distinto del creador

export interface Comando<D = unknown> {
  /**
   * Clave de idempotencia. «Mismos datos» = mismo tipo, entidad, actor, revisionEsperada y datos
   * (el instante no cuenta). Mismo id con datos distintos ⇒ rechazo "id-reutilizado".
   */
  readonly id: ComandoId;
  readonly tipo: TipoComando;
  /** Registro sobre el que actúa. Al crear, el id nuevo generado por el cliente. */
  readonly entidad: RefEntidad;
  readonly actor: ActorId;
  readonly instante: Instante;
  /**
   * Versión del registro `entidad` que el actor tenía a la vista. 0 si el comando lo crea.
   * NO es la revisión global ni el número de revisión comercial.
   */
  readonly revisionEsperada: number;
  readonly datos: D;
}

export type CodigoRechazo =
  | "conflicto-version" // revisionEsperada ≠ versión actual del registro objetivo
  | "id-reutilizado" // mismo id con datos distintos
  | "sin-permiso"
  | "datos-invalidos"
  | "regla-incumplida";

/**
 * Comando aplicado, tal como se persiste en v2.
 * Mismo id + mismos datos ⇒ se devuelve este resultado sin volver a ejecutarlo.
 */
export interface ComandoAplicado {
  readonly comando: Comando;
  readonly eventoIds: readonly EventoId[];
  /** Revisión global que dejó este comando. Consecutiva entre aplicados. */
  readonly revision: number;
}

/** Respuesta al emitir un comando. Los rechazos no se persisten ni escriben nada. */
export type ResultadoComando =
  | { readonly estado: "aplicado"; readonly aplicado: ComandoAplicado; readonly repetido: boolean }
  | {
      readonly estado: "rechazado";
      readonly codigo: CodigoRechazo;
      readonly detalle: string;
      /** Solo en conflicto-version: para mostrar el conflicto de forma explícita. */
      readonly conflicto?: { readonly versionEsperada: number; readonly versionActual: number };
    };

/**
 * Antecedente sintético de la semilla: comando rechazado, sin evento de dominio.
 * No es un comando aplicado. Dónde se guarda en v2: pendiente (P-1).
 */
export interface AntecedenteRechazado {
  readonly comando: Comando;
  readonly codigo: CodigoRechazo;
  readonly detalle: string;
  readonly sintetico: true;
}

export type InstantaneaRegistro =
  | Readonly<Organizacion>
  | Readonly<PropuestaComercial>
  | Readonly<SolicitudCorreccion>;

/** Evento de dominio confirmado. Solo se agrega; nunca se edita ni se borra. */
export interface Evento {
  readonly id: EventoId;
  readonly comandoId: ComandoId;
  readonly entidad: RefEntidad;
  readonly actor: ActorId;
  /** Perfil del actor en ese momento (instantánea histórica). */
  readonly perfil: PerfilId;
  readonly instante: Instante;
  /** 0 cuando el evento crea el registro. */
  readonly versionAnterior: number;
  readonly versionNueva: number;
  readonly revisionGlobal: number;
  readonly estadoAnterior: InstantaneaRegistro | null;
  readonly estadoNuevo: InstantaneaRegistro;
  /** Resumen breve y legible; el detalle está en los estados. */
  readonly efecto: string;
  /** Ajuste: solicitud aprobada que corrige un antecedente confirmado; null si no es ajuste. */
  readonly solicitudId: SolicitudId | null;
  /** Obligatorio en un ajuste. */
  readonly motivo: string | null;
}
