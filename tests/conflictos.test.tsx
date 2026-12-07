// @vitest-environment jsdom
/**
 * Fase 4.1 · Conflictos de versión sin escrituras.
 *
 * Requisito del briefing: una operación con una revisión esperada distinta de la vigente produce un rechazo
 * explícito por conflicto, con las versiones esperada y actual, y NINGUNA escritura (tampoco técnica), sin
 * cambios en el estado confirmado, sin eventos, sin incrementar la revisión global y sin notificaciones.
 *
 * Instrumentación: el adaptador REAL de localStorage (`adaptadorLocalStorage`) envuelto en un contador que cuenta
 * ABSOLUTAMENTE TODAS las llamadas a `guardar` (de negocio, técnicas, correctas y fallidas), más espías sobre
 * `Storage.prototype.setItem`, `removeItem` y `clear`. No se distingue negocio de técnica: cualquier llamada cuenta.
 *
 * CV1…CV18 corresponden, en orden, a las pruebas 1…18 pedidas en la Fase 4.1.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda } from "@/estado/agenda";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla, ID_SEMILLA, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const AHORA = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(AHORA);
const HOY = "2026-12-04";
type Copia = Record<string, unknown>;

// ── Adaptador instrumentado: cuenta TODAS las llamadas a guardar ────────────────────────────────────────────
function instrumentado() {
  const cuenta = { guardar: 0 };
  let fallos = 0;
  const adaptador: AdaptadorPersistencia = {
    leer: (hoy) => adaptadorLocalStorage.leer(hoy),
    guardar: (estado, hoy): ResultadoEscritura => {
      cuenta.guardar++;
      if (fallos > 0) {
        fallos--;
        return { ok: false, motivo: "error-almacenamiento", detalle: "Cuota simulada agotada." } as ResultadoEscritura;
      }
      return adaptadorLocalStorage.guardar(estado, hoy);
    },
  };
  return { adaptador, cuenta, fallarProximas: (n: number) => (fallos = n) };
}

let setItem: ReturnType<typeof vi.spyOn>;
let removeItem: ReturnType<typeof vi.spyOn>;
let clear: ReturnType<typeof vi.spyOn>;
const escriturasReales = () => setItem.mock.calls.length + removeItem.mock.calls.length + clear.mock.calls.length;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = (): PersistenciaV2 => JSON.parse(crudo()!);

let desmontar: () => void = () => {};
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba (antes de instalar los espías); la app nunca usa clear()
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(RELOJ)));
  setItem = vi.spyOn(Storage.prototype, "setItem");
  removeItem = vi.spyOn(Storage.prototype, "removeItem");
  clear = vi.spyOn(Storage.prototype, "clear");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Copia inicial de la semilla en la clave (cada escenario parte de la misma copia; las pruebas miden diferencias). */
const sembrar = () => window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(RELOJ)));

function preparar() {
  const inst = instrumentado();
  const abrir = (): Motor => crearMotor({ adaptador: inst.adaptador, reloj: RELOJ });
  return { ...inst, abrir };
}

const O = (n: number) => ({ tipo: "organizacion", id: idOrganizacionSemilla(n) });
const S = (id: string) => ({ tipo: "solicitud", id });
const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: unknown, actor = "act_operacion"): Copia => ({
  id,
  tipo,
  entidad,
  actor,
  instante: AHORA,
  revisionEsperada: rev,
  datos,
});
const versionDe = (m: Motor, ref: { tipo: string; id: string }) =>
  ((m.estado()! as unknown as Record<string, { id: string; version: number }[]>)[
    ref.tipo === "organizacion" ? "organizaciones" : ref.tipo === "propuesta" ? "propuestas" : "solicitudes"
  ].find((r) => r.id === ref.id)!).version;
