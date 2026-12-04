/**
 * Persistencia local: UNA sola clave propia de localStorage.
 * Lo derivado (marca «Sin contacto», días, contadores) no se guarda nunca.
 *
 * - Ninguna copia se da por válida solo por su schemaVersion: se valida su estructura completa.
 * - Una copia inválida, desconocida o pendiente de migración NO se sustituye por un estado vacío
 *   ni se sobrescribe.
 * - Migración v1 → v2 y restauración: reservadas para su fase.
 */
import type {
  LecturaPersistencia,
  MotivoCopiaInvalida,
  PersistenciaV1,
  PersistenciaV2,
  ResultadoEscritura,
} from "@/types/persistencia";

const CLAVE = "agenda-comuna:estado";

type Obj = Record<string, unknown>;
type Fallo = { motivo: MotivoCopiaInvalida; detalle: string };

const esObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const esEntero = (v: unknown, min: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min;
const tieneId = (v: unknown, prefijo: string): v is Obj =>
  esObj(v) && typeof v.id === "string" && v.id.startsWith(`${prefijo}_`);
const fallo = (motivo: MotivoCopiaInvalida, detalle: string): Fallo => ({ motivo, detalle });

export function estadoVacio(): PersistenciaV2 {
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones: [],
    propuestas: [],
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}

/** Valida entidades comunes a v1 y v2. Devuelve los ids por tipo o un fallo. */
function validarEntidades(d: Obj): Fallo | { ids: Map<string, string> } {
  const { organizaciones, propuestas, solicitudes } = d;
  if (!Array.isArray(organizaciones) || !Array.isArray(propuestas) || !Array.isArray(solicitudes)) {
    return fallo("estructura-incompleta", "Faltan colecciones de entidades.");
  }
  const ids = new Map<string, string>(); // id → tipo
  const registrar = (id: string, tipo: string): Fallo | null => {
    if (ids.has(id)) return fallo("ids-duplicados", `Id repetido: ${id}`);
    ids.set(id, tipo);
    return null;
  };

  for (const o of organizaciones) {
    if (!tieneId(o, "org") || !esEntero(o.version, 1) || typeof o.nombre !== "string") {
      return fallo("estructura-incompleta", "Organización mal formada.");
    }
    const f = registrar(o.id as string, "organizacion");
    if (f) return f;
  }
  for (const p of propuestas) {
    if (!tieneId(p, "prp") || !esEntero(p.version, 1) || !Array.isArray(p.revisiones)) {
      return fallo("estructura-incompleta", "Propuesta mal formada.");
    }
    const f = registrar(p.id as string, "propuesta");
    if (f) return f;
    let anterior: string | null = null;
    for (const [i, r] of p.revisiones.entries()) {
      if (!tieneId(r, "rpc")) return fallo("estructura-incompleta", "Revisión mal formada.");
      if (r.numero !== i + 1 || r.revisionAnteriorId !== anterior) {
        return fallo("secuencia-incoherente", `Revisiones no encadenadas en ${p.id as string}.`);
      }
      const fr = registrar(r.id as string, "revision");
      if (fr) return fr;
      anterior = r.id as string;
    }
  }
  for (const s of solicitudes) {
    if (!tieneId(s, "sol") || !esEntero(s.version, 1) || !esObj(s.partida)) {
      return fallo("estructura-incompleta", "Solicitud mal formada.");
    }
    const f = registrar(s.id as string, "solicitud");
    if (f) return f;
  }

  // Referencias
  for (const p of propuestas as Obj[]) {
    if (ids.get(p.organizacionId as string) !== "organizacion") {
      return fallo("referencia-inexistente", `Propuesta ${p.id as string} sin organización.`);
    }
  }
  for (const s of solicitudes as Obj[]) {
    const ent = (s.partida as Obj).entidad;
    if (!esObj(ent) || ids.get(ent.id as string) !== "organizacion") {
      return fallo("referencia-inexistente", `Solicitud ${s.id as string} sin registro de partida.`);
    }
  }
  return { ids };
}

function validarV2(d: Obj): Fallo | null {
  const base = validarEntidades(d);
  if ("motivo" in base) return base;
  const { revision, eventos, comandosAplicados, antecedentesRechazados } = d;
  if (
    !esEntero(revision, 0) ||
    !Array.isArray(eventos) ||
    !Array.isArray(comandosAplicados) ||
    !Array.isArray(antecedentesRechazados)
  ) {
    return fallo("estructura-incompleta", "Faltan revisión, eventos o comandos.");
  }

  const comandos = new Set<string>();
  const aplicados = new Set<string>();
  const idsEventosDeComandos = new Set<string>();
  let previa: number | null = null;
  for (const a of comandosAplicados) {
    const c = esObj(a) ? a.comando : null;
    if (!tieneId(c, "cmd") || !esEntero((a as Obj).revision, 1) || !Array.isArray((a as Obj).eventoIds)) {
      return fallo("estructura-incompleta", "Comando aplicado mal formado.");
    }
    if (comandos.has(c.id as string)) return fallo("ids-duplicados", `Comando repetido: ${c.id as string}`);
    comandos.add(c.id as string);
    aplicados.add(c.id as string);
    const rev = (a as Obj).revision as number;
    if (previa !== null && rev !== previa + 1) {
      return fallo("secuencia-incoherente", "Revisiones de comandos no consecutivas.");
    }
    previa = rev;
    for (const e of (a as Obj).eventoIds as unknown[]) idsEventosDeComandos.add(String(e));
  }
  if (previa !== null && previa !== revision) {
    return fallo("secuencia-incoherente", "La revisión global no coincide con el último comando.");
  }
  if ((revision as number) - comandosAplicados.length < 0) {
    return fallo("secuencia-incoherente", "Revisión global menor que los comandos aplicados.");
  }
  for (const r of antecedentesRechazados) {
    const c = esObj(r) ? r.comando : null;
    if (!tieneId(c, "cmd") || (r as Obj).sintetico !== true) {
      return fallo("estructura-incompleta", "Antecedente rechazado mal formado.");
    }
    if (comandos.has(c.id as string)) return fallo("ids-duplicados", `Comando repetido: ${c.id as string}`);
    comandos.add(c.id as string);
  }

  const idsEventos = new Set<string>();
  for (const e of eventos) {
    if (!tieneId(e, "evt") || !esObj(e.entidad)) return fallo("estructura-incompleta", "Evento mal formado.");
    if (idsEventos.has(e.id as string) || base.ids.has(e.id as string)) {
      return fallo("ids-duplicados", `Evento repetido: ${e.id as string}`);
    }
    idsEventos.add(e.id as string);
    if (!aplicados.has(e.comandoId as string)) {
      return fallo("referencia-inexistente", `Evento ${e.id as string} sin comando aplicado.`);
    }
    if (!base.ids.has((e.entidad as Obj).id as string)) {
      return fallo("referencia-inexistente", `Evento ${e.id as string} sin registro.`);
    }
  }
  for (const id of idsEventosDeComandos) {
    if (!idsEventos.has(id)) return fallo("referencia-inexistente", `Comando con evento inexistente: ${id}`);
  }
  return null;
}

/** Clasifica la copia guardada sin modificarla nunca. */
export function leerEstado(): LecturaPersistencia {
  let crudo: string | null;
  try {
    crudo = window.localStorage.getItem(CLAVE);
  } catch {
    return { estado: "invalida", motivo: "json-invalido", detalle: "No se pudo acceder al almacenamiento." };
  }
  if (crudo === null) return { estado: "inexistente" };

  let datos: unknown;
  try {
    datos = JSON.parse(crudo);
  } catch {
    return { estado: "invalida", motivo: "json-invalido", detalle: "Copia ilegible o truncada." };
  }
  if (!esObj(datos)) {
    return { estado: "invalida", motivo: "estructura-incompleta", detalle: "La copia no es un objeto." };
  }

  if (datos.schemaVersion === 2) {
    const f = validarV2(datos);
    return f ? { estado: "invalida", ...f } : { estado: "valida", datos: datos as unknown as PersistenciaV2 };
  }
  if (datos.schemaVersion === 1) {
    if ("eventos" in datos || "comandosAplicados" in datos || "revision" in datos) {
      return { estado: "invalida", motivo: "estructura-incompleta", detalle: "v1 no admite eventos ni comandos." };
    }
    const f = validarEntidades(datos);
    return "motivo" in f
      ? { estado: "invalida", ...f }
      : { estado: "pendiente-migracion", datos: datos as unknown as PersistenciaV1 };
  }
  return { estado: "formato-desconocido", schemaVersion: datos.schemaVersion };
}

/** Escribe solo si la clave no existe o contiene una copia v2 válida, y si el nuevo estado es válido. */
export function guardarEstado(estado: PersistenciaV2): ResultadoEscritura {
  const actual = leerEstado();
  if (actual.estado !== "inexistente" && actual.estado !== "valida") {
    return { ok: false, motivo: "copia-protegida", detalle: `Copia ${actual.estado}: no se sobrescribe.` };
  }
  const f = validarV2(estado as unknown as Obj);
  if (f) return { ok: false, motivo: "estado-invalido", detalle: f.detalle };
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(estado));
    return { ok: true };
  } catch {
    return { ok: false, motivo: "error-almacenamiento", detalle: "El navegador no permitió guardar." };
  }
}
