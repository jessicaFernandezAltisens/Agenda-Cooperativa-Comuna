/**
 * Fase 4.3 · Migración v1 → v2 (briefing).
 *
 * v1: `{ schemaVersion: 1, organizaciones, propuestas, solicitudes }` (las mismas entidades que v2, sin historial).
 * v2: las MISMAS entidades, copiadas sin cambios (ids, referencias, versiones individuales, importes, fechas, etapas,
 *     archivo, propuestas con sus decisiones y solicitudes), más:
 *       schemaVersion: 2 · revision: 1 · eventos: [] · comandosAplicados: [] · antecedentesRechazados: []
 *
 * Transformación PURA y determinista: no lee ni escribe almacenamiento, no modifica la copia original (trabaja sobre
 * una copia profunda), no inventa eventos, comandos ni antecedentes y no recalcula datos históricos.
 * La validación (v1 antes, v2 después) y la escritura única las hacen `leerEstado`, `validarV2` y `guardarMigracion`.
 */
import type { PersistenciaV1, PersistenciaV2 } from "@/types/persistencia";

export function migrarV1aV2(v1: PersistenciaV1): PersistenciaV2 {
  const copia = structuredClone({ organizaciones: v1.organizaciones, propuestas: v1.propuestas, solicitudes: v1.solicitudes });
  return {
    schemaVersion: 2,
    revision: 1,
    organizaciones: copia.organizaciones,
    propuestas: copia.propuestas,
    solicitudes: copia.solicitudes,
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}
