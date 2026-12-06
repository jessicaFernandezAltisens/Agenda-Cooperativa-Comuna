/**
 * Apoyo para pruebas del motor: adaptador de persistencia en memoria que cuenta escrituras
 * y puede fallar en las próximas N escrituras. Sin datos reales.
 *
 * Fase 2.7.1 (D-9 revisada, R-3): un rechazo definitivo hace una escritura TÉCNICA (antecedentesRechazados)
 * que no cambia el estado de negocio. Por eso los contadores distinguen:
 * - `intentos` / `escrituras`: escrituras que cambian el ESTADO DE NEGOCIO (organizaciones, propuestas,
 *   solicitudes, eventos, comandos aplicados o revisión global). «Sin escritura» en una prueba significa esto.
 * - `intentosTecnicos` / `tecnicas`: escrituras que solo añaden registros técnicos de rechazos.
 */
import { expect } from "vitest";
import { validarV2 } from "@/lib/validacion";
import type { AdaptadorPersistencia } from "@/motor/persistencia";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";

export interface AdaptadorDePrueba extends AdaptadorPersistencia {
  fallarProximas(n: number): void;
  crudo(): string | null;
}

/** Proyección del estado de negocio confirmado (todo salvo el registro técnico de rechazos). */
export function negocio(estado: Readonly<PersistenciaV2> | null | undefined) {
  if (!estado) return estado;
  const { antecedentesRechazados: _tecnico, ...resto } = estado;
  void _tecnico;
  return resto;
}

/**
 * El estado de negocio confirmado no ha cambiado. Si tampoco se registró ningún rechazo,
 * además debe ser exactamente el mismo objeto (sin copias ni mutaciones).
 */
export function esperarNegocioIntacto(actual: Readonly<PersistenciaV2> | null, anterior: Readonly<PersistenciaV2> | null): void {
  expect(negocio(actual)).toEqual(negocio(anterior));
  if (actual && anterior && actual.antecedentesRechazados.length === anterior.antecedentesRechazados.length) {
    expect(actual).toBe(anterior);
  }
}

/** ¿La escritura cambia el estado de negocio respecto de lo guardado? */
export function cambiaNegocio(previo: string | null, nuevo: PersistenciaV2): boolean {
  if (previo === null) return true;
  return JSON.stringify(negocio(JSON.parse(previo))) !== JSON.stringify(negocio(nuevo));
}

export function adaptadorEnMemoria(inicial: PersistenciaV2 | null) {
  let guardado: string | null = inicial ? JSON.stringify(inicial) : null;
  let fallos = 0;
  const registro = { escrituras: 0, intentos: 0, tecnicas: 0, intentosTecnicos: 0 };
  const adaptador: AdaptadorDePrueba = {
    leer: (hoy): LecturaPersistencia => {
      if (guardado === null) return { estado: "inexistente" };
      const datos = JSON.parse(guardado);
      const r = validarV2(datos, hoy);
      return r.ok ? { estado: "valida", datos } : { estado: "invalida", motivo: r.motivo, detalle: r.detalle };
    },
    guardar: (estado) => {
      const deNegocio = cambiaNegocio(guardado, estado);
      if (deNegocio) registro.intentos++;
      else registro.intentosTecnicos++;
      if (fallos > 0) {
        fallos--;
        return { ok: false, motivo: "error-almacenamiento", detalle: "Cuota simulada agotada." };
      }
      if (deNegocio) registro.escrituras++;
      else registro.tecnicas++;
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
