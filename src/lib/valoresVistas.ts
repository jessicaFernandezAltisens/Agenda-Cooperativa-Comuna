/**
 * Fase 5.2 · Valores que muestran REALMENTE las vistas, obtenidos con las mismas consultas que usa cada una:
 * - Resumen general: `conteoPorEtapa` (activas y por etapa) y `organizacionesArchivadas` (botón de archivadas);
 * - pizarrón: `filtrarOrganizaciones(…, "activas")` (resultados y columnas), `organizacionesSinContacto` (lista
 *   «Sin contacto») y `solicitudesPendientes` («Solicitudes por revisar»);
 * - archivadas: `filtrarOrganizaciones(…, "archivadas")`;
 * - fichas: `propuestasDeOrganizacion` y `solicitudesDeOrganizacion`.
 * La conciliación compara estos valores con su propia reconstrucción (independiente), así que los dos lados de la
 * comparación no salen del mismo cálculo.
 *
 * Todos los campos son OBLIGATORIOS (`ValoresDeLasVistas`) y `aMostrados` los pasa siempre: un valor que falte llega
 * como `null` y la conciliación lo informa como diferencia; nunca se omite en silencio.
 */
import { ETAPAS, type EtapaId } from "@/config/etapas";
import type { ValoresMostrados } from "@/lib/conciliacion";
import {
  conteoPorEtapa,
  filtrarOrganizaciones,
  organizacionesArchivadas,
  organizacionesSinContacto,
  propuestasDeOrganizacion,
  solicitudesDeOrganizacion,
  solicitudesPendientes,
  type FiltrosOrganizaciones,
} from "@/lib/consultas";
import type { Fecha } from "@/types/comun";
import type { PersistenciaV2 } from "@/types/persistencia";

export interface ValoresDeLasVistas {
  readonly totalActivas: number;
  readonly archivadas: number;
  readonly porEtapa: Readonly<Record<EtapaId, number>>;
  readonly sinContacto: number;
  readonly solicitudesPorRevisar: number;
  readonly resultadosActivas: number;
  readonly resultadosActivasPorEtapa: Readonly<Record<EtapaId, number>>;
  readonly resultadosArchivadas: number;
  readonly fichas: Readonly<Record<string, { readonly propuestas: number; readonly solicitudes: number }>>;
}

/** Claves obligatorias (comprobadas en las pruebas y por `aMostrados`). */
export const CLAVES_VISTAS = [
  "totalActivas", "archivadas", "porEtapa", "sinContacto", "solicitudesPorRevisar",
  "resultadosActivas", "resultadosActivasPorEtapa", "resultadosArchivadas", "fichas",
] as const satisfies readonly (keyof ValoresDeLasVistas)[];

export function valoresDeLasVistas(
  estado: Readonly<PersistenciaV2>,
  hoy: Fecha,
  filtrosActivas: FiltrosOrganizaciones,
  filtrosArchivadas: FiltrosOrganizaciones,
): ValoresDeLasVistas {
  const conteo = conteoPorEtapa(estado);
  const resultados = filtrarOrganizaciones(estado, filtrosActivas, "activas");
  return {
    totalActivas: ETAPAS.reduce((n, e) => n + conteo[e.id], 0),
    archivadas: organizacionesArchivadas(estado).length,
    porEtapa: conteo,
    sinContacto: organizacionesSinContacto(estado, hoy).length,
    solicitudesPorRevisar: solicitudesPendientes(estado).length,
    resultadosActivas: resultados.length,
    resultadosActivasPorEtapa: Object.fromEntries(ETAPAS.map((e) => [e.id, resultados.filter((o) => o.etapa === e.id).length])) as Record<EtapaId, number>,
    resultadosArchivadas: filtrarOrganizaciones(estado, filtrosArchivadas, "archivadas").length,
    fichas: Object.fromEntries(
      estado.organizaciones.map((o) => [o.id, { propuestas: propuestasDeOrganizacion(estado, o.id).length, solicitudes: solicitudesDeOrganizacion(estado, o.id).length }]),
    ),
  };
}

/** Conversión exhaustiva para `conciliar`: lo ausente pasa como `null` (diferencia), nunca como «no comparar». */
export function aMostrados(v: Partial<ValoresDeLasVistas>, ids: readonly string[]): ValoresMostrados {
  const n = (x: number | undefined) => (typeof x === "number" ? x : null);
  return {
    totalActivas: n(v.totalActivas),
    archivadas: n(v.archivadas),
    porEtapa: Object.fromEntries(ETAPAS.map((e) => [e.id, n(v.porEtapa?.[e.id])])),
    sinContacto: n(v.sinContacto),
    solicitudesPorRevisar: n(v.solicitudesPorRevisar),
    resultadosActivas: n(v.resultadosActivas),
    resultadosActivasPorEtapa: Object.fromEntries(ETAPAS.map((e) => [e.id, n(v.resultadosActivasPorEtapa?.[e.id])])),
    resultadosArchivadas: n(v.resultadosArchivadas),
    fichas: Object.fromEntries(ids.map((id) => [id, { propuestas: n(v.fichas?.[id]?.propuestas), solicitudes: n(v.fichas?.[id]?.solicitudes) }])),
  };
}
