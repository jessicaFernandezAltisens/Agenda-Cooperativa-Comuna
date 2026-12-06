/**
 * Adaptador de persistencia del motor. El motor solo conoce esta interfaz:
 * en la app usa la clave única de localStorage; en las pruebas, un adaptador en memoria que puede fallar.
 */
import { guardarEstado, leerEstado } from "@/lib/storage";
import type { Fecha } from "@/types/comun";
import type { LecturaPersistencia, PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";

export interface AdaptadorPersistencia {
  leer(hoy: Fecha): LecturaPersistencia;
  /** Una sola escritura. `ok: false` significa que no se guardó nada. */
  guardar(estado: PersistenciaV2, hoy: Fecha): ResultadoEscritura;
}

/** Adaptador real: clave `agenda-comuna:estado`, con lectura clasificada y escritura protegida. */
export const adaptadorLocalStorage: AdaptadorPersistencia = {
  leer: (hoy) => leerEstado(hoy),
  guardar: (estado, hoy) => guardarEstado(estado, hoy),
};
