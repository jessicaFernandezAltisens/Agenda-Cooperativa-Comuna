/** Fase 3.5 · Formatos de lectura para antecedentes: instantes en America/Montevideo y actores sintéticos. */
import { ZONA_HORARIA_REFERENCIA } from "@/config/app";
import { ACTORES_DEMO } from "@/config/perfiles";
import type { Instante } from "@/types/comun";

const INSTANTE = new Intl.DateTimeFormat("es-UY", {
  timeZone: ZONA_HORARIA_REFERENCIA,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** «04/12/2026 12:00» (hora de Montevideo). */
export function formatoInstante(instante: Instante): string {
  const p = Object.fromEntries(INSTANTE.formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** «Revisor (demo)» para un actor sintético; el id tal cual si no se reconoce. */
export function nombreActor(id: string | null): string {
  if (id === null) return "—";
  return ACTORES_DEMO.find((a) => a.id === id)?.alias ?? id;
}
