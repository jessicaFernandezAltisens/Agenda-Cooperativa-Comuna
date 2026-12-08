// @vitest-environment jsdom
/**
 * Fase 3.8 · Historial de movimientos (R-15), con la interfaz y el motor integrados.
 * App real en StrictMode, semilla real (sin alterarla) o fixtures sintéticas, reloj fijo o inyectable y el
 * localStorage de jsdom. HM1…HM32 corresponden a las pruebas 1…32 de la Fase 3.8; HM33A…HM33G, a los casos A…G.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { cambiosDelEvento, efectosDelEvento, SIN_ANTECEDENTE } from "@/estado/historialDetalle";
import { consultarHistorial, diaEnMontevideo, FILTROS_HISTORIAL_INICIALES, movimientosConfirmados, type Movimiento } from "@/lib/historial";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { Evento } from "@/types/registro";
import { cerrarSesion, entrar, escribir, salirSinGuardar } from "./apoyoReact";
import { copiaV2 } from "./fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const AHORA = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(AHORA);

let desmontar: () => void = () => {};
let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la aplicación nunca usa clear()
  window.sessionStorage.clear();
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function abrirApp(perfil: PerfilId = "operacion", agenda: Agenda = crearAgenda({ reloj: RELOJ })) {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const raiz = createRoot(c);
  act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  let montada = true;
  desmontar = () => {
    if (montada) act(() => raiz.unmount());
    montada = false;
  };
  entrar(c, { perfil });
  const ejecutar = vi.spyOn(agenda, "ejecutar");
  return { c, agenda, ejecutar };
}

// ── Utilidades ───────────────────────────────────────────────────────────────
const texto = (c: Element | null | undefined) => c?.textContent ?? "";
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
const estadoDe = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error("agenda no lista");
  return f.estado;
};
const directo = (agenda: Agenda, comando: object) => {
  let r: ReturnType<Agenda["ejecutar"]> | undefined;
  act(() => {
    r = agenda.ejecutar(comando);
  });
  return r!;
};
function elegir(s: HTMLSelectElement, v: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, v);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function escribirTextarea(t: HTMLTextAreaElement, valor: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, valor);
    t.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const fallaUnaEscritura = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });

// Navegación
const irHistorial = (c: HTMLElement) => clic(c.querySelector("[data-ir-historial]"));
const volver = (c: HTMLElement) =>
  clic(boton(c, "← Volver al pizarrón") ?? boton(c, "← Volver a la ficha") ?? boton(c, "← Volver a archivadas"));
const abrirFicha = (c: HTMLElement, id: string) => clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
// Historial
const movs = (c: HTMLElement) => [...c.querySelectorAll('[aria-label="Movimientos confirmados"] [data-movimiento]')].map((li) => li.getAttribute("data-movimiento"));
const acciones = (c: HTMLElement) => [...c.querySelectorAll('[aria-label="Movimientos confirmados"] [data-movimiento] h3')].map((h) => h.textContent);
const cantidad = (c: HTMLElement) => texto(c.querySelector("[data-cantidad-movimientos]"));
const mov = (c: HTMLElement, id: string) => c.querySelector(`[data-movimiento="${id}"]`)!;
const detalle = (c: HTMLElement, id: string) => {
  const li = mov(c, id);
  if (!li.querySelector("[data-detalle]")) clic(boton(li, "Ver detalle"));
  return li.querySelector("[data-detalle]")!;
};
const dato = (raiz: Element | null, etiqueta: string) =>
  [...(raiz?.querySelectorAll("dl > div") ?? [])].find((d) => d.querySelector("dt")?.textContent === etiqueta)?.querySelector("dd")?.textContent;
const cambiosEn = (raiz: Element) =>
  [...raiz.querySelectorAll("[data-cambios-evento] li")].map((li) => {
    const copia = li.cloneNode(true) as Element;
    copia.querySelectorAll(".sr-only").forEach((n) => n.remove());
    return copia.textContent?.replace(/\s+/g, " ").trim();
  });
const efectosEn = (raiz: Element) => [...raiz.querySelectorAll("[data-efectos] li")].map((li) => li.textContent);
const filtrarOrg = (c: HTMLElement, id: string) => elegir(c.querySelector<HTMLSelectElement>("#historial-organizacion")!, id);
const filtrarRegistro = (c: HTMLElement, v: string) => elegir(c.querySelector<HTMLSelectElement>("#historial-registro")!, v);
const desde = (c: HTMLElement, f: string) => escribir(c.querySelector<HTMLInputElement>("#historial-desde")!, f);
const hasta = (c: HTMLElement, f: string) => escribir(c.querySelector<HTMLInputElement>("#historial-hasta")!, f);
const rechazados = (c: HTMLElement) => [...c.querySelectorAll("[data-rechazado]")].map((r) => r.getAttribute("data-rechazado"));
const cambiarPerfil = (c: HTMLElement, perfil: PerfilId) => {
  cerrarSesion(c);
  entrar(c, { perfil });
};
const registrarContactoEnFila = (c: HTMLElement, id: string) =>
  clic(c.querySelector(`[aria-label="Organizaciones sin contacto"] [data-abrir-org="${id}"]`)!.closest("li")!.querySelector('[data-accion="registrar-contacto"]'));
const SEMILLA_ORDEN = ["evt_semilla_06", "evt_semilla_05", "evt_semilla_04", "evt_semilla_03", "evt_semilla_02", "evt_semilla_01"];

// Flujos de otras fases, por la interfaz
function decidirSolicitudUI(c: HTMLElement, solId: string, decision: "aprobada" | "rechazada", motivo = "") {
  clic(boton(c.querySelector(`[data-solicitud="${solId}"]`)!, "Revisar solicitud"));
  clic(c.querySelector(`#decidir-${solId}-${decision}`));
  if (motivo) escribirTextarea(c.querySelector(`#decidir-${solId}-motivo`)!, motivo);
  clic(boton(c, "Continuar"));
  clic(boton(c, "Confirmar decisión"));
}
function solicitarCorreccionUI(c: HTMLElement, campos: Record<string, string>, motivo: string) {
  clic(boton(c.querySelector("[data-solicitudes]")!, "Solicitar corrección") ?? boton(c.querySelector("[data-solicitudes]")!, "Solicitar ajuste"));
  for (const [campo, valor] of Object.entries(campos)) {
    clic(c.querySelector(`#corr-elegir-${campo}`));
    const control = c.querySelector(`#corr-${campo}`)!;
    if (control.tagName === "SELECT") elegir(control as HTMLSelectElement, valor);
    else escribir(control as HTMLInputElement, valor);
  }
  escribirTextarea(c.querySelector("#corr-motivo")!, motivo);
  clic(boton(c, "Continuar"));
  clic(boton(c, "Enviá la solicitud"));
}

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.8 · Consulta del historial", () => {
  it("HM1. muestra los seis eventos de la semilla, del más reciente al más antiguo", () => {
    const { c, agenda } = abrirApp("auditor");
    irHistorial(c);
    expect(document.activeElement?.textContent).toBe("Historial de movimientos");
    expect(movs(c)).toEqual(SEMILLA_ORDEN);
    expect(acciones(c)).toEqual([
      "Decisión de solicitud",
      "Creación de solicitud",
      "Creación de solicitud",
      "Aplicación de cierre",
      "Decisión de solicitud",
      "Creación de solicitud",
    ]);
    expect(cantidad(c)).toBe("6 movimientos coinciden (todo el historial).");
    // Antecedentes de la semilla: 6 comandos, 5 aplicados, 1 rechazado sin evento; referencias válidas y revisiones consecutivas.
    const e = estadoDe(agenda);
    expect(e.comandosAplicados).toHaveLength(5);
    expect(e.antecedentesRechazados).toHaveLength(1);
    expect(e.eventos).toHaveLength(6);
    expect(e.comandosAplicados.map((a) => a.revision)).toEqual([1, 2, 3, 4, 5]);
    const idsEventos = new Set(e.eventos.map((x) => x.id));
    expect(e.comandosAplicados.flatMap((a) => a.eventoIds).every((id) => idsEventos.has(id))).toBe(true);
    expect(e.eventos.every((x) => e.comandosAplicados.some((a) => a.comando.id === x.comandoId))).toBe(true);
    expect(e.eventos.some((x) => x.comandoId === "cmd_semilla_6")).toBe(false);
  });

  it("HM2. historial general con todos los tipos de registro", () => {
    const { c } = abrirApp();
    registrarContactoEnFila(c, org(5));
    abrirFicha(c, org(6));
    clic(boton(c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
    escribir(c.querySelector<HTMLInputElement>('[data-panel="nueva-propuesta"] input')!, "10.000");
    act(() => c.querySelector<HTMLFormElement>('form[data-panel="nueva-propuesta"]')!.requestSubmit());
    volver(c);
    irHistorial(c);
    expect(movs(c)).toHaveLength(8);
    expect(acciones(c).slice(0, 2)).toEqual(["Creación de propuesta comercial", "Registro de contacto"]);
    const tipos = new Set([...c.querySelectorAll("[data-movimiento]")].map((li) => dato(li, "Registro afectado")?.split(" · ")[0]));
    expect(tipos).toEqual(new Set(["Organización", "Propuesta comercial", "Solicitud"]));
  });

  it("HM3. historial por organización (incluye sus propuestas y solicitudes) y por tipo de registro", () => {
    const { c } = abrirApp();
    irHistorial(c);
    filtrarOrg(c, org(7));
    expect(movs(c)).toEqual(["evt_semilla_04", "evt_semilla_03", "evt_semilla_02", "evt_semilla_01"]);
    filtrarRegistro(c, "organizacion");
    expect(movs(c)).toEqual(["evt_semilla_03"]);
    filtrarRegistro(c, "solicitud");
    expect(movs(c)).toEqual(["evt_semilla_04", "evt_semilla_02", "evt_semilla_01"]);
    filtrarOrg(c, org(4));
    expect(movs(c)).toEqual(["evt_semilla_06", "evt_semilla_05"]);
    expect(cantidad(c)).toBe("2 movimientos coinciden con los filtros.");
  });

  it("HM4. historial de una organización archivada", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(7));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    volver(c);
    irHistorial(c);
    const grupo = c.querySelector('#historial-organizacion optgroup[label="Archivadas"]')!;
    expect([...grupo.querySelectorAll("option")].map((o) => o.value)).toEqual([org(7)]);
    filtrarOrg(c, org(7));
    expect(movs(c)).toHaveLength(5);
    expect(acciones(c)[0]).toBe("Archivo");
    expect(dato(mov(c, movs(c)[0]!), "Registro afectado")).toBe("Organización · Cooperativa Textil Las Piedras (ejemplo) (archivada)");
  });

  it("HM5. acceso contextual desde la ficha (activa y archivada) y vuelta a la ficha", () => {
    const { c } = abrirApp("revisor");
    abrirFicha(c, org(4));
    clic(c.querySelector("[data-historial-ficha]"));
    expect(c.querySelector<HTMLSelectElement>("#historial-organizacion")!.value).toBe(org(4));
    expect(movs(c)).toEqual(["evt_semilla_06", "evt_semilla_05"]);
    clic(boton(c, "← Volver a la ficha"));
    expect(texto(c.querySelector("[data-ficha] h2"))).toBe("Red de Ollas Comunitarias del Oeste (ejemplo)");
    // Desde una ficha archivada, abierta desde la vista de archivadas.
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(9));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    volver(c);
    clic(c.querySelector("[data-ir-archivadas]"));
    clic(c.querySelector(`[data-abrir-archivada="${org(9)}"]`));
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual(["Archivo"]);
    clic(boton(c, "← Volver a la ficha"));
    expect(boton(c, "← Volver a archivadas")).toBeDefined();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.8 · Filtros y período", () => {
  it("HM6. fecha inicial (inclusiva)", () => {
    const { c } = abrirApp();
    irHistorial(c);
    desde(c, "2026-11-04");
    expect(movs(c)).toEqual(["evt_semilla_06", "evt_semilla_05", "evt_semilla_04"]);
  });

  it("HM7. fecha final (inclusiva)", () => {
    const { c } = abrirApp();
    irHistorial(c);
    hasta(c, "2026-10-27");
    expect(movs(c)).toEqual(["evt_semilla_03", "evt_semilla_02", "evt_semilla_01"]);
  });

  it("HM8. límites inclusivos por día calendario", () => {
    const { c } = abrirApp();
    irHistorial(c);
    desde(c, "2026-10-27");
    hasta(c, "2026-10-27");
    expect(movs(c)).toEqual(["evt_semilla_03", "evt_semilla_02"]);
    desde(c, "2026-10-26");
    hasta(c, "2026-10-26");
    expect(movs(c)).toEqual([]);
    desde(c, "2026-10-25");
    hasta(c, "2026-11-24");
    expect(movs(c)).toEqual(["evt_semilla_05", "evt_semilla_04", "evt_semilla_03", "evt_semilla_02", "evt_semilla_01"]);
  });

  it("HM9. el período usa el día de Montevideo, no el de UTC ni el del navegador", () => {
    const t = new Date("2026-12-05T02:30:00.000Z"); // 23:30 del 4 en Montevideo; en UTC ya es el 5
    const reloj: Reloj = { ahora: () => new Date(t) };
    const agenda = crearAgenda({ reloj });
    const { c } = abrirApp("operacion", agenda);
    registrarContactoEnFila(c, org(2));
    expect(estadoDe(agenda).eventos.at(-1)!.instante).toBe("2026-12-05T02:30:00.000Z");
    expect(diaEnMontevideo("2026-12-05T02:30:00.000Z")).toBe("2026-12-04");
    irHistorial(c);
    desde(c, "2026-12-04");
    hasta(c, "2026-12-04");
    expect(acciones(c)).toEqual(["Registro de contacto"]);
    desde(c, "2026-12-05");
    hasta(c, "2026-12-05");
    expect(movs(c)).toEqual([]);
  });

  it("HM10. organización y período combinados", () => {
    const { c } = abrirApp();
    irHistorial(c);
    filtrarOrg(c, org(7));
    desde(c, "2026-11-01");
    expect(movs(c)).toEqual(["evt_semilla_04"]);
    hasta(c, "2026-11-03");
    expect(movs(c)).toEqual([]);
  });

  it("HM11. rechaza un intervalo con «Desde» posterior a «Hasta»", () => {
    const { c, agenda } = abrirApp();
    irHistorial(c);
    desde(c, "2026-12-01");
    hasta(c, "2026-11-01");
    expect(texto(c.querySelector('[role="alert"][data-error-periodo]'))).toBe("La fecha «Desde» no puede ser posterior a «Hasta».");
    expect(c.querySelector("#historial-desde")!.getAttribute("aria-invalid")).toBe("true");
    expect(movs(c)).toEqual([]);
    expect(c.querySelector("[data-cantidad-movimientos]")).toBeNull();
    expect(consultarHistorial(estadoDe(agenda), { ...FILTROS_HISTORIAL_INICIALES, desde: "2026-12-01", hasta: "2026-11-01" })).toEqual({
      ok: false,
      error: "La fecha «Desde» no puede ser posterior a «Hasta».",
    });
  });

  it("HM12. «Limpiar filtros» restablece todo", () => {
    const { c } = abrirApp();
    irHistorial(c);
    filtrarOrg(c, org(4));
    filtrarRegistro(c, "solicitud");
    desde(c, "2026-11-25");
    hasta(c, "2026-11-30");
    clic(boton(c.querySelector("[data-filtros-historial]")!, "Limpiar filtros"));
    expect(movs(c)).toEqual(SEMILLA_ORDEN);
    expect(c.querySelector<HTMLSelectElement>("#historial-organizacion")!.value).toBe("todas");
    expect(c.querySelector<HTMLSelectElement>("#historial-registro")!.value).toBe("todos");
    expect(c.querySelector<HTMLInputElement>("#historial-desde")!.value).toBe("");
    expect(boton(c, "Limpiar filtros")).toBeUndefined();
  });

  it("HM13. estados vacíos", () => {
    const { c } = abrirApp();
    irHistorial(c);
    desde(c, "2026-12-03");
    hasta(c, "2026-12-03");
    expect(texto(c.querySelector("[data-sin-movimientos]"))).toContain("No encontramos movimientos para este período.");
    clic(boton(c.querySelector("[data-sin-movimientos]")!, "Limpiar filtros"));
    expect(movs(c)).toHaveLength(6);
    desmontar();
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(estadoVacio()));
    const otra = abrirApp();
    irHistorial(otra.c);
    expect(texto(otra.c.querySelector("[data-sin-movimientos]"))).toBe("Todavía no hay movimientos confirmados.");
    expect(otra.c.querySelector("[data-rechazados]")).toBeNull();
  });

  it("HM14. orden determinista, también entre eventos del mismo instante", () => {
    const { c, agenda } = abrirApp();
    // Dos operaciones con el mismo instante (reloj fijo): contacto y cambio de etapa sobre la misma organización.
    abrirFicha(c, org(6));
    clic(c.querySelector("[data-ficha] [data-accion='registrar-contacto']"));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    clic(boton(c, "Guardá la etapa"));
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual(["Cambio de etapa", "Registro de contacto"]);
    // Mismo instante y mismo comando (evt_02 y evt_03): primero el último registrado.
    clic(boton(c.querySelector("[data-filtros-historial]")!, "Limpiar filtros"));
    expect(movs(c).slice(-3)).toEqual(["evt_semilla_03", "evt_semilla_02", "evt_semilla_01"]);
    const una = movimientosConfirmados(estadoDe(agenda)).map((m) => m.evento.id);
    const otra = movimientosConfirmados(estadoDe(agenda)).map((m) => m.evento.id);
    expect(una).toEqual(otra);
    expect(una).toEqual(movs(c));
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.8 · Información de cada movimiento", () => {
  it("HM15. identificador del evento completo", () => {
    const { c } = abrirApp();
    irHistorial(c);
    const d = detalle(c, "evt_semilla_03");
    expect(dato(d, "Identificador del evento")).toBe("evt_semilla_03");
    expect(mov(c, "evt_semilla_03").querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
  });

  it("HM16. identificador y tipo original del comando de origen", () => {
    const { c } = abrirApp();
    irHistorial(c);
    const d = detalle(c, "evt_semilla_03");
    expect(dato(d, "Comando de origen")).toBe("cmd_semilla_2");
    expect(dato(d, "Tipo de comando (original)")).toBe("decidir-solicitud");
  });

  it("HM17. perfil y actor sintético", () => {
    const { c } = abrirApp();
    irHistorial(c);
    expect(dato(mov(c, "evt_semilla_03"), "Actor y perfil")).toBe("Revisor (demo) (act_revisor) · perfil Revisor");
    expect(dato(mov(c, "evt_semilla_04"), "Actor y perfil")).toBe("Operación (demo) (act_operacion) · perfil Operación");
  });

  it("HM18. versión del registro, separada de la revisión global", () => {
    const { c } = abrirApp();
    irHistorial(c);
    expect(dato(mov(c, "evt_semilla_03"), "Versión del registro")).toBe("1 → 2");
    const d = detalle(c, "evt_semilla_03");
    expect(dato(d, "Versión del registro")).toBe("Anterior 1 · nueva 2");
    expect(dato(d, "Revisión global del estado")).toBe("2");
    expect(dato(detalle(c, "evt_semilla_06"), "Revisión global del estado")).toBe("5");
    expect(dato(detalle(c, "evt_semilla_06"), "Versión del registro")).toBe("Anterior 1 · nueva 2");
  });

  it("HM19. estado anterior y nuevo", () => {
    const { c } = abrirApp();
    irHistorial(c);
    expect(cambiosEn(detalle(c, "evt_semilla_03"))).toEqual(["Etapa: Trabajo en curso → Finalizado"]);
    expect(cambiosEn(detalle(c, "evt_semilla_06"))).toEqual([
      "Estado: Pendiente → Rechazada",
      "Decisor: — → Revisor (demo)",
      "Motivo de la decisión: No corresponde → La coordinación general sigue siendo el contacto vigente",
    ]);
    expect(cambiosEn(detalle(c, "evt_semilla_05"))).toEqual([
      "Cambios solicitados: No existía (registro nuevo) → Contacto (rol): «Comisión de Finanzas»",
      "Versión de partida: No existía (registro nuevo) → 1",
      "Estado: No existía (registro nuevo) → Pendiente",
    ]);
  });

  it("HM20. efectos sobre cantidades, importes y estados", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-trabajo-en-curso"));
    clic(boton(c, "Guardá la etapa"));
    clic(boton(c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
    escribir(c.querySelector<HTMLInputElement>('[data-panel="nueva-propuesta"] input')!, "120.000");
    act(() => c.querySelector<HTMLFormElement>('form[data-panel="nueva-propuesta"]')!.requestSubmit());
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    clic(c.querySelector("[data-historial-ficha]"));
    const [archivo, propuesta, etapa] = movs(c) as string[];
    expect(efectosEn(detalle(c, archivo))).toEqual(["−1 organización activa en Trabajo en curso (pasa a archivadas)"]);
    expect(efectosEn(detalle(c, propuesta))).toEqual(["Revisión 1: No existía (registro nuevo) → $U 120.000 · Pendiente"]);
    expect(efectosEn(detalle(c, etapa))).toEqual(["Organizaciones activas: Consulta −1 · Trabajo en curso +1"]);
    clic(boton(c.querySelector("[data-filtros-historial]")!, "Limpiar filtros"));
    expect(efectosEn(detalle(c, "evt_semilla_06"))).toEqual(["Estado de la solicitud: Pendiente → Rechazada"]);
  });

  it("HM21. la aplicación de una corrección conserva el motivo original (R-2)", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(10));
    solicitarCorreccionUI(c, { contactoRol: "Tesorería" }, "Cambio de autoridades");
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    const s = estadoDe(agenda).solicitudes.at(-1)!;
    decidirSolicitudUI(c, s.id, "aprobada", "Confirmado por teléfono");
    clic(c.querySelector("[data-historial-ficha]"));
    const aplicacion = estadoDe(agenda).eventos.at(-1)!;
    expect(acciones(c)[0]).toBe("Aplicación de corrección");
    const d = detalle(c, aplicacion.id);
    expect(dato(d, "Motivo del evento")).toBe("Cambio de autoridades");
    expect(dato(d, "Motivo original de la solicitud")).toBe("Cambio de autoridades");
    expect(dato(d, "Solicitud de origen")).toBe(s.id);
    const rolAnterior = (aplicacion.estadoAnterior as { contactoRol: string }).contactoRol;
    expect(cambiosEn(d)).toEqual([`Contacto (rol): ${rolAnterior} → Tesorería`]);
  });

  it("HM22. distingue el motivo original del motivo de la decisión", () => {
    const { c } = abrirApp();
    irHistorial(c);
    const d = detalle(c, "evt_semilla_06");
    expect(dato(d, "Motivo original de la solicitud")).toBe("Actualizar el rol de contacto de la red");
    expect(dato(d, "Motivo de la decisión")).toBe("La coordinación general sigue siendo el contacto vigente");
    expect(dato(d, "Motivo del evento")).toBe("No corresponde");
    const cierre = detalle(c, "evt_semilla_03");
    expect(dato(cierre, "Motivo del evento")).toBe("Trabajo de acompañamiento de gestión entregado");
    expect(dato(cierre, "Motivo de la decisión")).toBe("No corresponde");
  });

  it("HM23. los eventos de un mismo comando muestran su origen común", () => {
    const { c } = abrirApp();
    irHistorial(c);
    const a = detalle(c, "evt_semilla_02");
    const b = detalle(c, "evt_semilla_03");
    expect(dato(a, "Comando de origen")).toBe("cmd_semilla_2");
    expect(dato(b, "Comando de origen")).toBe("cmd_semilla_2");
    expect(dato(a, "Otros eventos del mismo comando")).toBe("evt_semilla_03");
    expect(dato(b, "Otros eventos del mismo comando")).toBe("evt_semilla_02");
    expect(dato(detalle(c, "evt_semilla_01"), "Otros eventos del mismo comando")).toBe("Ninguno");
  });

  it("HM24. los comandos rechazados van aparte y no cuentan como movimientos", () => {
    const { c, agenda } = abrirApp();
    // Un rechazo registrado durante el uso: Operación intenta decidir una solicitud (sin permiso).
    directo(agenda, { id: "cmd_hm24", tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: "sol_semilla_ajuste_07" }, actor: "act_operacion", instante: AHORA, revisionEsperada: 1, datos: { decision: "aprobada", motivo: null } });
    irHistorial(c);
    expect(movs(c)).toHaveLength(6);
    expect(cantidad(c)).toBe("6 movimientos coinciden (todo el historial).");
    expect(rechazados(c)).toEqual(["cmd_hm24", "cmd_semilla_6"]);
    const r = c.querySelector('[data-rechazado="cmd_semilla_6"]')!;
    expect(dato(r, "Motivo del rechazo")).toBe("datos-invalidos: Comando.datos: Finalizado requiere solicitud autorizada.");
    expect(dato(r, "Efecto")).toBe("Ninguno: no se aplicó");
    expect(dato(r, "Registrado")).toBe("Antecedente de la semilla");
    expect(texto(r)).not.toMatch(/Versión|Revisión global/);
    expect(dato(c.querySelector('[data-rechazado="cmd_hm24"]'), "Registrado")).toBe("04/12/2026 12:00");
    expect(c.querySelector('[aria-label="Movimientos confirmados"] [data-rechazado]')).toBeNull();
    filtrarOrg(c, org(3));
    expect(movs(c)).toEqual([]);
    expect(rechazados(c)).toEqual(["cmd_semilla_6"]);
  });

  it("HM25. no se inventan antecedentes: datos iniciales y copias sin eventos", () => {
    // Copia v2 válida con registros sin evento de creación (como los datos iniciales, o una futura copia migrada).
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(copiaV2()));
    const { c } = abrirApp("auditor");
    irHistorial(c);
    expect(movs(c)).toEqual(["evt_1"]);
    filtrarOrg(c, "org_b");
    expect(movs(c)).toEqual([]);
    expect(texto(c.querySelector("[data-sin-creacion]"))).toContain("Sin antecedente disponible del alta de Cooperativa de Ensayo");
    filtrarOrg(c, "org_a");
    expect(acciones(c)).toEqual(["Registro de contacto"]);
    // Un evento sin estado anterior que no es una creación muestra «Sin antecedente disponible» (nunca cero ni un valor inventado).
    const e = JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!).eventos[0] as Evento;
    const m: Movimiento = { evento: { ...e, estadoAnterior: null }, comando: null, tipoComando: null, accion: "sin-comando", organizacionId: null, dia: "2026-11-20", hermanos: [], posicion: 0 };
    expect(cambiosDelEvento(m).every((x) => x.anterior === SIN_ANTECEDENTE)).toBe(true);
    expect(efectosDelEvento(m)).toEqual([SIN_ANTECEDENTE]);
    // Datos iniciales de la semilla (R-14): sin evento de creación, sin fecha inventada.
    desmontar();
    window.localStorage.clear();
    const otra = abrirApp();
    irHistorial(otra.c);
    filtrarOrg(otra.c, org(1));
    expect(movs(otra.c)).toEqual([]);
    expect(otra.c.querySelector("[data-sin-creacion]")).not.toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.8 · Permisos y persistencia", () => {
  it("HM26. los tres perfiles consultan el historial", () => {
    const { c } = abrirApp();
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      cambiarPerfil(c, perfil);
      irHistorial(c);
      expect(movs(c)).toEqual(SEMILLA_ORDEN);
      expect(dato(detalle(c, "evt_semilla_01"), "Identificador del evento")).toBe("evt_semilla_01");
      volver(c);
    }
  });

  it("HM27. no hay acciones de edición ni de borrado", () => {
    const { c } = abrirApp();
    irHistorial(c);
    for (const id of SEMILLA_ORDEN) detalle(c, id);
    const vista = c.querySelector('[data-vista="historial"]')!;
    const botones = [...vista.querySelectorAll("button")].map((b) => nombreAccesible(b));
    expect(botones.every((b) => b === "← Volver al pizarrón" || b === "Ocultar detalle" || b === "Ver detalle")).toBe(true);
    expect(vista.querySelectorAll('[aria-label="Movimientos confirmados"] input, [aria-label="Movimientos confirmados"] select, [aria-label="Movimientos confirmados"] textarea, [contenteditable]')).toHaveLength(0);
    expect(texto(vista)).not.toMatch(/Editar|Borrar|Eliminar|Deshacer/);
  });

  it("HM28. consultar, filtrar y ver detalles no escribe ni genera comandos o eventos", () => {
    const { c, agenda, ejecutar } = abrirApp("auditor");
    const fase = agenda.instantanea();
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    setItem.mockClear();
    irHistorial(c);
    filtrarOrg(c, org(7));
    desde(c, "2026-10-01");
    hasta(c, "2026-12-31");
    for (const id of movs(c)) detalle(c, id!);
    clic(boton(c, "Limpiar filtros"));
    volver(c);
    abrirFicha(c, org(4));
    clic(c.querySelector("[data-historial-ficha]"));
    clic(boton(c, "← Volver a la ficha"));
    expect(setItem).not.toHaveBeenCalled();
    expect(ejecutar).not.toHaveBeenCalled();
    expect(agenda.instantanea()).toBe(fase);
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("HM29. el historial se actualiza tras una operación confirmada", () => {
    const { c } = abrirApp();
    irHistorial(c);
    expect(movs(c)).toHaveLength(6);
    volver(c);
    registrarContactoEnFila(c, org(1));
    irHistorial(c);
    expect(movs(c)).toHaveLength(7);
    expect(acciones(c)[0]).toBe("Registro de contacto");
  });

  it("HM30. un fallo de persistencia no agrega movimientos", () => {
    const { c, agenda } = abrirApp();
    fallaUnaEscritura();
    registrarContactoEnFila(c, org(1));
    expect(c.querySelector('[aria-label="Organizaciones sin contacto"] [role="alert"]')).not.toBeNull();
    irHistorial(c);
    salirSinGuardar(); // Fase 4.4 (O-1): el contacto sin guardar pide confirmar antes de salir
    expect(movs(c)).toEqual(SEMILLA_ORDEN);
    expect(estadoDe(agenda).eventos).toHaveLength(6);
  });

  it("HM31. los movimientos se conservan al recargar", () => {
    const { c, agenda } = abrirApp();
    registrarContactoEnFila(c, org(1));
    const ids = movimientosConfirmados(estadoDe(agenda)).map((m) => m.evento.id);
    desmontar();
    setItem.mockClear();
    const otra = abrirApp("auditor");
    irHistorial(otra.c);
    expect(movs(otra.c)).toEqual(ids);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("HM32. se conservan las funcionalidades anteriores", () => {
    const { c, agenda } = abrirApp();
    // 3.7 filtros, 3.4 etapa, 3.3 ficha: siguen funcionando junto al historial.
    escribir(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!, "salud");
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    clic(boton(c, "Guardá la etapa"));
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual(["Cambio de etapa"]);
    clic(boton(c, "← Volver a la ficha"));
    volver(c);
    expect(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!.value).toBe("salud"); // filtros del panel conservados
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(6))!.etapa).toBe("en-pausa");
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.8 · Casos de aceptación", () => {
  it("HM33A. registro de contacto: evento, comando, actor, fecha y valores", () => {
    const { c, agenda, ejecutar } = abrirApp();
    registrarContactoEnFila(c, org(2));
    const cmd = ejecutar.mock.calls[0][0] as { id: string };
    const ev = estadoDe(agenda).eventos.at(-1)!;
    irHistorial(c);
    const d = detalle(c, ev.id);
    expect(texto(mov(c, ev.id).querySelector("h3"))).toBe("Registro de contacto");
    expect(dato(d, "Comando de origen")).toBe(cmd.id);
    expect(dato(d, "Tipo de comando (original)")).toBe("registrar-contacto");
    expect(dato(mov(c, ev.id), "Actor y perfil")).toBe("Operación (demo) (act_operacion) · perfil Operación");
    expect(dato(d, "Fecha en Montevideo")).toBe("04/12/2026 12:00");
    expect(dato(d, "Instante (UTC)")).toBe(AHORA);
    expect(cambiosEn(d)).toEqual(["Fecha del último contacto: 16/11/2026 → 04/12/2026"]);
  });

  it("HM33B. propuesta rechazada y nueva revisión aceptada: movimientos vinculados e importes históricos", () => {
    const { c, agenda } = abrirApp();
    const crear = () => {
      clic(boton(c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
      escribir(c.querySelector<HTMLInputElement>('[data-panel="nueva-propuesta"] input')!, "120.000");
      act(() => c.querySelector<HTMLFormElement>('form[data-panel="nueva-propuesta"]')!.requestSubmit());
    };
    const decidir = (id: string, d: "aceptada" | "rechazada", motivo = "") => {
      clic(boton(c.querySelector(`[data-propuesta="${id}"]`)!, "Registrar decisión"));
      clic(c.querySelector(`#decision-${id}-${d}`));
      if (motivo) escribirTextarea(c.querySelector(`#decision-${id}-motivo`)!, motivo);
      clic(boton(c, "Continuar"));
      clic(boton(c, "Confirmar decisión"));
    };
    abrirFicha(c, org(6));
    crear();
    const p = estadoDe(agenda).propuestas.at(-1)!;
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidir(p.id, "rechazada", "Excede el presupuesto anual");
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(6));
    clic(boton(c.querySelector(`[data-propuesta="${p.id}"]`)!, "Nueva revisión"));
    escribir(c.querySelector<HTMLInputElement>('[data-panel="nueva-revision"] input')!, "98.000");
    act(() => c.querySelector<HTMLFormElement>('form[data-panel="nueva-revision"]')!.requestSubmit());
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidir(p.id, "aceptada");
    clic(c.querySelector("[data-historial-ficha]"));
    filtrarRegistro(c, "propuesta");
    expect(acciones(c)).toEqual(["Decisión comercial", "Nueva revisión comercial", "Decisión comercial", "Creación de propuesta comercial"]);
    const [acept, rev2, rech, alta] = movs(c) as string[];
    expect(efectosEn(detalle(c, alta))).toEqual(["Revisión 1: No existía (registro nuevo) → $U 120.000 · Pendiente"]);
    expect(efectosEn(detalle(c, rech))).toEqual(["Decisión de la revisión 1: Pendiente → Rechazada · Revisor (demo) · motivo: Excede el presupuesto anual"]);
    expect(efectosEn(detalle(c, rev2))[0]).toMatch(/^Revisión 2: No existía → \$U 98\.000 · Pendiente · vinculada a rpc_/);
    expect(efectosEn(detalle(c, acept))).toEqual(["Decisión de la revisión 2: Pendiente → Aceptada · Revisor (demo) · motivo: sin motivo"]);
    // Los eventos anteriores no cambiaron: la revisión 1 sigue rechazada por $U 120.000 en su evento.
    const evRech = estadoDe(agenda).eventos.find((e) => e.id === rech)!;
    expect((evRech.estadoNuevo as unknown as { revisiones: { importe: unknown; decision: { estado: string } }[] }).revisiones[0]).toMatchObject({
      importe: { moneda: "UYU", centesimos: 12_000_000 },
      decision: { estado: "rechazada" },
    });
  });

  it("HM33C. corrección aprobada: creación, decisión y aplicación con sus referencias y motivos", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(10));
    solicitarCorreccionUI(c, { localidad: "Rocha" }, "Se mudó la sede");
    const s = estadoDe(agenda).solicitudes.at(-1)!;
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    decidirSolicitudUI(c, s.id, "aprobada", "Verificado");
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual(["Aplicación de corrección", "Decisión de solicitud", "Creación de solicitud"]);
    const [aplic, decision, creacion] = movs(c) as string[];
    expect(dato(detalle(c, aplic), "Comando de origen")).toBe(dato(detalle(c, decision), "Comando de origen"));
    expect(dato(detalle(c, aplic), "Otros eventos del mismo comando")).toBe(decision);
    expect(dato(detalle(c, aplic), "Solicitud de origen")).toBe(s.id);
    expect(dato(detalle(c, aplic), "Motivo del evento")).toBe("Se mudó la sede");
    expect(dato(detalle(c, decision), "Motivo de la decisión")).toBe("Verificado");
    expect(dato(detalle(c, decision), "Motivo original de la solicitud")).toBe("Se mudó la sede");
    expect(dato(detalle(c, creacion), "Registro afectado (id)")).toBe(`solicitud · ${s.id}`);
  });

  it("HM33D. cierre aprobado y ajuste posterior: antecedentes originales intactos", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(3));
    clic(boton(c.querySelector("[data-solicitudes]")!, "Solicitar cierre"));
    escribirTextarea(c.querySelector("#cierre-motivo")!, "Acompañamiento completado");
    clic(boton(c, "Continuar"));
    clic(boton(c, "Enviá la solicitud"));
    const cierre = estadoDe(agenda).solicitudes.at(-1)!;
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(3));
    decidirSolicitudUI(c, cierre.id, "aprobada");
    const eventosCierre = estadoDe(agenda).eventos.slice(-3);
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(3));
    solicitarCorreccionUI(c, { contactoRol: "Consejo de Administración" }, "Rol actualizado");
    const ajuste = estadoDe(agenda).solicitudes.at(-1)!;
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(3));
    decidirSolicitudUI(c, ajuste.id, "aprobada");
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual([
      "Aplicación de ajuste",
      "Decisión de solicitud",
      "Creación de solicitud",
      "Aplicación de cierre",
      "Decisión de solicitud",
      "Creación de solicitud",
    ]);
    expect(cambiosEn(detalle(c, movs(c)[0]!))).toEqual(["Contacto (rol): " + (eventosCierre[2].estadoNuevo as { contactoRol: string }).contactoRol + " → Consejo de Administración"]);
    expect(cambiosEn(detalle(c, movs(c)[3]!))).toEqual(["Etapa: Trabajo en curso → Finalizado"]);
    expect(estadoDe(agenda).eventos.filter((e) => eventosCierre.some((x) => x.id === e.id))).toEqual(eventosCierre);
  });

  it("HM33E. archivo: todos los movimientos siguen consultables", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(4));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    clic(c.querySelector("[data-historial-ficha]"));
    expect(acciones(c)).toEqual(["Archivo", "Decisión de solicitud", "Creación de solicitud"]);
    expect(cambiosEn(detalle(c, movs(c)[0]!))).toEqual(["Estado de archivo: Activa → Archivada el 04/12/2026"]);
    expect(estadoDe(agenda).eventos.filter((e) => e.id.startsWith("evt_semilla_0")).map((e) => e.id)).toHaveLength(6);
  });

  it("HM33F. período con límites inclusivos cerca de la medianoche de Montevideo", () => {
    let t = new Date("2026-12-05T02:59:00.000Z"); // 23:59 del 4 en Montevideo
    const reloj: Reloj = { ahora: () => new Date(t) };
    const agenda = crearAgenda({ reloj });
    const { c } = abrirApp("operacion", agenda);
    registrarContactoEnFila(c, org(2));
    t = new Date("2026-12-05T03:00:00.000Z"); // 00:00 del 5 en Montevideo
    registrarContactoEnFila(c, org(1));
    const [antes, despues] = estadoDe(agenda).eventos.slice(-2);
    irHistorial(c);
    desde(c, "2026-12-04");
    hasta(c, "2026-12-04");
    expect(movs(c)).toEqual([antes.id]);
    desde(c, "2026-12-05");
    hasta(c, "2026-12-05");
    expect(movs(c)).toEqual([despues.id]);
    desde(c, "2026-12-04");
    expect(movs(c)).toEqual([despues.id, antes.id]);
    expect(dato(detalle(c, antes.id), "Fecha en Montevideo")).toBe("04/12/2026 23:59");
    expect(dato(detalle(c, despues.id), "Fecha en Montevideo")).toBe("05/12/2026 00:00");
  });

  it("HM33G. persistencia: lo confirmado se conserva al recargar y un fallo no agrega eventos", () => {
    const { c, agenda } = abrirApp();
    registrarContactoEnFila(c, org(2));
    fallaUnaEscritura();
    registrarContactoEnFila(c, org(1));
    const confirmados = estadoDe(agenda).eventos.map((e) => e.id);
    expect(confirmados).toHaveLength(7);
    desmontar();
    const otra = abrirApp("auditor");
    irHistorial(otra.c);
    expect([...movs(otra.c)].sort()).toEqual([...confirmados].sort());
    expect(acciones(otra.c).filter((a) => a === "Registro de contacto")).toHaveLength(1);
  });
});
