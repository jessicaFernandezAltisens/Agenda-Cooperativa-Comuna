/**
 * Persistencia local: UNA sola clave propia de localStorage, formato v2.
 * Lo derivado (marca «Sin contacto», días, contadores) no se guarda nunca.
 *
 * Pendiente con el motor: detectar v1, migrar a v2 (revision: 1, eventos y comandos
 * aplicados vacíos, mismos ids y cantidades) y validar la copia completa antes de reemplazarla.
 * Hasta entonces, una copia que no sea v2 no se lee ni se sobrescribe.
 */
import type { PersistenciaV2 } from "@/types/persistencia";

const CLAVE = "agenda-comuna:estado";

export function estadoVacio(): PersistenciaV2 {
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones: [],
    propuestas: [],
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
  };
}

export function leerEstado(): PersistenciaV2 {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    if (!crudo) return estadoVacio();
    const datos = JSON.parse(crudo) as { schemaVersion?: unknown };
    return datos.schemaVersion === 2 ? (datos as PersistenciaV2) : estadoVacio();
  } catch {
    return estadoVacio();
  }
}

export function guardarEstado(estado: PersistenciaV2): boolean {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(estado));
    return true;
  } catch {
    return false;
  }
}
