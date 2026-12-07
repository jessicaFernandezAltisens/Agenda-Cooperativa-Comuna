// @vitest-environment jsdom
/**
 * Fase 4.2 · Correcciones de la validación complementaria.
 * - Incidencias 1 y 2: aviso fijo (`sticky`) y región accesible `role="status"` siempre montada.
 * - Incidencia 3: incorporación INDIVIDUAL de los antecedentes pendientes (uno inválido no bloquea a los demás).
 * - R-23 (nuevo): retroceso del reloj del sistema. SOLO reproducción (sin solución implementada).
 *
 * Antecedentes inválidos (mecanismo aislado de prueba, sin funciones de manipulación en producción): un reloj
 * inyectado que, en el momento del rechazo, marca el año 10000. Ese «hoy» invalida la copia, así que el registro
 * técnico falla y queda pendiente con `registradoEn` = "+010000-…", que tampoco es un instante válido cuando el reloj
 * vuelve a la normalidad: ese pendiente no puede incorporarse.
 *
 * VC1…VC15 = pruebas 1…15 de la sección 6 del encargo.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const MEDIODIA = "2026-12-04T15:00:00.000Z";
const ANIO_10000 = "+010000-01-01T15:00:00.000Z";
type Copia = Record<string, unknown>;

function relojMovil(inicio = MEDIODIA) {
  let t = new Date(inicio);
  const reloj: Reloj = { ahora: () => new Date(t) };
  return { reloj, mover: (i: string) => (t = new Date(i)) };
}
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
  document.body.innerHTML = "";
  document.documentElement.style.scrollPaddingTop = "";
});

function preparar() {
  const inst = instrumentado();
  const tiempo = relojMovil();
  const abrir = (): Motor => crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj });
  return { ...inst, ...tiempo, abrir };
}
const O = (n: number) => ({ tipo: "organizacion", id: idOrganizacionSemilla(n) });
const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: unknown, actor = "act_operacion"): Copia => ({
  id, tipo, entidad, actor, instante: MEDIODIA, revisionEsperada: rev, datos,
});
const editar = (id: string, n: number, rev: number, campos: Copia) => cmd(id, "editar-organizacion", O(n), rev, { campos });
const yaEnConsulta = (id: string) => cmd(id, "cambiar-etapa", O(6), 1, { etapa: "consulta" });
const sinPermiso = (id: string) => cmd(id, "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor");
const tecnicos = (e: PersistenciaV2) => e.antecedentesRechazados.filter((r) => !r.sintetico);
const idsTecnicos = () => tecnicos(guardado()).map((a) => a.comando.id);

/** Deja un pendiente INVÁLIDO (no incorporable): rechazo con el reloj en el año 10000. Ninguna llamada a guardar. */
function pendienteInvalido(ejecutar: (c: Copia) => unknown, mover: (i: string) => void, id = "cmd_inv") {
  mover(ANIO_10000);
  const r = ejecutar(yaEnConsulta(id)) as { registroPendiente?: { detalle: string } };
  mover(MEDIODIA);
  expect(r.registroPendiente?.detalle).toMatch(/^Registro de rechazo inválido/);
  return r;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · Aviso de pendientes: región accesible permanente y franja fija", () => {
  function montar(agenda: Agenda) {
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    return c;
  }
  const region = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-region-pendientes]")!;
  const fallarUnaVez = () =>
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });

  it("VC1. la región accesible existe ANTES de que aparezca el aviso, vacía, sin ocultarse ni aria-hidden", () => {
    const c = montar(crearAgenda({ reloj: relojFijo(MEDIODIA) }));
    const r = region(c);
    expect(r).not.toBeNull();
    expect(r.getAttribute("role")).toBe("status");
    expect(r.getAttribute("aria-live")).toBe("polite");
    expect(r.getAttribute("aria-atomic")).toBe("true");
    expect(r.hasAttribute("aria-hidden")).toBe(false);
    expect(r.hidden).toBe(false);
    expect(r.style.display).toBe("");
    expect(r.textContent).toBe("");
    expect(r.hasAttribute("data-rechazos-pendientes")).toBe(false);
    // Es la primera región de la página: está montada fuera de la sesión, antes del contenido.
    expect(c.querySelector('[role="status"]')).toBe(r);
  });

  it("VC2. el contenido accesible se actualiza en la MISMA región al subir y bajar la cantidad, sin repeticiones", () => {
    const { reloj, mover } = relojMovil();
    const agenda = crearAgenda({ reloj });
    const c = montar(agenda);
    const r = region(c);
    const cambios: string[] = [];
    const observador = new MutationObserver(() => cambios.push(r.textContent ?? ""));
    observador.observe(r, { childList: true, subtree: true, characterData: true });
    fallarUnaVez();
    act(() => {
      agenda.ejecutar(yaEnConsulta("cmd_vc2a"));
    });
    expect(region(c)).toBe(r);
    expect(r.textContent).toContain("Hay 1 rechazo que todavía no pudimos registrar.");
    act(() => {
      pendienteInvalido((x) => agenda.ejecutar(x), mover, "cmd_vc2b");
    });
    expect(r.textContent).toContain("Hay 2 rechazos que todavía no pudimos registrar.");
    // Re-renderizados sin cambio de cantidad: ningún cambio en la región (sin anuncios repetidos).
    const antes = cambios.length;
    act(() => {
      agenda.ejecutar(cmd("cmd_vc2_conf", "editar-organizacion", O(5), 9, { campos: { localidad: "X" } })); // conflicto
    });
    escribir(c.querySelector<HTMLInputElement>("[data-filtros] input")!, "coop");
    expect(cambios.length).toBe(antes);
    // Baja de 2 a 1: el válido se incorpora; el inválido sigue pendiente.
    act(() => {
      agenda.ejecutar(editar("cmd_vc2_op", 5, 1, { localidad: "Florida" }));
    });
    expect(region(c)).toBe(r);
    expect(r.textContent).toContain("Hay 1 rechazo que todavía no pudimos registrar.");
    observador.disconnect();
  });

  it("VC3. sin pendientes no queda contenido visible ni estilos de franja", () => {
    const agenda = crearAgenda({ reloj: relojFijo(MEDIODIA) });
    const c = montar(agenda);
    fallarUnaVez();
    act(() => {
      agenda.ejecutar(yaEnConsulta("cmd_vc3"));
    });
    expect(region(c).className).toContain("sticky");
    expect(region(c).className).toContain("top-0");
    expect(document.documentElement.style.scrollPaddingTop).not.toBe("");
    act(() => {
      agenda.ejecutar(editar("cmd_vc3_op", 5, 1, { localidad: "Florida" }));
    });
    const r = region(c);
    expect(r.textContent).toBe("");
    expect(r.className).toBe("");
    expect(r.hasAttribute("data-rechazos-pendientes")).toBe(false);
    expect(document.documentElement.style.scrollPaddingTop).toBe("");
  });

  it("VC4. aparecer y desaparecer no mueve el foco ni borra lo escrito", () => {
    const agenda = crearAgenda({ reloj: relojFijo(MEDIODIA) });
    const c = montar(agenda);
    const buscador = c.querySelector<HTMLInputElement>("[data-filtros] input")!;
    act(() => buscador.focus());
    escribir(buscador, "Federación");
    fallarUnaVez();
    act(() => {
      agenda.ejecutar(yaEnConsulta("cmd_vc4"));
    });
    expect(document.activeElement).toBe(buscador);
    expect(buscador.value).toBe("Federación");
    act(() => {
      agenda.ejecutar(editar("cmd_vc4_op", 5, 1, { localidad: "Florida" }));
    });
    expect(document.activeElement).toBe(buscador);
    expect(buscador.value).toBe("Federación");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · Incorporación individual de antecedentes pendientes", () => {
  it("VC5. varios antecedentes válidos se incorporan en orden en una sola escritura", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(2);
    m.ejecutar(yaEnConsulta("cmd_vc5a"));
    m.ejecutar(sinPermiso("cmd_vc5b"));
    m.ejecutar(editar("cmd_vc5_op", 5, 1, { localidad: "Florida" }));
    expect(idsTecnicos()).toEqual(["cmd_vc5a", "cmd_vc5b"]);
    expect(p.cuenta).toEqual({ llamadas: 3, completadas: 1 });
    expect(m.rechazosPendientes()).toBe(0);
  });

  it("VC6. válidos junto a uno inválido: se incorporan los válidos, en orden, y el inválido no los bloquea", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc6a"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc6_inv");
    p.fallarProximas(1);
    m.ejecutar(sinPermiso("cmd_vc6c"));
    expect(m.rechazosPendientes()).toBe(3);
    expect(m.ejecutar(editar("cmd_vc6_op", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    expect(idsTecnicos()).toEqual(["cmd_vc6a", "cmd_vc6c"]);
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(5))!.localidad).toBe("Florida");
  });

  it("VC7. el antecedente inválido se conserva en memoria, intacto e identificado, y el aviso sigue", () => {
    const p = preparar();
    const m = p.abrir();
    const r1 = pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc7");
    m.ejecutar(editar("cmd_vc7_op", 5, 1, { localidad: "Florida" }));
    expect(m.rechazosPendientes()).toBe(1);
    expect(idsTecnicos()).toEqual([]);
    // Su reintento sigue devolviendo el MISMO resultado de negocio, con el aviso de registro pendiente.
    const r2 = m.ejecutar(yaEnConsulta("cmd_vc7")) as Record<string, unknown>;
    const { registroPendiente: _a, ...negocio1 } = r1 as Record<string, unknown>;
    const { registroPendiente: rp, ...negocio2 } = r2;
    expect(negocio2).toEqual(negocio1);
    expect((rp as { detalle: string }).detalle).toMatch(/^Registro de rechazo inválido/);
  });

  it("VC8. un rechazo nuevo y válido se registra aunque exista otro pendiente inválido (una sola llamada)", () => {
    const p = preparar();
    const m = p.abrir();
    pendienteInvalido((x) => m.ejecutar(x), p.mover);
    const llamadas = p.cuenta.llamadas;
    const r = m.ejecutar(sinPermiso("cmd_vc8"));
    expect(r).toEqual({ estado: "rechazado", codigo: "sin-permiso", detalle: expect.any(String) });
    expect(p.cuenta.llamadas).toBe(llamadas + 1);
    expect(idsTecnicos()).toEqual(["cmd_vc8"]);
    expect(m.rechazosPendientes()).toBe(1); // el inválido sigue pendiente
  });

  it("VC9. sin duplicados, tampoco al repetir operaciones y reenvíos", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc9"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc9_inv");
    m.ejecutar(editar("cmd_vc9_op1", 5, 1, { localidad: "Florida" }));
    m.ejecutar(editar("cmd_vc9_op2", 5, 2, { localidad: "Durazno" }));
    m.ejecutar(sinPermiso("cmd_vc9_b"));
    m.ejecutar(yaEnConsulta("cmd_vc9"));
    const ids = idsTecnicos();
    expect(ids).toEqual(["cmd_vc9", "cmd_vc9_b"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("VC10. una sola llamada a guardar por operación autorizada", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc10"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc10_inv");
    const antes = p.cuenta.llamadas;
    m.ejecutar(editar("cmd_vc10_op", 5, 1, { localidad: "Florida" }));
    expect(p.cuenta.llamadas).toBe(antes + 1);
    expect(p.cuenta.completadas).toBe(1);
  });

  it("VC11. si falla el guardado se conservan TODOS los pendientes (válidos e inválidos) y el estado", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc11"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc11_inv");
    const copia = crudo();
    p.fallarProximas(1);
    expect(m.ejecutar(editar("cmd_vc11_op", 5, 1, { localidad: "Florida" })).estado).toBe("fallo-persistencia");
    expect(crudo()).toBe(copia);
    expect(m.rechazosPendientes()).toBe(2);
    // Recuperación: el mismo comando se reintenta y se incorpora el válido.
    expect(m.ejecutar(editar("cmd_vc11_op", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    expect(idsTecnicos()).toEqual(["cmd_vc11"]);
    expect(m.rechazosPendientes()).toBe(1);
  });

  it("VC12. conflictos con pendientes (válidos e inválidos): cero llamadas", () => {
    const p = preparar();
    const m = p.abrir();
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc12"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc12_inv");
    const antes = p.cuenta.llamadas;
    const copia = crudo();
    expect(m.ejecutar(editar("cmd_vc12_c", 5, 7, { localidad: "Florida" }))).toMatchObject({ codigo: "conflicto-version" });
    expect(p.cuenta.llamadas).toBe(antes);
    expect(crudo()).toBe(copia);
    expect(m.rechazosPendientes()).toBe(2);
  });

  it("VC13. repeticiones idempotentes e id reutilizado con pendientes: cero llamadas", () => {
    const p = preparar();
    const m = p.abrir();
    expect(m.ejecutar(editar("cmd_vc13_ok", 5, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc13"));
    pendienteInvalido((x) => m.ejecutar(x), p.mover, "cmd_vc13_inv");
    const antes = p.cuenta.llamadas;
    expect(m.ejecutar(editar("cmd_vc13_ok", 5, 1, { localidad: "Florida" }))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(m.ejecutar(editar("cmd_vc13_ok", 5, 1, { localidad: "Otra" }))).toMatchObject({ codigo: "id-reutilizado" });
    expect(p.cuenta.llamadas).toBe(antes);
    expect(m.rechazosPendientes()).toBe(2);
  });

  it("VC14. se conservan R-8 (reintento tras medianoche) y R-16 (incorporación), también con un pendiente inválido", () => {
    const p = preparar();
    p.mover("2026-12-05T02:59:00.000Z"); // 23:59 del 4/12 en Montevideo
    const m = p.abrir();
    pendienteInvalido((x) => m.ejecutar(x), (i) => p.mover(i === MEDIODIA ? "2026-12-05T02:59:00.000Z" : i), "cmd_vc14_inv");
    p.fallarProximas(1);
    m.ejecutar(yaEnConsulta("cmd_vc14_val"));
    const contacto = { ...cmd("cmd_vc14_c", "registrar-contacto", O(6), 1, { fecha: "2026-12-04" }), instante: "2026-12-05T02:59:00.000Z" };
    p.fallarProximas(1);
    expect(m.ejecutar(contacto).estado).toBe("fallo-persistencia");
    p.mover("2026-12-05T03:01:00.000Z");
    expect(m.ejecutar(contacto)).toMatchObject({ estado: "aplicado" });
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))!.fechaUltimoContacto).toBe("2026-12-04");
    expect(idsTecnicos()).toEqual(["cmd_vc14_val"]);
    expect(m.rechazosPendientes()).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-23 (nuevo): retroceso del reloj del sistema — SOLO reproducción", () => {
  it("VC15. con el reloj atrasado, una operación válida se rechaza y, al corregirse el reloj, queda rechazada para siempre", () => {
    const p = preparar();
    p.mover("2026-12-05T15:00:00.000Z");
    const m = p.abrir();
    expect(m.ejecutar(cmd("cmd_vc15_hoy", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" })).estado).toBe("aplicado");
    const confirmado = crudo();
    // El reloj del sistema retrocede un día: la copia confirmada (con una fecha del día 5) ya no es válida «hoy».
    p.mover("2026-12-04T15:00:00.000Z");
    const valida = editar("cmd_vc15_op", 6, 1, { localidad: "Florida" });
    const r = m.ejecutar(valida) as { estado: string; codigo: string; detalle: string; registroPendiente?: { detalle: string } };
    // Paso 10 (validarV2 de la copia resultante) falla por una fecha AJENA a la operación…
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(r.detalle).toContain("fecha-invalida");
    expect(r.detalle).toContain("fecha de último contacto futura");
    // …y el registro técnico también falla (misma validación): queda pendiente, sin ninguna llamada a guardar.
    expect(r.registroPendiente?.detalle).toMatch(/^Registro de rechazo inválido: fecha-invalida/);
    expect(p.cuenta.llamadas).toBe(1); // solo la del contacto del día 5
    expect(crudo()).toBe(confirmado); // el estado confirmado se conserva
    // Mientras dura el retroceso, también los rechazos normales quedan pendientes (no pueden registrarse).
    expect(m.ejecutar(yaEnConsulta("cmd_vc15_rech"))).toHaveProperty("registroPendiente");
    expect(m.rechazosPendientes()).toBe(2);
    // El reloj vuelve a una fecha válida: la siguiente escritura incorpora ambos rechazos…
    p.mover("2026-12-05T16:00:00.000Z");
    expect(m.ejecutar(editar("cmd_vc15_otra", 5, 2, { localidad: "Durazno" })).estado).toBe("aplicado");
    expect(idsTecnicos()).toEqual(["cmd_vc15_op", "cmd_vc15_rech"]);
    // …y la operación VÁLIDA queda rechazada de forma permanente, también tras recargar (riesgo R-23).
    expect(m.ejecutar(valida)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(p.abrir().ejecutar(valida)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))!.localidad).not.toBe("Florida");
  });
});
