/**
 * Reglas de SOLICITUDES (Fase 2.5): correcciones, ajustes y cierres. Entidad y comandos aprobados:
 * `crear-solicitud` (Operación) y `decidir-solicitud` (Revisor distinto del creador).
 *
 * - Corrección (`correccion`): cambia solo campos editables de la organización de partida. Sobre una
 *   organización Finalizada es un AJUSTE (A-4).
 * - Cierre (`paso-a-finalizado`): única vía hacia Finalizado (A-1).
 * - Crear una solicitud no toca la organización. Una pendiente o rechazada no tiene efectos.
 * - Aprobar y aplicar son UNA operación del motor: un evento sobre la solicitud y otro sobre la organización,
 *   que parte exactamente de `versionPartida`, lleva el motivo de la solicitud (R-2) y se guarda una sola vez.
 *   Si la organización cambió desde la partida, se rechaza con `conflicto-version` y no se aplica nada.
 *
 * Archivo lógico [T, Fase 2.5]: no se crean solicitudes sobre organizaciones archivadas y una solicitud pendiente
 * de una organización archivada no se puede APROBAR. Sí se puede RECHAZAR, porque eso no la modifica:
 * así queda resuelta sin eludir la protección del archivo. La solicitud y su historial se conservan.
 */
import { ETAPAS } from "@/config/etapas";
import { nombreEnUso, RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import type { ContextoRegla, RegistroReglas, ReglaComando, ResultadoRegla } from "@/motor/tipos";
import type { Fecha } from "@/types/comun";
import type { Organizacion } from "@/types/organizacion";
import type { CambiosSolicitados, Solicitud } from "@/types/solicitud";

const FINALIZADO = ETAPAS.find((e) => e.id === "finalizado")!.id;

/**
 * Reglas de dominio de los cambios solicitados sobre la organización tal como está ahora.
 * Se comprueban al crear la solicitud y OTRA VEZ al aprobarla.
 * (La estructura ya garantiza campos editables, catálogos, textos no vacíos y fechas reales no futuras.)
 */
function comprobarCambios(ctx: ContextoRegla, org: Organizacion, cambios: CambiosSolicitados, hoy: Fecha): ResultadoRegla | null {
  if (cambios.tipo === "paso-a-finalizado") {
    return org.etapa === FINALIZADO ? ctx.rechazar("regla-incumplida", "La organización ya está en Finalizado.") : null;
  }
  const { campos } = cambios;
  if (campos.nombre !== undefined) {
    const duplicada = nombreEnUso(ctx.estado, campos.nombre, org.id);
    if (duplicada) return ctx.rechazar("regla-incumplida", `Ya existe una organización con ese nombre: «${duplicada.nombre}».`);
  }
  if (campos.fechaUltimoContacto !== undefined && campos.fechaUltimoContacto > hoy) {
    return ctx.rechazar("datos-invalidos", "La fecha de último contacto no puede ser futura.");
  }
  return null;
}

function organizacionDePartida(ctx: ContextoRegla, s: Pick<Solicitud, "partida">): Organizacion | undefined {
  return ctx.buscar(s.partida.entidad) as Organizacion | undefined;
}

const crearSolicitud: ReglaComando<"crear-solicitud"> = (ctx) => {
  const { entidad, datos, actor } = ctx.comando;
  const org = organizacionDePartida(ctx, datos);
  if (!org) return ctx.rechazar("datos-invalidos", `La organización ${datos.partida.entidad.id} no existe.`);
  if (org.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  // La versión de partida debe ser la vigente: la solicitud se basa en lo que el creador tenía a la vista.
  const conflicto = ctx.exigirVersion(datos.partida.entidad, datos.partida.versionPartida);
  if (conflicto) return { ok: false, rechazo: conflicto };
  const problema = comprobarCambios(ctx, org, datos.cambios, ctx.hoy);
  if (problema) return problema;
  const solicitud: Solicitud = {
    id: entidad.id as Solicitud["id"],
    version: 1, // lo fija el motor
    partida: datos.partida,
    cambios: datos.cambios,
    motivo: datos.motivo,
    creadaPor: actor,
    creadaEn: ctx.instante,
    decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null },
  };
  const que =
    datos.cambios.tipo === "paso-a-finalizado"
      ? "Solicitud de cierre (paso a Finalizado)"
      : `${org.etapa === FINALIZADO ? "Solicitud de ajuste" : "Solicitud de corrección"}: ${Object.keys(datos.cambios.campos).join(", ")}`;
  return ctx.aplicar({ entidad, estadoNuevo: solicitud, efecto: `${que} pendiente` });
};

const decidirSolicitud: ReglaComando<"decidir-solicitud"> = (ctx) => {
  const { entidad, datos, actor } = ctx.comando;
  const solicitud = ctx.buscar(entidad) as Solicitud;
  if (solicitud.decision.estado !== "pendiente") {
    return ctx.rechazar("regla-incumplida", `La solicitud ya está ${solicitud.decision.estado}: su decisión es histórica y no se modifica.`);
  }
  if (solicitud.creadaPor === actor) return ctx.rechazar("sin-permiso", "Quien creó la solicitud no puede decidirla.");

  const decidida: Solicitud = {
    ...solicitud,
    decision: { estado: datos.decision, decisor: actor, decididaEn: ctx.instante, motivo: datos.motivo },
  };
  const esCierre = solicitud.cambios.tipo === "paso-a-finalizado";
  const esAjuste = !esCierre && organizacionDePartida(ctx, solicitud)?.etapa === FINALIZADO;
  // Texto legible con concordancia: «Cierre aprobado», «Ajuste rechazado», «Corrección aprobada»…
  const resumen = (decision: "aprobada" | "rechazada") => {
    const masculino = esCierre || esAjuste;
    const nombre = esCierre ? "Cierre" : esAjuste ? "Ajuste" : "Corrección";
    return `${nombre} ${masculino ? decision.replace(/a$/, "o") : decision}`;
  };

  if (datos.decision === "rechazada") {
    // Sin efectos sobre la organización (también si está archivada).
    return ctx.aplicar({ entidad, estadoNuevo: decidida, efecto: resumen("rechazada") });
  }

  // Aprobación: se vuelven a comprobar TODAS las condiciones sobre el estado actual.
  const org = organizacionDePartida(ctx, solicitud);
  if (!org) return ctx.rechazar("datos-invalidos", `La organización ${solicitud.partida.entidad.id} no existe.`);
  if (org.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  const conflicto = ctx.exigirVersion(solicitud.partida.entidad, solicitud.partida.versionPartida);
  if (conflicto) return { ok: false, rechazo: conflicto };
  const problema = comprobarCambios(ctx, org, solicitud.cambios, ctx.hoy);
  if (problema) return problema;

  const ajustada: Organizacion =
    solicitud.cambios.tipo === "paso-a-finalizado"
      ? { ...org, etapa: FINALIZADO }
      : { ...org, ...solicitud.cambios.campos };
  const efectoOrg = esCierre
    ? "Cierre aplicado: paso a Finalizado"
    : `${esAjuste ? "Ajuste aplicado" : "Corrección aplicada"}: ${Object.keys(solicitud.cambios.campos).join(", ")}`;
  return ctx.aplicar(
    { entidad, estadoNuevo: decidida, efecto: resumen("aprobada") },
    // R-2: el evento de aplicación lleva el motivo de los CAMBIOS solicitados, nunca el de la decisión.
    { entidad: solicitud.partida.entidad, estadoNuevo: ajustada, efecto: efectoOrg, solicitudId: solicitud.id, motivo: solicitud.motivo },
  );
};

export const REGLAS_SOLICITUDES: RegistroReglas = {
  "crear-solicitud": crearSolicitud,
  "decidir-solicitud": decidirSolicitud,
};
