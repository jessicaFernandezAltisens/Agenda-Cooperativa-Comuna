import type { Organizacion } from "@/types/organizacion";
import type { PropuestaComercial } from "@/types/propuesta";
import type { ComandoAplicado, Evento } from "@/types/registro";
import type { SolicitudCorreccion } from "@/types/solicitud";

/** Entidades persistidas: comunes a v1 y v2. */
export interface EntidadesPersistidas {
  readonly organizaciones: readonly Organizacion[];
  readonly propuestas: readonly PropuestaComercial[];
  readonly solicitudes: readonly SolicitudCorreccion[];
}

/** Formato v1 (briefing): solo entidades, sin eventos ni comandos. */
export interface PersistenciaV1 extends EntidadesPersistidas {
  readonly schemaVersion: 1;
}

/** Formato v2 (briefing): revisión global, entidades, eventos y comandos aplicados. */
export interface PersistenciaV2 extends EntidadesPersistidas {
  readonly schemaVersion: 2;
  /** Revisión global: +1 por cada comando aplicado. NO es la versión de un registro. */
  readonly revision: number;
  readonly eventos: readonly Evento[];
  readonly comandosAplicados: readonly ComandoAplicado[];
}

export type PersistenciaConocida = PersistenciaV1 | PersistenciaV2;

/**
 * Motivos por los que una copia guardada se rechaza ÍNTEGRAMENTE.
 * La copia anterior nunca se reemplaza hasta validar la migrada completa.
 */
export type MotivoRechazoCopia =
  | "json-invalido" // truncada o ilegible
  | "schema-desconocido"
  | "estructura-incompleta"
  | "ids-duplicados"
  | "referencia-inexistente";

export type ResultadoCarga =
  | { readonly ok: true; readonly datos: PersistenciaV2; readonly migradaDesde: 1 | null }
  | { readonly ok: false; readonly motivo: MotivoRechazoCopia; readonly detalle: string };
