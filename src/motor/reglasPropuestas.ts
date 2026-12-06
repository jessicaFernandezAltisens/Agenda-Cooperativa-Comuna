/**
 * Reglas de PROPUESTAS COMERCIALES (Fase 2.4): crear propuesta, crear revisión y registrar decisión comercial.
 *
 * Agregado aprobado: la propuesta (`prp_`) contiene sus revisiones (`rpc_`), con una versión por agregado.
 * El motor ya ha comprobado: estructura (importe en centésimos enteros UYU o null, ids con formato),
 * permisos (Operación crea propuestas y revisiones; Revisor registra decisiones), existencia y revisión esperada.
 * Después validará la instantánea completa (cadena de revisiones, decisiones e importes protegidos).
 *
 * Transiciones de una revisión: (nueva) → pendiente → aceptada | rechazada. Aceptada y rechazada son finales;
 * solo tras una rechazada se crea una NUEVA revisión vinculada. Nunca rechazada → aceptada.
 * Una propuesta no cambia la etapa de la organización ni ningún otro registro.
 */
import { RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import type { ContextoRegla, RegistroReglas, ReglaComando, ResultadoRegla } from "@/motor/tipos";
import type { ActorId } from "@/config/perfiles";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PropuestaComercial, RevisionPropuestaComercial, RevisionPropuestaId } from "@/types/propuesta";
import type { ComandoId } from "@/types/registro";

/**
 * Id de la revisión creada por un comando: `cmd_<uuid>` → `rpc_<uuid>` [T].
 * Único (cada comando crea como mucho una revisión), con el formato del modelo y determinista en los reintentos.
 */
export const idRevisionDe = (comandoId: ComandoId): RevisionPropuestaId => `rpc_${comandoId.slice("cmd_".length)}`;

/** Comprueba que la organización de la propuesta existe y está activa. */
function organizacionOperativa(ctx: ContextoRegla, id: OrganizacionId): ResultadoRegla | null {
  const org = ctx.buscar({ tipo: "organizacion", id }) as Organizacion | undefined;
  if (!org) return ctx.rechazar("datos-invalidos", `La organización ${id} no existe.`);
  if (org.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  return null;
}

function revisionNueva(ctx: ContextoRegla, numero: number, anterior: RevisionPropuestaId | null, importe: RevisionPropuestaComercial["importe"]) {
  const revision: RevisionPropuestaComercial = {
    id: idRevisionDe(ctx.comando.id),
    numero,
    revisionAnteriorId: anterior,
    importe,
    creadaPor: ctx.comando.actor,
    creadaEn: ctx.instante,
    decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null },
  };
  return revision;
}

const crearPropuesta: ReglaComando<"crear-propuesta"> = (ctx) => {
  const { entidad, datos, actor } = ctx.comando;
  const problema = organizacionOperativa(ctx, datos.organizacionId);
  if (problema) return problema;
  const propuesta: PropuestaComercial = {
    id: entidad.id as PropuestaComercial["id"],
    version: 1, // lo fija el motor
    organizacionId: datos.organizacionId,
    creadaPor: actor,
    creadaEn: ctx.instante,
    revisiones: [revisionNueva(ctx, 1, null, datos.importe)],
  };
  return ctx.aplicar({ entidad, estadoNuevo: propuesta, efecto: "Propuesta creada: revisión 1 pendiente" });
};

const crearRevision: ReglaComando<"crear-revision-propuesta"> = (ctx) => {
  const { entidad, datos } = ctx.comando;
  const actual = ctx.buscar(entidad) as PropuestaComercial;
  const problema = organizacionOperativa(ctx, actual.organizacionId);
  if (problema) return problema;
  const ultima = actual.revisiones[actual.revisiones.length - 1];
  if (ultima.decision.estado !== "rechazada") {
    return ctx.rechazar(
      "regla-incumplida",
      `Solo una revisión rechazada admite una nueva revisión; la revisión ${ultima.numero} está ${ultima.decision.estado}.`,
    );
  }
  // Las revisiones anteriores (decisiones, motivos e importes) se copian intactas: solo se añade una.
  const revision = revisionNueva(ctx, ultima.numero + 1, ultima.id, datos.importe);
  return ctx.aplicar({
    entidad,
    estadoNuevo: { ...actual, revisiones: [...actual.revisiones, revision] },
    efecto: `Revisión ${revision.numero} creada a partir de la revisión ${ultima.numero}`,
  });
};

const registrarDecisionComercial: ReglaComando<"registrar-decision-comercial"> = (ctx) => {
  const { entidad, datos, actor } = ctx.comando;
  const actual = ctx.buscar(entidad) as PropuestaComercial;
  const i = actual.revisiones.findIndex((r) => r.id === datos.revisionId);
  if (i < 0) return ctx.rechazar("datos-invalidos", `La revisión ${datos.revisionId} no existe en la propuesta ${actual.id}.`);
  const revision = actual.revisiones[i];
  if (revision.decision.estado !== "pendiente") {
    return ctx.rechazar(
      "regla-incumplida",
      `La revisión ${revision.numero} ya está ${revision.decision.estado}: su decisión es histórica y no se modifica.`,
    );
  }
  if (revision.creadaPor === (actor as ActorId)) {
    return ctx.rechazar("sin-permiso", "Quien creó la revisión no puede registrar su decisión.");
  }
  const problema = organizacionOperativa(ctx, actual.organizacionId);
  if (problema) return problema;
  const decidida: RevisionPropuestaComercial = {
    ...revision,
    decision: { estado: datos.estado, registradaPor: actor, registradaEn: ctx.instante, motivo: datos.motivo },
  };
  return ctx.aplicar({
    entidad,
    estadoNuevo: { ...actual, revisiones: actual.revisiones.map((r, j) => (j === i ? decidida : r)) },
    efecto: `Revisión ${revision.numero} ${datos.estado}`,
  });
};

export const REGLAS_PROPUESTAS: RegistroReglas = {
  "crear-propuesta": crearPropuesta,
  "crear-revision-propuesta": crearRevision,
  "registrar-decision-comercial": registrarDecisionComercial,
};
