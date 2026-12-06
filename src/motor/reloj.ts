/**
 * Reloj inyectable. El motor nunca llama a `new Date()` directamente:
 * así las pruebas fijan el instante y «hoy» (America/Montevideo) de forma explícita.
 */
import { hoyEnReferencia } from "@/lib/validacion";
import type { Fecha, Instante } from "@/types/comun";

export interface Reloj {
  /** Instante actual. */
  ahora(): Date;
}

export const relojDelSistema: Reloj = { ahora: () => new Date() };

/** Reloj detenido en un instante. Para pruebas. */
export function relojFijo(instante: Instante | Date): Reloj {
  const fijo = new Date(instante);
  return { ahora: () => new Date(fijo) };
}

/** Instante ISO 8601 en UTC. */
export const instanteDe = (reloj: Reloj): Instante => reloj.ahora().toISOString();

/** «Hoy» en la zona horaria de referencia (America/Montevideo). */
export const hoyDe = (reloj: Reloj): Fecha => hoyEnReferencia(reloj.ahora());
