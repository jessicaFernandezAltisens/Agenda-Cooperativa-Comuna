// @vitest-environment jsdom
/**
 * Fase 4.2 · Idempotencia y recuperación: R-8 (opción A) y R-16 (opciones 1 y 3).
 *
 * Instrumentación: adaptador REAL de localStorage envuelto en un contador que distingue LLAMADAS a `guardar`
 * (todas: de negocio, técnicas y fallidas) de ESCRITURAS COMPLETADAS (guardado confirmado). En la interfaz,
 * espía sobre `Storage.prototype.setItem`.
 *
 * RC1…RC16 = pruebas 1…16 de R-8; RP1…RP22 = pruebas 1…22 de R-16 (sección 7 del encargo).
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { INTERVALO_CALENDARIO_MS } from "@/estado/calendario";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { diasSinContacto } from "@/lib/seguimiento";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";
import { cerrarSesion, entrar } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const MEDIODIA = "2026-12-04T15:00:00.000Z"; // 12:00 del 4/12 en Montevideo
const ANTES = "2026-12-05T02:59:00.000Z"; // 23:59 del 4/12
const DESPUES = "2026-12-05T03:01:00.000Z"; // 00:01 del 5/12
type Copia = Record<string, unknown>;

function relojMovil(inicio = MEDIODIA) {
  let t = new Date(inicio);
  const reloj: Reloj = { ahora: () => new Date(t) };
  return { reloj, mover: (i: string) => (t = new Date(i)) };
}

// ── Adaptador instrumentado ───────────────────────────────────────────────────────────────────────────────────
function instrumentado() {
  const cuenta = { llamadas: 0, completadas: 0 };
  let fallos = 0;
  const adaptador: AdaptadorPersistencia = {
    leer: (hoy) => adaptadorLocalStorage.leer(hoy),
    guardar: (estado, hoy): ResultadoEscritura => {
      cuenta.llamadas++;
      if (fallos > 0) {
        fallos--;
        return { ok: false, motivo: "error-almacenamiento", detalle: "Cuota simulada agotada." } as ResultadoEscritura;
      }
      const r = adaptadorLocalStorage.guardar(estado, hoy);
      if (r.ok) cuenta.completadas++;
      return r;
    },
  };
  return { adaptador, cuenta, fallarProximas: (n: number) => (fallos = n) };
}

let setItem: ReturnType<typeof vi.spyOn>;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = (): PersistenciaV2 => JSON.parse(crudo()!);
let desmontar: () => void = () => {};
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la app nunca usa clear()
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(MEDIODIA))));
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function preparar(inicio = MEDIODIA) {
  const inst = instrumentado();
  const tiempo = relojMovil(inicio);
  const abrir = (): Motor => crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj });
  return { ...inst, ...tiempo, abrir };
}
const O = (n: number) => ({ tipo: "organizacion", id: idOrganizacionSemilla(n) });
const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: unknown, actor = "act_operacion", instante = ANTES): Copia => ({
  id, tipo, entidad, actor, instante, revisionEsperada: rev, datos,
});
const contacto = (id: string, n: number, rev: number, fecha: string, instante = ANTES) => cmd(id, "registrar-contacto", O(n), rev, { fecha }, "act_operacion", instante);
const editar = (id: string, n: number, rev: number, campos: Copia) => cmd(id, "editar-organizacion", O(n), rev, { campos });
const orgDe = (m: Motor, n: number) => m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(n))!;
const tecnicos = (e: PersistenciaV2) => e.antecedentesRechazados.filter((r) => !r.sintetico);
/** Rechazo definitivo de negocio: cambiar a la etapa en que ya está (organización 6 está en Consulta). */
const yaEnConsulta = (id: string, rev = 1) => cmd(id, "cambiar-etapa", O(6), rev, { etapa: "consulta" });

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-8: reintento de «Registrar contacto» después de medianoche", () => {
  function falloAntesDeMedianoche() {
    const p = preparar(ANTES);
    const m = p.abrir();
    const c = contacto("cmd_rc", 6, 1, "2026-12-04");
    p.fallarProximas(1);
    const r1 = m.ejecutar(c);
    return { ...p, m, c, r1 };
  }

  it("RC1. el contacto se inicia antes de medianoche con la fecha de ese día", () => {
    const { m, c } = falloAntesDeMedianoche();
    expect(c).toMatchObject({ instante: ANTES, datos: { fecha: "2026-12-04" } });
    expect(orgDe(m, 6).fechaUltimoContacto).not.toBe("2026-12-04");
  });

  it("RC2. el guardado falla antes de medianoche: estado confirmado intacto, una llamada y ninguna escritura completada", () => {
    const { m, r1, cuenta } = falloAntesDeMedianoche();
    const antes = guardado();
    expect(r1).toEqual({ estado: "fallo-persistencia", comandoId: "cmd_rc", detalle: "Cuota simulada agotada." });
    expect(cuenta).toEqual({ llamadas: 1, completadas: 0 });
    expect(m.estado()!.revision).toBe(antes.revision);
    expect(orgDe(m, 6).version).toBe(1);
  });

  it("RC3. el reintento después de medianoche con el mismo identificador se aplica", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: false, aplicado: { comando: { id: "cmd_rc" } } });
  });

  it("RC4. se ejecuta exactamente el comando original (id, datos e instante), aunque el reenvío traiga otro instante", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    const r = m.ejecutar({ ...c, instante: DESPUES }); // mismos datos: el instante no cuenta para «mismos datos»
    expect(r.estado).toBe("aplicado");
    expect((r as { aplicado: { comando: unknown } }).aplicado.comando).toEqual(c);
  });

  it("RC5. la fecha del contacto conserva el día del intento original", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    m.ejecutar(c);
    expect(orgDe(m, 6).fechaUltimoContacto).toBe("2026-12-04");
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))!.fechaUltimoContacto).toBe("2026-12-04");
  });

  it("RC6. el evento confirmado registra el instante REAL de confirmación (distinto de la fecha del contacto)", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    m.ejecutar(c);
    const evento = guardado().eventos.at(-1)!;
    expect(evento).toMatchObject({ comandoId: "cmd_rc", instante: DESPUES, efecto: "Contacto registrado" });
    expect((evento.estadoNuevo as { fechaUltimoContacto: string }).fechaUltimoContacto).toBe("2026-12-04");
  });

  it("RC7. un único efecto confirmado", () => {
    const { m, c, mover, cuenta } = falloAntesDeMedianoche();
    const eventos = guardado().eventos.length;
    mover(DESPUES);
    m.ejecutar(c);
    m.ejecutar(c);
    expect(guardado().eventos.filter((e) => e.comandoId === "cmd_rc")).toHaveLength(1);
    expect(guardado().eventos).toHaveLength(eventos + 1);
    expect(cuenta).toEqual({ llamadas: 2, completadas: 1 });
  });

  it("RC8. fallos consecutivos (antes y después de medianoche) conservan el comando y su día; luego se recupera", () => {
    const p = preparar(ANTES);
    const m = p.abrir();
    const c = contacto("cmd_rc8", 6, 1, "2026-12-04");
    p.fallarProximas(3);
    expect(m.ejecutar(c).estado).toBe("fallo-persistencia");
    p.mover(DESPUES);
    expect(m.ejecutar(c).estado).toBe("fallo-persistencia");
    p.mover("2026-12-05T15:00:00.000Z");
    expect(m.ejecutar(c).estado).toBe("fallo-persistencia");
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado" });
    expect(orgDe(m, 6).fechaUltimoContacto).toBe("2026-12-04");
    expect(p.cuenta).toEqual({ llamadas: 4, completadas: 1 });
  });

  it("RC9. un comando NUEVO con fecha anterior se rechaza (no hereda la fecha de referencia de otro)", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    const nuevo = { ...c, id: "cmd_rc9_nuevo" };
    expect(m.ejecutar(nuevo)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(m.ejecutar(contacto("cmd_rc9_otro", 6, 1, "2026-12-03"))).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(orgDe(m, 6).version).toBe(1);
    // El reintento legítimo sigue funcionando.
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado" });
  });

  it("RC10. el mismo identificador con datos diferentes se rechaza sin escrituras", () => {
    const { m, c, mover, cuenta } = falloAntesDeMedianoche();
    mover(DESPUES);
    const llamadas = cuenta.llamadas;
    expect(m.ejecutar({ ...c, datos: { fecha: "2026-12-05" } })).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    expect(m.ejecutar({ ...c, revisionEsperada: 2 })).toMatchObject({ codigo: "id-reutilizado" });
    expect(cuenta.llamadas).toBe(llamadas);
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado" }); // el original sigue disponible
  });

  it("RC11. conflicto de versión durante el reintento: se devuelve sin escrituras", () => {
    const { m, c, mover, cuenta } = falloAntesDeMedianoche();
    expect(m.ejecutar(editar("cmd_rc11_ajeno", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
    mover(DESPUES);
    const llamadas = cuenta.llamadas;
    const copia = crudo();
    const r = m.ejecutar(c);
    expect(r).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 1, versionActual: 2 } });
    expect(m.ejecutar(c)).toBe(r); // recordado en la sesión
    expect(cuenta.llamadas).toBe(llamadas);
    expect(crudo()).toBe(copia);
  });

  it("RC12. el reintento revalida el estado vigente y no reutiliza un estado candidato anterior", () => {
    // a) Estado vigente: si la organización se archivó entretanto, el reintento se rechaza.
    const a = falloAntesDeMedianoche();
    expect(a.m.ejecutar(cmd("cmd_rc12_arch", "archivar-organizacion", O(6), 1, {})).estado).toBe("aplicado");
    a.mover(DESPUES);
    expect(a.m.ejecutar({ ...a.c, revisionEsperada: 1 })).toMatchObject({ estado: "rechazado" });
    expect(orgDe(a.m, 6).fechaUltimoContacto).not.toBe("2026-12-04");
    // b) Otra operación cambió la revisión global: el reintento calcula de nuevo (revisión vigente + 1).
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(MEDIODIA))));
    const b = falloAntesDeMedianoche();
    const rev0 = b.m.estado()!.revision;
    expect(b.m.ejecutar(editar("cmd_rc12_otra", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    b.mover(DESPUES);
    const r = b.m.ejecutar(b.c);
    expect(r).toMatchObject({ estado: "aplicado", aplicado: { revision: rev0 + 2 } });
    // c) Permisos: la regla del perfil se vuelve a comprobar (un actor sin permiso no puede «aprovechar» el id).
    expect(b.m.ejecutar({ ...b.c, id: "cmd_rc12_aud", actor: "act_auditor" })).toMatchObject({ codigo: "sin-permiso" });
  });

  it("RC13. repetir después de confirmar no escribe", () => {
    const { m, c, mover, cuenta } = falloAntesDeMedianoche();
    mover(DESPUES);
    const r1 = m.ejecutar(c);
    const llamadas = cuenta.llamadas;
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: true, aplicado: (r1 as { aplicado: unknown }).aplicado });
    expect(cuenta.llamadas).toBe(llamadas);
  });

  it("RC14. tras recargar se conserva el resultado confirmado (idempotencia persistida)", () => {
    const { m, c, mover, cuenta, abrir } = falloAntesDeMedianoche();
    mover(DESPUES);
    const r1 = m.ejecutar(c);
    const llamadas = cuenta.llamadas;
    const recargado = abrir();
    expect(recargado.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: true, aplicado: (r1 as { aplicado: unknown }).aplicado });
    expect(recargado.ejecutar({ ...c, datos: { fecha: "2026-12-05" } })).toMatchObject({ codigo: "id-reutilizado" });
    expect(cuenta.llamadas).toBe(llamadas);
  });

  it("RC15. los días sin contacto se calculan respecto a la fecha original: 1, no 0 (sin alterar indicadores)", () => {
    const { m, c, mover } = falloAntesDeMedianoche();
    mover(DESPUES);
    m.ejecutar(c);
    expect(diasSinContacto(orgDe(m, 6), "2026-12-05")).toBe(1);
    expect(diasSinContacto(orgDe(m, 6), "2026-12-04")).toBe(0);
  });

  it("RC16. flujo completo desde la interfaz: fallo, borrador y reintento con el mismo comando tras medianoche", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { reloj, mover } = relojMovil(ANTES);
    const agenda = crearAgenda({ reloj });
    const c = montar(agenda, "operacion");
    const ejecutar = vi.spyOn(agenda, "ejecutar");
    clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${idOrganizacionSemilla(6)}"]`));
    const ficha = () => c.querySelector("[data-ficha]")!;
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    clic(ficha().querySelector('[data-accion="registrar-contacto"]'));
    expect(ficha().querySelector('[role="alert"]')?.textContent).toBe("No pudimos guardar el contacto. Probá de nuevo.");
    mover(DESPUES);
    clic([...ficha().querySelectorAll("button")].find((b) => b.textContent === "Probá de nuevo"));
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]); // mismo id, instante y fecha
    expect(ejecutar.mock.calls[1][0]).toMatchObject({ datos: { fecha: "2026-12-04" } });
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado" });
    expect(c.textContent).toContain("Contacto registrado con la fecha en que lo intentaste: 04/12/2026.");
    expect(c.textContent).not.toContain("Último contacto: hoy.");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS)); // el calendario de la pantalla pasa al día 5
    expect(ficha().textContent).toContain("1 día (límite: 30)");
    const accion = ficha().querySelector<HTMLButtonElement>('[data-accion="registrar-contacto"]')!;
    expect(accion.textContent).toBe("Registrar contacto"); // no es «hoy»: se puede registrar el contacto de hoy
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
  });
});

