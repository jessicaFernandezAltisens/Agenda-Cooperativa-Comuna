import type { Organizacion } from "@/types/organizacion";
import type { PropuestaComercial } from "@/types/propuesta";
import type { AntecedenteRechazado, ComandoAplicado, Evento } from "@/types/registro";
import type { Solicitud } from "@/types/solicitud";

/** Entidades persistidas: comunes a v1 y v2. */
export interface EntidadesPersistidas {
  readonly organizaciones: readonly Organizacion[];
  readonly propuestas: readonly PropuestaComercial[];
  readonly solicitudes: readonly Solicitud[];
}

/** Formato v1 (briefing): solo entidades, sin eventos ni comandos. */
export interface PersistenciaV1 extends EntidadesPersistidas {
  readonly schemaVersion: 1;
}

/**
 * Formato v2 (briefing): revisión global, entidades, eventos y comandos aplicados.
 * + `antecedentesRechazados` [decisión técnica]: colección separada para el antecedente sintético.
 */
export interface PersistenciaV2 extends EntidadesPersistidas {
  readonly schemaVersion: 2;
  /** Revisión global: +1 por cada comando aplicado. NO es la versión de un registro. */
  readonly revision: number;
  readonly eventos: readonly Evento[];
  readonly comandosAplicados: readonly ComandoAplicado[];
  /** Sin eventos ni revisión global. La migración desde v1 la inicializa vacía. */
  readonly antecedentesRechazados: readonly AntecedenteRechazado[];
}

export type PersistenciaConocida = PersistenciaV1 | PersistenciaV2;

/** Por qué una copia es inválida. Se rechaza ÍNTEGRAMENTE y nunca se sobrescribe. */
export type MotivoCopiaInvalida =
  | "json-invalido" // truncada o ilegible
  | "estructura-incompleta" // campos ausentes, desconocidos o de tipo incorrecto
  | "valor-fuera-de-catalogo" // etapa, tipo, área, actor, estado o comando inexistente
  | "fecha-invalida" // fecha o instante imposible, o fecha de contacto futura
  | "ids-duplicados"
  | "nombre-duplicado" // sin distinguir mayúsculas ni tildes
  | "referencia-inexistente" // o de tipo incompatible
  | "secuencia-incoherente" // revisiones, versiones o cadenas rotas
  | "decision-incoherente" // decisor = creador o campos de decisión mal formados
  | "permiso-incoherente" // comando aplicado por un perfil no autorizado
  | "datos-comando-invalidos" // datos ausentes, nulos, incompletos o no admitidos para el tipo
  | "historial-incoherente"; // eventos que no cuadran con su comando o con el registro actual

/** Resultado de leer la clave única. Solo "inexistente" y "valida" permiten escribir. */
export type LecturaPersistencia =
  | { readonly estado: "inexistente" }
  | { readonly estado: "valida"; readonly datos: PersistenciaV2 }
  | { readonly estado: "pendiente-migracion"; readonly datos: PersistenciaV1 }
  | { readonly estado: "formato-desconocido"; readonly schemaVersion: unknown }
  | { readonly estado: "invalida"; readonly motivo: MotivoCopiaInvalida; readonly detalle: string };

export type ResultadoEscritura =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly motivo: "copia-protegida" | "estado-invalido" | "error-almacenamiento";
      readonly detalle: string;
    };
