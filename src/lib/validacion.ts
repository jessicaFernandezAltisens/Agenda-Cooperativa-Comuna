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
import { COMANDOS_DE_CREACION, PERFIL_POR_COMANDO } from "@/config/permisos";
import { CODIGOS_RECHAZO, TIPOS_COMANDO, type TipoComando } from "@/types/registro";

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
/** Entero seguro (sin pérdida de precisión en JavaScript) y mayor o igual que `min`. */
const esEntero = (v: unknown, min: number): v is number => Number.isSafeInteger(v) && (v as number) >= min;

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

function validarImporte(v: unknown, ctx: string): void {
  if (v === null) return;
  exigirObjeto(v, `${ctx}.importe`);
  exigirClaves(v, ["moneda", "centesimos"], `${ctx}.importe`);
  exigir(v.moneda === "UYU", "valor-fuera-de-catalogo", `${ctx}: moneda distinta de UYU.`);
  exigir(esEntero(v.centesimos, 0), "estructura-incompleta", `${ctx}: importe no entero seguro o negativo.`);
}

/** Cambios de organización: al menos un campo, todos editables y válidos. */
function validarCampos(v: unknown, hoy: string, ctx: string): asserts v is Obj {
  exigirObjeto(v, ctx);
  const campos = Object.keys(v);
  exigir(campos.length > 0, "estructura-incompleta", `${ctx}: sin campos.`);
  for (const campo of campos) {
    exigir(CAMPOS_EDITABLES.includes(campo), "estructura-incompleta", `${ctx}: campo no autorizado ${campo}.`);
    validarCampo(campo, v[campo], hoy, ctx);
  }
}

function validarPartida(v: unknown, ctx: string): asserts v is Obj {
  exigirObjeto(v, ctx);
  exigirClaves(v, ["entidad", "versionPartida"], ctx);
  exigirObjeto(v.entidad, `${ctx}.entidad`);
  exigirClaves(v.entidad, ["tipo", "id"], `${ctx}.entidad`);
  exigir(
    v.entidad.tipo === "organizacion" && idCon(v.entidad.id, "org"),
    "referencia-inexistente",
    `${ctx}: la partida debe ser una organización.`,
  );
  exigir(esEntero(v.versionPartida, 1), "secuencia-incoherente", `${ctx}: versión de partida inválida.`);
}

