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
import type { ConteoPorEtapa, EstadoContacto, EstadoPropuesta } from "@/types/derivados";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial, PropuestaId, RevisionPropuestaComercial } from "@/types/propuesta";
import type { Evento, RefEntidad } from "@/types/registro";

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

// ── Propuestas comerciales (Fase 2.4) ─────────────────────────────────────────
// Incluyen las de organizaciones archivadas: sus antecedentes siguen disponibles para consulta e historial.

/** Propuestas de una organización (activa o archivada), en orden de creación. */
export function propuestasDeOrganizacion(estado: Readonly<PersistenciaV2>, organizacionId: OrganizacionId): readonly PropuestaComercial[] {
  return estado.propuestas.filter((p) => p.organizacionId === organizacionId);
}

/** Revisiones de una propuesta, de la 1 a la vigente. Vacío si la propuesta no existe. */
export function revisionesDePropuesta(estado: Readonly<PersistenciaV2>, propuestaId: PropuestaId): readonly RevisionPropuestaComercial[] {
  return estado.propuestas.find((p) => p.id === propuestaId)?.revisiones ?? [];
}

/** Decisión vigente: la de la revisión con mayor número. */
export function estadoPropuesta(propuesta: PropuestaComercial): EstadoPropuesta {
  const vigente = propuesta.revisiones[propuesta.revisiones.length - 1];
  return { propuestaId: propuesta.id, numeroVigente: vigente.numero, estado: vigente.decision.estado };
}

/** Antecedente de una revisión: su importe congelado y su decisión tal como se registró. */
export interface DecisionHistorica {
  readonly revisionId: RevisionPropuestaComercial["id"];
  readonly numero: number;
  readonly revisionAnteriorId: RevisionPropuestaComercial["revisionAnteriorId"];
  readonly importe: RevisionPropuestaComercial["importe"];
  readonly creadaPor: RevisionPropuestaComercial["creadaPor"];
  readonly creadaEn: RevisionPropuestaComercial["creadaEn"];
  readonly estado: RevisionPropuestaComercial["decision"]["estado"];
  readonly registradaPor: RevisionPropuestaComercial["decision"]["registradaPor"];
  readonly registradaEn: RevisionPropuestaComercial["decision"]["registradaEn"];
  readonly motivo: RevisionPropuestaComercial["decision"]["motivo"];
}

/** Decisiones e importes de todas las revisiones, de la 1 a la vigente. */
export function decisionesHistoricas(propuesta: PropuestaComercial): readonly DecisionHistorica[] {
  return propuesta.revisiones.map((r) => ({
    revisionId: r.id,
    numero: r.numero,
    revisionAnteriorId: r.revisionAnteriorId,
    importe: r.importe,
    creadaPor: r.creadaPor,
    creadaEn: r.creadaEn,
    estado: r.decision.estado,
    registradaPor: r.decision.registradaPor,
    registradaEn: r.decision.registradaEn,
    motivo: r.decision.motivo,
  }));
}

/** Eventos de un registro, en orden: su historial completo. */
export function historialDeRegistro(estado: Readonly<PersistenciaV2>, ref: RefEntidad): readonly Evento[] {
  return estado.eventos.filter((e) => e.entidad.tipo === ref.tipo && e.entidad.id === ref.id);
}
