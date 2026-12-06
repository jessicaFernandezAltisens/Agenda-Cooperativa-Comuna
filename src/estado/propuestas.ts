/**
 * Fase 3.5 · Apoyo de interfaz para propuestas comerciales, SIN reglas propias.
 * Decide solo qué acciones se MUESTRAN (el motor vuelve a comprobarlo todo) y cómo explicar un conflicto.
 */
import type { PerfilId } from "@/config/perfiles";
import { puedeEjecutar } from "@/estado/formularioOrganizacion";
import { formatoImporte } from "@/lib/importes";
import { nombreActor } from "@/lib/formato";
import type { Organizacion } from "@/types/organizacion";
import type { EstadoDecisionComercial, PropuestaComercial, RevisionPropuestaComercial } from "@/types/propuesta";

export const NOMBRE_ESTADO: Readonly<Record<EstadoDecisionComercial, string>> = {
  pendiente: "Pendiente",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
};

export const vigente = (p: PropuestaComercial): RevisionPropuestaComercial => p.revisiones[p.revisiones.length - 1];

const activa = (o: Organizacion | undefined) => !!o && o.archivadaEn === null;

/** «Nueva propuesta»: Operación, organización activa. */
export const mostrarNuevaPropuesta = (perfil: PerfilId, o: Organizacion) =>
  puedeEjecutar(perfil, "crear-propuesta") && activa(o);

/**
 * «Nueva revisión»: Operación, organización activa y revisión vigente rechazada (lo que el motor admite:
 * nunca sobre una aceptada (R-10) ni sobre una pendiente).
 */
export const mostrarNuevaRevision = (perfil: PerfilId, p: PropuestaComercial, o: Organizacion | undefined) =>
  puedeEjecutar(perfil, "crear-revision-propuesta") && activa(o) && vigente(p).decision.estado === "rechazada";

/**
 * «Registrar decisión»: Revisor, organización activa (R-9), revisión vigente pendiente y creada por otro actor.
 * Una decisión ya registrada es histórica: no hay acción para cambiarla.
 */
export const mostrarDecision = (perfil: PerfilId, actor: string, p: PropuestaComercial, o: Organizacion | undefined) =>
  puedeEjecutar(perfil, "registrar-decision-comercial") &&
  activa(o) &&
  vigente(p).decision.estado === "pendiente" &&
  vigente(p).creadaPor !== actor;

/** Qué cambió en una propuesta entre la versión vista y la actual (para explicar un conflicto). */
export function cambiosDePropuesta(antes: PropuestaComercial, ahora: PropuestaComercial): string[] {
  const cambios: string[] = [];
  for (const r of ahora.revisiones) {
    const previa = antes.revisiones.find((x) => x.id === r.id);
    if (!previa) {
      cambios.push(`Se creó la revisión ${r.numero} (${formatoImporte(r.importe)}), ${NOMBRE_ESTADO[r.decision.estado].toLowerCase()}.`);
    } else if (previa.decision.estado !== r.decision.estado) {
      cambios.push(
        `La revisión ${r.numero} quedó ${NOMBRE_ESTADO[r.decision.estado].toLowerCase()} (decidió ${nombreActor(r.decision.registradaPor)}).`,
      );
    }
  }
  if (cambios.length === 0) cambios.push(`La propuesta pasó de la versión ${antes.version} a la ${ahora.version}.`);
  return cambios;
}
