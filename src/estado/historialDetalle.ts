/**
 * Fase 3.8 · Presentación del detalle de un movimiento: valores anteriores y nuevos DISPONIBLES en el evento
 * confirmado (`estadoAnterior` / `estadoNuevo`) y su efecto sobre cantidades, importes o estados.
 * Nada se inventa: si el evento no trae un dato, se dice «Sin antecedente disponible»; si no aplica, «No corresponde».
 */
import { ETAPAS } from "@/config/etapas";
import { CAMPOS_FORMULARIO, ETIQUETAS, formatoFecha, textoDeValor } from "@/estado/formularioOrganizacion";
import { NOMBRE_ESTADO } from "@/estado/propuestas";
import { NOMBRE_ESTADO_REVISION } from "@/estado/solicitudes";
import { formatoImporte } from "@/lib/importes";
import { nombreActor } from "@/lib/formato";
import type { Movimiento } from "@/lib/historial";
import { hoyEnReferencia } from "@/lib/validacion";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";
import type { Solicitud } from "@/types/solicitud";

export const SIN_ANTECEDENTE = "Sin antecedente disponible";
export const NO_EXISTIA = "No existía (registro nuevo)";
export const NO_CORRESPONDE = "No corresponde";

export interface CambioDetalle {
  readonly campo: string;
  readonly anterior: string;
  readonly nuevo: string;
}

const nombreEtapa = (id: string) => ETAPAS.find((e) => e.id === id)?.nombre ?? id;
const estadoArchivo = (o: Organizacion) => (o.archivadaEn ? `Archivada el ${formatoFecha(hoyEnReferencia(new Date(o.archivadaEn)))}` : "Activa");

/** Valor anterior cuando el evento no trae estado anterior: registro nuevo o falta de antecedente. */
const sinAnterior = (m: Movimiento) => (m.evento.versionAnterior === 0 ? NO_EXISTIA : SIN_ANTECEDENTE);

function cambiosOrganizacion(m: Movimiento): CambioDetalle[] {
  const antes = m.evento.estadoAnterior as Organizacion | null;
  const despues = m.evento.estadoNuevo as Organizacion;
  const filas: CambioDetalle[] = [];
  for (const c of CAMPOS_FORMULARIO) {
    const nuevo = textoDeValor(c, despues);
    if (!antes) filas.push({ campo: ETIQUETAS[c], anterior: sinAnterior(m), nuevo });
    else if (antes[c] !== despues[c]) filas.push({ campo: ETIQUETAS[c], anterior: textoDeValor(c, antes), nuevo });
  }
  if (!antes || antes.etapa !== despues.etapa) {
    filas.push({ campo: "Etapa", anterior: antes ? nombreEtapa(antes.etapa) : sinAnterior(m), nuevo: nombreEtapa(despues.etapa) });
  }
  if (!antes || antes.archivadaEn !== despues.archivadaEn) {
    filas.push({ campo: "Estado de archivo", anterior: antes ? estadoArchivo(antes) : sinAnterior(m), nuevo: estadoArchivo(despues) });
  }
  return filas;
}

function cambiosPropuesta(m: Movimiento): CambioDetalle[] {
  const antes = m.evento.estadoAnterior as PropuestaComercial | null;
  const despues = m.evento.estadoNuevo as PropuestaComercial;
  const filas: CambioDetalle[] = [];
  for (const r of despues.revisiones) {
    const previa = antes?.revisiones.find((x) => x.id === r.id);
    if (!previa) {
      filas.push({
        campo: `Revisión ${r.numero}`,
        anterior: antes ? "No existía" : sinAnterior(m),
        nuevo: `${formatoImporte(r.importe)} · ${NOMBRE_ESTADO[r.decision.estado]}${r.revisionAnteriorId ? ` · vinculada a ${r.revisionAnteriorId}` : ""}`,
      });
    } else if (previa.decision.estado !== r.decision.estado) {
      filas.push({
        campo: `Decisión de la revisión ${r.numero}`,
        anterior: NOMBRE_ESTADO[previa.decision.estado],
        nuevo: `${NOMBRE_ESTADO[r.decision.estado]} · ${nombreActor(r.decision.registradaPor)} · motivo: ${r.decision.motivo ?? "sin motivo"}`,
      });
    }
  }
  return filas;
}