// ── Montaje de la app ────────────────────────────────────────────────────────────────────────────────────────
function montar(agenda: Agenda, perfil: "operacion" | "revisor" | "auditor") {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const raiz = createRoot(c);
  act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => raiz.unmount());
  entrar(c, { perfil });
  return c;
}
const clic = (el: Element | null | undefined) => {
  if (!el) throw new Error("elemento inexistente");
  act(() => (el as HTMLElement).click());
};

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-16: rechazos con registro técnico pendiente", () => {
  function pendiente(id = "cmd_rp") {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    const r = m.ejecutar(yaEnConsulta(id));
    return { ...p, m, r };
  }

  it("RP1. un rechazo cuyo registro técnico falla queda pendiente en memoria", () => {
    const { m, r, cuenta } = pendiente();
    expect(r).toEqual({ estado: "rechazado", codigo: "regla-incumplida", detalle: "La organización ya está en Consulta.", registroPendiente: { detalle: "Cuota simulada agotada." } });
    expect(cuenta).toEqual({ llamadas: 1, completadas: 0 });
    expect(m.rechazosPendientes()).toBe(1);
    expect(tecnicos(guardado())).toEqual([]);
  });

  it("RP2. repetirlo en la sesión no reevalúa el negocio", () => {
    const { m, cuenta } = pendiente();
    // La organización cambia (la escritura incorpora el pendiente): reevaluar daría conflicto, no el rechazo original.
    expect(m.ejecutar(cmd("cmd_rp2_etapa", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" })).estado).toBe("aplicado");
    const llamadas = cuenta.llamadas;
    expect(m.ejecutar(yaEnConsulta("cmd_rp"))).toEqual({ estado: "rechazado", codigo: "regla-incumplida", detalle: "La organización ya está en Consulta." });
    expect(cuenta.llamadas).toBe(llamadas);
  });

  it("RP3. fallos consecutivos del adaptador: cada reintento es una llamada y nada se completa hasta que sale bien", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(3);
    for (let i = 0; i < 3; i++) expect(m.ejecutar(yaEnConsulta("cmd_rp3"))).toHaveProperty("registroPendiente");
    expect(p.cuenta).toEqual({ llamadas: 3, completadas: 0 });
    expect(m.rechazosPendientes()).toBe(1);
    expect(m.ejecutar(yaEnConsulta("cmd_rp3"))).not.toHaveProperty("registroPendiente");
    expect(p.cuenta).toEqual({ llamadas: 4, completadas: 1 });
    expect(m.rechazosPendientes()).toBe(0);
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rp3"]);
  });

  it("RP4. reutilizar el identificador con otros datos: `id-reutilizado` sin escrituras", () => {
    const { m, cuenta } = pendiente();
    expect(m.ejecutar({ ...yaEnConsulta("cmd_rp"), datos: { etapa: "en-pausa" } })).toMatchObject({ codigo: "id-reutilizado" });
    expect(cuenta.llamadas).toBe(1);
    expect(m.rechazosPendientes()).toBe(1);
  });

  it("RP5. el rechazo pendiente se incorpora a la siguiente operación válida", () => {
    const { m } = pendiente();
    expect(m.ejecutar(editar("cmd_rp5", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    expect(tecnicos(guardado()).map((a) => [a.comando.id, a.codigo])).toEqual([["cmd_rp", "regla-incumplida"]]);
    expect(m.rechazosPendientes()).toBe(0);
  });

  it("RP5b. también se incorpora al registro técnico de OTRO rechazo (escritura autorizada), en una sola llamada", () => {
    const { m, cuenta } = pendiente();
    const r = m.ejecutar(cmd("cmd_rp5b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor"));
    expect(r).toEqual({ estado: "rechazado", codigo: "sin-permiso", detalle: expect.any(String) });
    expect(cuenta).toEqual({ llamadas: 2, completadas: 1 });
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rp", "cmd_rp5b"]);
    expect(m.rechazosPendientes()).toBe(0);
  });

  it("RP6. una única llamada a guardar para esa operación", () => {
    const { m, cuenta } = pendiente();
    m.ejecutar(editar("cmd_rp6", 5, 1, { localidad: "Florida" }));
    expect(cuenta).toEqual({ llamadas: 2, completadas: 1 }); // el intento fallido del registro + la operación
  });

  it("RP7. se conservan el comando original, su resultado y el instante del rechazo", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    const original = yaEnConsulta("cmd_rp7");
    const r = m.ejecutar(original);
    p.mover("2026-12-04T18:00:00.000Z"); // la operación que lo incorpora ocurre más tarde
    m.ejecutar(editar("cmd_rp7_op", 5, 1, { localidad: "Florida" }));
    const a = tecnicos(guardado())[0];
    expect(a).toEqual({ comando: original, codigo: "regla-incumplida", detalle: (r as { detalle: string }).detalle, sintetico: false, registradoEn: MEDIODIA });
    const { registroPendiente: _, ...sinPendiente } = r as Record<string, unknown>;
    expect(m.ejecutar(original)).toEqual(sinPendiente);
  });

  it("RP8. sin eventos ficticios", () => {
    const { m } = pendiente();
    const eventos = guardado().eventos.length;
    m.ejecutar(editar("cmd_rp8", 5, 1, { localidad: "Florida" }));
    expect(guardado().eventos).toHaveLength(eventos + 1);
    expect(guardado().eventos.at(-1)!.comandoId).toBe("cmd_rp8");
    expect(guardado().eventos.some((e) => e.comandoId === "cmd_rp")).toBe(false);
  });

  it("RP9. sin incrementos adicionales de la revisión global", () => {
    const { m } = pendiente();
    const revision = guardado().revision;
    m.ejecutar(editar("cmd_rp9", 5, 1, { localidad: "Florida" }));
    expect(guardado().revision).toBe(revision + 1);
  });

  it("RP10. varios rechazos pendientes, sin duplicados", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(2);
    m.ejecutar(yaEnConsulta("cmd_rp10a"));
    m.ejecutar(cmd("cmd_rp10b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor"));
    expect(m.rechazosPendientes()).toBe(2);
    m.ejecutar(editar("cmd_rp10_op", 5, 1, { localidad: "Florida" }));
    m.ejecutar(editar("cmd_rp10_op2", 5, 2, { localidad: "Durazno" }));
    m.ejecutar(yaEnConsulta("cmd_rp10a")); // reenvío: ya registrado, no se duplica
    // Un rechazo nuevo (con escritura propia) tampoco vuelve a incluir a los ya registrados.
    m.ejecutar(cmd("cmd_rp10c", "cambiar-etapa", O(6), 1, { etapa: "consulta" }));
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rp10a", "cmd_rp10b", "cmd_rp10c"]);
  });

  it("RP11. falla el guardado de la operación que incorpora antecedentes: nada cambia", () => {
    const { m, fallarProximas } = pendiente();
    const copia = crudo();
    fallarProximas(1);
    expect(m.ejecutar(editar("cmd_rp11", 5, 1, { localidad: "Florida" })).estado).toBe("fallo-persistencia");
    expect(crudo()).toBe(copia);
    expect(orgDe(m, 5).version).toBe(1);
  });

  it("RP12. después de ese fallo se conservan todos los pendientes", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(3);
    m.ejecutar(yaEnConsulta("cmd_rp12a"));
    m.ejecutar(cmd("cmd_rp12b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor"));
    expect(m.ejecutar(editar("cmd_rp12", 5, 1, { localidad: "Florida" })).estado).toBe("fallo-persistencia");
    expect(m.rechazosPendientes()).toBe(2);
    expect(tecnicos(guardado())).toEqual([]);
  });

  it("RP13. recuperación posterior mediante una escritura correcta", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(2);
    m.ejecutar(yaEnConsulta("cmd_rp13"));
    m.ejecutar(editar("cmd_rp13_op", 5, 1, { localidad: "Florida" })); // falla
    expect(m.ejecutar(editar("cmd_rp13_op", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado"); // mismo id: reintento
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rp13"]);
    expect(m.rechazosPendientes()).toBe(0);
    expect(p.cuenta).toEqual({ llamadas: 3, completadas: 1 });
  });

  it("RP14. recargar después de persistir los antecedentes: mismo resultado y ninguna llamada", () => {
    const { m, r, cuenta, abrir } = pendiente();
    m.ejecutar(editar("cmd_rp14", 5, 1, { localidad: "Florida" }));
    const recargado = abrir();
    const llamadas = cuenta.llamadas;
    const { registroPendiente: _, ...sinPendiente } = r as Record<string, unknown>;
    expect(recargado.ejecutar(yaEnConsulta("cmd_rp"))).toEqual(sinPendiente);
    expect(cuenta.llamadas).toBe(llamadas);
    expect(recargado.rechazosPendientes()).toBe(0);
  });

  it("RP15. R-16g: el alta rechazada por nombre duplicado ya no se aplica tras renombrar y recargar", () => {
    const p = preparar();
    const m = p.abrir();
    const nombre5 = orgDe(m, 5).nombre;
    const alta = cmd("cmd_rp15", "crear-organizacion", { tipo: "organizacion", id: "org_rp15" }, 0, {
      nombre: nombre5, tipo: "gremial", localidad: "Florida", contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: "2026-12-04",
    });
    p.fallarProximas(1);
    expect(m.ejecutar(alta)).toHaveProperty("registroPendiente");
    // La misma escritura que cambia la condición (otro registro) incorpora el rechazo pendiente.
    expect(m.ejecutar(editar("cmd_rp15_ren", 5, 1, { nombre: "Otro nombre (ejemplo)" })).estado).toBe("aplicado");
    const r = p.abrir().ejecutar(alta);
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(guardado().organizaciones.some((o) => o.id === "org_rp15")).toBe(false);
  });

  it("RP16. R-16e (riesgo residual, R-16-2 no autorizada): sin ningún guardado correcto antes de recargar, se reevalúa y puede aplicarse", () => {
    const p = preparar();
    const c = contacto("cmd_rp16", 6, 1, "2026-12-05", MEDIODIA); // fecha futura el día 4: datos-invalidos
    p.fallarProximas(1);
    expect(p.abrir().ejecutar(c)).toMatchObject({ codigo: "datos-invalidos", registroPendiente: expect.anything() });
    p.mover("2026-12-05T15:00:00.000Z"); // recarga al día siguiente: la memoria de la sesión se perdió
    expect(p.abrir().ejecutar(c)).toMatchObject({ estado: "aplicado" }); // LIMITACIÓN documentada
  });

  it("RP17. conflicto de versión con antecedentes pendientes: cero llamadas (no se aprovecha para persistirlos)", () => {
    const { m, cuenta } = pendiente();
    const copia = crudo();
    expect(m.ejecutar(editar("cmd_rp17", 5, 7, { localidad: "Florida" }))).toMatchObject({ codigo: "conflicto-version" });
    expect(cuenta.llamadas).toBe(1);
    expect(crudo()).toBe(copia);
    expect(m.rechazosPendientes()).toBe(1);
  });

  it("RP18. repetición idempotente o id reutilizado con pendientes: cero llamadas", () => {
    const p = preparar();
    const m = p.abrir();
    expect(m.ejecutar(editar("cmd_rp18_ok", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_rp18"));
    const llamadas = p.cuenta.llamadas;
    expect(m.ejecutar(editar("cmd_rp18_ok", 5, 1, { localidad: "Florida" }))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(m.ejecutar(editar("cmd_rp18_ok", 5, 1, { localidad: "Otra" }))).toMatchObject({ codigo: "id-reutilizado" });
    expect(p.cuenta.llamadas).toBe(llamadas);
    expect(m.rechazosPendientes()).toBe(1);
  });

  it("RP19. el aviso de salida se activa con un pendiente y se desactiva al guardarlo", () => {
    const agenda = crearAgenda({ reloj: relojFijo(MEDIODIA) });
    const c = montar(agenda, "operacion");
    const salida = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(c.querySelector("[data-rechazos-pendientes]")).toBeNull();
    expect(salida()).toBe(false);
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => {
      agenda.ejecutar(yaEnConsulta("cmd_rp19"));
    });
    const aviso = c.querySelector("[data-rechazos-pendientes]")!;
    expect(aviso.getAttribute("role")).toBe("status");
    expect(aviso.textContent).toContain("Hay 1 rechazo que todavía no pudimos registrar.");
    expect(aviso.textContent).toContain("Si cerrás o recargás la página ahora, puede perderse.");
    expect(aviso.textContent).toContain("no siempre lo hace");
    expect(salida()).toBe(true);
    const escrituras = setItem.mock.calls.length;
    expect(salida()).toBe(true); // el aviso no escribe nada
    expect(setItem.mock.calls.length).toBe(escrituras);
    act(() => {
      agenda.ejecutar(editar("cmd_rp19_op", 5, 1, { localidad: "Florida" }));
    });
    expect(c.querySelector("[data-rechazos-pendientes]")).toBeNull();
    expect(salida()).toBe(false);
  });

  it("RP20. cerrar sesión y cambiar de perfil no pierde los pendientes", () => {
    const agenda = crearAgenda({ reloj: relojFijo(MEDIODIA) });
    const c = montar(agenda, "operacion");
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => {
      agenda.ejecutar(yaEnConsulta("cmd_rp20"));
    });
    cerrarSesion(c);
    expect(agenda.rechazosPendientes()).toBe(1);
    expect(c.querySelector("[data-rechazos-pendientes]")).not.toBeNull(); // también en la pantalla de acceso
    entrar(c, { perfil: "revisor" });
    expect(agenda.rechazosPendientes()).toBe(1);
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    act(() => {
      agenda.ejecutar(editar("cmd_rp20_op", 5, 1, { localidad: "Florida" }));
    });
    expect(agenda.rechazosPendientes()).toBe(0);
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rp20"]);
  });

  it("RP21. ninguna clave adicional de almacenamiento, ni sessionStorage ni cookies", () => {
    const { m } = pendiente();
    m.ejecutar(editar("cmd_rp21", 5, 1, { localidad: "Florida" }));
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
    expect(setItem.mock.calls.every(([k]) => k === CLAVE_PERSISTENCIA)).toBe(true);
  });

  it("RP22. LIMITACIÓN: si se pierde la memoria sin ningún guardado correcto, el rechazo nunca persistido no se recupera", () => {
    const { abrir } = pendiente();
    const recargado = abrir(); // recarga: la memoria de la sesión desaparece
    expect(recargado.rechazosPendientes()).toBe(0);
    expect(tecnicos(guardado())).toEqual([]);
    // Sin cambios de condiciones, la reevaluación da el mismo rechazo (y ahora sí se registra).
    expect(recargado.ejecutar(yaEnConsulta("cmd_rp"))).toEqual({ estado: "rechazado", codigo: "regla-incumplida", detalle: "La organización ya está en Consulta." });
  });
});
