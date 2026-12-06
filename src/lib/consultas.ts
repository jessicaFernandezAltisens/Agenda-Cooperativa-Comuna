/**
 * Consultas de lectura sobre el estado confirmado. Funciones puras: no guardan nada.
 * Todos los contadores se derivan de los registros fuente en cada llamada (no hay contadores persistidos).
 * Las organizaciones archivadas quedan fuera de las listas y contadores activos,
 * pero se conservan con su historial y sus referencias.
 * Las que dependen del día reciben `hoy` (America/Montevideo), normalmente `hoyDe(reloj)`.
 */
import { ETAPAS, type EtapaId } from "@/config/etapas";
import { estadoContacto } from "@/lib/seguimiento";
import type { Fecha } from "@/types/comun";
import type { ConteoPorEtapa, EstadoContacto } from "@/types/derivados";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

export function organizacionesActivas(estado: Readonly<PersistenciaV2>): readonly Organizacion[] {
  return estado.organizaciones.filter((o) => o.archivadaEn === null);
}

/** Organizaciones activas agrupadas por etapa (todas las etapas presentes, aunque estén vacías). */
export function organizacionesPorEtapa(estado: Readonly<PersistenciaV2>): Readonly<Record<EtapaId, readonly Organizacion[]>> {
  const grupos = Object.fromEntries(ETAPAS.map((e) => [e.id, [] as Organizacion[]])) as Record<EtapaId, Organizacion[]>;
  for (const o of organizacionesActivas(estado)) grupos[o.etapa].push(o);
  return grupos;
}

/** Cantidad de organizaciones activas por etapa. */
export function conteoPorEtapa(estado: Readonly<PersistenciaV2>): ConteoPorEtapa {
  const grupos = organizacionesPorEtapa(estado);
  return Object.fromEntries(ETAPAS.map((e) => [e.id, grupos[e.id].length])) as ConteoPorEtapa;
}

/** Días sin contacto y marca de cada organización activa. */
export function seguimientoActivas(estado: Readonly<PersistenciaV2>, hoy: Fecha): readonly EstadoContacto[] {
  return organizacionesActivas(estado).map((o) => estadoContacto(o, hoy));
}

/** Organizaciones activas en «Sin contacto», de más a menos días sin contacto. */
export function organizacionesSinContacto(estado: Readonly<PersistenciaV2>, hoy: Fecha): readonly Organizacion[] {
  return organizacionesActivas(estado)
    .map((o) => ({ o, e: estadoContacto(o, hoy) }))
    .filter(({ e }) => e.sinContacto)
    .sort((a, b) => b.e.diasSinContacto - a.e.diasSinContacto)
    .map(({ o }) => o);
}

export function cantidadSinContacto(estado: Readonly<PersistenciaV2>, hoy: Fecha): number {
  return organizacionesSinContacto(estado, hoy).length;
}
