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
import { normalizarNombre } from "@/lib/validacion";
import type { Organizacion, OrganizacionId, TipoOrganizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial, PropuestaId, RevisionPropuestaComercial } from "@/types/propuesta";
import type { Evento, RefEntidad } from "@/types/registro";
import type { EstadoDecisionRevision, Solicitud, SolicitudId } from "@/types/solicitud";

/** Organización por id (activa o archivada), o undefined si no existe. */
export function organizacionPorId(estado: Readonly<PersistenciaV2>, id: OrganizacionId): Organizacion | undefined {
  return estado.organizaciones.find((o) => o.id === id);
}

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

// ── Solicitudes: correcciones, ajustes y cierres (Fase 2.5) ───────────────────
// Incluyen las de organizaciones archivadas: sus antecedentes siguen disponibles.

/** Solicitudes cuya partida es la organización indicada, en orden de creación. */
export function solicitudesDeOrganizacion(estado: Readonly<PersistenciaV2>, organizacionId: OrganizacionId): readonly Solicitud[] {
  return estado.solicitudes.filter((s) => s.partida.entidad.id === organizacionId);
}

export function solicitudesPorEstado(estado: Readonly<PersistenciaV2>, decision: EstadoDecisionRevision): readonly Solicitud[] {
  return estado.solicitudes.filter((s) => s.decision.estado === decision);
}

export const solicitudesPendientes = (estado: Readonly<PersistenciaV2>) => solicitudesPorEstado(estado, "pendiente");
export const solicitudesAprobadas = (estado: Readonly<PersistenciaV2>) => solicitudesPorEstado(estado, "aprobada");
export const solicitudesRechazadas = (estado: Readonly<PersistenciaV2>) => solicitudesPorEstado(estado, "rechazada");

/** Cierres confirmados: solicitudes de paso a Finalizado aprobadas. */
export function cierresConfirmados(estado: Readonly<PersistenciaV2>): readonly Solicitud[] {
  return solicitudesAprobadas(estado).filter((s) => s.cambios.tipo === "paso-a-finalizado");
}

/** Ajustes pendientes: correcciones pendientes sobre organizaciones que hoy están en Finalizado. */
export function ajustesPendientes(estado: Readonly<PersistenciaV2>): readonly Solicitud[] {
  const finalizadas = new Set(estado.organizaciones.filter((o) => o.etapa === "finalizado").map((o) => o.id));
  return solicitudesPendientes(estado).filter((s) => s.cambios.tipo === "correccion" && finalizadas.has(s.partida.entidad.id));
}

/** Antecedentes de una solicitud: la solicitud y todos sus eventos (los suyos y el de su aplicación, si se aprobó). */
export function antecedentesDeSolicitud(
  estado: Readonly<PersistenciaV2>,
  solicitudId: SolicitudId,
): { readonly solicitud: Solicitud | undefined; readonly eventos: readonly Evento[] } {
  return {
    solicitud: estado.solicitudes.find((s) => s.id === solicitudId),
    eventos: estado.eventos.filter(
      (e) => (e.entidad.tipo === "solicitud" && e.entidad.id === solicitudId) || e.solicitudId === solicitudId,
    ),
  };
}

// ── Búsqueda y filtros (Fase 3.7) ─────────────────────────────────────────────
/**
 * Criterios de búsqueda del panel. Viven solo en memoria de la interfaz: no se guardan ni generan comandos.
 * `etapa` y `tipo` usan los catálogos aprobados («Sin contacto» no es una etapa).
 */
export interface FiltrosOrganizaciones {
  /** Texto libre: coincidencia parcial por nombre, sin distinguir mayúsculas, tildes ni espacios repetidos. */
  readonly texto: string;
  readonly etapa: EtapaId | "todas";
  readonly tipo: TipoOrganizacion | "todos";
}

export const FILTROS_INICIALES: FiltrosOrganizaciones = Object.freeze({ texto: "", etapa: "todas", tipo: "todos" });

/** ¿Hay algún criterio aplicado? (texto con contenido real, etapa o tipo). */
export function hayFiltros(f: FiltrosOrganizaciones): boolean {
  return normalizarNombre(f.texto) !== "" || f.etapa !== "todas" || f.tipo !== "todos";
}

/**
 * CONSULTA FILTRADA CENTRAL (Fase 3.7). La usan el pizarrón y la vista de archivadas, y la reutilizará la
 * exportación CSV (Fase 5). Condición AND entre texto, etapa y tipo. Reutiliza `normalizarNombre` (la misma
 * normalización que la regla de nombre único). No crea índices ni guarda resultados: se calcula en cada lectura.
 * - `alcance: "activas"`: solo organizaciones no archivadas (pizarrón).
 * - `alcance: "archivadas"`: solo las archivadas (R-19).
 */
export function filtrarOrganizaciones(
  estado: Readonly<PersistenciaV2>,
  filtros: FiltrosOrganizaciones,
  alcance: "activas" | "archivadas",
): readonly Organizacion[] {
  const texto = normalizarNombre(filtros.texto);
  return estado.organizaciones.filter(
    (o) =>
      (alcance === "activas" ? o.archivadaEn === null : o.archivadaEn !== null) &&
      (texto === "" || normalizarNombre(o.nombre).includes(texto)) &&
      (filtros.etapa === "todas" || o.etapa === filtros.etapa) &&
      (filtros.tipo === "todos" || o.tipo === filtros.tipo),
  );
}

export function organizacionesArchivadas(estado: Readonly<PersistenciaV2>): readonly Organizacion[] {
  return estado.organizaciones.filter((o) => o.archivadaEn !== null);
}

/** Agrupa por etapa (todas las etapas presentes) una lista ya filtrada. */
export function agruparPorEtapa(organizaciones: readonly Organizacion[]): Readonly<Record<EtapaId, readonly Organizacion[]>> {
  const grupos = Object.fromEntries(ETAPAS.map((e) => [e.id, [] as Organizacion[]])) as Record<EtapaId, Organizacion[]>;
  for (const o of organizaciones) grupos[o.etapa].push(o);
  return grupos;
}