function validarCambios(v: unknown, hoy: string, ctx: string): asserts v is Obj {
  exigirObjeto(v, ctx);
  if (v.tipo === "correccion") {
    exigirClaves(v, ["tipo", "campos"], ctx);
    validarCampos(v.campos, hoy, `${ctx}.campos`);
  } else {
    exigir(v.tipo === "paso-a-finalizado", "valor-fuera-de-catalogo", `${ctx}: tipo de solicitud desconocido.`);
    exigirClaves(v, ["tipo"], ctx);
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
    validarImporte(r.importe, c);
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

  validarPartida(s.partida, `${ctx}.partida`);
  validarCambios(s.cambios, hoy, `${ctx}.cambios`);

  exigir(esTexto(s.motivo), "estructura-incompleta", `${ctx}: motivo vacío.`);
  exigirActor(s.creadaPor, "operacion", `${ctx}.creadaPor`);
  exigir(esInstante(s.creadaEn), "fecha-invalida", `${ctx}: creadaEn inválido.`);

  const d = s.decision;
  exigir(esObj(d), "decision-incoherente", `${ctx}: solicitud sin decisión.`);
  exigirClaves(d, ["estado", "decisor", "decididaEn", "motivo"], `${ctx}.decision`);
  exigir(ESTADOS_REVISION.has(d.estado as string), "valor-fuera-de-catalogo", `${ctx}: estado de revisión desconocido.`);
  if (d.estado === "pendiente") {
    exigir(
      d.decisor === null && d.decididaEn === null && d.motivo === null,
      "decision-incoherente",
      `${ctx}: pendiente con datos de decisión.`,
    );
  } else {
    exigirActor(d.decisor, "revisor", `${ctx}.decision.decisor`);
    exigir(d.decisor !== s.creadaPor, "decision-incoherente", `${ctx}: el creador decide su propia solicitud.`);
    exigir(esInstante(d.decididaEn), "fecha-invalida", `${ctx}: decididaEn inválido.`);
    // Motivo de la decisión: opcional; si se indica, texto no vacío.
    exigir(d.motivo === null || esTexto(d.motivo), "estructura-incompleta", `${ctx}: motivo de la decisión inválido.`);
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

/**
 * Forma básica de un comando: común a aplicados y antecedentes rechazados.
 * No comprueba permisos, datos ni existencia del registro: eso solo se exige a los aplicados.
 */
function validarFormaComando(c: unknown, ctx: string): Obj {
  exigirObjeto(c, ctx);
  exigirClaves(c, ["id", "tipo", "entidad", "actor", "instante", "revisionEsperada", "datos"], ctx);
  exigir(idCon(c.id, "cmd"), "estructura-incompleta", `${ctx}: id inválido.`);
  exigir(COMANDOS.has(c.tipo as string), "valor-fuera-de-catalogo", `${ctx}: tipo de comando desconocido.`);
  validarRef(c.entidad, `${ctx}.entidad`);
  exigirActor(c.actor, null, `${ctx}.actor`);
  exigir(esInstante(c.instante), "fecha-invalida", `${ctx}: instante inválido.`);
  exigir(esEntero(c.revisionEsperada, 0), "secuencia-incoherente", `${ctx}: revisión esperada inválida.`);
  return c;
}

/** Comando aplicado: forma, permiso del perfil, tipo de registro objetivo y datos admitidos. */
function validarComandoAplicado(c: unknown, hoy: string, ctx: string): Obj {
  const cmd = validarFormaComando(c, ctx);
  const tipo = cmd.tipo as TipoComando;
  const perfil = PERFIL_DE_ACTOR.get(cmd.actor as string);
  exigir(
    perfil === PERFIL_POR_COMANDO[tipo],
    "permiso-incoherente",
    `${ctx}: el perfil ${perfil} no puede aplicar ${tipo}.`,
  );
  const objetivo = (cmd.entidad as Obj).tipo;
  exigir(objetivo === OBJETIVO_POR_COMANDO[tipo], "historial-incoherente", `${ctx}: ${tipo} no actúa sobre ${String(objetivo)}.`);
  exigir(
    COMANDOS_DE_CREACION.has(tipo) ? cmd.revisionEsperada === 0 : (cmd.revisionEsperada as number) >= 1,
    "historial-incoherente",
    `${ctx}: revisión esperada incompatible con ${tipo}.`,
  );
  validarDatosComando(tipo, cmd.datos, hoy, `${ctx}.datos`);
  return cmd;
}

const OBJETIVO_POR_COMANDO: Readonly<Record<TipoComando, TipoRegistro>> = {
  "crear-organizacion": "organizacion",
  "editar-organizacion": "organizacion",
  "cambiar-etapa": "organizacion",
  "registrar-contacto": "organizacion",
  "archivar-organizacion": "organizacion",
  "crear-propuesta": "propuesta",
  "crear-revision-propuesta": "propuesta",
  "registrar-decision-comercial": "propuesta",
  "crear-solicitud": "solicitud",
  "decidir-solicitud": "solicitud",
};

/** Datos admitidos por tipo de comando (`DatosPorComando`): claves exactas, sin nulos donde se requieren. */
function validarDatosComando(tipo: TipoComando, v: unknown, hoy: string, ctx: string): void {
  const fallo = (detalle: string) => exigir(false, "datos-comando-invalidos", `${ctx}: ${detalle}`);
  if (!esObj(v)) return fallo("datos nulos o con forma incorrecta.");
  const claves = (esperadas: string[]) => {
    const ok = esperadas.every((k) => k in v) && Object.keys(v).every((k) => esperadas.includes(k));
    if (!ok) fallo(`se esperan exactamente: ${esperadas.join(", ") || "ninguno"}.`);
  };
  // Los errores de forma interna se reclasifican como datos de comando inválidos.
  const interno = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      if (e instanceof CopiaInvalida) fallo(e.message);
      throw e;
    }
  };
  switch (tipo) {
    case "crear-organizacion":
      claves(CAMPOS_EDITABLES);
      interno(() => {
        for (const campo of CAMPOS_EDITABLES) validarCampo(campo, v[campo], hoy, ctx);
      });
      break;
    case "editar-organizacion":
      claves(["campos"]);
      interno(() => validarCampos(v.campos, hoy, `${ctx}.campos`));
      break;
    case "cambiar-etapa":
      claves(["etapa"]);
      if (!ETAPA_IDS.has(v.etapa as string)) fallo("etapa fuera de catálogo.");
      if (v.etapa === "finalizado") fallo("Finalizado requiere solicitud autorizada.");
      break;
    case "registrar-contacto":
      claves(["fecha"]);
      if (!esFechaCalendario(v.fecha) || v.fecha > hoy) fallo("fecha imposible o futura.");
      break;
    case "archivar-organizacion":
      claves([]);
      break;
    case "crear-propuesta":
      claves(["organizacionId", "importe"]);
      if (!idCon(v.organizacionId, "org")) fallo("organizacionId inválido.");
      interno(() => validarImporte(v.importe, ctx));
      break;
    case "crear-revision-propuesta":
      claves(["importe"]);
      interno(() => validarImporte(v.importe, ctx));
      break;
    case "registrar-decision-comercial":
      claves(["revisionId", "estado", "motivo"]);
      if (!idCon(v.revisionId, "rpc")) fallo("revisionId inválido.");
      if (v.estado !== "aceptada" && v.estado !== "rechazada") fallo("estado comercial inválido.");
      if (v.motivo !== null && !esTexto(v.motivo)) fallo("motivo inválido.");
      break;
    case "crear-solicitud":
      claves(["partida", "cambios", "motivo"]);
      interno(() => {
        validarPartida(v.partida, `${ctx}.partida`);
        validarCambios(v.cambios, hoy, `${ctx}.cambios`);
      });
      if (!esTexto(v.motivo)) fallo("motivo vacío.");
      break;
    case "decidir-solicitud":
      claves(["decision", "motivo"]);
      if (v.decision !== "aprobada" && v.decision !== "rechazada") fallo("decisión inválida.");
      if (v.motivo !== null && !esTexto(v.motivo)) fallo("motivo de la decisión inválido.");
      break;
  }
}

/** Igualdad estructural independiente del orden de las claves. Exportada para el motor (idempotencia). */
export function iguales(a: unknown, b: unknown): boolean {
  const canon = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(canon)
      : esObj(x)
        ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]))
        : x;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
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
    const c = validarComandoAplicado(a.comando, cx.hoy, `${ctx}.comando`);
    registrarId(cx, c.id as string, "comando");
    const ref = c.entidad as Obj;
    exigir(cx.ids.get(ref.id as string) === ref.tipo, "referencia-inexistente", `${ctx}: registro objetivo inexistente.`);
    if (c.tipo === "crear-propuesta") {
      const orgId = (c.datos as Obj).organizacionId as string;
      exigir(cx.ids.get(orgId) === "organizacion", "referencia-inexistente", `${ctx}: organización de la propuesta inexistente.`);
    }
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

  // Antecedentes rechazados: registro técnico, sin eventos y fuera de la revisión global.
  // Pueden documentar una operación inválida: solo se exige la forma básica del comando.
  // `sintetico: true` = semilla; `sintetico: false` = rechazo registrado durante el uso (exige `registradoEn`).
  (d.antecedentesRechazados as unknown[]).forEach((r, i) => {
    const ctx = `antecedentesRechazados[${i}]`;
    exigirObjeto(r, ctx);
    const claves = ["comando", "codigo", "detalle", "sintetico"];
    if (r.sintetico === false) claves.push("registradoEn");
    if ("conflicto" in r) claves.push("conflicto");
    exigirClaves(r, claves, ctx);
    const c = validarFormaComando(r.comando, `${ctx}.comando`);
    registrarId(cx, c.id as string, "comando");
    exigir(CODIGOS.has(r.codigo as string), "valor-fuera-de-catalogo", `${ctx}: código de rechazo desconocido.`);
    exigir(r.codigo !== "id-reutilizado", "estructura-incompleta", `${ctx}: un id reutilizado no se registra.`);
    exigir(esTexto(r.detalle), "estructura-incompleta", `${ctx}: detalle vacío.`);
    exigir(r.sintetico === true || r.sintetico === false, "estructura-incompleta", `${ctx}: marca sintética inválida.`);
    if (r.sintetico === false) exigir(esInstante(r.registradoEn), "fecha-invalida", `${ctx}: registradoEn inválido.`);
    if ("conflicto" in r) {
      const k = r.conflicto;
      exigir(
        r.codigo === "conflicto-version" && esObj(k) && Object.keys(k).length === 2 &&
          esEntero(k.versionEsperada, 0) && esEntero(k.versionActual, 0),
        "estructura-incompleta",
        `${ctx}: conflicto mal formado o con otro código.`,
      );
    }
  });

  // Eventos
  const ultimaVersion = new Map<string, number>();
  const ultimoEstado = new Map<string, unknown>();
  const eventosPorId = new Map<string, Obj>();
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
      // R-2: el evento conserva el motivo de los cambios solicitados (inmutable en la solicitud),
      // nunca el motivo de la decisión del Revisor ni otro texto.
      exigir(
        e.motivo === sol.motivo,
        "historial-incoherente",
        `${ctx}: el motivo del ajuste no es el motivo de la solicitud ${String(e.solicitudId)}.`,
      );
    }

    // Continuidad: cada evento parte exactamente del estado que dejó el anterior del mismo registro.
    // El primer evento de un registro (p. ej. migrado) no se compara con nada: no se inventan antecedentes.
    const previa = ultimaVersion.get(ref.id);
    if (previa !== undefined) {
      exigir(e.versionAnterior === previa, "secuencia-incoherente", `${ctx}: salto de versión en ${ref.id}.`);
      exigir(
        iguales(e.estadoAnterior, ultimoEstado.get(ref.id)),
        "historial-incoherente",
        `${ctx}: el estado anterior no coincide con el estado nuevo del evento previo de ${ref.id}.`,
      );
    }
    ultimaVersion.set(ref.id, e.versionNueva as number);
    ultimoEstado.set(ref.id, e.estadoNuevo);
    eventosPorId.set(e.id, e);
  });

  for (const [evento, comando] of eventoDeComando) {
    exigir(vistos.has(evento), "referencia-inexistente", `Comando ${comando}: evento ${evento} inexistente.`);
  }
  for (const [id, version] of ultimaVersion) {
    exigir(cx.registros.get(id)?.version === version, "secuencia-incoherente", `${id}: versión distinta de la de su último evento.`);
    exigir(
      iguales(cx.registros.get(id), ultimoEstado.get(id)),
      "historial-incoherente",
      `${id}: el registro actual difiere del último estado de sus eventos.`,
    );
  }

  for (const [id, origen] of porComando) {
    const evs = [...origen.eventoIds].map((e) => eventosPorId.get(e) as Obj);
    validarCorrespondencia(origen.comando, evs, `Comando ${id}`);
  }
}

