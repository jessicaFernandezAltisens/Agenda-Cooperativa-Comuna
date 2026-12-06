/**
 * Consultas de lectura sobre el estado confirmado. Funciones puras: no guardan nada.
 * Las organizaciones archivadas quedan fuera de las listas y contadores activos,
 * pero se conservan con su historial y sus referencias.
 */
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

export function organizacionesActivas(estado: Readonly<PersistenciaV2>): readonly Organizacion[] {
  return estado.organizaciones.filter((o) => o.archivadaEn === null);
}
