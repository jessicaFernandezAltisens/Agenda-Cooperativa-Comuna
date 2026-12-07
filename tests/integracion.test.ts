/**
 * Fase 2.7 · Auditoría integral del motor con la SEMILLA REAL, el motor completo y el adaptador real de
 * localStorage (simulado y controlado). Reloj fijo: 2026-12-04T15:00Z (mediodía en Montevideo).
 *
 * Fase 2.7: I-6b e I-7b se escribieron con `it.fails` para demostrar que el CA-10 no se cumplía tras recargar.
 * Fase 2.7.1: R-3 corregido (D-9 revisada); son pruebas ordinarias. No queda ninguna prueba con `it.fails`.
 * «Sin escritura» = sin escrituras de NEGOCIO (`escrituras`); los registros técnicos de rechazos se cuentan aparte.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERFIL_POR_COMANDO } from "@/config/permisos";
import {
  antecedentesDeSolicitud,
  conteoPorEtapa,
  decisionesHistoricas,
  historialDeRegistro,
  organizacionesActivas,
  organizacionesSinContacto,
  propuestasDeOrganizacion,
  solicitudesDeOrganizacion,
} from "@/lib/consultas";
import { diasSinContacto } from "@/lib/seguimiento";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage } from "@/motor/persistencia";
import { hoyDe, relojFijo } from "@/motor/reloj";
import { inicializarAlmacen } from "@/semilla/inicializacion";
import { idOrganizacionSemilla as org, ID_SEMILLA } from "@/semilla/semilla";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { TIPOS_COMANDO, type TipoComando } from "@/types/registro";
import { cambiaNegocio, esperarNegocioIntacto } from "./apoyoMotor";
import type { Copia } from "./fixtures";

const AHORA = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(AHORA);
const HOY = hoyDe(RELOJ);

// ── Entorno: localStorage simulado con escrituras contadas, fallos forzables y una clave ajena ──────────────
// Fase 2.7.1: `escrituras` cuenta las que cambian el ESTADO DE NEGOCIO; `escriturasTecnicas`, las que solo
// registran rechazos definitivos (D-9 revisada).
const almacen = new Map<string, string>();
let escrituras = 0;
let escriturasTecnicas = 0;
let fallosPendientes = 0;
beforeEach(() => {
  almacen.clear();
  almacen.set("otra-app:preferencias", "{\"tema\":\"oscuro\"}");
  escrituras = 0;
  escriturasTecnicas = 0;
  fallosPendientes = 0;
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => (almacen.has(k) ? almacen.get(k)! : null),
      setItem: (k: string, v: string) => {
        if (fallosPendientes > 0) {
          fallosPendientes--;
          throw new Error("QuotaExceededError");
        }
        if (k === CLAVE_PERSISTENCIA && !cambiaNegocio(almacen.get(k) ?? null, JSON.parse(v))) escriturasTecnicas++;
        else escrituras++;
        almacen.set(k, v);
      },
      removeItem: () => {
        throw new Error("No se debe borrar ninguna clave");
      },
      clear: () => {
        throw new Error("No se debe usar clear()");
      },
    },
  });
});

let nEvento = 0;
/** Carga (o recarga) la aplicación: inicializa la clave y crea un motor nuevo, como al abrir la página. */
function abrir(): Motor {
  const r = inicializarAlmacen(adaptadorLocalStorage, RELOJ);
  if (r.estado !== "sembrado" && r.estado !== "existente") throw new Error(`Inicialización: ${r.estado}`);
  return crearMotor({ adaptador: adaptadorLocalStorage, reloj: RELOJ, generarIdEvento: () => `evt_int_${++nEvento}` as const });
}
const guardado = () => JSON.parse(almacen.get(CLAVE_PERSISTENCIA)!) as PersistenciaV2;

