/**
 * Fase 3.8 · HISTORIAL DE MOVIMIENTOS (resuelve R-15). Consulta pura sobre el estado confirmado.
 *
 * - Fuente única: los EVENTOS confirmados (`estado.eventos`) y sus referencias reales: el comando de origen
 *   (`comandosAplicados`), el registro afectado y, si existe, la solicitud que lo originó. No se guarda nada,
 *   no se reconstruyen eventos que no existen y no hay un historial paralelo.
 * - Los comandos RECHAZADOS (`antecedentesRechazados`) se consultan aparte: no son movimientos de negocio.
 * - Período por día calendario de America/Montevideo, con ambos extremos inclusivos.
 * - Orden: del más reciente al más antiguo; a igual instante, por revisión global y después por posición en el
 *   registro de eventos (solo se agregan al final), así que el orden es siempre el mismo.
 * Centralizada para reutilizarla en la conciliación de la Fase 5.
 */
import { esFechaCalendario, hoyEnReferencia } from "@/lib/validacion";
import type { Fecha } from "@/types/comun";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";
import type { AntecedenteRechazado, Comando, Evento, TipoComando } from "@/types/registro";
import type { Solicitud } from "@/types/solicitud";

export type TipoRegistroHistorial = "organizacion" | "propuesta" | "solicitud";

export interface FiltrosHistorial {
  /** Organización (activa o archivada): sus eventos y los de sus propuestas y solicitudes. */
  readonly organizacionId: OrganizacionId | "todas";
  /** Tipo de registro afectado. */
  readonly registro: TipoRegistroHistorial | "todos";
  /** AAAA-MM-DD (Montevideo) o "" sin límite. Inclusivas. */
  readonly desde: Fecha | "";
  readonly hasta: Fecha | "";
}

export const FILTROS_HISTORIAL_INICIALES: FiltrosHistorial = Object.freeze({ organizacionId: "todas", registro: "todos", desde: "", hasta: "" });

/** Clave estable de cada acción visible. Se deriva del tipo REAL del comando de origen (y, en una decisión de
 * solicitud aprobada, de si el evento es sobre la solicitud o es la aplicación sobre la organización). */
export type ClaveAccion =
  | "creacion-organizacion"
  | "edicion-datos"
  | "cambio-etapa"
  | "registro-contacto"
  | "archivo"
  | "creacion-propuesta"
  | "creacion-revision"
  | "decision-comercial"
  | "creacion-solicitud"
  | "decision-solicitud"
  | "aplicacion-correccion"
  | "aplicacion-ajuste"
  | "aplicacion-cierre"
  | "sin-comando";

export const NOMBRE_ACCION: Readonly<Record<ClaveAccion, string>> = {
  "creacion-organizacion": "Creación de organización",
  "edicion-datos": "Edición de datos",
  "cambio-etapa": "Cambio de etapa",
  "registro-contacto": "Registro de contacto",
  archivo: "Archivo",
  "creacion-propuesta": "Creación de propuesta comercial",
  "creacion-revision": "Nueva revisión comercial",
  "decision-comercial": "Decisión comercial",
  "creacion-solicitud": "Creación de solicitud",
  "decision-solicitud": "Decisión de solicitud",
  "aplicacion-correccion": "Aplicación de corrección",
  "aplicacion-ajuste": "Aplicación de ajuste",
  "aplicacion-cierre": "Aplicación de cierre",
  "sin-comando": "Acción sin comando registrado",
};

export interface Movimiento {
  readonly evento: Evento;
  /** Comando de origen, si figura en `comandosAplicados` (siempre en copias v2 generadas por el motor). */
  readonly comando: Comando | null;
  /** Tipo original del comando (identificador sin traducir). */
  readonly tipoComando: TipoComando | null;
  readonly accion: ClaveAccion;
  /** Organización a la que pertenece el movimiento (directa, por propuesta o por solicitud). */
  readonly organizacionId: OrganizacionId | null;
  /** Día calendario en Montevideo. */
  readonly dia: Fecha;
  /** Otros eventos del mismo comando (operaciones con varios eventos). */
  readonly hermanos: readonly Evento["id"][];
  /** Posición en el registro de eventos (desempate determinista). */
  readonly posicion: number;
}

export type ResultadoHistorial =
  | { readonly ok: true; readonly movimientos: readonly Movimiento[]; readonly rechazados: readonly AntecedenteRechazado[] }
  | { readonly ok: false; readonly error: string };

/** Día (AAAA-MM-DD) de un instante en America/Montevideo. */
export const diaEnMontevideo = (instante: string): Fecha => hoyEnReferencia(new Date(instante));

function organizacionDe(estado: Readonly<PersistenciaV2>, tipo: string, id: string, ev?: Evento): OrganizacionId | null {
  if (tipo === "organizacion") return id as OrganizacionId;
  if (tipo === "propuesta") {
    const p = estado.propuestas.find((x) => x.id === id) ?? (ev?.estadoNuevo as PropuestaComercial | undefined);
    return p?.organizacionId ?? null;
  }
  if (tipo === "solicitud") {
    const s = estado.solicitudes.find((x) => x.id === id) ?? (ev?.estadoNuevo as Solicitud | undefined);
    return s?.partida.entidad.id ?? null;
  }
  return null;
}

