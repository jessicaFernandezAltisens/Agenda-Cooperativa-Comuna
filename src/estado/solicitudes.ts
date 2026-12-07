/**
 * Fase 3.6 · Apoyo de interfaz para solicitudes de corrección, ajuste y cierre, SIN reglas propias.
 * Decide solo qué acciones se MUESTRAN y cómo se presentan los antecedentes; el motor vuelve a comprobarlo todo.
 * No son propuestas comerciales (Fase 3.5): son cambios internos que autoriza un Revisor.
 */
import { ETAPAS } from "@/config/etapas";
import type { PerfilId } from "@/config/perfiles";
import { CAMPOS_FORMULARIO, ETIQUETAS, puedeEjecutar, textoDeValor } from "@/estado/formularioOrganizacion";
import { organizacionPorId } from "@/lib/consultas";
import type { CampoEditableOrganizacion, Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { EstadoDecisionRevision, Solicitud } from "@/types/solicitud";

export const NOMBRE_ESTADO_REVISION: Readonly<Record<EstadoDecisionRevision, string>> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

const activa = (o: Organizacion | undefined): o is Organizacion => !!o && o.archivadaEn === null;

/**
 * La organización tal como estaba en una versión concreta, reconstruida con los eventos confirmados
 * (`estadoNuevo` del evento que produjo esa versión o `estadoAnterior` del siguiente). Solo lectura.
 */
export function organizacionEnVersion(estado: Readonly<PersistenciaV2>, id: OrganizacionId, version: number): Organizacion | undefined {
  const actual = organizacionPorId(estado, id);
  if (actual?.version === version) return actual;
  const deOrg = estado.eventos.filter((e) => e.entidad.tipo === "organizacion" && e.entidad.id === id);
  const produjo = deOrg.find((e) => e.versionNueva === version);
  if (produjo) return produjo.estadoNuevo as Organizacion;
  const siguiente = deOrg.find((e) => e.versionAnterior === version && e.estadoAnterior);
  return (siguiente?.estadoAnterior as Organizacion | undefined) ?? undefined;
}

/** «Cierre», «Ajuste» (corrección sobre una organización que estaba en Finalizado, A-4) o «Corrección». */
export function tipoDeSolicitud(s: Solicitud, estado: Readonly<PersistenciaV2>): "Cierre" | "Ajuste" | "Corrección" {
  if (s.cambios.tipo === "paso-a-finalizado") return "Cierre";
  const partida = organizacionEnVersion(estado, s.partida.entidad.id, s.partida.versionPartida);
  return partida?.etapa === "finalizado" ? "Ajuste" : "Corrección";
}

export interface CambioVisible {
  readonly campo: string;
  readonly anterior: string;
  readonly propuesto: string;
}

const nombreEtapa = (id: string) => ETAPAS.find((e) => e.id === id)?.nombre ?? id;

/** Cambios solicitados con el valor que tenían en la versión de partida y el propuesto. */
export function cambiosVisibles(s: Solicitud, estado: Readonly<PersistenciaV2>): CambioVisible[] {
  const partida = organizacionEnVersion(estado, s.partida.entidad.id, s.partida.versionPartida);
  if (s.cambios.tipo === "paso-a-finalizado") {
    return [{ campo: "Etapa", anterior: partida ? nombreEtapa(partida.etapa) : "—", propuesto: "Finalizado" }];
  }
  const campos = s.cambios.campos as Partial<Organizacion>;
  return CAMPOS_FORMULARIO.filter((c) => c in campos).map((c) => ({
    campo: ETIQUETAS[c],
    anterior: partida ? textoDeValor(c, partida) : "—",
    propuesto: textoDeValor(c, { ...(partida ?? ({} as Organizacion)), [c]: campos[c] } as Organizacion),
  }));
}

/** Campos que cambiaron en la organización entre dos versiones (para explicar un conflicto). */
export function cambiosEntre(antes: Organizacion | undefined, ahora: Organizacion | undefined): string[] {
  if (!antes || !ahora) return [];
  const lista: string[] = CAMPOS_FORMULARIO.filter((c) => antes[c] !== ahora[c]).map(
    (c) => `${ETIQUETAS[c]}: antes «${textoDeValor(c, antes)}», ahora «${textoDeValor(c, ahora)}».`,
  );
  if (antes.etapa !== ahora.etapa) lista.push(`Etapa: antes ${nombreEtapa(antes.etapa)}, ahora ${nombreEtapa(ahora.etapa)}.`);
  if (antes.archivadaEn === null && ahora.archivadaEn !== null) lista.push("Fue archivada.");
  if (lista.length === 0) lista.push(`Se guardó una versión nueva (${ahora.version}) sin cambios en estos datos.`);
  return lista;
}

// ── Acciones visibles (el motor decide) ─────────────────────────────────────
/** «Solicitar corrección» (o «Solicitar ajuste» si está en Finalizado): Operación, organización activa. */
export const mostrarSolicitarCorreccion = (perfil: PerfilId, o: Organizacion) => puedeEjecutar(perfil, "crear-solicitud") && activa(o);

/** «Solicitar cierre»: Operación, organización activa que todavía no está en Finalizado. */
export const mostrarSolicitarCierre = (perfil: PerfilId, o: Organizacion) =>
  puedeEjecutar(perfil, "crear-solicitud") && activa(o) && o.etapa !== "finalizado";

/** «Revisar solicitud»: Revisor, pendiente y creada por otro actor (nunca las propias). */
export const mostrarDecidirSolicitud = (perfil: PerfilId, actor: string, s: Solicitud) =>
  puedeEjecutar(perfil, "decidir-solicitud") && s.decision.estado === "pendiente" && s.creadaPor !== actor;

/** Con la organización archivada, una pendiente puede rechazarse pero no aprobarse (regla del motor, Fase 2.5). */
export const aprobacionDisponible = (s: Solicitud, estado: Readonly<PersistenciaV2>) =>
  activa(organizacionPorId(estado, s.partida.entidad.id));

export type CampoCorregible = CampoEditableOrganizacion;

// ── R-22 (Fase 3.9): solicitudes pendientes equivalentes ────────────────────
/** Normalización de los valores pedidos conforme al modelo: textos sin espacios en los extremos, localidad vacía → null. */
function normalizarCambios(cambios: Solicitud["cambios"]): unknown {
  if (cambios.tipo === "paso-a-finalizado") return { tipo: "paso-a-finalizado" };
  const campos: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cambios.campos).sort(([a], [b]) => a.localeCompare(b))) {
    const t = typeof v === "string" ? v.trim() : v;
    campos[k] = k === "localidad" && t === "" ? null : t;
  }
  return { tipo: "correccion", campos };
}

/**
 * ¿Ya hay una solicitud PENDIENTE con el mismo efecto? Misma organización, mismo tipo, misma versión de partida y
 * mismos campos y valores (normalizados). El motivo no cuenta: cambiar solo su redacción no crea otra solicitud.
 * Prevención SOLO de interfaz (el motor las admite); no sustituye la idempotencia del motor por id de comando.
 * Las rechazadas, las aprobadas y las de otra versión de partida no bloquean.
 */
export function solicitudPendienteEquivalente(
  estado: Readonly<PersistenciaV2>,
  organizacionId: OrganizacionId,
  versionPartida: number,
  cambios: Solicitud["cambios"],
): Solicitud | undefined {
  const objetivo = JSON.stringify(normalizarCambios(cambios));
  return estado.solicitudes.find(
    (s) =>
      s.decision.estado === "pendiente" &&
      s.partida.entidad.id === organizacionId &&
      s.partida.versionPartida === versionPartida &&
      JSON.stringify(normalizarCambios(s.cambios)) === objetivo,
  );
}
