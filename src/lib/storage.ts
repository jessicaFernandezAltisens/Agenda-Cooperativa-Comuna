/**
 * Persistencia local: UNA sola clave propia de localStorage.
 * Lo derivado (marca «Sin contacto», días, contadores) no se guarda nunca.
 *
 * - Ninguna copia se da por válida solo por su schemaVersion: se valida entera (lib/validacion.ts).
 * - Una copia inválida, desconocida o pendiente de migración NO se sustituye por un estado vacío
 *   ni se sobrescribe.
 * - Migración v1 → v2 (Fase 4.3): `guardarMigracion`, una sola escritura que solo reemplaza la copia v1 válida de la
 *   que se derivó la candidata. Restauración: reservada para su fase.
 */
import { migrarV1aV2 } from "@/lib/migracion";
import { hoyEnReferencia, iguales, validarV1, validarV2 } from "@/lib/validacion";
import type {
  LecturaPersistencia,
  PersistenciaV1,
  PersistenciaV2,
  ResultadoEscritura,
} from "@/types/persistencia";

export const CLAVE_PERSISTENCIA = "agenda-comuna:estado";

export function estadoVacio(): PersistenciaV2 {
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones: [],
    propuestas: [],
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}

/** Clasifica la copia guardada sin modificarla nunca. `hoy` se puede fijar para pruebas. */
export function leerEstado(hoy: string = hoyEnReferencia()): LecturaPersistencia {
  let crudo: string | null;
  try {
    crudo = window.localStorage.getItem(CLAVE_PERSISTENCIA);
  } catch {
    return { estado: "invalida", motivo: "json-invalido", detalle: "No se pudo acceder al almacenamiento." };
  }
  if (crudo === null) return { estado: "inexistente" };

  let datos: unknown;
  try {
    datos = JSON.parse(crudo);
  } catch {
    return { estado: "invalida", motivo: "json-invalido", detalle: "Copia ilegible o truncada." };
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return { estado: "invalida", motivo: "estructura-incompleta", detalle: "La copia no es un objeto." };
  }

  const version = (datos as { schemaVersion?: unknown }).schemaVersion;
  if (version === 2) {
    const r = validarV2(datos, hoy);
    return r.ok
      ? { estado: "valida", datos: datos as PersistenciaV2 }
      : { estado: "invalida", motivo: r.motivo, detalle: r.detalle };
  }
  if (version === 1) {
    const r = validarV1(datos, hoy);
    return r.ok
      ? { estado: "pendiente-migracion", datos: datos as PersistenciaV1 }
      : { estado: "invalida", motivo: r.motivo, detalle: r.detalle };
  }
  return { estado: "formato-desconocido", schemaVersion: version };
}

/**
 * Escribe solo si la clave no existe o contiene una copia v2 válida, y si el estado nuevo es válido.
 * En cualquier otro caso no escribe nada.
 */
export function guardarEstado(estado: PersistenciaV2, hoy: string = hoyEnReferencia()): ResultadoEscritura {
  const actual = leerEstado(hoy);
  if (actual.estado !== "inexistente" && actual.estado !== "valida") {
    return { ok: false, motivo: "copia-protegida", detalle: `Copia ${actual.estado}: no se sobrescribe.` };
  }
  const r = validarV2(estado, hoy);
  if (!r.ok) return { ok: false, motivo: "estado-invalido", detalle: `${r.motivo}: ${r.detalle}` };
  try {
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(estado));
    return { ok: true };
  } catch {
    return { ok: false, motivo: "error-almacenamiento", detalle: "El navegador no permitió guardar." };
  }
}

/**
 * Fase 4.3 · Escritura ÚNICA de una migración v1 → v2. Antes de escribir vuelve a leer la clave y exige que:
 * (1) siga conteniendo una copia v1 VÁLIDA, (2) la candidata sea exactamente su transformación determinista y
 * (3) la candidata sea una copia v2 válida. Si algo no se cumple, no escribe nada (la copia v1 queda intacta).
 */
export function guardarMigracion(candidata: PersistenciaV2, hoy: string = hoyEnReferencia()): ResultadoEscritura {
  const actual = leerEstado(hoy);
  if (actual.estado !== "pendiente-migracion") {
    return { ok: false, motivo: "copia-protegida", detalle: `Copia ${actual.estado}: no es una copia v1 para migrar.` };
  }
  if (!iguales(migrarV1aV2(actual.datos), candidata)) {
    return { ok: false, motivo: "copia-protegida", detalle: "La copia guardada cambió: la candidata no corresponde a ella." };
  }
  const r = validarV2(candidata, hoy);
  if (!r.ok) return { ok: false, motivo: "estado-invalido", detalle: `${r.motivo}: ${r.detalle}` };
  try {
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(candidata));
    return { ok: true };
  } catch {
    return { ok: false, motivo: "error-almacenamiento", detalle: "El navegador no permitió guardar." };
  }
}
