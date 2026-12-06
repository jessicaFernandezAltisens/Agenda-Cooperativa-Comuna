/**
 * Apoyo para pruebas del motor: adaptador de persistencia en memoria que cuenta escrituras
 * y puede fallar en las próximas N escrituras. Sin datos reales.
 */
import { validarV2 } from "@/lib/validacion";
import type { AdaptadorPersistencia } from "@/motor/persistencia";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";

export interface AdaptadorDePrueba extends AdaptadorPersistencia {
  fallarProximas(n: number): void;
  crudo(): string | null;
}

export function adaptadorEnMemoria(inicial: PersistenciaV2 | null) {
  let guardado: string | null = inicial ? JSON.stringify(inicial) : null;
  let fallos = 0;
  const registro = { escrituras: 0, intentos: 0 };
  const adaptador: AdaptadorDePrueba = {
    leer: (hoy): LecturaPersistencia => {
      if (guardado === null) return { estado: "inexistente" };
      const datos = JSON.parse(guardado);
      const r = validarV2(datos, hoy);
      return r.ok ? { estado: "valida", datos } : { estado: "invalida", motivo: r.motivo, detalle: r.detalle };
    },
    guardar: (estado) => {
      registro.intentos++;
      if (fallos > 0) {
        fallos--;
        return { ok: false, motivo: "error-almacenamiento", detalle: "Cuota simulada agotada." };
      }
      registro.escrituras++;
      guardado = JSON.stringify(estado);
      return { ok: true };
    },
    fallarProximas: (n) => {
      fallos = n;
    },
    crudo: () => guardado,
  };
  return { adaptador, registro };
}