const editar = (id: string, n: number, rev: number, campos: Copia) => cmd(id, "editar-organizacion", O(n), rev, { campos });
const crearSolicitud = (id: string, solId: string, n: number, versionPartida: number, cambios: Copia, motivo = "Motivo de prueba") =>
  cmd(id, "crear-solicitud", S(solId), 0, { partida: { entidad: O(n), versionPartida }, cambios, motivo });
const decidir = (id: string, solId: string, rev: number, decision: "aprobada" | "rechazada") =>
  cmd(id, "decidir-solicitud", S(solId), rev, { decision, motivo: null }, "act_revisor");

/** Instantánea completa de todo lo que un conflicto NO debe tocar. */
function huella(m: Motor, cuenta: { guardar: number }) {
  return { crudo: crudo(), confirmado: m.estado(), guardar: cuenta.guardar, reales: escriturasReales() };
}
function expectSinHuella(antes: ReturnType<typeof huella>, m: Motor, cuenta: { guardar: number }) {
  expect(cuenta.guardar - antes.guardar).toBe(0); // ninguna llamada a guardar
  expect(escriturasReales() - antes.reales).toBe(0); // ninguna llamada a setItem/removeItem/clear
  expect(crudo()).toBe(antes.crudo); // la copia guardada, byte a byte
  expect(m.estado()).toBe(antes.confirmado); // el MISMO objeto confirmado (no se reemplazó)
}

/**
 * Los tres caminos que producen `conflicto-version`, cada uno preparado para que el comando final choque.
 * Devuelve el motor, el comando conflictivo y las versiones esperadas.
 */