function accionDe(ev: Evento, tipo: TipoComando | null): ClaveAccion {
  switch (tipo) {
    case "crear-organizacion":
      return "creacion-organizacion";
    case "editar-organizacion":
      return "edicion-datos";
    case "cambiar-etapa":
      return "cambio-etapa";
    case "registrar-contacto":
      return "registro-contacto";
    case "archivar-organizacion":
      return "archivo";
    case "crear-propuesta":
      return "creacion-propuesta";
    case "crear-revision-propuesta":
      return "creacion-revision";
    case "registrar-decision-comercial":
      return "decision-comercial";
    case "crear-solicitud":
      return "creacion-solicitud";
    case "decidir-solicitud": {
      if (ev.entidad.tipo === "solicitud") return "decision-solicitud";
      // Aplicación sobre la organización: cierre si cambió a Finalizado por la solicitud; ajuste si ya estaba en Finalizado.
      const antes = ev.estadoAnterior as Organizacion | null;
      const despues = ev.estadoNuevo as Organizacion;
      if (antes && antes.etapa !== "finalizado" && despues.etapa === "finalizado") return "aplicacion-cierre";
      return antes?.etapa === "finalizado" ? "aplicacion-ajuste" : "aplicacion-correccion";
    }
    default:
      return "sin-comando";
  }
}

/** Todos los movimientos confirmados, del más reciente al más antiguo (orden determinista). */
export function movimientosConfirmados(estado: Readonly<PersistenciaV2>): readonly Movimiento[] {
  const comandoDeEvento = new Map<string, Comando>();
  for (const a of estado.comandosAplicados) for (const id of a.eventoIds) comandoDeEvento.set(id, a.comando);
  const porComando = new Map<string, Evento["id"][]>();
  for (const ev of estado.eventos) porComando.set(ev.comandoId, [...(porComando.get(ev.comandoId) ?? []), ev.id]);
  const lista = estado.eventos.map((evento, posicion): Movimiento => {
    const comando = comandoDeEvento.get(evento.id) ?? null;
    const tipoComando = comando?.tipo ?? null;
    return {
      evento,
      comando,
      tipoComando,
      accion: accionDe(evento, tipoComando),
      organizacionId: organizacionDe(estado, evento.entidad.tipo, evento.entidad.id, evento),
      dia: diaEnMontevideo(evento.instante),
      hermanos: (porComando.get(evento.comandoId) ?? []).filter((id) => id !== evento.id),
      posicion,
    };
  });
  return lista.sort(
    (a, b) =>
      (a.evento.instante < b.evento.instante ? 1 : a.evento.instante > b.evento.instante ? -1 : 0) ||
      b.evento.revisionGlobal - a.evento.revisionGlobal ||
      b.posicion - a.posicion,
  );
}

/** Valida el período: fechas reales y desde ≤ hasta. */
export function validarPeriodo(f: FiltrosHistorial): string | null {
  if (f.desde !== "" && !esFechaCalendario(f.desde)) return "La fecha «Desde» no es válida.";
  if (f.hasta !== "" && !esFechaCalendario(f.hasta)) return "La fecha «Hasta» no es válida.";
  if (f.desde !== "" && f.hasta !== "" && f.desde > f.hasta) return "La fecha «Desde» no puede ser posterior a «Hasta».";
  return null;
}

const enPeriodo = (dia: Fecha, f: FiltrosHistorial) => (f.desde === "" || dia >= f.desde) && (f.hasta === "" || dia <= f.hasta);

/**
 * CONSULTA CENTRAL del historial: movimientos confirmados y, por separado, los comandos rechazados
 * (registro técnico), con los mismos filtros (organización, tipo de registro y período, en AND).
 */
export function consultarHistorial(estado: Readonly<PersistenciaV2>, filtros: FiltrosHistorial): ResultadoHistorial {
  const error = validarPeriodo(filtros);
  if (error) return { ok: false, error };
  const movimientos = movimientosConfirmados(estado).filter(
    (m) =>
      (filtros.organizacionId === "todas" || m.organizacionId === filtros.organizacionId) &&
      (filtros.registro === "todos" || m.evento.entidad.tipo === filtros.registro) &&
      enPeriodo(m.dia, filtros),
  );
  const rechazados = estado.antecedentesRechazados
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => {
      const org = organizacionDe(estado, r.comando.entidad.tipo, r.comando.entidad.id);
      const instante = r.registradoEn ?? r.comando.instante;
      return (
        (filtros.organizacionId === "todas" || org === filtros.organizacionId) &&
        (filtros.registro === "todos" || r.comando.entidad.tipo === filtros.registro) &&
        enPeriodo(diaEnMontevideo(instante), filtros)
      );
    })
    .sort((a, b) => {
      const ia = a.r.registradoEn ?? a.r.comando.instante;
      const ib = b.r.registradoEn ?? b.r.comando.instante;
      return (ia < ib ? 1 : ia > ib ? -1 : 0) || b.i - a.i;
    })
    .map(({ r }) => r);
  return { ok: true, movimientos, rechazados };
}

/** ¿La organización tiene evento de creación? Si no, forma parte de los datos iniciales sin fecha de corte (R-14). */
export function tieneEventoDeCreacion(estado: Readonly<PersistenciaV2>, id: OrganizacionId): boolean {
  return estado.eventos.some((e) => e.entidad.tipo === "organizacion" && e.entidad.id === id && e.versionAnterior === 0);
}
