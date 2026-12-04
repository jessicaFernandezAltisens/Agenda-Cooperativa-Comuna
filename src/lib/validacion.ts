/**
 * Validación estructural de copias persistidas (v1 y v2).
 * Función pura: no lee ni escribe localStorage. Una sola infracción invalida la copia entera.
 *
 * Comprueba forma exacta de cada objeto, catálogos, fechas, ids únicos, nombres únicos,
 * referencias (existencia y tipo), decisiones, cadenas de revisiones, versiones y revisión global.
 * La comparación completa entre estado y eventos (conciliación) queda para su fase.
 */
import { AREAS_TRABAJO } from "@/config/areas";
import { ZONA_HORARIA_REFERENCIA } from "@/config/app";
import { ETAPAS } from "@/config/etapas";
import { ACTORES_DEMO, type PerfilId } from "@/config/perfiles";
import type { MotivoCopiaInvalida } from "@/types/persistencia";
import { TIPOS_ORGANIZACION } from "@/types/organizacion";
import { CODIGOS_RECHAZO, TIPOS_COMANDO } from "@/types/registro";

type Obj = Record<string, unknown>;
type TipoRegistro = "organizacion" | "propuesta" | "solicitud";

export type ResultadoValidacion =
  | { readonly ok: true }
  | { readonly ok: false; readonly motivo: MotivoCopiaInvalida; readonly detalle: string };

class CopiaInvalida extends Error {
  constructor(
    readonly motivo: MotivoCopiaInvalida,
    detalle: string,
  ) {
    super(detalle);
  }
}

function exigir(condicion: unknown, motivo: MotivoCopiaInvalida, detalle: string): asserts condicion {
  if (!condicion) throw new CopiaInvalida(motivo, detalle);
}

// ── Utilidades ────────────────────────────────────────────────────────────────

const esObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const esTexto = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const esEntero = (v: unknown, min: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min;

const PREFIJO: Record<TipoRegistro, string> = { organizacion: "org", propuesta: "prp", solicitud: "sol" };
const idCon = (v: unknown, prefijo: string): v is string =>
  typeof v === "string" && v.length > prefijo.length + 1 && v.startsWith(`${prefijo}_`);

function exigirObjeto(v: unknown, ctx: string): asserts v is Obj {
  exigir(esObj(v), "estructura-incompleta", `${ctx}: no es un objeto.`);
}

/** Exige exactamente estas claves: ni ausentes ni desconocidas. */
function exigirClaves(o: Obj, esperadas: readonly string[], ctx: string): void {
  const faltan = esperadas.filter((k) => !(k in o));
  const sobran = Object.keys(o).filter((k) => !esperadas.includes(k));
  exigir(
    faltan.length === 0 && sobran.length === 0,
    "estructura-incompleta",
    `${ctx}: ${faltan.length ? `faltan ${faltan.join(", ")}` : `campos desconocidos ${sobran.join(", ")}`}.`,
  );
}

/** Fecha de calendario real en formato AAAA-MM-DD (rechaza 2026-02-30). */
export function esFechaCalendario(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [a, m, d] = v.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Instante ISO 8601 en UTC con fecha y hora reales. */
export function esInstante(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$/.exec(v);
  return !!m && esFechaCalendario(m[1]) && +m[2] < 24 && +m[3] < 60 && +m[4] < 60;
}

/** Nombre comparable: sin tildes, en minúsculas y con espacios normalizados. */
export function normalizarNombre(nombre: string): string {
  return nombre.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

/** «Hoy» (AAAA-MM-DD) en la zona horaria de referencia. */
export function hoyEnReferencia(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_HORARIA_REFERENCIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

// ── Catálogos ─────────────────────────────────────────────────────────────────

const ETAPA_IDS = new Set<string>(ETAPAS.map((e) => e.id));
const TIPO_IDS = new Set<string>(Object.keys(TIPOS_ORGANIZACION));
const AREA_IDS = new Set<string>(AREAS_TRABAJO.map((a) => a.id));
const PERFIL_DE_ACTOR = new Map<string, PerfilId>(ACTORES_DEMO.map((a) => [a.id, a.perfil]));
const COMANDOS = new Set<string>(TIPOS_COMANDO);
const CODIGOS = new Set<string>(CODIGOS_RECHAZO);
const CAMPOS_EDITABLES = ["nombre", "tipo", "localidad", "contactoRol", "areaTrabajo", "fechaUltimoContacto"];

function exigirActor(v: unknown, perfil: PerfilId | null, ctx: string): asserts v is string {
  const real = PERFIL_DE_ACTOR.get(v as string);
  exigir(real !== undefined, "valor-fuera-de-catalogo", `${ctx}: actor desconocido.`);
  if (perfil) exigir(real === perfil, "decision-incoherente", `${ctx}: el actor no tiene perfil ${perfil}.`);
}

// ── Forma de las entidades (sin referencias cruzadas) ─────────────────────────

const CLAVES_ORG = [
  "id", "version", "nombre", "tipo", "localidad", "contactoRol",
  "areaTrabajo", "etapa", "fechaUltimoContacto", "creadaEn", "archivadaEn",
];

function validarCampo(campo: string, v: unknown, hoy: string, ctx: string): void {
  switch (campo) {
    case "nombre":
    case "contactoRol":
      exigir(esTexto(v), "estructura-incompleta", `${ctx}: ${campo} vacío o ausente.`);
      break;
    case "localidad":
      exigir(v === null || typeof v === "string", "estructura-incompleta", `${ctx}: localidad inválida.`);
      break;
    case "tipo":
      exigir(TIPO_IDS.has(v as string), "valor-fuera-de-catalogo", `${ctx}: tipo fuera de catálogo.`);
      break;
    case "areaTrabajo":
      exigir(AREA_IDS.has(v as string), "valor-fuera-de-catalogo", `${ctx}: área fuera de catálogo.`);
      break;
    case "fechaUltimoContacto":
      exigir(esFechaCalendario(v), "fecha-invalida", `${ctx}: fecha de último contacto imposible.`);
      exigir(v <= hoy, "fecha-invalida", `${ctx}: fecha de último contacto futura.`);
      break;
    default:
      exigir(false, "estructura-incompleta", `${ctx}: campo no editable ${campo}.`);
  }
}

function validarFormaOrganizacion(o: unknown, hoy: string, ctx: string): asserts o is Obj {
  exigirObjeto(o, ctx);
  exigirClaves(o, CLAVES_ORG, ctx);
  exigir(idCon(o.id, "org"), "estructura-incompleta", `${ctx}: id inválido.`);
  exigir(esEntero(o.version, 1), "secuencia-incoherente", `${ctx}: versión inválida.`);
  for (const campo of CAMPOS_EDITABLES) validarCampo(campo, o[campo], hoy, ctx);
  exigir(ETAPA_IDS.has(o.etapa as string), "valor-fuera-de-catalogo", `${ctx}: etapa fuera de catálogo.`);
  exigir(esInstante(o.creadaEn), "fecha-invalida", `${ctx}: creadaEn inválido.`);
  exigir(o.archivadaEn === null || esInstante(o.archivadaEn), "fecha-invalida", `${ctx}: archivadaEn inválido.`);
}

const ESTADOS_COMERCIALES = new Set(["pendiente", "aceptada", "rechazada"]);

function validarFormaPropuesta(p: unknown, ctx: string): asserts p is Obj {
  exigirObjeto(p, ctx);
  exigirClaves(p, ["id", "version", "organizacionId", "creadaPor", "creadaEn", "revisiones"], ctx);
  exigir(idCon(p.id, "prp"), "estructura-incompleta", `${ctx}: id inválido.`);
  exigir(esEntero(p.version, 1), "secuencia-incoherente", `${ctx}: versión inválida.`);
  exigir(idCon(p.organizacionId, "org"), "referencia-inexistente", `${ctx}: organizacionId inválido.`);
  exigirActor(p.creadaPor, "operacion", `${ctx}.creadaPor`);
  exigir(esInstante(p.creadaEn), "fecha-invalida", `${ctx}: creadaEn inválido.`);
  exigir(
    Array.isArray(p.revisiones) && p.revisiones.length > 0,
    "estructura-incompleta",
    `${ctx}: propuesta sin revisiones.`,
  );

  let anterior: string | null = null;
  p.revisiones.forEach((r: unknown, i: number) => {
    const c = `${ctx}.revisiones[${i}]`;
    exigirObjeto(r, c);
    exigir("decision" in r && r.decision !== null, "decision-incoherente", `${c}: revisión sin decisión.`);
    exigirClaves(r, ["id", "numero", "revisionAnteriorId", "importe", "creadaPor", "creadaEn", "decision"], c);
    exigir(idCon(r.id, "rpc"), "estructura-incompleta", `${c}: id inválido.`);
    exigir(
      r.numero === i + 1 && r.revisionAnteriorId === anterior,
      "secuencia-incoherente",
      `${c}: revisión no encadenada a la anterior.`,
    );
    if (r.importe !== null) {
      exigirObjeto(r.importe, `${c}.importe`);
      exigirClaves(r.importe, ["moneda", "centesimos"], `${c}.importe`);
      exigir(r.importe.moneda === "UYU", "valor-fuera-de-catalogo", `${c}: moneda distinta de UYU.`);
      exigir(esEntero(r.importe.centesimos, 0), "estructura-incompleta", `${c}: importe no entero o negativo.`);
    }
    exigirActor(r.creadaPor, "operacion", `${c}.creadaPor`);
    exigir(esInstante(r.creadaEn), "fecha-invalida", `${c}: creadaEn inválido.`);

    const d = r.decision;
    exigir(esObj(d), "decision-incoherente", `${c}: decisión mal formada.`);
    exigirClaves(d, ["estado", "registradaPor", "registradaEn", "motivo"], `${c}.decision`);
    exigir(ESTADOS_COMERCIALES.has(d.estado as string), "valor-fuera-de-catalogo", `${c}: estado comercial desconocido.`);
    if (d.estado === "pendiente") {
      exigir(
        d.registradaPor === null && d.registradaEn === null && d.motivo === null,
        "decision-incoherente",
        `${c}: decisión pendiente con datos de registro.`,
      );
    } else {
      exigirActor(d.registradaPor, "revisor", `${c}.decision.registradaPor`);
      exigir(d.registradaPor !== r.creadaPor, "decision-incoherente", `${c}: el creador registra su propia decisión.`);
      exigir(esInstante(d.registradaEn), "fecha-invalida", `${c}: registradaEn inválido.`);
      exigir(d.motivo === null || esTexto(d.motivo), "estructura-incompleta", `${c}: motivo inválido.`);
    }
    if (i < (p.revisiones as unknown[]).length - 1) {
      exigir(d.estado === "rechazada", "secuencia-incoherente", `${c}: solo una revisión rechazada admite otra nueva.`);
    }
    anterior = r.id as string;
  });
}

const ESTADOS_REVISION = new Set(["pendiente", "aprobada", "rechazada"]);

function validarFormaSolicitud(s: unknown, hoy: string, ctx: string): asserts s is Obj {
  exigirObjeto(s, ctx);
  exigirClaves(s, ["id", "version", "partida", "cambios", "motivo", "creadaPor", "creadaEn", "decision"], ctx);
  exigir(idCon(s.id, "sol"), "estructura-incompleta", `${ctx}: id inválido.`);
  exigir(esEntero(s.version, 1), "secuencia-incoherente", `${ctx}: versión inválida.`);

  exigirObjeto(s.partida, `${ctx}.partida`);
  exigirClaves(s.partida, ["entidad", "versionPartida"], `${ctx}.partida`);
  exigirObjeto(s.partida.entidad, `${ctx}.partida.entidad`);
  exigirClaves(s.partida.entidad, ["tipo", "id"], `${ctx}.partida.entidad`);
  exigir(
    s.partida.entidad.tipo === "organizacion" && idCon(s.partida.entidad.id, "org"),
    "referencia-inexistente",
    `${ctx}: la partida debe ser una organización.`,
  );
  exigir(esEntero(s.partida.versionPartida, 1), "secuencia-incoherente", `${ctx}: versión de partida inválida.`);

  exigirObjeto(s.cambios, `${ctx}.cambios`);
  if (s.cambios.tipo === "correccion") {
    exigirClaves(s.cambios, ["tipo", "campos"], `${ctx}.cambios`);
    exigirObjeto(s.cambios.campos, `${ctx}.cambios.campos`);
    const campos = Object.keys(s.cambios.campos);
    exigir(campos.length > 0, "estructura-incompleta", `${ctx}: corrección sin campos.`);
    for (const campo of campos) {
      exigir(CAMPOS_EDITABLES.includes(campo), "estructura-incompleta", `${ctx}: campo no autorizado ${campo}.`);
      validarCampo(campo, s.cambios.campos[campo], hoy, `${ctx}.cambios`);
    }
  } else {
    exigir(s.cambios.tipo === "paso-a-finalizado", "valor-fuera-de-catalogo", `${ctx}: tipo de solicitud desconocido.`);
    exigirClaves(s.cambios, ["tipo"], `${ctx}.cambios`);
  }

  exigir(esTexto(s.motivo), "estructura-incompleta", `${ctx}: motivo vacío.`);
  exigirActor(s.creadaPor, "operacion", `${ctx}.creadaPor`);
  exigir(esInstante(s.creadaEn), "fecha-invalida", `${ctx}: creadaEn inválido.`);

  const d = s.decision;
  exigir(esObj(d), "decision-incoherente", `${ctx}: solicitud sin decisión.`);
  exigirClaves(d, ["estado", "decisor", "decididaEn"], `${ctx}.decision`);
  exigir(ESTADOS_REVISION.has(d.estado as string), "valor-fuera-de-catalogo", `${ctx}: estado de revisión desconocido.`);
  if (d.estado === "pendiente") {
    exigir(d.decisor === null && d.decididaEn === null, "decision-incoherente", `${ctx}: pendiente con decisor.`);
  } else {
    exigirActor(d.decisor, "revisor", `${ctx}.decision.decisor`);
    exigir(d.decisor !== s.creadaPor, "decision-incoherente", `${ctx}: el creador decide su propia solicitud.`);
    exigir(esInstante(d.decididaEn), "fecha-invalida", `${ctx}: decididaEn inválido.`);
  }
}

function validarFormaRegistro(tipo: TipoRegistro, v: unknown, hoy: string, ctx: string): Obj {
  if (tipo === "organizacion") validarFormaOrganizacion(v, hoy, ctx);
  else if (tipo === "propuesta") validarFormaPropuesta(v, ctx);
  else validarFormaSolicitud(v, hoy, ctx);
  return v as Obj;
}

function validarRef(v: unknown, ctx: string): { tipo: TipoRegistro; id: string } {
  exigirObjeto(v, ctx);
  exigirClaves(v, ["tipo", "id"], ctx);
  const tipo = v.tipo as TipoRegistro;
  exigir(tipo in PREFIJO, "valor-fuera-de-catalogo", `${ctx}: tipo de entidad desconocido.`);
  exigir(idCon(v.id, PREFIJO[tipo]), "referencia-inexistente", `${ctx}: id incompatible con el tipo ${tipo}.`);
  return { tipo, id: v.id as string };
}

function validarComando(c: unknown, ctx: string): Obj {
  exigirObjeto(c, ctx);
  exigirClaves(c, ["id", "tipo", "entidad", "actor", "instante", "revisionEsperada", "datos"], ctx);
  exigir(idCon(c.id, "cmd"), "estructura-incompleta", `${ctx}: id inválido.`);
  exigir(COMANDOS.has(c.tipo as string), "valor-fuera-de-catalogo", `${ctx}: tipo de comando desconocido.`);
  validarRef(c.entidad, `${ctx}.entidad`);
  exigirActor(c.actor, null, `${ctx}.actor`);
  exigir(PERFIL_DE_ACTOR.get(c.actor) !== "auditor", "decision-incoherente", `${ctx}: el Auditor no emite comandos.`);
  exigir(esInstante(c.instante), "fecha-invalida", `${ctx}: instante inválido.`);
  exigir(esEntero(c.revisionEsperada, 0), "secuencia-incoherente", `${ctx}: revisión esperada inválida.`);
  return c;
}

// ── Copias completas ──────────────────────────────────────────────────────────

interface Contexto {
  hoy: string;
  ids: Map<string, string>; // id → tipo (organizacion, propuesta, revision, solicitud, comando, evento)
  registros: Map<string, Obj>;
}

function registrarId(cx: Contexto, id: string, tipo: string): void {
  exigir(!cx.ids.has(id), "ids-duplicados", `Id repetido: ${id}.`);
  cx.ids.set(id, tipo);
}

function validarEntidades(d: Obj, cx: Contexto): void {
  for (const k of ["organizaciones", "propuestas", "solicitudes"]) {
    exigir(Array.isArray(d[k]), "estructura-incompleta", `Falta la colección ${k}.`);
  }
  const nombres = new Map<string, string>();
  (d.organizaciones as unknown[]).forEach((o, i) => {
    validarFormaOrganizacion(o, cx.hoy, `organizaciones[${i}]`);
    registrarId(cx, o.id as string, "organizacion");
    cx.registros.set(o.id as string, o);
    const n = normalizarNombre(o.nombre as string);
    exigir(!nombres.has(n), "nombre-duplicado", `Nombre repetido: «${o.nombre as string}» y «${nombres.get(n)}».`);
    nombres.set(n, o.nombre as string);
  });
  (d.propuestas as unknown[]).forEach((p, i) => {
    validarFormaPropuesta(p, `propuestas[${i}]`);
    registrarId(cx, p.id as string, "propuesta");
    cx.registros.set(p.id as string, p);
    for (const r of p.revisiones as Obj[]) registrarId(cx, r.id as string, "revision");
    exigir(cx.ids.get(p.organizacionId as string) === "organizacion", "referencia-inexistente", `propuestas[${i}]: organización inexistente.`);
  });
  (d.solicitudes as unknown[]).forEach((s, i) => {
    validarFormaSolicitud(s, cx.hoy, `solicitudes[${i}]`);
    registrarId(cx, s.id as string, "solicitud");
    cx.registros.set(s.id as string, s);
    const partida = s.partida as Obj;
    const org = cx.registros.get((partida.entidad as Obj).id as string);
    exigir(org && cx.ids.get(org.id as string) === "organizacion", "referencia-inexistente", `solicitudes[${i}]: organización de partida inexistente.`);
    exigir((partida.versionPartida as number) <= (org.version as number), "secuencia-incoherente", `solicitudes[${i}]: versión de partida posterior a la actual.`);
  });
}

const CLAVES_V1 = ["schemaVersion", "organizaciones", "propuestas", "solicitudes"];
const CLAVES_V2 = [...CLAVES_V1, "revision", "eventos", "comandosAplicados", "antecedentesRechazados"];
const CLAVES_EVENTO = [
  "id", "comandoId", "entidad", "actor", "perfil", "instante", "versionAnterior", "versionNueva",
  "revisionGlobal", "estadoAnterior", "estadoNuevo", "efecto", "solicitudId", "motivo",
];

function validarHistorial(d: Obj, cx: Contexto): void {
  exigir(esEntero(d.revision, 0), "secuencia-incoherente", "Revisión global inválida.");
  for (const k of ["eventos", "comandosAplicados", "antecedentesRechazados"]) {
    exigir(Array.isArray(d[k]), "estructura-incompleta", `Falta la colección ${k}.`);
  }
  const aplicados = d.comandosAplicados as unknown[];
  const eventos = d.eventos as unknown[];
  const revision = d.revision as number;

  // Comandos aplicados
  const porComando = new Map<string, { comando: Obj; eventoIds: Set<string>; revision: number }>();
  const eventoDeComando = new Map<string, string>(); // evento → comando
  const primera = revision - aplicados.length + 1;
  exigir(primera >= 1 || aplicados.length === 0, "secuencia-incoherente", "Revisión global menor que los comandos aplicados.");
  aplicados.forEach((a, i) => {
    const ctx = `comandosAplicados[${i}]`;
    exigirObjeto(a, ctx);
    exigirClaves(a, ["comando", "eventoIds", "revision"], ctx);
    const c = validarComando(a.comando, `${ctx}.comando`);
    registrarId(cx, c.id as string, "comando");
    const ref = c.entidad as Obj;
    exigir(cx.ids.get(ref.id as string) === ref.tipo, "referencia-inexistente", `${ctx}: registro objetivo inexistente.`);
    exigir(a.revision === primera + i, "secuencia-incoherente", `${ctx}: revisión no consecutiva.`);
    exigir(Array.isArray(a.eventoIds) && a.eventoIds.length > 0, "estructura-incompleta", `${ctx}: comando aplicado sin eventos.`);
    const ids = new Set<string>();
    for (const e of a.eventoIds as unknown[]) {
      exigir(idCon(e, "evt"), "estructura-incompleta", `${ctx}: id de evento inválido.`);
      exigir(!eventoDeComando.has(e), "ids-duplicados", `${ctx}: evento ${e} asignado a dos comandos.`);
      eventoDeComando.set(e, c.id as string);
      ids.add(e);
    }
    porComando.set(c.id as string, { comando: c, eventoIds: ids, revision: a.revision as number });
  });

  // Antecedentes rechazados: sin eventos y fuera de la revisión global
  (d.antecedentesRechazados as unknown[]).forEach((r, i) => {
    const ctx = `antecedentesRechazados[${i}]`;
    exigirObjeto(r, ctx);
    exigirClaves(r, ["comando", "codigo", "detalle", "sintetico"], ctx);
    const c = validarComando(r.comando, `${ctx}.comando`);
    registrarId(cx, c.id as string, "comando");
    exigir(CODIGOS.has(r.codigo as string), "valor-fuera-de-catalogo", `${ctx}: código de rechazo desconocido.`);
    exigir(esTexto(r.detalle), "estructura-incompleta", `${ctx}: detalle vacío.`);
    exigir(r.sintetico === true, "estructura-incompleta", `${ctx}: debe ser sintético.`);
  });

  // Eventos
  const ultimaVersion = new Map<string, number>();
  const vistos = new Set<string>();
  eventos.forEach((e, i) => {
    const ctx = `eventos[${i}]`;
    exigirObjeto(e, ctx);
    exigirClaves(e, CLAVES_EVENTO, ctx);
    exigir(idCon(e.id, "evt"), "estructura-incompleta", `${ctx}: id inválido.`);
    registrarId(cx, e.id, "evento");
    vistos.add(e.id);

    const origen = porComando.get(e.comandoId as string);
    exigir(origen, "referencia-inexistente", `${ctx}: sin comando aplicado de origen.`);
    exigir(origen.eventoIds.has(e.id), "referencia-inexistente", `${ctx}: no figura entre los eventos de su comando.`);

    const ref = validarRef(e.entidad, `${ctx}.entidad`);
    exigir(cx.ids.get(ref.id) === ref.tipo, "referencia-inexistente", `${ctx}: entidad inexistente o de otro tipo.`);

    exigir(e.actor === origen.comando.actor, "decision-incoherente", `${ctx}: actor distinto del comando.`);
    exigir(e.perfil === PERFIL_DE_ACTOR.get(e.actor as string), "decision-incoherente", `${ctx}: perfil distinto del actor.`);
    exigir(esInstante(e.instante), "fecha-invalida", `${ctx}: instante inválido.`);
    exigir(esEntero(e.versionAnterior, 0), "secuencia-incoherente", `${ctx}: versión anterior inválida.`);
    exigir(e.versionNueva === e.versionAnterior + 1, "secuencia-incoherente", `${ctx}: la versión nueva no sigue a la anterior.`);
    exigir(e.revisionGlobal === origen.revision, "secuencia-incoherente", `${ctx}: revisión global distinta de la del comando.`);

    if (e.versionAnterior === 0) {
      exigir(e.estadoAnterior === null, "secuencia-incoherente", `${ctx}: creación con estado anterior.`);
    } else {
      const ant = validarFormaRegistro(ref.tipo, e.estadoAnterior, cx.hoy, `${ctx}.estadoAnterior`);
      exigir(ant.id === ref.id && ant.version === e.versionAnterior, "secuencia-incoherente", `${ctx}: estado anterior no corresponde.`);
    }
    const nuevo = validarFormaRegistro(ref.tipo, e.estadoNuevo, cx.hoy, `${ctx}.estadoNuevo`);
    exigir(nuevo.id === ref.id && nuevo.version === e.versionNueva, "secuencia-incoherente", `${ctx}: estado nuevo no corresponde.`);

    exigir(esTexto(e.efecto), "estructura-incompleta", `${ctx}: efecto vacío.`);
    if (e.solicitudId === null) {
      exigir(e.motivo === null || esTexto(e.motivo), "estructura-incompleta", `${ctx}: motivo inválido.`);
    } else {
      const sol = cx.registros.get(e.solicitudId as string);
      exigir(sol && cx.ids.get(e.solicitudId as string) === "solicitud", "referencia-inexistente", `${ctx}: solicitud inexistente.`);
      exigir((sol.decision as Obj).estado === "aprobada", "decision-incoherente", `${ctx}: solicitud no aprobada.`);
      exigir(esTexto(e.motivo), "estructura-incompleta", `${ctx}: ajuste sin motivo.`);
    }

    const previa = ultimaVersion.get(ref.id);
    if (previa !== undefined) {
      exigir(e.versionAnterior === previa, "secuencia-incoherente", `${ctx}: salto de versión en ${ref.id}.`);
    }
    ultimaVersion.set(ref.id, e.versionNueva as number);
  });

  for (const [evento, comando] of eventoDeComando) {
    exigir(vistos.has(evento), "referencia-inexistente", `Comando ${comando}: evento ${evento} inexistente.`);
  }
  for (const [id, version] of ultimaVersion) {
    exigir(cx.registros.get(id)?.version === version, "secuencia-incoherente", `${id}: versión distinta de la de su último evento.`);
  }
}

function ejecutar(fn: () => void): ResultadoValidacion {
  try {
    fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof CopiaInvalida) return { ok: false, motivo: e.motivo, detalle: e.message };
    return { ok: false, motivo: "estructura-incompleta", detalle: "Copia con forma inesperada." };
  }
}

const nuevoContexto = (hoy: string): Contexto => ({ hoy, ids: new Map(), registros: new Map() });

/** Valida una copia v1 completa. */
export function validarV1(datos: unknown, hoy: string = hoyEnReferencia()): ResultadoValidacion {
  return ejecutar(() => {
    exigirObjeto(datos, "Copia");
    exigir(datos.schemaVersion === 1, "estructura-incompleta", "schemaVersion distinto de 1.");
    exigirClaves(datos, CLAVES_V1, "Copia v1");
    validarEntidades(datos, nuevoContexto(hoy));
  });
}

/** Valida una copia v2 completa. */
export function validarV2(datos: unknown, hoy: string = hoyEnReferencia()): ResultadoValidacion {
  return ejecutar(() => {
    exigirObjeto(datos, "Copia");
    exigir(datos.schemaVersion === 2, "estructura-incompleta", "schemaVersion distinto de 2.");
    exigirClaves(datos, CLAVES_V2, "Copia v2");
    const cx = nuevoContexto(hoy);
    validarEntidades(datos, cx);
    validarHistorial(datos, cx);
  });
}
