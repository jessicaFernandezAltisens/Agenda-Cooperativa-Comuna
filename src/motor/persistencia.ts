/**
 * Adaptador de persistencia del motor. El motor solo conoce esta interfaz:
 * en la app usa la clave única de localStorage; en las pruebas, un adaptador en memoria que puede fallar.
 */
import { guardarEstado, guardarMigracion, guardarRestauracion, leerEstado, leerTextoGuardado } from "@/lib/storage";
import type { Fecha } from "@/types/comun";
import type { LecturaPersistencia, PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";

export interface AdaptadorPersistencia {
  leer(hoy: Fecha): LecturaPersistencia;
  /** Una sola escritura. `ok: false` significa que no se guardó nada. */
  guardar(estado: PersistenciaV2, hoy: Fecha): ResultadoEscritura;
  /**
   * Fase 4.3: escritura única que reemplaza una copia v1 válida por su migración a v2. Opcional: un adaptador sin
   * migración deja la copia v1 «pendiente de migración» (no utilizable), como antes.
   */
  migrar?(candidata: PersistenciaV2, hoy: Fecha): ResultadoEscritura;
  /**
   * Fase 4.4: texto guardado tal cual (huella para detectar cambios entre la revisión y la confirmación de una
   * restauración). Opcional: un adaptador sin `leerTexto` ni `restaurar` no admite restauraciones.
   */
  leerTexto?(): string | null;
  /** Fase 4.4: escritura única de una restauración, solo si la clave sigue conteniendo `textoEsperado`. */
  restaurar?(candidata: PersistenciaV2, textoEsperado: string | null, hoy: Fecha): ResultadoEscritura;
}

/** Adaptador real: clave `agenda-comuna:estado`, con lectura clasificada y escritura protegida. */
export const adaptadorLocalStorage: AdaptadorPersistencia = {
  leer: (hoy) => leerEstado(hoy),
  guardar: (estado, hoy) => guardarEstado(estado, hoy),
  migrar: (candidata, hoy) => guardarMigracion(candidata, hoy),
  leerTexto: () => leerTextoGuardado(),
  restaurar: (candidata, textoEsperado, hoy) => guardarRestauracion(candidata, textoEsperado, hoy),
};