const cmd = (id: string, tipo: string, entidad: Copia, revisionEsperada: number, datos: Copia, actor = "act_operacion"): Copia => ({
  id,
  tipo,
  entidad,
  actor,
  instante: AHORA,
  revisionEsperada,
  datos,
});
const O = (n: number) => ({ tipo: "organizacion", id: org(n) });
const P = (id: string) => ({ tipo: "propuesta", id });
const S = (id: string) => ({ tipo: "solicitud", id });
const UYU = (pesos: number) => ({ moneda: "UYU", centesimos: pesos * 100 });
const buscar = (m: Motor, n: number) => m.estado()!.organizaciones.find((o) => o.id === org(n))!;

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · Auditoría histórica de la semilla", () => {
  it("AH1. cada evento lleva el instante de su comando y las fechas de las solicitudes coinciden con sus eventos", () => {
    const s = abrir().estado()!;
    for (const e of s.eventos) {
      expect(e.instante).toBe(s.comandosAplicados.find((a) => a.comando.id === e.comandoId)!.comando.instante);
    }
    for (const sol of s.solicitudes) {
      const evs = s.eventos.filter((e) => e.entidad.id === sol.id);
      expect(sol.creadaEn).toBe(evs.find((e) => e.versionAnterior === 0)!.instante);
      if (sol.decision.decididaEn) expect(sol.decision.decididaEn).toBe(evs.at(-1)!.instante);
    }
  });

  it("AH2. orden cronológico: revisiones crecientes con instantes no decrecientes", () => {
    const s = abrir().estado()!;
    const pares = s.comandosAplicados.map((a) => [a.revision, a.comando.instante] as const);
    expect(pares.map(([r]) => r)).toEqual([1, 2, 3, 4, 5]);
    expect(pares.map(([, i]) => i)).toEqual([...pares.map(([, i]) => i)].sort());
    expect(s.antecedentesRechazados[0].comando.instante > pares.at(-1)![1]).toBe(true);
  });

  it("AH3. ninguna referencia temporalmente imposible: todo registro referenciado existía antes de cada antecedente", () => {
    const s = abrir().estado()!;
    const orgs = new Map(s.organizaciones.map((o) => [o.id, o]));
    for (const e of s.eventos) {
      const orgId = e.entidad.tipo === "solicitud" ? (e.estadoNuevo as { partida: { entidad: { id: string } } }).partida.entidad.id : e.entidad.id;
      const o = orgs.get(orgId as Organizacion["id"])!;
      expect(o.creadaEn <= e.instante).toBe(true);
      // El estado anterior de la organización no contiene fechas posteriores al propio evento.
      if (e.entidad.tipo === "organizacion") {
        expect((e.estadoAnterior as Organizacion).fechaUltimoContacto <= e.instante.slice(0, 10)).toBe(true);
      }
    }
    const r = s.antecedentesRechazados[0].comando;
    expect(orgs.get(r.entidad.id as Organizacion["id"])!.creadaEn <= r.instante).toBe(true);
  });

  it("AH4. estados anteriores y nuevos encadenados, motivos originales y efectos coherentes con el estado final", () => {
    const s = abrir().estado()!;
    expect(validarV2(s, HOY)).toEqual({ ok: true }); // continuidad, correspondencia y campos autorizados
    const cierre = s.solicitudes.find((x) => x.id === ID_SEMILLA.cierre7)!;
    const evOrg = s.eventos.find((e) => e.entidad.id === org(7))!;
    expect(evOrg.motivo).toBe(cierre.motivo);
    expect(evOrg.estadoNuevo).toEqual(s.organizaciones.find((o) => o.id === org(7)));
    for (const x of s.solicitudes) {
      expect(s.eventos.filter((e) => e.entidad.id === x.id).at(-1)!.estadoNuevo).toEqual(x);
    }
  });

  it("AH5. datos sintéticos iniciales y efectos históricos quedan diferenciados", () => {
    const s = abrir().estado()!;
    const conEventos = new Set(s.eventos.map((e) => e.entidad.id));
    // Efectos de comandos históricos: la organización 7 y las tres solicitudes.
    expect([...conEventos].sort()).toEqual([org(7), ID_SEMILLA.ajuste7, ID_SEMILLA.cierre7, ID_SEMILLA.correccion4].sort());
    // Datos iniciales (revisión 0, sin eventos): 9 organizaciones y 3 propuestas, todos en versión 1.
    const iniciales = [...s.organizaciones, ...s.propuestas].filter((r) => !conEventos.has(r.id));
    expect(iniciales).toHaveLength(12);
    expect(iniciales.every((r) => r.version === 1)).toBe(true);
    // H-1 (documentado): el estado base contiene fechas posteriores al primer antecedente; es un punto de partida
    // en el orden de las REVISIONES, no una fotografía anterior en el TIEMPO (consecuencia de A-10).
    const primero = s.comandosAplicados[0].comando.instante;
    expect(s.propuestas.every((p) => p.creadaEn > primero)).toBe(true);
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · R-3: idempotencia frente al criterio de aceptación 10", () => {
  const contacto5 = (id: string, rev = 1) => cmd(id, "registrar-contacto", O(5), rev, { fecha: HOY });
  // crear-revision sobre una propuesta PENDIENTE: se rechaza hasta que el Revisor la rechace.
  const revision1 = (id: string, pesos = 80000) => cmd(id, "crear-revision-propuesta", P("prp_semilla_01"), 1, { importe: UYU(pesos) });

  it("I-1. comando válido repetido en la sesión: un efecto, mismo resultado, sin escritura", () => {
    const m = abrir();
    const r1 = m.ejecutar(contacto5("cmd_i1"));
    const r2 = m.ejecutar(contacto5("cmd_i1"));
    expect(r2).toEqual({ ...r1, repetido: true });
    expect(escrituras).toBe(2); // semilla + una operación
  });

  it("I-2. comando válido repetido después de recargar", () => {
    const r1 = abrir().ejecutar(contacto5("cmd_i2"));
    const r2 = abrir().ejecutar(contacto5("cmd_i2"));
    expect(r2).toEqual({ ...r1, repetido: true });
    expect(guardado().eventos.filter((e) => e.comandoId === "cmd_i2")).toHaveLength(1);
    expect(escrituras).toBe(2);
  });

  it("I-3. id aplicado con otros datos: rechazo sin escritura, en la sesión y tras recargar", () => {
    const m = abrir();
    m.ejecutar(contacto5("cmd_i3"));
    const otros = cmd("cmd_i3", "registrar-contacto", O(6), 1, { fecha: HOY });
    expect(m.ejecutar(otros)).toMatchObject({ codigo: "id-reutilizado" });
    expect(abrir().ejecutar(otros)).toMatchObject({ codigo: "id-reutilizado" });
    expect(escrituras).toBe(2);
  });

  it("I-4. comando rechazado repetido en la sesión: mismo resultado, sin escritura", () => {
    const m = abrir();
    const r1 = m.ejecutar(revision1("cmd_i4"));
    expect(r1).toMatchObject({ codigo: "regla-incumplida" });
    expect(m.ejecutar(revision1("cmd_i4"))).toBe(r1);
    expect(escrituras).toBe(1);
  });

  // Fase 2.7.1: antes «se reevalúa y coincide»; ahora devuelve el resultado registrado.
  it("I-5. comando rechazado repetido tras recargar: devuelve el resultado registrado, sin nuevas escrituras", () => {
    const r1 = abrir().ejecutar(revision1("cmd_i5"));
    const r2 = abrir().ejecutar(revision1("cmd_i5"));
    expect(r2).toEqual(r1);
    expect(escrituras).toBe(1);
    expect(escriturasTecnicas).toBe(1);
  });

  // I-6: crear una propuesta para una organización que todavía no existe (rechazo), crearla después y reenviar
  // EXACTAMENTE el mismo comando (mismo id y mismos datos). La revisión esperada (0) sigue siendo válida.
  const propuestaI6 = (id: string, orgId: string) => cmd(id, "crear-propuesta", P(`prp_${id}`), 0, { organizacionId: orgId, importe: null });
  const crearOrgI6 = (id: string, orgId: string) =>
    cmd(id, "crear-organizacion", { tipo: "organizacion", id: orgId }, 0, {
      nombre: `Organización ${orgId} (ejemplo)`, tipo: "gremial", localidad: "Florida", contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: HOY,
    });

  it("I-6a. rechazado cuyo requisito se cumple después, en la sesión: conserva su rechazo y no produce efecto", () => {
    const m = abrir();
    const r1 = m.ejecutar(propuestaI6("cmd_i6a", "org_i6a"));
    expect(r1).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(crearOrgI6("cmd_i6a_org", "org_i6a")).estado).toBe("aplicado");
    expect(m.ejecutar(propuestaI6("cmd_i6a", "org_i6a"))).toBe(r1);
    expect(m.estado()!.propuestas.some((x) => x.id === "prp_cmd_i6a")).toBe(false);
  });

  // Fase 2.7.1: R-3 corregido; antes era `it.fails` (demostraba el incumplimiento).
  it("I-6b. [CA-10] rechazado cuyo requisito se cumple después, TRAS RECARGAR: devuelve el mismo rechazo", () => {
    const r1 = abrir().ejecutar(propuestaI6("cmd_i6b", "org_i6b"));
    abrir().ejecutar(crearOrgI6("cmd_i6b_org", "org_i6b"));
    const r2 = abrir().ejecutar(propuestaI6("cmd_i6b", "org_i6b"));
    expect(r2).toEqual(r1);
    expect(guardado().propuestas.some((x) => x.id === "prp_cmd_i6b")).toBe(false);
  });

  it("I-7a. id rechazado reutilizado con otros datos, en la sesión: rechazo sin escritura", () => {
    const m = abrir();
    m.ejecutar(revision1("cmd_i7a"));
    expect(m.ejecutar(contacto5("cmd_i7a"))).toMatchObject({ codigo: "id-reutilizado" });
    expect(escrituras).toBe(1);
  });

  // Fase 2.7.1: R-3 corregido; antes era `it.fails` (demostraba el incumplimiento).
  it("I-7b. [CA-10] id rechazado reutilizado con otros datos TRAS RECARGAR: rechazo sin escritura", () => {
    abrir().ejecutar(revision1("cmd_i7b"));
    const tecnicasAntes = escriturasTecnicas;
    const r = abrir().ejecutar(contacto5("cmd_i7b"));
    expect(r).toMatchObject({ codigo: "id-reutilizado" });
    expect(escrituras).toBe(1);
    expect(escriturasTecnicas).toBe(tecnicasAntes);
  });

  it("I-8. conflicto de revisión repetido: mismo resultado en la sesión y, sin cambios, tras recargar", () => {
    const m = abrir();
    const r1 = m.ejecutar(contacto5("cmd_i8", 3));
    expect(r1).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 3, versionActual: 1 } });
    expect(m.ejecutar(contacto5("cmd_i8", 3))).toBe(r1);
    expect(abrir().ejecutar(contacto5("cmd_i8", 3))).toEqual(r1);
    expect(escrituras).toBe(1);
  });

  it("I-9. fallo de persistencia y reintento: transitorio, no definitivo; un solo efecto", () => {
    const m = abrir();
    fallosPendientes = 1;
    expect(m.ejecutar(contacto5("cmd_i9")).estado).toBe("fallo-persistencia");
    expect(m.ejecutar(contacto5("cmd_i9"))).toMatchObject({ estado: "aplicado", repetido: false });
    expect(abrir().ejecutar(contacto5("cmd_i9"))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(guardado().eventos.filter((e) => e.comandoId === "cmd_i9")).toHaveLength(1);
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · Matriz de permisos por invocación directa al motor", () => {
  /** Para cada comando: preparación (con actores autorizados) y el comando válido a probar. */
  const CASOS: Record<TipoComando, { preparar?: Copia[]; comando: (actor: string) => Copia }> = {
    "crear-organizacion": {
      comando: (a) =>
        cmd(`cmd_m_crear_${a}`, "crear-organizacion", { tipo: "organizacion", id: "org_matriz" }, 0, {
          nombre: "Organización de Matriz (ejemplo)", tipo: "gremial", localidad: "Rivera", contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: HOY,
        }, a),
    },
    "editar-organizacion": { comando: (a) => cmd(`cmd_m_editar_${a}`, "editar-organizacion", O(6), 1, { campos: { contactoRol: "Tesorería" } }, a) },
    "cambiar-etapa": { comando: (a) => cmd(`cmd_m_etapa_${a}`, "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, a) },
    "registrar-contacto": { comando: (a) => cmd(`cmd_m_contacto_${a}`, "registrar-contacto", O(5), 1, { fecha: HOY }, a) },
    "archivar-organizacion": { comando: (a) => cmd(`cmd_m_archivar_${a}`, "archivar-organizacion", O(9), 1, {}, a) },
    "crear-propuesta": { comando: (a) => cmd(`cmd_m_prp_${a}`, "crear-propuesta", P("prp_matriz"), 0, { organizacionId: org(3), importe: null }, a) },
    "crear-revision-propuesta": {
      preparar: [cmd("cmd_m_prep_rech", "registrar-decision-comercial", P("prp_semilla_01"), 1, { revisionId: "rpc_semilla_01_1", estado: "rechazada", motivo: null }, "act_revisor")],
      comando: (a) => cmd(`cmd_m_rev_${a}`, "crear-revision-propuesta", P("prp_semilla_01"), 2, { importe: UYU(70000) }, a),
    },
    "registrar-decision-comercial": {
      comando: (a) => cmd(`cmd_m_dec_${a}`, "registrar-decision-comercial", P("prp_semilla_02"), 1, { revisionId: "rpc_semilla_02_1", estado: "aceptada", motivo: null }, a),
    },
    "crear-solicitud": {
      comando: (a) =>
        cmd(`cmd_m_sol_${a}`, "crear-solicitud", S("sol_matriz"), 0, {
          partida: { entidad: O(6), versionPartida: 1 }, cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } }, motivo: "Rol desactualizado",
        }, a),
    },
    "decidir-solicitud": { comando: (a) => cmd(`cmd_m_decsol_${a}`, "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "aprobada", motivo: null }, a) },
  };
  const ACTORES = { operacion: "act_operacion", revisor: "act_revisor", auditor: "act_auditor" } as const;

  it("PM1. todos los comandos tienen caso en la matriz", () => {
    expect(Object.keys(CASOS).sort()).toEqual([...TIPOS_COMANDO].sort());
  });

  for (const tipo of TIPOS_COMANDO) {
    it(`PM2 · ${tipo}: solo ${PERFIL_POR_COMANDO[tipo]} puede ejecutarlo`, () => {
      for (const [perfil, actor] of Object.entries(ACTORES)) {
        almacen.delete(CLAVE_PERSISTENCIA);
        const m = abrir();
        for (const p of CASOS[tipo].preparar ?? []) expect(m.ejecutar(p).estado).toBe("aplicado");
        const antes = m.estado();
        const r = m.ejecutar(CASOS[tipo].comando(actor));
        if (perfil === PERFIL_POR_COMANDO[tipo]) {
          expect(r.estado).toBe("aplicado");
        } else {
          expect(r).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
          esperarNegocioIntacto(m.estado(), antes);
        }
      }
    });
  }

  it("PM3. sin vías alternativas: actor desconocido, perfil falso o correcciones para eludir reglas", () => {
    const m = abrir();
    const antes = m.estado();
    // Actor fuera del catálogo o con un perfil inventado: estructura inválida.
    expect(m.ejecutar(cmd("cmd_pm3a", "registrar-contacto", O(5), 1, { fecha: HOY }, "act_admin"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar({ ...cmd("cmd_pm3b", "registrar-contacto", O(5), 1, { fecha: HOY }, "act_auditor"), perfil: "operacion" })).toMatchObject({ codigo: "datos-invalidos" });
    // Correcciones: ni etapa (Finalizado), ni archivo, ni ids, ni campos de propuestas; ni nombre duplicado.
    const corregir = (id: string, campos: Copia) =>
      cmd(id, "crear-solicitud", S(`sol_${id}`), 0, { partida: { entidad: O(3), versionPartida: 1 }, cambios: { tipo: "correccion", campos }, motivo: "Prueba" });
    expect(m.ejecutar(corregir("cmd_pm3c", { etapa: "finalizado" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(corregir("cmd_pm3d", { archivadaEn: AHORA }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(corregir("cmd_pm3e", { importe: UYU(1) }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(corregir("cmd_pm3f", { nombre: "gremial de pequenos comercios (EJEMPLO)" }))).toMatchObject({ codigo: "regla-incumplida" });
    esperarNegocioIntacto(m.estado(), antes);
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · Transiciones sobre la semilla real", () => {
  it("TR1. Consulta al crear; En pausa desde cualquier etapa; nunca Finalizado directo; salida de Finalizado", () => {
    const m = abrir();
    m.ejecutar(cmd("cmd_tr1a", "crear-organizacion", { tipo: "organizacion", id: "org_tr" }, 0, {
      nombre: "Organización de Transiciones (ejemplo)", tipo: "sindicato", localidad: "Rocha", contactoRol: "Secretaría General", areaTrabajo: "formacion", fechaUltimoContacto: HOY,
    }));
    expect(m.estado()!.organizaciones.find((o) => o.id === "org_tr")!.etapa).toBe("consulta");
    for (const n of [5, 1, 3, 8]) { // Consulta, Propuesta enviada, Trabajo en curso, Finalizado
      expect(m.ejecutar(cmd(`cmd_tr1_p${n}`, "cambiar-etapa", O(n), 1, { etapa: "en-pausa" })).estado).toBe("aplicado");
    }
    expect(m.ejecutar(cmd("cmd_tr1_f", "cambiar-etapa", O(6), 1, { etapa: "finalizado" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(cmd("cmd_tr1_s", "cambiar-etapa", O(7), 2, { etapa: "consulta" })).estado).toBe("aplicado"); // A-2
  });

  it("TR2. solicitudes decididas inmutables; pendientes y rechazadas sin efectos", () => {
    const m = abrir();
    const antes4 = buscar(m, 4);
    expect(m.ejecutar(cmd("cmd_tr2a", "decidir-solicitud", S(ID_SEMILLA.correccion4), 2, { decision: "aprobada", motivo: null }, "act_revisor"))).toMatchObject({ codigo: "regla-incumplida" });
    expect(m.ejecutar(cmd("cmd_tr2b", "decidir-solicitud", S(ID_SEMILLA.cierre7), 2, { decision: "rechazada", motivo: null }, "act_revisor"))).toMatchObject({ codigo: "regla-incumplida" });
    expect(buscar(m, 4)).toBe(antes4);
    expect(buscar(m, 7).contactoRol).toBe("Consejo Directivo"); // ajuste pendiente sin efectos
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · Persistencia y semilla", () => {
  // Fase 2.7.1: los rechazos definitivos hacen UNA escritura técnica cada uno (D-9 revisada).
  it("PE1. una escritura de negocio por operación confirmada, ninguna por rechazos (solo una técnica), y la clave ajena intacta", () => {
    const m = abrir();
    expect(escrituras).toBe(1);
    m.ejecutar(cmd("cmd_pe1a", "registrar-contacto", O(5), 1, { fecha: HOY }));
    m.ejecutar(cmd("cmd_pe1b", "registrar-contacto", O(5), 1, { fecha: HOY })); // conflicto
    m.ejecutar(cmd("cmd_pe1c", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor")); // permiso
    m.ejecutar(cmd("cmd_pe1d", "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "rechazada", motivo: null }, "act_revisor"));
    expect(escrituras).toBe(3);
    // Fase 4.1: solo el permiso deja registro técnico; el conflicto de versión no escribe nada.
    expect(escriturasTecnicas).toBe(1);
    expect(almacen.get("otra-app:preferencias")).toBe("{\"tema\":\"oscuro\"}");
    expect([...almacen.keys()].sort()).toEqual([CLAVE_PERSISTENCIA, "otra-app:preferencias"]);
  });

  it("PE2. lo guardado siempre es válido y coincide con el estado confirmado; recargar no reejecuta nada", () => {
    const m = abrir();
    m.ejecutar(cmd("cmd_pe2", "registrar-contacto", O(5), 1, { fecha: HOY }));
    expect(validarV2(guardado(), HOY)).toEqual({ ok: true });
    expect(guardado()).toEqual(m.estado());
    const r = abrir();
    expect(r.estado()).toEqual(m.estado());
    expect(r.estado()!.comandosAplicados.map((a) => a.comando.id)).toEqual(["cmd_semilla_1", "cmd_semilla_2", "cmd_semilla_3", "cmd_semilla_4", "cmd_semilla_5", "cmd_pe2"]);
    expect(escrituras).toBe(2);
  });

  it("PE3. contenido y contadores de la semilla derivados de los registros fuente (sin contadores guardados)", () => {
    const s = abrir().estado()!;
    expect(Object.keys(s).sort()).toEqual(["antecedentesRechazados", "comandosAplicados", "eventos", "organizaciones", "propuestas", "revision", "schemaVersion", "solicitudes"]);
    expect([s.organizaciones.length, s.propuestas.length, s.comandosAplicados.length, s.antecedentesRechazados.length]).toEqual([10, 3, 5, 1]);
    expect(s.solicitudes.map((x) => [x.cambios.tipo, x.decision.estado])).toEqual([
      ["paso-a-finalizado", "aprobada"],
      ["correccion", "pendiente"],
      ["correccion", "rechazada"],
    ]);
    expect(conteoPorEtapa(s)).toEqual({ consulta: 2, "propuesta-enviada": 3, "trabajo-en-curso": 2, finalizado: 2, "en-pausa": 1 });
    expect(organizacionesSinContacto(s, HOY)).toHaveLength(3);
    // Un contador cambia solo porque cambia un registro fuente.
    const otro = { ...s, organizaciones: s.organizaciones.map((o) => (o.id === org(5) ? { ...o, etapa: "en-pausa" as const } : o)) };
    expect(conteoPorEtapa(otro).consulta).toBe(1);
    expect(organizacionesSinContacto(otro, HOY)).toHaveLength(2);
  });

  it("PE4. los ids fijos de la semilla no colisionan con los del uso: una colisión se rechaza sin corromper nada", () => {
    const m = abrir();
    const antes = m.estado();
    expect(m.ejecutar(cmd("cmd_pe4a", "crear-propuesta", P("prp_semilla_01"), 0, { organizacionId: org(3), importe: null }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(cmd("cmd_semilla_1", "registrar-contacto", O(5), 1, { fecha: HOY }))).toMatchObject({ codigo: "id-reutilizado" });
    // Un id de comando que derivaría un id de revisión de la semilla: la validación lo rechaza entero.
    m.ejecutar(cmd("cmd_pe4b", "registrar-decision-comercial", P("prp_semilla_01"), 1, { revisionId: "rpc_semilla_01_1", estado: "rechazada", motivo: null }, "act_revisor"));
    const tras = m.estado();
    expect(m.ejecutar(cmd("cmd_semilla_01_1", "crear-revision-propuesta", P("prp_semilla_01"), 2, { importe: null }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("ids-duplicados") });
    esperarNegocioIntacto(m.estado(), tras);
    expect(antes).not.toBe(tras);
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7 · Casos integrales con la semilla real", () => {
  it("CI-1. seguimiento: contacto con la Federación, cero días y fuera de «Sin contacto», persistido al recargar", () => {
    const m = abrir();
    expect(diasSinContacto(buscar(m, 2), HOY)).toBe(18);
    expect(m.ejecutar(cmd("cmd_ci1", "registrar-contacto", O(2), 1, { fecha: HOY })).estado).toBe("aplicado");
    const r = abrir();
    expect(diasSinContacto(buscar(r, 2), HOY)).toBe(0);
    expect(organizacionesSinContacto(r.estado()!, HOY).map((o) => o.id)).toEqual([org(5), org(1)]);
    expect(buscar(r, 2).etapa).toBe("propuesta-enviada");
  });

  it("CI-2. propuesta: crear, rechazar, intento directo a aceptada, nueva revisión aceptada y ambas decisiones tras recargar", () => {
    const m = abrir();
    expect(m.ejecutar(cmd("cmd_ci2_crear", "crear-propuesta", P("prp_ci2"), 0, { organizacionId: org(3), importe: UYU(50000) })).estado).toBe("aplicado");
    expect(m.ejecutar(cmd("cmd_ci2_rech", "registrar-decision-comercial", P("prp_ci2"), 1, { revisionId: "rpc_ci2_crear", estado: "rechazada", motivo: "Supera el presupuesto" }, "act_revisor")).estado).toBe("aplicado");
    const antes = m.estado();
    expect(m.ejecutar(cmd("cmd_ci2_directo", "registrar-decision-comercial", P("prp_ci2"), 2, { revisionId: "rpc_ci2_crear", estado: "aceptada", motivo: null }, "act_revisor"))).toMatchObject({ codigo: "regla-incumplida" });
    esperarNegocioIntacto(m.estado(), antes);
    expect(m.ejecutar(cmd("cmd_ci2_rev", "crear-revision-propuesta", P("prp_ci2"), 2, { importe: UYU(42000) })).estado).toBe("aplicado");
    expect(m.ejecutar(cmd("cmd_ci2_acep", "registrar-decision-comercial", P("prp_ci2"), 3, { revisionId: "rpc_ci2_rev", estado: "aceptada", motivo: null }, "act_revisor")).estado).toBe("aplicado");
    const p = abrir().estado()!.propuestas.find((x) => x.id === "prp_ci2")!;
    expect(decisionesHistoricas(p).map((d) => [d.numero, d.estado, d.motivo, d.importe?.centesimos, d.creadaPor, d.registradaPor])).toEqual([
      [1, "rechazada", "Supera el presupuesto", 5000000, "act_operacion", "act_revisor"],
      [2, "aceptada", null, 4200000, "act_operacion", "act_revisor"],
    ]);
  });

  it("CI-3. cierre y ajuste: Finalizado tras aprobar; ajuste pendiente sin efectos; ajuste aprobado; historial completo", () => {
    const m = abrir();
    m.ejecutar(cmd("cmd_ci3_cierre", "crear-solicitud", S("sol_ci3_cierre"), 0, { partida: { entidad: O(3), versionPartida: 1 }, cambios: { tipo: "paso-a-finalizado" }, motivo: "Investigación entregada" }));
    expect(buscar(m, 3).etapa).toBe("trabajo-en-curso");
    m.ejecutar(cmd("cmd_ci3_aprueba", "decidir-solicitud", S("sol_ci3_cierre"), 1, { decision: "aprobada", motivo: null }, "act_revisor"));
    expect(buscar(m, 3)).toMatchObject({ etapa: "finalizado", version: 2 });
    const cerrada = buscar(m, 3);
    m.ejecutar(cmd("cmd_ci3_ajuste", "crear-solicitud", S("sol_ci3_ajuste"), 0, { partida: { entidad: O(3), versionPartida: 2 }, cambios: { tipo: "correccion", campos: { contactoRol: "Comisión Fiscal" } }, motivo: "Cambió la comisión de contacto" }));
    expect(buscar(m, 3)).toBe(cerrada);
    m.ejecutar(cmd("cmd_ci3_ajusta", "decidir-solicitud", S("sol_ci3_ajuste"), 1, { decision: "aprobada", motivo: "Confirmado" }, "act_revisor"));
    expect(buscar(m, 3)).toMatchObject({ etapa: "finalizado", contactoRol: "Comisión Fiscal", version: 3 });
    const e = abrir().estado()!;
    expect(historialDeRegistro(e, O(3) as never).map((ev) => [ev.efecto, ev.motivo, (ev.estadoAnterior as Organizacion).etapa])).toEqual([
      ["Cierre aplicado: paso a Finalizado", "Investigación entregada", "trabajo-en-curso"],
      ["Ajuste aplicado: contactoRol", "Cambió la comisión de contacto", "finalizado"],
    ]);
    expect(antecedentesDeSolicitud(e, "sol_ci3_ajuste").eventos.map((ev) => ev.efecto)).toEqual(["Solicitud de ajuste: contactoRol pendiente", "Ajuste aprobado", "Ajuste aplicado: contactoRol"]);
  });

  it("CI-4. archivo: fuera de las consultas activas, sin modificaciones y con antecedentes consultables", () => {
    const m = abrir();
    expect(m.ejecutar(cmd("cmd_ci4", "archivar-organizacion", O(7), 2, {})).estado).toBe("aplicado");
    const e = m.estado()!;
    expect(organizacionesActivas(e).map((o) => o.id)).not.toContain(org(7));
    expect(conteoPorEtapa(e).finalizado).toBe(1);
    const intentos = [
      cmd("cmd_ci4a", "editar-organizacion", O(7), 3, { campos: { contactoRol: "Otra" } }),
      cmd("cmd_ci4b", "cambiar-etapa", O(7), 3, { etapa: "consulta" }),
      cmd("cmd_ci4c", "registrar-contacto", O(7), 3, { fecha: HOY }),
      cmd("cmd_ci4d", "crear-solicitud", S("sol_ci4"), 0, { partida: { entidad: O(7), versionPartida: 3 }, cambios: { tipo: "correccion", campos: { localidad: "Otra" } }, motivo: "x" }),
      cmd("cmd_ci4e", "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "aprobada", motivo: null }, "act_revisor"),
      cmd("cmd_ci4f", "archivar-organizacion", O(7), 3, {}),
    ];
    for (const c of intentos) expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    esperarNegocioIntacto(m.estado(), e);
    expect(solicitudesDeOrganizacion(e, org(7)).map((x) => x.id)).toEqual([ID_SEMILLA.cierre7, ID_SEMILLA.ajuste7]);
    expect(historialDeRegistro(e, O(7) as never).map((ev) => ev.efecto)).toEqual(["Cierre aplicado: paso a Finalizado", "Organización archivada"]);
    expect(propuestasDeOrganizacion(e, org(1))).toHaveLength(1);
  });

  it("CI-5. fallo de persistencia: estado intacto, reintento con el mismo id y un único efecto", () => {
    const m = abrir();
    const antes = m.estado();
    const copia = almacen.get(CLAVE_PERSISTENCIA);
    fallosPendientes = 1;
    const c = cmd("cmd_ci5", "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "aprobada", motivo: null }, "act_revisor");
    expect(m.ejecutar(c).estado).toBe("fallo-persistencia");
    esperarNegocioIntacto(m.estado(), antes);
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(copia);
    expect(m.ejecutar(c).estado).toBe("aplicado");
    expect(m.ejecutar(c)).toMatchObject({ repetido: true });
    const g = guardado();
    expect(g.eventos.filter((ev) => ev.comandoId === "cmd_ci5")).toHaveLength(2);
    expect(g.organizaciones.find((o) => o.id === org(7))).toMatchObject({ contactoRol: "Secretaría de Administración", version: 3 });
  });

  it("CI-6. el Auditor no puede ejecutar ningún comando de escritura: todos rechazados sin modificaciones", () => {
    const m = abrir();
    const antes = almacen.get(CLAVE_PERSISTENCIA);
    const estado = m.estado();
    const todos: Copia[] = [
      cmd("cmd_ci6_1", "crear-organizacion", { tipo: "organizacion", id: "org_aud" }, 0, { nombre: "Auditor (ejemplo)", tipo: "gremial", localidad: null, contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: HOY }, "act_auditor"),
      cmd("cmd_ci6_2", "editar-organizacion", O(6), 1, { campos: { contactoRol: "Otra" } }, "act_auditor"),
      cmd("cmd_ci6_3", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor"),
      cmd("cmd_ci6_4", "registrar-contacto", O(5), 1, { fecha: HOY }, "act_auditor"),
      cmd("cmd_ci6_5", "archivar-organizacion", O(9), 1, {}, "act_auditor"),
      cmd("cmd_ci6_6", "crear-propuesta", P("prp_aud"), 0, { organizacionId: org(3), importe: null }, "act_auditor"),
      cmd("cmd_ci6_7", "crear-revision-propuesta", P("prp_semilla_01"), 1, { importe: null }, "act_auditor"),
      cmd("cmd_ci6_8", "registrar-decision-comercial", P("prp_semilla_02"), 1, { revisionId: "rpc_semilla_02_1", estado: "aceptada", motivo: null }, "act_auditor"),
      cmd("cmd_ci6_9", "crear-solicitud", S("sol_aud"), 0, { partida: { entidad: O(6), versionPartida: 1 }, cambios: { tipo: "paso-a-finalizado" }, motivo: "x" }, "act_auditor"),
      cmd("cmd_ci6_10", "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "aprobada", motivo: null }, "act_auditor"),
    ];
    expect(todos.map((c) => c.tipo).sort()).toEqual([...TIPOS_COMANDO].sort());
    for (const c of todos) expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    esperarNegocioIntacto(m.estado(), estado);
    // Fase 2.7.1: el negocio guardado no cambia; cada rechazo queda como registro técnico, una vez.
    const { antecedentesRechazados: _a, ...negocioAntes } = JSON.parse(antes!) as PersistenciaV2;
    const { antecedentesRechazados: tecnicos, ...negocioDespues } = guardado();
    void _a;
    expect(negocioDespues).toEqual(negocioAntes);
    expect(tecnicos.filter((r) => !r.sintetico).map((r) => r.comando.id)).toEqual(todos.map((c) => c.id));
    expect(escrituras).toBe(1); // solo la semilla
    expect(escriturasTecnicas).toBe(10);
  });
});
