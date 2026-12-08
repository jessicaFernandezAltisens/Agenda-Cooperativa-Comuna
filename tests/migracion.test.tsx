// @vitest-environment jsdom
/**
 * Fase 4.3 · Migración v1 → v2.
 *
 * Fixtures sintéticas aisladas (sin modificar el catálogo de la semilla):
 * - `v1DeLaSemilla()`: el formato v1 del briefing — las MISMAS entidades de la semilla, sin eventos ni comandos.
 * - `v1Rica()`: organizaciones con versiones > 1, una ARCHIVADA, una propuesta rechazada con revisión posterior
 *   aceptada (importes históricos) y solicitudes pendiente y rechazada.
 * Almacenamiento: localStorage de jsdom con espía sobre `setItem` (todas las escrituras) y una clave ajena que no se toca.
 * MG1…MG35 = pruebas 1…35 de la sección 8 del encargo.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda } from "@/estado/agenda";
import { migrarV1aV2 } from "@/lib/migracion";
import { CLAVE_PERSISTENCIA, guardarMigracion, leerEstado } from "@/lib/storage";
import { validarV1, validarV2 } from "@/lib/validacion";
import { adaptadorLocalStorage } from "@/motor/persistencia";
import { relojFijo } from "@/motor/reloj";
import { inicializarAlmacen } from "@/semilla/inicializacion";
import { generarSemilla } from "@/semilla/semilla";
import type { PersistenciaV1, PersistenciaV2 } from "@/types/persistencia";
import { entrar } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const AHORA = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(AHORA);
const HOY = "2026-12-04";
const T = (f: string) => `${f}T12:00:00.000Z`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;

function v1DeLaSemilla(): PersistenciaV1 {
  const s = generarSemilla(RELOJ);
  return { schemaVersion: 1, organizaciones: s.organizaciones, propuestas: s.propuestas, solicitudes: s.solicitudes } as PersistenciaV1;
}

function v1Rica(): Copia {
  return {
    schemaVersion: 1,
    organizaciones: [
      { id: "org_mig_a", version: 3, nombre: "Sindicato Migrado (ejemplo)", tipo: "sindicato", localidad: "Salto", contactoRol: "Secretaría General",
        areaTrabajo: "formacion", etapa: "propuesta-enviada", fechaUltimoContacto: "2026-11-20", creadaEn: T("2026-09-01"), archivadaEn: null },
      { id: "org_mig_b", version: 2, nombre: "Cooperativa Archivada (ejemplo)", tipo: "cooperativa-primer-grado", localidad: null, contactoRol: "Presidencia",
        areaTrabajo: "investigacion", etapa: "en-pausa", fechaUltimoContacto: "2026-10-05", creadaEn: T("2026-08-15"), archivadaEn: T("2026-11-15") },
      { id: "org_mig_c", version: 1, nombre: "Gremial de Prueba (ejemplo)", tipo: "gremial", localidad: "Rivera", contactoRol: "Tesorería",
        areaTrabajo: "formacion", etapa: "consulta", fechaUltimoContacto: "2026-12-01", creadaEn: T("2026-11-28"), archivadaEn: null },
    ],
    propuestas: [
      {
        id: "prp_mig_a", version: 3, organizacionId: "org_mig_a", creadaPor: "act_operacion", creadaEn: T("2026-10-01"),
        revisiones: [
          { id: "rpc_mig_1", numero: 1, revisionAnteriorId: null, importe: { moneda: "UYU", centesimos: 1850050 }, creadaPor: "act_operacion", creadaEn: T("2026-10-01"),
            decision: { estado: "rechazada", registradaPor: "act_revisor", registradaEn: T("2026-10-10"), motivo: "Supera el presupuesto anual" } },
          { id: "rpc_mig_2", numero: 2, revisionAnteriorId: "rpc_mig_1", importe: { moneda: "UYU", centesimos: 1600000 }, creadaPor: "act_operacion", creadaEn: T("2026-10-15"),
            decision: { estado: "aceptada", registradaPor: "act_revisor", registradaEn: T("2026-10-20"), motivo: null } },
        ],
      },
    ],
    solicitudes: [
      { id: "sol_mig_a", version: 1, partida: { entidad: { tipo: "organizacion", id: "org_mig_a" }, versionPartida: 3 },
        cambios: { tipo: "correccion", campos: { localidad: "Paysandú" } }, motivo: "Se mudaron", creadaPor: "act_operacion", creadaEn: T("2026-11-25"),
        decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null } },
      { id: "sol_mig_b", version: 2, partida: { entidad: { tipo: "organizacion", id: "org_mig_c" }, versionPartida: 1 },
        cambios: { tipo: "paso-a-finalizado" }, motivo: "Terminó el acompañamiento", creadaPor: "act_operacion", creadaEn: T("2026-11-29"),
        decision: { estado: "rechazada", decisor: "act_revisor", decididaEn: T("2026-11-30"), motivo: "Falta el informe final" } },
    ],
  };
}

let setItem: ReturnType<typeof vi.spyOn>;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = (): PersistenciaV2 => JSON.parse(crudo()!);
const escriturasClave = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
let desmontar: () => void = () => {};
function guardar(texto: string) {
  window.localStorage.setItem(CLAVE_PERSISTENCIA, texto);
  setItem.mockClear();
}
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la app nunca usa clear()
  window.localStorage.setItem("otra-app:datos", "intacto");
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});
const fallarUnaVez = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });
const idsDe = (e: Copia) => ({
  organizaciones: e.organizaciones.map((o: Copia) => o.id),
  propuestas: e.propuestas.map((p: Copia) => p.id),
  revisiones: e.propuestas.flatMap((p: Copia) => p.revisiones.map((r: Copia) => r.id)),
  solicitudes: e.solicitudes.map((s: Copia) => s.id),
});
function migrarGuardada(v1: Copia) {
  guardar(JSON.stringify(v1));
  return inicializarAlmacen(adaptadorLocalStorage, RELOJ);
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.3 · Migración v1 → v2: conservación", () => {
  it("MG1. una copia v1 válida (la semilla en v1 y una v1 rica) se migra", () => {
    expect(validarV1(v1DeLaSemilla(), HOY)).toEqual({ ok: true });
    expect(validarV1(v1Rica(), HOY)).toEqual({ ok: true });
    for (const v1 of [v1DeLaSemilla(), v1Rica()]) {
      const r = migrarGuardada(v1);
      expect(r.estado).toBe("migrado");
      expect(leerEstado(HOY).estado).toBe("valida");
      expect(validarV2(guardado(), HOY)).toEqual({ ok: true });
    }
  });

  it("MG2. se conservan exactamente los identificadores (y su orden)", () => {
    for (const v1 of [v1DeLaSemilla(), v1Rica()]) {
      migrarGuardada(v1);
      expect(idsDe(guardado())).toEqual(idsDe(v1));
    }
  });

  it("MG3. se conservan las cantidades de entidades", () => {
    const v1 = v1Rica();
    migrarGuardada(v1);
    const g = guardado();
    expect([g.organizaciones.length, g.propuestas.length, g.solicitudes.length]).toEqual([3, 1, 2]);
    const s = v1DeLaSemilla();
    migrarGuardada(s);
    expect([guardado().organizaciones.length, guardado().propuestas.length, guardado().solicitudes.length]).toEqual([
      s.organizaciones.length, s.propuestas.length, s.solicitudes.length,
    ]);
  });

  it("MG4. se conservan las referencias entre registros", () => {
    migrarGuardada(v1Rica());
    const g = guardado() as Copia;
    expect(g.propuestas[0].organizacionId).toBe("org_mig_a");
    expect(g.propuestas[0].revisiones[1].revisionAnteriorId).toBe("rpc_mig_1");
    expect(g.solicitudes.map((s: Copia) => [s.partida.entidad.id, s.partida.versionPartida])).toEqual([["org_mig_a", 3], ["org_mig_c", 1]]);
  });

  it("MG5. se conservan las versiones individuales", () => {
    migrarGuardada(v1Rica());
    const g = guardado() as Copia;
    expect(g.organizaciones.map((o: Copia) => o.version)).toEqual([3, 2, 1]);
    expect(g.propuestas[0].version).toBe(3);
    expect(g.solicitudes.map((s: Copia) => s.version)).toEqual([1, 2]);
  });

  it("MG6. se conservan los importes históricos (en centésimos, sin recalcular)", () => {
    migrarGuardada(v1Rica());
    const g = guardado() as Copia;
    expect(g.propuestas[0].revisiones.map((r: Copia) => r.importe)).toEqual([
      { moneda: "UYU", centesimos: 1850050 },
      { moneda: "UYU", centesimos: 1600000 },
    ]);
  });

  it("MG7. se conservan las fechas e instantes", () => {
    const v1 = v1Rica();
    migrarGuardada(v1);
    const g = guardado() as Copia;
    expect(g.organizaciones.map((o: Copia) => [o.fechaUltimoContacto, o.creadaEn, o.archivadaEn])).toEqual(
      v1.organizaciones.map((o: Copia) => [o.fechaUltimoContacto, o.creadaEn, o.archivadaEn]),
    );
    expect(g.propuestas[0].revisiones.map((r: Copia) => [r.creadaEn, r.decision.registradaEn])).toEqual([
      [T("2026-10-01"), T("2026-10-10")],
      [T("2026-10-15"), T("2026-10-20")],
    ]);
  });

  it("MG8. se conservan las etapas", () => {
    migrarGuardada(v1Rica());
    expect((guardado() as Copia).organizaciones.map((o: Copia) => o.etapa)).toEqual(["propuesta-enviada", "en-pausa", "consulta"]);
  });

  it("MG9. se conservan las organizaciones archivadas", () => {
    migrarGuardada(v1Rica());
    expect((guardado() as Copia).organizaciones.filter((o: Copia) => o.archivadaEn !== null).map((o: Copia) => o.id)).toEqual(["org_mig_b"]);
  });

  it("MG10. se conservan las propuestas y sus decisiones", () => {
    const v1 = v1Rica();
    migrarGuardada(v1);
    expect((guardado() as Copia).propuestas).toEqual(v1.propuestas);
  });

  it("MG11. se conservan las solicitudes existentes (pendiente y rechazada)", () => {
    const v1 = v1Rica();
    migrarGuardada(v1);
    expect((guardado() as Copia).solicitudes).toEqual(v1.solicitudes);
  });

  it("MG12. schemaVersion igual a 2", () => {
    migrarGuardada(v1Rica());
    expect(guardado().schemaVersion).toBe(2);
  });

  it("MG13. revision igual a 1", () => {
    migrarGuardada(v1Rica());
    expect(guardado().revision).toBe(1);
  });

  it("MG14. eventos vacíos", () => {
    migrarGuardada(v1Rica());
    expect(guardado().eventos).toEqual([]);
  });

  it("MG15. comandos aplicados vacíos", () => {
    migrarGuardada(v1Rica());
    expect(guardado().comandosAplicados).toEqual([]);
  });

  it("MG16. antecedentes rechazados vacíos (colección exigida por el v2 vigente)", () => {
    migrarGuardada(v1DeLaSemilla());
    expect(guardado().antecedentesRechazados).toEqual([]);
  });

  it("MG17. sin eventos, comandos ni antecedentes ficticios: la copia es exactamente las entidades + lo exigido", () => {
    const v1 = v1Rica();
    migrarGuardada(v1);
    expect(guardado()).toEqual({
      schemaVersion: 2,
      revision: 1,
      organizaciones: v1.organizaciones,
      propuestas: v1.propuestas,
      solicitudes: v1.solicitudes,
      eventos: [],
      comandosAplicados: [],
      antecedentesRechazados: [],
    });
    expect(Object.keys(guardado()).sort()).toEqual(
      ["antecedentesRechazados", "comandosAplicados", "eventos", "organizaciones", "propuestas", "revision", "schemaVersion", "solicitudes"],
    );
  });

  it("MG18. la transformación no modifica la copia original (ni comparte objetos con ella)", () => {
    const original = v1Rica();
    const antes = JSON.stringify(original);
    const congelar = (o: Copia): Copia => {
      Object.values(o).forEach((v) => v && typeof v === "object" && congelar(v));
      return Object.freeze(o);
    };
    const v2 = migrarV1aV2(congelar(original));
    expect(JSON.stringify(original)).toBe(antes);
    expect(v2.organizaciones[0]).not.toBe(original.organizaciones[0]);
    expect(v2.propuestas[0].revisiones[0].importe).not.toBe(original.propuestas[0].revisiones[0].importe);
    expect(migrarV1aV2(original)).toEqual(v2); // determinista
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.3 · Migración v1 → v2: rechazos sin escrituras ni reseed", () => {
  function rechazada(texto: string) {
    guardar(texto);
    const r = inicializarAlmacen(adaptadorLocalStorage, RELOJ);
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(texto);
    return r;
  }
  const lectura = () => leerEstado(HOY);

  it("MG19. identificadores duplicados: rechazo íntegro", () => {
    const v1 = v1Rica();
    v1.solicitudes[1].id = "sol_mig_a";
    expect(rechazada(JSON.stringify(v1))).toEqual({ estado: "no-utilizable", lectura: "invalida" });
    expect(lectura()).toMatchObject({ motivo: "ids-duplicados" });
  });

  it("MG20. referencias inexistentes: rechazo íntegro", () => {
    const v1 = v1Rica();
    v1.propuestas[0].organizacionId = "org_no_existe";
    expect(rechazada(JSON.stringify(v1)).estado).toBe("no-utilizable");
    expect(lectura()).toMatchObject({ motivo: "referencia-inexistente" });
  });

  it("MG21. campos obligatorios inválidos o ausentes: rechazo íntegro", () => {
    for (const romper of [(v: Copia) => delete v.organizaciones[0].etapa, (v: Copia) => (v.organizaciones[1].version = 0), (v: Copia) => delete v.solicitudes]) {
      const v1 = v1Rica();
      romper(v1);
      expect(rechazada(JSON.stringify(v1)).estado).toBe("no-utilizable");
    }
  });

  it("MG22. JSON truncado: rechazo íntegro", () => {
    expect(rechazada(JSON.stringify(v1Rica()).slice(0, 200))).toEqual({ estado: "no-utilizable", lectura: "invalida" });
    expect(lectura()).toMatchObject({ motivo: "json-invalido" });
  });

  it("MG23. versión desconocida: se conserva intacta", () => {
    expect(rechazada(JSON.stringify({ ...v1Rica(), schemaVersion: 3 }))).toEqual({ estado: "no-utilizable", lectura: "formato-desconocido" });
  });

  it("MG24. una copia válida vacía se conserva (v2: sin escribir; v1: migra a v2 vacía), sin reseed", () => {
    const v2Vacia = JSON.stringify({ schemaVersion: 2, revision: 0, organizaciones: [], propuestas: [], solicitudes: [], eventos: [], comandosAplicados: [], antecedentesRechazados: [] });
    guardar(v2Vacia);
    expect(inicializarAlmacen(adaptadorLocalStorage, RELOJ).estado).toBe("existente");
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(v2Vacia);
    const r = migrarGuardada({ schemaVersion: 1, organizaciones: [], propuestas: [], solicitudes: [] });
    expect(r.estado).toBe("migrado");
    expect(guardado()).toMatchObject({ schemaVersion: 2, revision: 1, organizaciones: [], propuestas: [], solicitudes: [] });
  });

  it("MG25. una migración correcta hace UNA sola escritura", () => {
    migrarGuardada(v1Rica());
    expect(escriturasClave()).toBe(1);
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("MG26. una migración inválida hace CERO escrituras (también si se intenta guardar a mano una candidata ajena)", () => {
    rechazada(JSON.stringify({ ...v1Rica(), propuestas: "x" }));
    // guardarMigracion solo reemplaza la v1 de la que se derivó la candidata.
    guardar(JSON.stringify(v1Rica()));
    const ajena = migrarV1aV2(v1DeLaSemilla());
    expect(guardarMigracion(ajena, HOY)).toMatchObject({ ok: false, motivo: "copia-protegida" });
    const invalida = { ...migrarV1aV2(v1Rica()), revision: -1 } as PersistenciaV2;
    expect(guardarMigracion(invalida, HOY)).toMatchObject({ ok: false });
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(JSON.stringify(v1Rica()));
    // Sobre una copia que YA es v2 (migrada antes), una nueva «migración» no escribe.
    const yaMigrada = JSON.stringify(migrarV1aV2(v1Rica()));
    guardar(yaMigrada);
    expect(guardarMigracion(migrarV1aV2(v1Rica()), HOY)).toMatchObject({ ok: false, motivo: "copia-protegida" });
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(yaMigrada);
  });

  it("MG29. ningún reseed automático (inválida, desconocida, truncada, fallo de guardado)", () => {
    const semilla = generarSemilla(RELOJ).organizaciones.map((o) => o.id);
    for (const texto of ["{\"schemaVersion\":1,", JSON.stringify({ schemaVersion: 5 }), JSON.stringify({ ...v1Rica(), organizaciones: null })]) {
      rechazada(texto);
    }
    guardar(JSON.stringify(v1Rica()));
    fallarUnaVez();
    expect(inicializarAlmacen(adaptadorLocalStorage, RELOJ).estado).toBe("fallo-migracion");
    expect(JSON.parse(crudo()!).organizaciones.some((o: Copia) => semilla.includes(o.id))).toBe(false);
  });

  it("MG35. copia v1 con fechas incompatibles con el reloj: se conserva intacta, sin migrar; se migra al corregirlo", () => {
    const v1 = v1Rica();
    v1.organizaciones[2].fechaUltimoContacto = "2026-12-05";
    guardar(JSON.stringify(v1));
    expect(inicializarAlmacen(adaptadorLocalStorage, relojFijo("2026-12-04T15:00:00.000Z"))).toEqual({ estado: "no-utilizable", lectura: "invalida" });
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(JSON.stringify(v1));
    expect(inicializarAlmacen(adaptadorLocalStorage, relojFijo("2026-12-05T15:00:00.000Z")).estado).toBe("migrado");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.3 · Migración: fallo, recuperación y arranque", () => {
  it("MG27. si falla el adaptador, la copia v1 queda intacta y no hay motor", () => {
    const texto = JSON.stringify(v1Rica());
    guardar(texto);
    fallarUnaVez();
    const agenda = crearAgenda({ reloj: RELOJ });
    agenda.iniciar();
    expect(agenda.instantanea()).toEqual({ fase: "fallo-migracion", detalle: "El navegador no permitió guardar." });
    expect(crudo()).toBe(texto);
    expect(agenda.ejecutar({ id: "cmd_mg27", tipo: "registrar-contacto", entidad: { tipo: "organizacion", id: "org_mig_c" }, actor: "act_operacion", instante: AHORA, revisionEsperada: 1, datos: { fecha: HOY } }))
      .toMatchObject({ estado: "no-disponible" });
    expect(escriturasClave()).toBe(1); // el intento fallido
  });

  it("MG28. el reintento explícito vuelve a leer, valida y migra", () => {
    guardar(JSON.stringify(v1Rica()));
    fallarUnaVez();
    const agenda = crearAgenda({ reloj: RELOJ });
    agenda.iniciar();
    expect(agenda.instantanea().fase).toBe("fallo-migracion");
    agenda.reintentar();
    expect(agenda.instantanea()).toMatchObject({ fase: "lista", origen: "migrado" });
    expect(escriturasClave()).toBe(2); // un intento fallido + uno correcto
    expect(guardado().schemaVersion).toBe(2);
    // Si entretanto la copia se vuelve inválida, el reintento NO migra (vuelve a validar).
    const roto = JSON.stringify({ ...v1Rica(), organizaciones: 1 });
    guardar(JSON.stringify(v1Rica()));
    fallarUnaVez();
    const otra = crearAgenda({ reloj: RELOJ });
    otra.iniciar(); // falla el guardado de la migración
    expect(otra.instantanea().fase).toBe("fallo-migracion");
    guardar(roto); // la copia cambia antes del reintento
    otra.reintentar();
    expect(otra.instantanea()).toEqual({ fase: "no-utilizable", motivo: "invalida" });
    expect(crudo()).toBe(roto);
  });

  it("MG30. al recargar no se repite la migración", () => {
    guardar(JSON.stringify(v1Rica()));
    crearAgenda({ reloj: RELOJ }).iniciar();
    const copia = crudo();
    setItem.mockClear();
    const recargada = crearAgenda({ reloj: RELOJ });
    recargada.iniciar();
    expect(recargada.instantanea()).toMatchObject({ fase: "lista", origen: "existente" });
    expect(escriturasClave()).toBe(0);
    expect(crudo()).toBe(copia);
  });

  it("MG31. el motor solo existe después del guardado correcto de la copia v2", () => {
    guardar(JSON.stringify(v1Rica()));
    fallarUnaVez();
    const agenda = crearAgenda({ reloj: RELOJ });
    agenda.iniciar();
    expect(agenda.instantanea().fase).not.toBe("lista");
    expect(agenda.rechazosPendientes()).toBe(0);
    expect(agenda.ejecutar({}).estado).toBe("no-disponible");
    agenda.reintentar();
    const f = agenda.instantanea();
    expect(f.fase).toBe("lista");
    expect(f.fase === "lista" && f.estado).toEqual(guardado());
  });

  it("MG32. las operaciones posteriores funcionan: revisión 2, versiones que continúan e historial coherente", () => {
    guardar(JSON.stringify(v1Rica()));
    const agenda = crearAgenda({ reloj: RELOJ });
    agenda.iniciar();
    const r = agenda.ejecutar({ id: "cmd_mg32", tipo: "registrar-contacto", entidad: { tipo: "organizacion", id: "org_mig_a" }, actor: "act_operacion", instante: AHORA, revisionEsperada: 3, datos: { fecha: HOY } });
    expect(r).toMatchObject({ estado: "aplicado", aplicado: { revision: 2 } });
    const g = guardado();
    expect(g.revision).toBe(2);
    expect(g.comandosAplicados.map((a) => [a.comando.id, a.revision])).toEqual([["cmd_mg32", 2]]);
    expect(g.eventos[0]).toMatchObject({ versionAnterior: 3, versionNueva: 4, revisionGlobal: 2 });
    expect(validarV2(g, HOY)).toEqual({ ok: true });
    // Y una decisión sobre la solicitud migrada pendiente (Revisor ≠ creador).
    const d = agenda.ejecutar({ id: "cmd_mg32b", tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: "sol_mig_a" }, actor: "act_revisor", instante: AHORA, revisionEsperada: 1, datos: { decision: "rechazada", motivo: "Sin respaldo" } });
    expect(d).toMatchObject({ estado: "aplicado" });
  });

  it("MG33. clave única: solo agenda-comuna:estado, y la clave ajena queda intacta", () => {
    migrarGuardada(v1Rica());
    expect(Object.keys(window.localStorage).sort()).toEqual([CLAVE_PERSISTENCIA, "otra-app:datos"].sort());
    expect(window.localStorage.getItem("otra-app:datos")).toBe("intacto");
    expect(setItem.mock.calls.every(([k]) => k === CLAVE_PERSISTENCIA)).toBe(true);
  });

  it("MG34. acceso local: nada se lee ni migra antes de entrar; al entrar se migra y se informa", () => {
    const texto = JSON.stringify(v1Rica());
    guardar(texto);
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    expect(c.querySelector("#clave-acceso")).not.toBeNull();
    expect(agenda.instantanea().fase).toBe("iniciando");
    expect(crudo()).toBe(texto);
    expect(escriturasClave()).toBe(0);
    entrar(c, { perfil: "operacion" });
    const aviso = c.querySelector("[data-datos-migrados]")!;
    expect(aviso.getAttribute("role")).toBe("status");
    expect(aviso.textContent).toContain("Actualizamos los datos guardados al formato nuevo.");
    expect(c.textContent).toContain("Sindicato Migrado (ejemplo)");
    expect(escriturasClave()).toBe(1);
  });

  it("MG27b. interfaz: fallo de guardado con mensaje y «Probar de nuevo» explícito; sin éxito antes de guardar", () => {
    const texto = JSON.stringify(v1Rica());
    guardar(texto);
    fallarUnaVez();
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    const alerta = c.querySelector('main [role="alert"]')!;
    expect(alerta.textContent).toContain("No pudimos actualizar los datos guardados");
    expect(alerta.textContent).toContain("No los modificamos ni los borramos.");
    expect(c.querySelector("[data-datos-migrados]")).toBeNull();
    expect(crudo()).toBe(texto);
    const boton = [...c.querySelectorAll("main button")].find((b) => b.textContent === "Probar de nuevo") as HTMLButtonElement;
    expect(boton).toBeDefined();
    act(() => boton.click());
    expect(c.querySelector("[data-datos-migrados]")).not.toBeNull();
    expect(guardado().schemaVersion).toBe(2);
  });
});
