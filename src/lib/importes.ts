/**
 * Fase 3.5 · Importes en pesos uruguayos ($U): lectura del texto escrito y formato es-UY.
 *
 * - Se guarda en CENTÉSIMOS ENTEROS (modelo aprobado). La conversión es de texto a entero, sin pasar por
 *   números decimales, así que no hay errores de precisión («0,29» → 29 centésimos, nunca 28,999…).
 * - Campo vacío = importe NO informado (`null`). «0» = importe de $U 0 (`{ moneda: "UYU", centesimos: 0 }`).
 * - Formato de escritura es-UY [T]: punto para miles (en grupos de tres) y coma para hasta dos decimales.
 *   Un punto que no separa miles («98.5») se rechaza por ambiguo en lugar de adivinarlo.
 * - La regla de dominio (entero seguro ≥ 0, moneda UYU) la comprueba `validarImporteUYU`, la misma del motor.
 */
import { validarImporteUYU } from "@/lib/validacion";
import type { ImporteUYU } from "@/types/propuesta";

export type LecturaImporte =
  | { readonly ok: true; readonly importe: ImporteUYU | null }
  | { readonly ok: false; readonly error: string };

const FORMATO = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

export function leerImporte(texto: string): LecturaImporte {
  const limpio = texto.trim().replace(/^\$\s*U\s*/i, "").replace(/^\$\s*/, "").replace(/\s+/g, "");
  if (limpio === "") return { ok: true, importe: null };
  if (limpio.startsWith("-")) return { ok: false, error: "El importe no puede ser negativo." };
  const m = FORMATO.exec(limpio);
  if (!m) return { ok: false, error: "Escribí el importe así: 98.000 o 98.000,50." };
  const enteros = m[1].replace(/\./g, "");
  const decimales = (m[2] ?? "").padEnd(2, "0");
  const digitos = (enteros + decimales).replace(/^0+(?=\d)/, "");
  if (digitos.length > 16) return { ok: false, error: "El importe es demasiado grande." };
  const centesimos = Number(digitos);
  const importe: ImporteUYU = { moneda: "UYU", centesimos };
  if (!Number.isSafeInteger(centesimos) || !validarImporteUYU(importe).ok) {
    return { ok: false, error: "El importe es demasiado grande." };
  }
  return { ok: true, importe };
}

const PESOS = new Intl.NumberFormat("es-UY", { maximumFractionDigits: 0, useGrouping: true });

/** «$U 120.000», «$U 98.000,50», «$U 0» o «Sin importe» (no informado). */
export function formatoImporte(importe: ImporteUYU | null): string {
  if (importe === null) return "Sin importe";
  const pesos = Math.trunc(importe.centesimos / 100);
  const resto = importe.centesimos % 100;
  return `$U ${PESOS.format(pesos)}${resto ? `,${String(resto).padStart(2, "0")}` : ""}`;
}

/** Texto para volver a mostrar un importe en un campo («120.000», «98.000,50», «» si no hay). */
export function textoDeImporte(importe: ImporteUYU | null): string {
  return importe === null ? "" : formatoImporte(importe).slice(3);
}
