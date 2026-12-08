/**
 * Tipos del motor de reglas. No forman parte del formato persistido.
 */
import type { PerfilId } from "@/config/perfiles";
import type { Fecha, Instante } from "@/types/comun";
import type { PersistenciaV2 } from "@/types/persistencia";
import type {
  CodigoRechazo,
  Comando,
  InstantaneaRegistro,
  RefEntidad,
  ResultadoComando,
  TipoComando,
} from "@/types/registro";
import type { SolicitudId } from "@/types/solicitud";

/** Rechazo de negocio o de infraestructura del motor (nunca se persiste). */
export interface Rechazo {
  readonly estado: "rechazado";
  readonly codigo: CodigoRechazo;
  readonly detalle: string;
  readonly conflicto?: { readonly versionEsperada: number; readonly versionActual: number };
  /**
   * Presente SOLO si el rechazo es definitivo pero su registro técnico NO se pudo guardar (R-3, Fase 2.7.1).
   * El resultado de negocio es el mismo; no es permanente hasta que se guarde. Recuperación: reenviar el MISMO
   * comando (mismo id y borrador); el motor reintenta solo el registro, sin reevaluar el negocio.
   */
  readonly registroPendiente?: { readonly detalle: string };
}

/**
 * Cambio que una regla quiere confirmar sobre UN registro.
 * El motor calcula versiones, estado anterior, ids de evento, actor, perfil, instante y revisión global.
 * `estadoNuevo.version` lo fija el motor: la regla no lo decide.
 */
export interface EfectoRegla {
  readonly entidad: RefEntidad;
  readonly estadoNuevo: InstantaneaRegistro;
  /** Resumen legible del cambio. */
  readonly efecto: string;
  /** Solo para ajustes o cierres que aplican una solicitud aprobada. */
  readonly solicitudId?: SolicitudId | null;
  readonly motivo?: string | null;
}

export type ResultadoRegla =
  | { readonly ok: true; readonly efectos: readonly EfectoRegla[] }
  | { readonly ok: false; readonly rechazo: Rechazo };

/** Lo que una regla puede consultar. Todo es de solo lectura: el estado confirmado no se muta. */
export interface ContextoRegla<T extends TipoComando = TipoComando> {
  readonly comando: Comando<T>;
  readonly perfil: PerfilId;
  readonly estado: Readonly<PersistenciaV2>;
  readonly hoy: Fecha;
  readonly instante: Instante;
  /** Registro actual por referencia, o undefined si no existe. */
  buscar(ref: RefEntidad): InstantaneaRegistro | undefined;
  /** Comprueba la versión de OTRO registro afectado (operaciones sobre varios registros). */
  exigirVersion(ref: RefEntidad, esperada: number): Rechazo | null;
  rechazar(codigo: CodigoRechazo, detalle: string): ResultadoRegla;
  aplicar(...efectos: EfectoRegla[]): ResultadoRegla;
}

export type ReglaComando<T extends TipoComando = TipoComando> = (ctx: ContextoRegla<T>) => ResultadoRegla;

export type RegistroReglas = { readonly [T in TipoComando]?: ReglaComando<T> };

/**
 * Resultado de `ejecutar`:
 * - aplicado / rechazado: resultados DEFINITIVOS (ResultadoComando del modelo). Un rechazo puede llevar
 *   `registroPendiente` si su registro técnico no se pudo guardar todavía.
 * - fallo-persistencia: NO es definitivo. No se recuerda; se reintenta con el mismo id.
 * - no-disponible: la copia guardada no es utilizable (inválida, desconocida o pendiente de migración).
 * - reloj-incompatible (Fase 4.2, R-23): NO es definitivo. La fecha del dispositivo es anterior a datos ya
 *   confirmados; no se escribe ni se registra nada y el mismo comando se reintenta cuando el reloj se corrige.
 */
export type ResultadoEjecucion =
  | ResultadoComando
  | Rechazo
  | { readonly estado: "fallo-persistencia"; readonly comandoId: string; readonly detalle: string }
  | { readonly estado: "no-disponible"; readonly detalle: string }
  | RelojIncompatible;

/** R-23: incompatibilidad temporal DEMOSTRADA entre la fecha del dispositivo y el estado confirmado. */
export interface RelojIncompatible {
  readonly estado: "reloj-incompatible";
  readonly comandoId: string;
  readonly detalle: string;
  /** Fecha del dispositivo (Montevideo) en el intento. */
  readonly fechaDispositivo: string;
  /** Última fecha con la que el estado confirmado se validó correctamente. */
  readonly fechaReferencia: string;
}
