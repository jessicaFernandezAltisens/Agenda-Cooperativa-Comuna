import type { EtapaId } from "@/config/etapas";
import type { ActorId, PerfilId } from "@/config/perfiles";
import type { Fecha, Id, Instante } from "@/types/comun";
import type {
  CambiosOrganizacion,
  DatosOrganizacion,
  Organizacion,
  OrganizacionId,
} from "@/types/organizacion";
import type {
  ImporteUYU,
  PropuestaComercial,
  PropuestaId,
  RevisionPropuestaId,
} from "@/types/propuesta";
import type { CambiosSolicitados, Partida, Solicitud, SolicitudId } from "@/types/solicitud";

export type ComandoId = Id<"cmd">;
export type EventoId = Id<"evt">;

/** Registros con versión propia. Las revisiones comerciales van dentro de la propuesta. */
export type RefEntidad =
  | { readonly tipo: "organizacion"; readonly id: OrganizacionId }
  | { readonly tipo: "propuesta"; readonly id: PropuestaId }
  | { readonly tipo: "solicitud"; readonly id: SolicitudId };

/** Únicos cambios posibles. Sin borrado, desarchivado, retirada ni edición genérica de decisiones. */
export const TIPOS_COMANDO = [
  // Flujos originales (Operación)
  "crear-organizacion", // etapa inicial: consulta
  "editar-organizacion", // solo CampoEditableOrganizacion
  "cambiar-etapa", // selección manual; nunca hacia "finalizado"
  "registrar-contacto", // actualiza fechaUltimoContacto, no toca la etapa
  "archivar-organizacion", // Operación, con confirmación
  "crear-propuesta", // crea la propuesta y su revisión 1
  "crear-revision-propuesta",
  "registrar-decision-comercial", // Revisor
  // Solicitudes (corrección o paso a Finalizado)
  "crear-solicitud", // Operación
  "decidir-solicitud", // Revisor distinto del creador
] as const;

export type TipoComando = (typeof TIPOS_COMANDO)[number];

/**
 * Datos admitidos por cada tipo de comando aplicado. Claves exactas: sin nulos ni campos de más
 * salvo donde el tipo los admite explícitamente (importe o motivo opcionales).
 */
export interface DatosPorComando {
  /** La etapa no se indica: siempre "consulta". */
  "crear-organizacion": Omit<DatosOrganizacion, "etapa">;
  /** Al menos un campo editable. */
  "editar-organizacion": { readonly campos: CambiosOrganizacion };
  /** Nunca "finalizado": requiere solicitud autorizada. */
  "cambiar-etapa": { readonly etapa: Exclude<EtapaId, "finalizado"> };
  /** Fecha real, nunca futura. */
  "registrar-contacto": { readonly fecha: Fecha };
  /** Sin datos: la confirmación ocurre en la interfaz. */
  "archivar-organizacion": Record<string, never>;
  /** La organización queda registrada en el comando y debe coincidir con la de la propuesta creada. */
  "crear-propuesta": { readonly organizacionId: OrganizacionId; readonly importe: ImporteUYU | null };
  "crear-revision-propuesta": { readonly importe: ImporteUYU | null };
  "registrar-decision-comercial": {
    readonly revisionId: RevisionPropuestaId;
    readonly estado: "aceptada" | "rechazada";
    readonly motivo: string | null;
  };
  "crear-solicitud": {
    readonly partida: Partida;
    readonly cambios: CambiosSolicitados;
    readonly motivo: string;
  };
  /** `motivo`: motivo de la DECISIÓN, opcional. No sustituye al motivo de los cambios de la solicitud. */
  "decidir-solicitud": { readonly decision: "aprobada" | "rechazada"; readonly motivo: string | null };
}

export interface Comando<T extends TipoComando = TipoComando> {
  /**
   * Clave de idempotencia. «Mismos datos» = mismo tipo, entidad, actor, revisionEsperada y datos
   * (el instante no cuenta). Mismo id con datos distintos ⇒ rechazo "id-reutilizado".
   */
  readonly id: ComandoId;
  readonly tipo: T;
  /** Registro sobre el que actúa. Al crear, el id nuevo generado por el cliente. */
  readonly entidad: RefEntidad;
  readonly actor: ActorId;
  readonly instante: Instante;
  /**
   * Versión del registro `entidad` que el actor tenía a la vista. 0 si el comando lo crea.
   * NO es la revisión global ni el número de revisión comercial.
   */
  readonly revisionEsperada: number;
  readonly datos: DatosPorComando[T];
}

export const CODIGOS_RECHAZO = [
  "conflicto-version", // revisionEsperada ≠ versión actual del registro objetivo
  "id-reutilizado", // mismo id con datos distintos
  "sin-permiso",
  "datos-invalidos",
  "regla-incumplida",
] as const;

export type CodigoRechazo = (typeof CODIGOS_RECHAZO)[number];

/**
 * Comando aplicado, tal como se persiste en v2. Inmutable.
 * Mismo id + mismos datos ⇒ se devuelve este resultado sin volver a ejecutarlo,
 * aunque después haya cambiado la versión del registro (la idempotencia se comprueba ANTES que la versión).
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
 * Comando RECHAZADO de forma definitiva: registro técnico de resultados, NO estado de negocio.
 * Se guarda en `PersistenciaV2.antecedentesRechazados`, separado de los aplicados.
 * Sin evento de dominio, no incrementa la revisión global, no modifica ningún registro de negocio y es inmutable.
 * Puede documentar una operación inválida (actor sin permiso, datos incompletos, registro
 * inexistente…) sin que la copia resulte inválida: solo se exige la forma básica del comando.
 *
 * Dos orígenes (Fase 2.7.1, R-3):
 * - `sintetico: true`: antecedente de la semilla.
 * - `sintetico: false`: rechazo registrado por el motor durante el uso; exige `registradoEn`.
 * `conflicto` solo acompaña a `conflicto-version`, para devolver el mismo resultado tras recargar.
 */
export interface AntecedenteRechazado {
  readonly comando: {
    readonly id: ComandoId;
    readonly tipo: TipoComando;
    readonly entidad: RefEntidad;
    readonly actor: ActorId;
    readonly instante: Instante;
    readonly revisionEsperada: number;
    /** Tal como se intentó, aunque sea nulo o incompleto. */
    readonly datos: unknown;
  };
  readonly codigo: CodigoRechazo;
  readonly detalle: string;
  readonly sintetico: boolean;
  /** Solo si `sintetico` es false: instante en que el motor registró el rechazo. */
  readonly registradoEn?: Instante;
  /** Solo en `conflicto-version`. */
  readonly conflicto?: { readonly versionEsperada: number; readonly versionActual: number };
}

export type InstantaneaRegistro =
  | Readonly<Organizacion>
  | Readonly<PropuestaComercial>
  | Readonly<Solicitud>;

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
  /** Solicitud aprobada que origina el evento (ajuste o paso a Finalizado); null si no hay. */
  readonly solicitudId: SolicitudId | null;
  /** Obligatorio cuando hay solicitud. */
  readonly motivo: string | null;
}