function escenarios() {
  return {
    principal: () => {
      sembrar();
      const p = preparar();
      const m = p.abrir();
      expect(m.ejecutar(editar("cmd_cv_p0", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
      return { ...p, m, c: editar("cmd_cv_p1", 6, 1, { contactoRol: "Tesorería" }), esperada: 1, actual: 2 };
    },
    relacionada: () => {
      sembrar();
      const p = preparar();
      const m = p.abrir();
      expect(m.ejecutar(editar("cmd_cv_r0", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
      return {
        ...p,
        m,
        c: crearSolicitud("cmd_cv_r1", "sol_cv_r1", 6, 1, { tipo: "correccion", campos: { contactoRol: "Tesorería" } }),
        esperada: 1,
        actual: 2,
      };
    },
    correccion: () => {
      sembrar();
      const p = preparar();
      const m = p.abrir();
      expect(m.ejecutar(crearSolicitud("cmd_cv_c0", "sol_cv_c", 6, 1, { tipo: "correccion", campos: { contactoRol: "Tesorería" } })).estado).toBe("aplicado");
      expect(m.ejecutar(editar("cmd_cv_c1", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
      return { ...p, m, c: decidir("cmd_cv_c2", "sol_cv_c", 1, "aprobada"), esperada: 1, actual: 2 };
    },
    cierre: () => {
      sembrar();
      const p = preparar();
      const m = p.abrir();
      expect(m.ejecutar(crearSolicitud("cmd_cv_k0", "sol_cv_k", 6, 1, { tipo: "paso-a-finalizado" })).estado).toBe("aplicado");
      expect(m.ejecutar(cmd("cmd_cv_k1", "registrar-contacto", O(6), 1, { fecha: HOY })).estado).toBe("aplicado");
      return { ...p, m, c: decidir("cmd_cv_k2", "sol_cv_k", 1, "aprobada"), esperada: 1, actual: 2 };
    },
  };
}
const TODOS = Object.entries(escenarios());

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.1 · Conflictos de versión: cero escrituras", () => {
  it("CV1. conflicto del registro principal: cero escrituras", () => {
    const { m, c, cuenta } = escenarios().principal();
    const antes = huella(m, cuenta);
    expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "conflicto-version" });
    expectSinHuella(antes, m, cuenta);
  });

  it("CV2. conflicto de una entidad relacionada (partida de la solicitud): cero escrituras", () => {
    const { m, c, cuenta } = escenarios().relacionada();
    const antes = huella(m, cuenta);
    expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "conflicto-version" });
    expectSinHuella(antes, m, cuenta);
    expect(m.estado()!.solicitudes.some((s) => s.id === "sol_cv_r1")).toBe(false);
  });

  it("CV3. conflicto al decidir una solicitud desactualizada: cero escrituras", () => {
    const { m, c, cuenta } = escenarios().correccion();
    const antes = huella(m, cuenta);
    expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "conflicto-version" });
    expectSinHuella(antes, m, cuenta);
  });

  it("CV4. conflicto de corrección: estado confirmado intacto (organización y solicitud)", () => {
    const { m, c } = escenarios().correccion();
    const org = structuredClone(m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(6)));
    const sol = structuredClone(m.estado()!.solicitudes.find((s) => s.id === "sol_cv_c"));
    m.ejecutar(c);
    expect(m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(6))).toEqual(org);
    expect(m.estado()!.solicitudes.find((s) => s.id === "sol_cv_c")).toEqual(sol);
    expect(sol!.decision.estado).toBe("pendiente");
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))).toEqual(org);
  });

  it("CV5. conflicto de cierre: estado confirmado intacto (sin Finalizado)", () => {
    const { m, c, cuenta } = escenarios().cierre();
    const org = structuredClone(m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(6)));
    const antes = huella(m, cuenta);
    expect(m.ejecutar(c)).toMatchObject({ codigo: "conflicto-version" });
    expectSinHuella(antes, m, cuenta);
    expect(m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(6))).toEqual(org);
    expect(org!.etapa).not.toBe("finalizado");
    expect(m.estado()!.solicitudes.find((s) => s.id === "sol_cv_k")!.decision.estado).toBe("pendiente");
  });

  it("CV6. ningún evento nuevo (en los cuatro caminos)", () => {
    for (const [nombre, preparar] of TODOS) {
      const { m, c } = preparar();
      const eventos = m.estado()!.eventos;
      m.ejecutar(c);
      expect(m.estado()!.eventos, nombre).toBe(eventos);
      expect(guardado().eventos, nombre).toHaveLength(eventos.length);
    }
  });

  it("CV7. ningún incremento de la revisión global (en los cuatro caminos)", () => {
    for (const [nombre, preparar] of TODOS) {
      const { m, c } = preparar();
      const revision = m.estado()!.revision;
      m.ejecutar(c);
      expect(m.estado()!.revision, nombre).toBe(revision);
      expect(guardado().revision, nombre).toBe(revision);
    }
  });

  it("CV8. ningún antecedente rechazado nuevo (en los cuatro caminos)", () => {
    for (const [nombre, preparar] of TODOS) {
      const { m, c } = preparar();
      const antecedentes = m.estado()!.antecedentesRechazados;
      m.ejecutar(c);
      expect(m.estado()!.antecedentesRechazados, nombre).toBe(antecedentes);
      expect(guardado().antecedentesRechazados.some((r) => r.comando.id === c.id), nombre).toBe(false);
    }
  });

  it("CV9. ninguna notificación de estado confirmado (en los cuatro caminos)", () => {
    for (const [nombre, preparar] of TODOS) {
      const { m, c } = preparar();
      const fn = vi.fn();
      m.suscribir(fn);
      m.ejecutar(c);
      m.ejecutar(c); // tampoco al repetir
      expect(fn, nombre).not.toHaveBeenCalled();
    }
  });

  it("CV10. resultado explícito con las versiones esperada y actual (en los cuatro caminos)", () => {
    for (const [nombre, preparar] of TODOS) {
      const { m, c, esperada, actual } = preparar();
      const r = m.ejecutar(c);
      expect(r, nombre).toEqual({
        estado: "rechazado",
        codigo: "conflicto-version",
        detalle: expect.stringContaining(`se esperaba la versión ${esperada} y está en la ${actual}`),
        conflicto: { versionEsperada: esperada, versionActual: actual },
      });
      expect("registroPendiente" in r, nombre).toBe(false);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.1 · Idempotencia: persistida y recordada en la sesión", () => {
  it("CV11. repetir el mismo conflicto en la sesión: mismo resultado, sin escrituras y nunca se convierte en aplicado", () => {
    const p = preparar();
    const mm = p.abrir();
    // Revisión esperada POR DELANTE de la vigente (3 frente a 1): podría llegar a coincidir más adelante.
    const c = editar("cmd_cv11", 6, 3, { contactoRol: "Tesorería" });
    const r1 = mm.ejecutar(c);
    expect(r1).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 3, versionActual: 1 } });
    const antes = huella(mm, p.cuenta);
    expect(mm.ejecutar(c)).toBe(r1);
    expect(mm.ejecutar(structuredClone(c))).toBe(r1);
    expectSinHuella(antes, mm, p.cuenta);
    // La organización llega a la versión 3 en la misma sesión…
    expect(mm.ejecutar(editar("cmd_cv11_a", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
    expect(mm.ejecutar(editar("cmd_cv11_b", 6, 2, { localidad: "Salto" })).estado).toBe("aplicado");
    expect(versionDe(mm, O(6))).toBe(3);
    // …y repetir el comando conflictivo sigue devolviendo el conflicto recordado, sin escribir.
    const antes2 = huella(mm, p.cuenta);
    expect(mm.ejecutar(c)).toBe(r1);
    expectSinHuella(antes2, mm, p.cuenta);
  });

  it("CV12. mismo identificador con datos diferentes tras un conflicto: rechazo `id-reutilizado` sin escritura", () => {
    const { m, c, cuenta } = escenarios().principal();
    m.ejecutar(c);
    const antes = huella(m, cuenta);
    const otro = { ...c, datos: { campos: { contactoRol: "Otra cosa" } } };
    expect(m.ejecutar(otro)).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    const conVersionNueva = { ...c, revisionEsperada: 2 }; // tampoco vale «actualizar» la revisión con el mismo id
    expect(m.ejecutar(conVersionNueva)).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    expectSinHuella(antes, m, cuenta);
  });

  it("CV13. comando aplicado: misma idempotencia después de recargar, sin escrituras", () => {
    const p = preparar();
    const c = editar("cmd_cv13", 6, 1, { localidad: "Paysandú" });
    const r1 = p.abrir().ejecutar(c);
    expect(r1).toMatchObject({ estado: "aplicado", repetido: false });
    expect(p.cuenta.guardar).toBe(1);
    const recargado = p.abrir();
    const antes = huella(recargado, p.cuenta);
    expect(recargado.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: true, aplicado: (r1 as { aplicado: unknown }).aplicado });
    expect(recargado.ejecutar({ ...c, datos: { campos: { localidad: "Otra" } } })).toMatchObject({ codigo: "id-reutilizado" });
    expectSinHuella(antes, recargado, p.cuenta);
  });

  it("CV14. rechazo registrable que no es conflicto: se conserva el registro técnico anterior (una escritura) — testigo del contador", () => {
    const p = preparar();
    const c = cmd("cmd_cv14", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor");
    const m = p.abrir();
    const r1 = m.ejecutar(c);
    expect(r1).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    // El mismo contador que da 0 en los conflictos ve esta escritura técnica.
    expect(p.cuenta.guardar).toBe(1);
    expect(escriturasReales()).toBe(1);
    expect(guardado().antecedentesRechazados.filter((r) => r.comando.id === "cmd_cv14")).toHaveLength(1);
    // Tras recargar: mismo resultado registrado, sin escrituras.
    const recargado = p.abrir();
    const antes = huella(recargado, p.cuenta);
    expect(recargado.ejecutar(c)).toEqual(r1);
    expectSinHuella(antes, recargado, p.cuenta);
    // Si el registro técnico falla, sigue el mecanismo de reintento del registro (R-16 sin cambios).
    const c2 = cmd("cmd_cv14b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor");
    p.fallarProximas(1);
    expect(recargado.ejecutar(c2)).toMatchObject({ codigo: "sin-permiso", registroPendiente: { detalle: "Cuota simulada agotada." } });
    expect(recargado.ejecutar(c2)).toEqual({ estado: "rechazado", codigo: "sin-permiso", detalle: expect.any(String) });
    expect(guardado().antecedentesRechazados.filter((r) => r.comando.id === "cmd_cv14b")).toHaveLength(1);
  });

  it("CV15. fallo de persistencia: se reintenta con el mismo identificador", () => {
    const p = preparar();
    const m = p.abrir();
    const c = editar("cmd_cv15", 6, 1, { localidad: "Paysandú" });
    const crudoAntes = crudo();
    p.fallarProximas(1);
    expect(m.ejecutar(c)).toEqual({ estado: "fallo-persistencia", comandoId: "cmd_cv15", detalle: "Cuota simulada agotada." });
    expect(crudo()).toBe(crudoAntes);
    expect(versionDe(m, O(6))).toBe(1);
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: false });
    expect(p.cuenta.guardar).toBe(2); // el intento fallido y el correcto
    expect(versionDe(m, O(6))).toBe(2);
  });

  it("CV16. conflicto no persistido tras recargar: se reevalúa (comportamiento documentado)", () => {
    // a) Revisión esperada ANTERIOR a la vigente (el caso del briefing): tras recargar vuelve a ser conflicto,
    //    siempre, porque las versiones solo crecen. Sin escrituras en ninguna de las dos sesiones.
    const { m, c, cuenta, abrir } = escenarios().principal();
    const r1 = m.ejecutar(c);
    const recargado = abrir();
    const antes = huella(recargado, cuenta);
    expect(recargado.ejecutar(c)).toEqual(r1);
    expectSinHuella(antes, recargado, cuenta);
    // b) LIMITACIÓN: revisión esperada POR DELANTE de la vigente. No hay registro persistido del conflicto, así
    //    que, si tras recargar la versión llegó a coincidir, el mismo comando se aplica. La idempotencia de los
    //    conflictos NO está garantizada entre recargas.
    const p = preparar();
    const adelantado = editar("cmd_cv16b", 5, 3, { contactoRol: "Tesorería" });
    expect(p.abrir().ejecutar(adelantado)).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 3, versionActual: 1 } });
    const m2 = p.abrir();
    expect(m2.ejecutar(editar("cmd_cv16_a", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    expect(m2.ejecutar(editar("cmd_cv16_c", 5, 2, { localidad: "Durazno" })).estado).toBe("aplicado");
    expect(p.abrir().ejecutar(adelantado)).toMatchObject({ estado: "aplicado", repetido: false });
  });

  it("CV18. adaptación de las pruebas anteriores sin pérdida de cobertura: secuencia de rechazos de PE1/N5", () => {
    const p = preparar();
    const m = p.abrir();
    const antes = { eventos: guardado().eventos, revision: guardado().revision, organizaciones: guardado().organizaciones };
    m.ejecutar(cmd("cmd_cv18a", "cambiar-etapa", O(6), 1, { etapa: "finalizado" })); // datos
    m.ejecutar(cmd("cmd_cv18b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor")); // permiso
    const llamadas = p.cuenta.guardar;
    m.ejecutar(cmd("cmd_cv18c", "registrar-contacto", O(6), 4, { fecha: HOY })); // conflicto
    expect(p.cuenta.guardar).toBe(llamadas); // el conflicto no llama a guardar
    m.ejecutar(cmd("cmd_cv18d", "decidir-solicitud", S(ID_SEMILLA.correccion4), 2, { decision: "aprobada", motivo: null }, "act_revisor")); // regla
    // Los tres rechazos registrables siguen escribiendo su registro técnico (uno cada uno); el conflicto, ninguno.
    expect(p.cuenta.guardar).toBe(3);
    const despues = guardado();
    expect(despues.antecedentesRechazados.filter((r) => !r.sintetico).map((r) => [r.comando.id, r.codigo])).toEqual([
      ["cmd_cv18a", "datos-invalidos"],
      ["cmd_cv18b", "sin-permiso"],
      ["cmd_cv18d", "regla-incumplida"],
    ]);
    expect(despues.eventos).toEqual(antes.eventos);
    expect(despues.revision).toBe(antes.revision);
    expect(despues.organizaciones).toEqual(antes.organizaciones);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.1 · Interfaz", () => {
  const nombreAccesible = (el: Element) => {
    const copia = el.cloneNode(true) as Element;
    copia.querySelectorAll('[aria-hidden="true"], .sr-only').forEach((n) => n.remove());
    return copia.textContent?.trim();
  };
  const boton = (c: ParentNode, t: string) => [...c.querySelectorAll("button")].find((b) => nombreAccesible(b) === t);
  const clic = (el: Element | null | undefined) => {
    if (!el) throw new Error("elemento inexistente");
    act(() => (el as HTMLElement).click());
  };

  it("CV17. la interfaz conserva el borrador, muestra el conflicto sin escribir y solo reenvía tras revisar, con id y revisión nuevos", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    const ejecutar = vi.spyOn(agenda, "ejecutar");
    const notificado = vi.fn();
    agenda.suscribir(notificado);

    clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${idOrganizacionSemilla(6)}"]`));
    clic(boton(c, "Editar datos"));
    escribir(c.querySelector<HTMLInputElement>("#editar-nombre")!, "Sindicato de la Salud (borrador)");
    // Otra operación cambia la organización mientras el formulario está abierto.
    act(() => {
      expect(agenda.ejecutar(editar("cmd_cv17_ajeno", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
    });
    ejecutar.mockClear();
    notificado.mockClear();
    const reales = escriturasReales();
    const copia = crudo();

    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    const primero = ejecutar.mock.calls[0][0] as { id: string; revisionEsperada: number };
    expect(primero.revisionEsperada).toBe(1);
    expect(ejecutar.mock.results[0].value).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 1, versionActual: 2 } });
    expect(c.querySelector('[role="alert"]')?.textContent).toContain("otra persona cambió esta organización");
    expect(c.querySelector<HTMLInputElement>("#editar-nombre")!.value).toBe("Sindicato de la Salud (borrador)");
    expect(escriturasReales()).toBe(reales); // cero escrituras en el almacenamiento
    expect(crudo()).toBe(copia);
    expect(notificado).not.toHaveBeenCalled(); // ninguna notificación de estado confirmado
    expect(boton(c, "Probá de nuevo")).toBeUndefined(); // un conflicto no se «reintenta»

    // Confirmar otra vez SIN revisar: mismo comando (mismo id y la revisión antigua), conflicto recordado, sin escribir.
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    const repetido = ejecutar.mock.calls[1][0] as { id: string; revisionEsperada: number };
    expect(repetido.id).toBe(primero.id);
    expect(repetido.revisionEsperada).toBe(1); // la revisión esperada no se actualiza en silencio
    expect(escriturasReales()).toBe(reales);

    // Revisión explícita del estado actualizado y nueva confirmación: id nuevo y revisión vigente.
    clic(boton(c, "Revisá los datos"));
    expect(c.querySelector<HTMLInputElement>("#editar-nombre")!.value).toBe("Sindicato de la Salud (borrador)");
    expect(c.querySelector<HTMLInputElement>("#editar-localidad")!.value).toBe("Paysandú");
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    const nuevo = ejecutar.mock.calls[2][0] as { id: string; revisionEsperada: number };
    expect(nuevo.id).not.toBe(primero.id);
    expect(nuevo.revisionEsperada).toBe(2);
    expect(ejecutar.mock.results[2].value).toMatchObject({ estado: "aplicado" });
    expect(escriturasReales()).toBe(reales + 1); // solo la operación aplicada escribe
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))).toMatchObject({ version: 3, localidad: "Paysandú" });
  });
});
