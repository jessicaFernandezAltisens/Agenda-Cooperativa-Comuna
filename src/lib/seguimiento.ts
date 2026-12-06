/**
 * Seguimiento de contacto: días sin contacto y marca «Sin contacto». Funciones puras de dominio,
 * independientes de la interfaz. NUNCA se guardan: se recalculan cada vez con el «hoy» vigente.
 *
 * - «Hoy» lo aporta quien consulta, normalmente `hoyDe(reloj)` (America/Montevideo).
 * - Días = diferencia entre FECHAS DE CALENDARIO (AAAA-MM-DD), no entre períodos de 24 horas.
 * - «Sin contacto» solo cuando los días SUPERAN el límite de la etapa (Consulta 30, Propuesta enviada 15,
 *   Trabajo en curso 21). Finalizado y En pausa no tienen límite: nunca reciben la marca.
 * - Una organización archivada nunca recibe la marca y queda fuera de las consultas activas.
 * - El modelo exige `fechaUltimoContacto` en toda organización (fecha real y no futura): no existe el caso
 *   de fecha ausente, así que no hay que representarlo ni convertirlo en cero días.
 */
import { ETAPAS, type EtapaId } from "@/config/etapas";
import type { Fecha } from "@/types/comun";
import type { EstadoContacto } from "@/types/derivados";
import type { Organizacion } from "@/types/organizacion";

const LIMITE_DIAS: Readonly<Record<EtapaId, number | null>> = Object.fromEntries(
  ETAPAS.map((e) => [e.id, e.limiteDias]),
) as Record<EtapaId, number | null>;

/** Límite de días sin contacto de una etapa; null = sin límite. */
export const limiteDeEtapa = (etapa: EtapaId): number | null => LIMITE_DIAS[etapa];

/** Días de calendario entre dos fechas AAAA-MM-DD (positivo si `hasta` es posterior). */
export function diasEntre(desde: Fecha, hasta: Fecha): number {
  const utc = (f: Fecha) => {
    const [a, m, d] = f.split("-").map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((utc(hasta) - utc(desde)) / 86_400_000);
}

export function diasSinContacto(organizacion: Organizacion, hoy: Fecha): number {
  return diasEntre(organizacion.fechaUltimoContacto, hoy);
}

export function estadoContacto(organizacion: Organizacion, hoy: Fecha): EstadoContacto {
  const diasSin = diasSinContacto(organizacion, hoy);
  const limiteDias = limiteDeEtapa(organizacion.etapa);
  return {
    organizacionId: organizacion.id,
    diasSinContacto: diasSin,
    limiteDias,
    sinContacto: organizacion.archivadaEn === null && limiteDias !== null && diasSin > limiteDias,
  };
}