/**
 * Correspondencia entre un comando aplicado, su registro objetivo y sus eventos.
 * Cada comando produce exactamente un evento sobre su objetivo. La única operación legítima
 * que afecta a otro registro es `decidir-solicitud` aprobada: añade un evento de ajuste
 * (o de paso a Finalizado) sobre la organización de partida, vinculado a la solicitud.
 */
function validarCorrespondencia(c: Obj, evs: Obj[], ctx: string): void {
  const h = (cond: unknown, detalle: string) => exigir(cond, "historial-incoherente", `${ctx}: ${detalle}`);
  const tipo = c.tipo as TipoComando;
  const objetivo = c.entidad as Obj;
  const datos = c.datos as Obj;

  const propios = evs.filter((e) => (e.entidad as Obj).id === objetivo.id);
  h(propios.length === 1, "debe tener exactamente un evento sobre su registro objetivo.");
  const ev = propios[0];
  h(ev.versionAnterior === c.revisionEsperada, "la revisión esperada no coincide con la versión anterior del registro objetivo.");
  h(ev.solicitudId === null, "el evento sobre el registro objetivo no puede vincularse a una solicitud.");
  const otros = evs.filter((e) => e !== ev);
  if (tipo !== "decidir-solicitud") h(otros.length === 0, "afecta a registros ajenos a su objetivo.");

  const ant = ev.estadoAnterior as Obj | null;
  const nuevo = ev.estadoNuevo as Obj;
  const sinCambioDeEtapa = () => nuevo.etapa === ant?.etapa;

  /**
   * Entre el estado anterior y el nuevo solo pueden cambiar `permitidos` y la versión.
   * Protege ids, referencias, fechas de creación, motivos, importes y decisiones ya confirmadas.
   */
  const soloCambian = (a: Obj | null | undefined, b: Obj, permitidos: readonly string[], quien: string) => {
    h(a, `${quien}: falta el estado anterior.`);
    const claves = new Set([...Object.keys(a as Obj), ...Object.keys(b)]);
    const extra = [...claves].filter((k) => k !== "version" && !permitidos.includes(k) && !iguales((a as Obj)[k], b[k]));
    h(extra.length === 0, `${quien} modifica campos no autorizados: ${extra.join(", ")}.`);
  };

  switch (tipo) {
    case "crear-organizacion":
      h(
        nuevo.etapa === "consulta" && nuevo.archivadaEn === null && CAMPOS_EDITABLES.every((k) => iguales(nuevo[k], datos[k])),
        "la organización creada no coincide con los datos o no empieza en Consulta.",
      );
      break;
    case "editar-organizacion": {
      const campos = datos.campos as Obj;
      soloCambian(ant, nuevo, Object.keys(campos), "la edición");
      h(Object.keys(campos).every((k) => iguales(nuevo[k], campos[k])) && sinCambioDeEtapa(), "la edición no coincide con sus datos.");
      break;
    }
    case "cambiar-etapa":
      soloCambian(ant, nuevo, ["etapa"], "el cambio de etapa");
      h(nuevo.etapa === datos.etapa, "la etapa resultante no coincide con la solicitada.");
      break;
    case "registrar-contacto":
      soloCambian(ant, nuevo, ["fechaUltimoContacto"], "el registro de contacto");
      h(nuevo.fechaUltimoContacto === datos.fecha && sinCambioDeEtapa(), "el contacto registrado no coincide o cambia la etapa.");
      break;
    case "archivar-organizacion":
      soloCambian(ant, nuevo, ["archivadaEn"], "el archivado");
      h(ant?.archivadaEn === null && nuevo.archivadaEn !== null && sinCambioDeEtapa(), "el archivado no corresponde.");
      break;
    case "crear-propuesta": {
      const revs = nuevo.revisiones as Obj[];
      h(
        revs.length === 1 && nuevo.organizacionId === datos.organizacionId &&
          iguales(revs[0].importe, datos.importe) && nuevo.creadaPor === c.actor &&
          revs[0].creadaPor === c.actor && (revs[0].decision as Obj).estado === "pendiente",
        "la propuesta creada no coincide con los datos.",
      );
      break;
    }
    case "crear-revision-propuesta": {
      const a = (ant?.revisiones ?? []) as Obj[];
      const n = nuevo.revisiones as Obj[];
      const ultima = n[n.length - 1];
      soloCambian(ant, nuevo, ["revisiones"], "la nueva revisión");
      h(
        n.length === a.length + 1 && iguales(n.slice(0, -1), a) && iguales(ultima.importe, datos.importe) &&
          ultima.creadaPor === c.actor && (ultima.decision as Obj).estado === "pendiente",
        "la nueva revisión no coincide o altera revisiones anteriores.",
      );
      break;
    }
    case "registrar-decision-comercial": {
      const a = (ant?.revisiones ?? []) as Obj[];
      const n = nuevo.revisiones as Obj[];
      const i = n.findIndex((r) => r.id === datos.revisionId);
      const dn = n[i]?.decision as Obj | undefined;
      soloCambian(ant, nuevo, ["revisiones"], "la decisión comercial");
      if (i >= 0 && a[i]) soloCambian(a[i], n[i], ["decision"], `la decisión sobre ${String(datos.revisionId)}`);
      h(
        i >= 0 && a.length === n.length && (a[i].decision as Obj).estado === "pendiente" && dn?.estado === datos.estado &&
          dn?.registradaPor === c.actor && dn?.motivo === datos.motivo &&
          n.every((r, j) => j === i || iguales(r, a[j])),
        "la decisión comercial registrada no coincide con el comando.",
      );
      break;
    }
    case "crear-solicitud":
      h(
        iguales(nuevo.partida, datos.partida) && iguales(nuevo.cambios, datos.cambios) && nuevo.motivo === datos.motivo &&
          nuevo.creadaPor === c.actor && (nuevo.decision as Obj).estado === "pendiente",
        "la solicitud creada no coincide con los datos.",
      );
      break;
    case "decidir-solicitud": {
      const da = ant?.decision as Obj | undefined;
      const dn = nuevo.decision as Obj;
      exigir(nuevo.creadaPor !== c.actor, "permiso-incoherente", `${ctx}: el creador decide su propia solicitud.`);
      soloCambian(ant, nuevo, ["decision"], "la decisión de la solicitud");
      h(
        da?.estado === "pendiente" && dn.estado === datos.decision && dn.decisor === c.actor && dn.motivo === datos.motivo,
        "la decisión no coincide con el comando.",
      );
      if (datos.decision === "rechazada") {
        h(otros.length === 0, "una solicitud rechazada no genera ajustes.");
        break;
      }
      h(otros.length === 1, "una solicitud aprobada genera exactamente un evento sobre su organización.");
      const ajuste = otros[0];
      const partida = nuevo.partida as Obj;
      const org = ajuste.estadoNuevo as Obj;
      h(
        (ajuste.entidad as Obj).tipo === "organizacion" && (ajuste.entidad as Obj).id === (partida.entidad as Obj).id,
        "el ajuste no recae sobre la organización de partida.",
      );
      h(ajuste.solicitudId === objetivo.id && esTexto(ajuste.motivo), "el ajuste no está vinculado a la solicitud o no tiene motivo.");
      h(ajuste.versionAnterior === partida.versionPartida, "el ajuste no parte de la versión de partida.");
      const cambios = nuevo.cambios as Obj;
      soloCambian(
        ajuste.estadoAnterior as Obj,
        org,
        cambios.tipo === "paso-a-finalizado" ? ["etapa"] : Object.keys(cambios.campos as Obj),
        "el ajuste",
      );
      if (cambios.tipo === "paso-a-finalizado") {
        h(org.etapa === "finalizado", "el paso a Finalizado autorizado no deja la organización en Finalizado.");
      } else {
        const campos = cambios.campos as Obj;
        h(
          Object.keys(campos).every((k) => iguales(org[k], campos[k])) && org.etapa === (ajuste.estadoAnterior as Obj).etapa,
          "el ajuste no aplica exactamente los campos autorizados.",
        );
      }
      break;
    }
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

/**
 * Estructura de un comando ENTRANTE (motor de reglas): forma, tipo de registro objetivo,
 * revisión esperada compatible con un comando de creación y datos admitidos por su tipo.
 * No comprueba permisos, existencia de registros ni versiones: el motor lo hace en sus pasos.
 * Reutiliza exactamente las mismas reglas que la validación de comandos aplicados.
 */
export function validarEstructuraComando(c: unknown, hoy: string = hoyEnReferencia()): ResultadoValidacion {
  return ejecutar(() => {
    const cmd = validarFormaComando(c, "Comando");
    const tipo = cmd.tipo as TipoComando;
    const objetivo = (cmd.entidad as Obj).tipo;
    exigir(objetivo === OBJETIVO_POR_COMANDO[tipo], "datos-comando-invalidos", `Comando: ${tipo} no actúa sobre ${String(objetivo)}.`);
    exigir(
      COMANDOS_DE_CREACION.has(tipo) ? cmd.revisionEsperada === 0 : (cmd.revisionEsperada as number) >= 1,
      "datos-comando-invalidos",
      `Comando: revisión esperada incompatible con ${tipo}.`,
    );
    validarDatosComando(tipo, cmd.datos, hoy, "Comando.datos");
  });
}

/**
 * Fase 3.3 · Comprobación de UN campo editable de organización con exactamente las mismas reglas que aplica el
 * motor a los datos de `crear-organizacion` y `editar-organizacion` (no vacío, catálogo, fecha real y no futura).
 * Solo se exporta para que los formularios señalen el campo con error ANTES de enviar un comando: así un dato
 * mal escrito no se convierte en un rechazo registrado. No añade ni cambia ninguna regla.
 */
export function validarCampoOrganizacion(campo: string, valor: unknown, hoy: string = hoyEnReferencia()): ResultadoValidacion {
  return ejecutar(() => {
    exigir(CAMPOS_EDITABLES.includes(campo), "estructura-incompleta", `Campo no autorizado: ${campo}.`);
    validarCampo(campo, valor, hoy, campo);
  });
}

/**
 * Fase 3.5 · Comprobación del importe de una propuesta o revisión con exactamente la misma regla que aplica el
 * motor a `crear-propuesta` y `crear-revision-propuesta` (null, o UYU en centésimos enteros seguros ≥ 0).
 * Solo se exporta para que los formularios no envíen comandos que el motor rechazaría. No cambia ninguna regla.
 */
export function validarImporteUYU(valor: unknown): ResultadoValidacion {
  return ejecutar(() => validarImporte(valor, "importe"));
}

/**
 * ¿El comando es IDENTIFICABLE? Forma básica válida (id, tipo, entidad, actor, instante y revisión esperada),
 * la misma que se exige a un antecedente rechazado. Sus datos pueden ser inválidos.
 * Solo los rechazos definitivos de comandos identificables se registran de forma permanente.
 */
export function esComandoIdentificable(c: unknown): boolean {
  return ejecutar(() => {
    validarFormaComando(c, "Comando");
  }).ok;
}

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