function cambiosSolicitud(m: Movimiento): CambioDetalle[] {
  const antes = m.evento.estadoAnterior as Solicitud | null;
  const despues = m.evento.estadoNuevo as Solicitud;
  if (!antes) {
    const cambios =
      despues.cambios.tipo === "paso-a-finalizado"
        ? "Paso a Finalizado"
        : Object.entries(despues.cambios.campos)
            .map(([k, v]) => `${ETIQUETAS[k as keyof typeof ETIQUETAS] ?? k}: «${v ?? "Sin localidad"}»`)
            .join(" · ");
    return [
      { campo: "Cambios solicitados", anterior: sinAnterior(m), nuevo: cambios },
      { campo: "Versión de partida", anterior: sinAnterior(m), nuevo: String(despues.partida.versionPartida) },
      { campo: "Estado", anterior: sinAnterior(m), nuevo: NOMBRE_ESTADO_REVISION[despues.decision.estado] },
    ];
  }
  const filas: CambioDetalle[] = [];
  if (antes.decision.estado !== despues.decision.estado) {
    filas.push({ campo: "Estado", anterior: NOMBRE_ESTADO_REVISION[antes.decision.estado], nuevo: NOMBRE_ESTADO_REVISION[despues.decision.estado] });
    filas.push({ campo: "Decisor", anterior: nombreActor(antes.decision.decisor), nuevo: nombreActor(despues.decision.decisor) });
    filas.push({ campo: "Motivo de la decisión", anterior: NO_CORRESPONDE, nuevo: despues.decision.motivo ?? "Sin motivo" });
  }
  return filas;
}

/** Valores anteriores y nuevos que trae el evento (solo los que cambian; todos si es una creación). */
export function cambiosDelEvento(m: Movimiento): CambioDetalle[] {
  switch (m.evento.entidad.tipo) {
    case "organizacion":
      return cambiosOrganizacion(m);
    case "propuesta":
      return cambiosPropuesta(m);
    case "solicitud":
      return cambiosSolicitud(m);
  }
}

/** Efecto sobre cantidades (organizaciones activas por etapa), importes o estados. */
export function efectosDelEvento(m: Movimiento): string[] {
  const { evento } = m;
  if (evento.entidad.tipo === "organizacion") {
    const antes = evento.estadoAnterior as Organizacion | null;
    const despues = evento.estadoNuevo as Organizacion;
    if (!antes) return evento.versionAnterior === 0 ? [`+1 organización activa en ${nombreEtapa(despues.etapa)}`] : [SIN_ANTECEDENTE];
    if (antes.archivadaEn === null && despues.archivadaEn !== null) return [`−1 organización activa en ${nombreEtapa(antes.etapa)} (pasa a archivadas)`];
    if (antes.etapa !== despues.etapa) {
      return [`Organizaciones activas: ${nombreEtapa(antes.etapa)} −1 · ${nombreEtapa(despues.etapa)} +1`];
    }
    if (antes.fechaUltimoContacto !== despues.fechaUltimoContacto) {
      return [`Último contacto: ${formatoFecha(antes.fechaUltimoContacto)} → ${formatoFecha(despues.fechaUltimoContacto)} (los días sin contacto se cuentan desde la nueva fecha)`];
    }
    return [`${NO_CORRESPONDE}: no cambia cantidades, importes ni estados`];
  }
  if (evento.entidad.tipo === "propuesta") {
    return cambiosPropuesta(m).map((c) => `${c.campo}: ${c.anterior} → ${c.nuevo}`);
  }
  const antes = evento.estadoAnterior as Solicitud | null;
  const despues = evento.estadoNuevo as Solicitud;
  if (!antes) return [`Solicitud ${NOMBRE_ESTADO_REVISION.pendiente.toLowerCase()} (no cambia la organización)`];
  return [`Estado de la solicitud: ${NOMBRE_ESTADO_REVISION[antes.decision.estado]} → ${NOMBRE_ESTADO_REVISION[despues.decision.estado]}`];
}

/** Texto del registro afectado (nombre legible e id completo). */
export function registroAfectado(m: Movimiento, estado: Readonly<PersistenciaV2>): { etiqueta: string; id: string } {
  const { entidad } = m.evento;
  const org = m.organizacionId ? estado.organizaciones.find((o) => o.id === m.organizacionId) : undefined;
  const nombreOrg = org ? `${org.nombre}${org.archivadaEn ? " (archivada)" : ""}` : SIN_ANTECEDENTE;
  if (entidad.tipo === "organizacion") return { etiqueta: `Organización · ${nombreOrg}`, id: entidad.id };
  if (entidad.tipo === "propuesta") return { etiqueta: `Propuesta comercial · ${nombreOrg}`, id: entidad.id };
  return { etiqueta: `Solicitud · ${nombreOrg}`, id: entidad.id };
}

/** Motivo original y motivo de la decisión, por separado (R-2). */
export function motivosDelEvento(m: Movimiento): { evento: string; original: string; decision: string } {
  const { evento } = m;
  const sol = evento.entidad.tipo === "solicitud" ? (evento.estadoNuevo as Solicitud) : null;
  return {
    // R-2: en la aplicación de una solicitud, el evento lleva el motivo ORIGINAL de la solicitud.
    evento: evento.motivo ?? NO_CORRESPONDE,
    original: sol ? sol.motivo : evento.solicitudId ? (evento.motivo ?? SIN_ANTECEDENTE) : NO_CORRESPONDE,
    decision: sol && sol.decision.estado !== "pendiente" ? (sol.decision.motivo ?? "Sin motivo") : NO_CORRESPONDE,
  };
}
