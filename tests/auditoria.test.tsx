// @vitest-environment jsdom
/**
 * Fase 3.9 · Auditoría funcional y de accesibilidad, con R-20 y R-22 resueltas en la interfaz.
 * App real en StrictMode, semilla real (sin alterarla), reloj inyectable y móvil, `setInterval` simulado y el
 * localStorage de jsdom. AU1…AU25 corresponden, en orden, a las pruebas 1…25 pedidas en la Fase 3.9.
 *
 * Importante: R-20 y R-22 son prevenciones de INTERFAZ. El motor no cambia: sigue admitiendo un registro de contacto
 * con la fecha de hoy y dos solicitudes equivalentes si se le invocan directamente, y su idempotencia sigue siendo
 * por identificador de comando.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { INTERVALO_CALENDARIO_MS } from "@/estado/calendario";
import { solicitudPendienteEquivalente } from "@/estado/solicitudes";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import type { Reloj } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { Solicitud } from "@/types/solicitud";
import { cerrarSesion, entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const INICIO = "2026-12-04T15:00:00.000Z"; // 12:00 en Montevideo: hoy = 2026-12-04

function relojMovil(inicio = INICIO) {
  let t = new Date(inicio);
  const reloj: Reloj = { ahora: () => new Date(t) };
  return { reloj, mover: (instante: string) => (t = new Date(instante)) };
}

let desmontar: () => void = () => {};
let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la aplicación nunca usa clear()
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function abrirApp(perfil: PerfilId = "operacion", agenda: Agenda = crearAgenda({ reloj: relojMovil().reloj })) {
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
const tecla = (el: Element | null, key: string) => {
  if (!el) throw new Error("elemento inexistente");
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
};
const estadoDe = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error("agenda no lista");
  return f.estado;
};
const orgDe = (a: Agenda, id: string) => estadoDe(a).organizaciones.find((o) => o.id === id)!;
const pendientesDe = (a: Agenda, id: string) => estadoDe(a).solicitudes.filter((s) => s.partida.entidad.id === id && s.decision.estado === "pendiente");
const guardado = (): PersistenciaV2 => JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
const ficha = (c: HTMLElement) => c.querySelector("[data-ficha]")!;
const abrirFicha = (c: HTMLElement, id: string) => clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
const volver = (c: HTMLElement) => clic(boton(c, "← Volver al pizarrón") ?? boton(c, "← Volver a la ficha") ?? boton(c, "← Volver a archivadas"));
const accionContacto = (raiz: ParentNode) => raiz.querySelector<HTMLButtonElement>('[data-accion="registrar-contacto"]');
const seccionSol = (c: HTMLElement) => c.querySelector("[data-solicitudes]")!;
const aviso = (c: ParentNode) => c.querySelector("[data-solicitud-duplicada]");
const alerta = (c: ParentNode) => c.querySelector('[role="alert"]')?.textContent ?? null;
const statusTexto = (c: ParentNode) => [...c.querySelectorAll('[role="status"]')].map((s) => s.textContent).join("");
const directo = (agenda: Agenda, comando: object) => {
  let r: ReturnType<Agenda["ejecutar"]> | undefined;
  act(() => {
    r = agenda.ejecutar(comando);
  });
  return r!;
};
const fallaUnaEscritura = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });
function escribirTextarea(t: HTMLTextAreaElement, valor: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, valor);
    t.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function elegir(s: HTMLSelectElement, v: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, v);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const cambiarPerfil = (c: HTMLElement, perfil: PerfilId) => {
  cerrarSesion(c);
  entrar(c, { perfil });
};

/** Abre «Solicitar corrección/ajuste», marca campos, escribe valores y motivo, y pulsa «Continuar». */
function pedirCorreccion(c: HTMLElement, campos: Record<string, string>, motivo: string) {
  clic(boton(seccionSol(c), "Solicitar corrección") ?? boton(seccionSol(c), "Solicitar ajuste"));
  for (const [campo, valor] of Object.entries(campos)) {
    clic(c.querySelector(`#corr-elegir-${campo}`));
    const control = c.querySelector(`#corr-${campo}`)!;
    if (control.tagName === "SELECT") elegir(control as HTMLSelectElement, valor);
    else escribir(control as HTMLInputElement, valor);
  }
  escribirTextarea(c.querySelector("#corr-motivo")!, motivo);
  clic(boton(c, "Continuar"));
}
function pedirCierre(c: HTMLElement, motivo: string) {
  clic(boton(seccionSol(c), "Solicitar cierre"));
  escribirTextarea(c.querySelector("#cierre-motivo")!, motivo);
  clic(boton(c, "Continuar"));
}
const enviar = (c: HTMLElement) => clic(boton(c, "Enviá la solicitud"));
const ID_AJUSTE_7 = "sol_semilla_ajuste_07"; // pendiente en la semilla: contactoRol → «Secretaría de Administración», partida 2

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.9 · R-20: contacto ya registrado hoy (prevención de interfaz)", () => {
  it("AU1. con el último contacto en el día de hoy se muestra «Contacto registrado hoy» y la acción está desactivada", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(accionContacto(ficha(c)));
    expect(orgDe(agenda, org(6)).fechaUltimoContacto).toBe("2026-12-04");
    const accion = accionContacto(ficha(c))!;
    expect(nombreAccesible(accion)).toBe("Contacto registrado hoy");
    expect(accion.disabled).toBe(true);
    expect(accion.getAttribute("aria-disabled")).toBe("true");
    expect(ficha(c).querySelector("[data-contacto-hoy]")).not.toBeNull();
    // La confirmación del registro sigue anunciándose.
    expect(statusTexto(c)).toContain("Contacto registrado. Último contacto: hoy.");
  });

  it("AU2. no envía comandos redundantes ni crea eventos (ni con clic forzado sobre el botón desactivado)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(accionContacto(ficha(c)));
    const llamadas = ejecutar.mock.calls.length;
    const eventos = estadoDe(agenda).eventos.length;
    const escrituras = setItem.mock.calls.length;
    const accion = accionContacto(ficha(c))!;
    clic(accion);
    accion.disabled = false; // aunque alguien quite el atributo, el guardián del clic no envía nada
    clic(accion);
    expect(ejecutar.mock.calls.length).toBe(llamadas);
    expect(estadoDe(agenda).eventos.length).toBe(eventos);
    expect(setItem.mock.calls.length).toBe(escrituras);
    // El motor NO cambia (R-20 es solo de interfaz): invocado directamente, sigue aplicando el registro.
    const r = directo(agenda, {
      id: "cmd_au2_directo",
      tipo: "registrar-contacto",
      entidad: { tipo: "organizacion", id: org(6) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: orgDe(agenda, org(6)).version,
      datos: { fecha: "2026-12-04" },
    });
    expect(r.estado).toBe("aplicado");
  });

  it("AU2b. pasada la medianoche, antes del próximo aviso del calendario, el guardián del clic tampoco envía nada", () => {
    const { reloj, mover } = relojMovil("2026-12-05T02:59:00.000Z"); // 23:59 del 4 en Montevideo
    const agenda = crearAgenda({ reloj });
    const { c, ejecutar } = abrirApp("operacion", agenda);
    abrirFicha(c, org(6));
    mover("2026-12-05T03:00:30.000Z"); // ya es el 5, pero la pantalla todavía no se enteró
    directo(agenda, {
      id: "cmd_au2b_otra_pestana",
      tipo: "registrar-contacto",
      entidad: { tipo: "organizacion", id: org(6) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { fecha: "2026-12-05" },
    });
    const llamadas = ejecutar.mock.calls.length;
    const accion = accionContacto(ficha(c))!;
    expect(accion.disabled).toBe(false); // la pantalla sigue en el día 4
    clic(accion);
    expect(ejecutar.mock.calls.length).toBe(llamadas);
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(nombreAccesible(accionContacto(ficha(c))!)).toBe("Contacto registrado hoy");
  });

  it("AU3. al cambiar el día en Montevideo la acción se reactiva", () => {
    const { reloj, mover } = relojMovil("2026-12-05T02:58:00.000Z"); // 23:58 del 4 en Montevideo
    const agenda = crearAgenda({ reloj });
    const { c } = abrirApp("operacion", agenda);
    abrirFicha(c, org(6));
    clic(accionContacto(ficha(c)));
    expect(nombreAccesible(accionContacto(ficha(c))!)).toBe("Contacto registrado hoy");
    mover("2026-12-05T02:59:30.000Z"); // todavía el 4
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(accionContacto(ficha(c))!.disabled).toBe(true);
    mover("2026-12-05T03:00:10.000Z"); // medianoche en Montevideo
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    const accion = accionContacto(ficha(c))!;
    expect(accion.disabled).toBe(false);
    expect(nombreAccesible(accion)).toBe("Registrar contacto");
    clic(accion);
    expect(orgDe(agenda, org(6)).fechaUltimoContacto).toBe("2026-12-05");
  });

  it("AU4. un reintento pendiente legítimo no queda bloqueado", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    fallaUnaEscritura();
    clic(accionContacto(ficha(c)));
    expect(alerta(ficha(c))).toBe("No pudimos guardar el contacto. Probá de nuevo.");
    const reintentar = boton(ficha(c), "Probá de nuevo")!;
    expect(reintentar.disabled).toBe(false);
    clic(reintentar);
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]); // mismo id, instante y datos
    expect(orgDe(agenda, org(6)).fechaUltimoContacto).toBe("2026-12-04");
    expect(nombreAccesible(accionContacto(ficha(c))!)).toBe("Contacto registrado hoy");
    // Prioridad del reintento sobre «ya hoy»: otra pestaña registra hoy mientras hay un reintento pendiente.
    volver(c);
    abrirFicha(c, org(3));
    fallaUnaEscritura();
    clic(accionContacto(ficha(c)));
    directo(agenda, {
      id: "cmd_au4_otra_pestana",
      tipo: "registrar-contacto",
      entidad: { tipo: "organizacion", id: org(3) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { fecha: "2026-12-04" },
    });
    expect(orgDe(agenda, org(3)).fechaUltimoContacto).toBe("2026-12-04");
    expect(boton(ficha(c), "Probá de nuevo")).toBeDefined(); // no se oculta tras «Contacto registrado hoy»
    expect(ficha(c).querySelector("[data-contacto-hoy]")).toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.9 · R-22: solicitud pendiente equivalente (prevención de interfaz)", () => {
  it("AU5. detecta una solicitud idéntica pendiente y no la envía", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(7)); // Finalizado, con el ajuste pendiente de la semilla
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "El rol de contacto cambió después del cierre");
    expect(aviso(c)).not.toBeNull();
    expect(aviso(c)!.getAttribute("role")).toBe("alert");
    expect(texto(aviso(c))).toContain(`Ya hay una solicitud pendiente con este mismo pedido (${ID_AJUSTE_7}).`);
    expect(document.activeElement).toBe(aviso(c));
    expect(boton(c, "Enviá la solicitud")).toBeUndefined(); // no se pasa al resumen
    expect(ejecutar).not.toHaveBeenCalled();
    expect(pendientesDe(agenda, org(7))).toHaveLength(1);
  });

  it("AU6. la comparación normaliza espacios y el orden de los campos", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    pedirCorreccion(c, { contactoRol: "Tesorería", localidad: "Paysandú" }, "Primera");
    enviar(c);
    expect(pendientesDe(agenda, org(6))).toHaveLength(1);
    const enviadas = ejecutar.mock.calls.length;
    pedirCorreccion(c, { localidad: "  Paysandú ", contactoRol: " Tesorería  " }, "Primera");
    expect(aviso(c)).not.toBeNull();
    expect(ejecutar.mock.calls.length).toBe(enviadas);
    // Función pura: «» en localidad equivale a «sin localidad» (null) y el orden de las claves no cuenta.
    const estado = estadoDe(agenda);
    const base = { ...pendientesDe(agenda, org(6))[0] } as Solicitud;
    const conNull = { ...base, id: "sol_au6", cambios: { tipo: "correccion", campos: { localidad: null, nombre: "X" } } } as unknown as Solicitud;
    const simulado = { ...estado, solicitudes: [conNull] } as PersistenciaV2;
    expect(
      solicitudPendienteEquivalente(simulado, org(6), base.partida.versionPartida, { tipo: "correccion", campos: { nombre: " X ", localidad: "" } } as unknown as Solicitud["cambios"])?.id,
    ).toBe("sol_au6");
  });

  it("AU7. cambiar solo el motivo no crea otra solicitud (también para cierres)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(7));
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "Un motivo con otra redacción");
    expect(aviso(c)).not.toBeNull();
    clic(boton(c, "Cancelar"));
    volver(c);
    abrirFicha(c, org(6));
    pedirCierre(c, "Terminó el trabajo");
    enviar(c);
    expect(pendientesDe(agenda, org(6))).toHaveLength(1);
    const enviadas = ejecutar.mock.calls.length;
    pedirCierre(c, "Otra redacción del mismo cierre");
    expect(aviso(c)).not.toBeNull();
    expect(ejecutar.mock.calls.length).toBe(enviadas);
    expect(pendientesDe(agenda, org(6))).toHaveLength(1);
  });

  it("AU8. ante un duplicado no hay ninguna escritura ni comando", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(7));
    const antes = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    const escrituras = setItem.mock.calls.length;
    const instantanea = agenda.instantanea();
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "Repetido");
    expect(ejecutar).not.toHaveBeenCalled();
    expect(setItem.mock.calls.length).toBe(escrituras);
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(antes);
    expect(agenda.instantanea()).toBe(instantanea);
  });

  it("AU9. se conserva el borrador (campos, valores y motivo)", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(7));
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "Mi borrador");
    expect(c.querySelector<HTMLInputElement>("#corr-elegir-contactoRol")!.checked).toBe(true);
    expect(c.querySelector<HTMLInputElement>("#corr-contactoRol")!.value).toBe("Secretaría de Administración");
    expect(c.querySelector<HTMLTextAreaElement>("#corr-motivo")!.value).toBe("Mi borrador");
    expect(c.querySelector('[data-panel="solicitar-correccion"]')).not.toBeNull();
  });

  it("AU10. se puede consultar la solicitud existente («Ver la solicitud pendiente»)", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(7));
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "Repetido");
    clic(boton(aviso(c)!, "Ver la solicitud pendiente"));
    const tarjeta = seccionSol(c).querySelector(`[data-solicitud="${ID_AJUSTE_7}"]`)!;
    expect(document.activeElement).toBe(tarjeta);
    expect(texto(tarjeta)).toContain("Secretaría de Administración");
  });

  it("AU11. se permiten solicitudes diferentes", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(7));
    pedirCorreccion(c, { contactoRol: "Secretaría de Finanzas" }, "Otro valor");
    expect(aviso(c)).toBeNull();
    enviar(c);
    expect(pendientesDe(agenda, org(7))).toHaveLength(2);
    // Un campo adicional también hace distinta la solicitud.
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración", localidad: "Las Piedras" }, "Con localidad");
    expect(aviso(c)).toBeNull();
    enviar(c);
    expect(pendientesDe(agenda, org(7))).toHaveLength(3);
  });

  it("AU12. se permite una nueva solicitud tras un rechazo", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(4)); // la semilla rechazó «Comisión de Finanzas» sobre la versión 1, que sigue vigente
    expect(orgDe(agenda, org(4)).version).toBe(1);
    pedirCorreccion(c, { contactoRol: "Comisión de Finanzas" }, "Lo pedimos de nuevo");
    expect(aviso(c)).toBeNull();
    enviar(c);
    expect(pendientesDe(agenda, org(4))).toHaveLength(1);
  });

  it("AU13. se permite la misma solicitud sobre otra versión de partida", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Versión 1");
    enviar(c);
    clic(accionContacto(ficha(c))); // la organización pasa a la versión 2
    expect(orgDe(agenda, org(6)).version).toBe(2);
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Versión 2");
    expect(aviso(c)).toBeNull();
    enviar(c);
    expect(pendientesDe(agenda, org(6)).map((s) => s.partida.versionPartida)).toEqual([1, 2]);
  });

  it("AU14. el reintento legítimo del mismo comando no se bloquea; un duplicado que aparece antes de confirmar sí", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Con fallo");
    fallaUnaEscritura();
    enviar(c);
    expect(alerta(c)).toBe("No pudimos guardar la solicitud. Probá de nuevo.");
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]);
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado" });
    expect(pendientesDe(agenda, org(6))).toHaveLength(1);
    // Otra pestaña crea la equivalente mientras el resumen está abierto: al confirmar se avisa y no se envía.
    volver(c);
    abrirFicha(c, org(3));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Mía");
    directo(agenda, {
      id: "cmd_au14_otra",
      tipo: "crear-solicitud",
      entidad: { tipo: "solicitud", id: "sol_au14_otra" },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 0,
      datos: { partida: { entidad: { tipo: "organizacion", id: org(3) }, versionPartida: 1 }, cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } }, motivo: "Ajena" },
    });
    const llamadas = ejecutar.mock.calls.length;
    enviar(c);
    expect(ejecutar.mock.calls.length).toBe(llamadas);
    expect(texto(aviso(c))).toContain("sol_au14_otra");
    expect(document.activeElement).toBe(aviso(c));
    expect(pendientesDe(agenda, org(3))).toHaveLength(1);
    // Reintento del MISMO comando aunque, entre el fallo y el reintento, aparezca una equivalente: no se bloquea.
    clic(boton(c, "Cancelar"));
    volver(c);
    abrirFicha(c, org(10));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Con fallo");
    fallaUnaEscritura();
    enviar(c);
    const fallido = ejecutar.mock.calls.at(-1)![0];
    directo(agenda, {
      id: "cmd_au14_otra_10",
      tipo: "crear-solicitud",
      entidad: { tipo: "solicitud", id: "sol_au14_otra_10" },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 0,
      datos: { partida: { entidad: { tipo: "organizacion", id: org(10) }, versionPartida: 1 }, cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } }, motivo: "Ajena" },
    });
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls.at(-1)![0]).toEqual(fallido);
    expect(pendientesDe(agenda, org(10))).toHaveLength(2);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.9 · Recorridos completos por perfil", () => {
  it("AU15. Operación: pizarrón, ficha, propuestas, solicitudes, historial y archivadas", () => {
    const { c, agenda } = abrirApp();
    expect(c.querySelector('[aria-label="Etapas de la relación"]')).not.toBeNull();
    expect(boton(c, "Nueva organización")).toBe(c.querySelector("[data-nueva-organizacion]"));
    abrirFicha(c, org(6));
    for (const t of ["Editar datos", "Cambiar etapa", "Registrar contacto", "Archivar organización", "Solicitar corrección", "Solicitar cierre"]) {
      expect(boton(ficha(c), t) ?? boton(c, t), t).toBeDefined();
    }
    expect(c.querySelector('[data-retorno="nueva-propuesta"]')).not.toBeNull();
    volver(c);
    expect(document.activeElement?.getAttribute("data-abrir-org")).toBe(org(6)); // el foco vuelve a la tarjeta
    clic(c.querySelector("[data-ir-historial]"));
    expect(document.activeElement?.textContent).toBe("Historial de movimientos");
    volver(c);
    clic(c.querySelector("[data-ir-archivadas]"));
    expect(document.activeElement?.textContent).toBe("Organizaciones archivadas");
    volver(c);
    expect(c.querySelector('[aria-label="Etapas de la relación"]')).not.toBeNull();
    expect(estadoDe(agenda).eventos).toHaveLength(6); // recorrer no escribe
  });

  it("AU16. Revisor: solicitudes por revisar y decisiones, sin acciones de Operación", () => {
    const { c } = abrirApp("revisor");
    const panel = c.querySelector("[data-por-revisar]")!;
    expect(panel.querySelector(`[data-solicitud="${ID_AJUSTE_7}"]`)).not.toBeNull();
    expect(panel.querySelector("h3")).not.toBeNull(); // jerarquía de títulos corregida en la Fase 3.9
    abrirFicha(c, org(1));
    for (const t of ["Editar datos", "Cambiar etapa", "Archivar organización", "Solicitar corrección", "Solicitar cierre", "Nueva propuesta", "Nueva organización"]) {
      expect(boton(c, t), t).toBeUndefined();
    }
    expect(boton(c, "Registrar decisión")).toBeDefined();
    volver(c);
    clic(c.querySelector("[data-ir-historial]"));
    expect(c.querySelector('[aria-label="Movimientos confirmados"]')).not.toBeNull();
  });

  it("AU17. Auditor: consulta todo sin ninguna acción de escritura", () => {
    const { c } = abrirApp("auditor");
    const escrituras = /^(Editar datos|Cambiar etapa|Registrar contacto|Archivar organización|Solicitar corrección|Solicitar cierre|Solicitar ajuste|Nueva propuesta|Nueva organización|Registrar decisión|Revisar solicitud|Nueva revisión comercial)$/;
    const sinEscritura = () => expect([...c.querySelectorAll("button")].map(nombreAccesible).filter((t) => escrituras.test(t ?? ""))).toEqual([]);
    sinEscritura();
    for (const n of [1, 4, 7]) {
      abrirFicha(c, org(n));
      sinEscritura();
      volver(c);
    }
    clic(c.querySelector("[data-ir-historial]"));
    sinEscritura();
    volver(c);
    clic(c.querySelector("[data-ir-archivadas]"));
    sinEscritura();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.9 · Teclado, foco, etiquetas y anuncios", () => {
  it("AU18. Escape cierra los formularios y el foco vuelve al botón que los abrió", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(6));
    const casos: [string, string][] = [
      ["[data-retorno=\"nueva-propuesta\"]", '[data-panel="nueva-propuesta"], form'],
      ["[data-retorno=\"solicitar-correccion\"]", '[data-panel="solicitar-correccion"]'],
      ["[data-retorno=\"solicitar-cierre\"]", '[data-panel="solicitar-cierre"]'],
    ];
    for (const [disparador, panel] of casos) {
      const abre = c.querySelector<HTMLButtonElement>(disparador)!;
      clic(abre);
      const abierto = c.querySelector(panel)!;
      expect(abierto, disparador).not.toBeNull();
      tecla(document.activeElement, "Escape");
      expect(c.querySelector(disparador), disparador).not.toBeNull();
      expect(document.activeElement, disparador).toBe(c.querySelector(disparador));
    }
  });

  it("AU19. al cancelar, el foco vuelve al disparador (nueva organización, solicitudes, decisiones)", () => {
    const { c } = abrirApp();
    clic(c.querySelector("[data-nueva-organizacion]"));
    clic(boton(c, "Cancelar"));
    expect(document.activeElement).toBe(c.querySelector("[data-nueva-organizacion]"));
    abrirFicha(c, org(6));
    clic(c.querySelector('[data-retorno="solicitar-correccion"]'));
    clic(boton(c, "Cancelar"));
    expect(document.activeElement).toBe(c.querySelector('[data-retorno="solicitar-correccion"]'));
    volver(c);
    cambiarPerfil(c, "revisor");
    const disparador = c.querySelector<HTMLButtonElement>(`[data-por-revisar] [data-retorno="decidir-${ID_AJUSTE_7}"]`)!;
    clic(disparador);
    tecla(document.activeElement, "Escape");
    expect(document.activeElement).toBe(c.querySelector(`[data-por-revisar] [data-retorno="decidir-${ID_AJUSTE_7}"]`));
    abrirFicha(c, org(1));
    const decidir = c.querySelector<HTMLButtonElement>('[data-retorno^="decision-"]')!;
    const clave = decidir.dataset.retorno!;
    clic(decidir);
    clic(boton(c, "Cancelar"));
    expect(document.activeElement).toBe(c.querySelector(`[data-retorno="${clave}"]`));
  });

  it("AU20. todos los controles de los formularios tienen etiqueta y los botones, nombre accesible", () => {
    const { c } = abrirApp();
    const revisar = (raiz: ParentNode, donde: string) => {
      for (const campo of raiz.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea")) {
        const etiquetado =
          (campo.id && raiz.querySelector(`label[for="${campo.id}"]`)) || campo.closest("label") || campo.getAttribute("aria-label") || campo.getAttribute("aria-labelledby");
        expect(etiquetado, `${donde}: ${campo.outerHTML.slice(0, 80)}`).toBeTruthy();
      }
      for (const b of raiz.querySelectorAll("button")) {
        expect((b.getAttribute("aria-label") ?? nombreAccesible(b) ?? "").length, `${donde}: botón sin nombre`).toBeGreaterThan(0);
      }
    };
    revisar(c, "pizarrón");
    clic(c.querySelector("[data-nueva-organizacion]"));
    revisar(c, "nueva organización");
    clic(boton(c, "Cancelar"));
    abrirFicha(c, org(6));
    for (const d of ['[data-retorno="nueva-propuesta"]', '[data-retorno="solicitar-correccion"]', '[data-retorno="solicitar-cierre"]']) {
      clic(c.querySelector(d));
      revisar(c, d);
      clic(boton(c, "Cancelar"));
    }
    clic(boton(c, "Cambiar etapa"));
    revisar(c, "cambiar etapa");
    volver(c);
    clic(c.querySelector("[data-ir-historial]"));
    revisar(c, "historial");
  });

  it("AU21. los errores se anuncian como alerta y las confirmaciones como estado", () => {
    const { c } = abrirApp();
    abrirFicha(c, org(6));
    fallaUnaEscritura();
    clic(accionContacto(ficha(c)));
    expect(alerta(ficha(c))).toBe("No pudimos guardar el contacto. Probá de nuevo.");
    clic(boton(ficha(c), "Probá de nuevo"));
    expect(statusTexto(c)).toContain("Contacto registrado. Último contacto: hoy.");
    // Error de validación del formulario de corrección, anunciado y enfocado.
    clic(c.querySelector('[data-retorno="solicitar-correccion"]'));
    clic(boton(c, "Continuar"));
    expect(c.querySelector('[data-panel="solicitar-correccion"] [role="alert"]')).not.toBeNull();
    clic(boton(c, "Cancelar"));
    // Confirmación de una solicitud enviada.
    pedirCierre(c, "Terminó");
    enviar(c);
    expect(texto(c.querySelector("[data-aviso-solicitudes]"))).toBe("Solicitud de cierre enviada: la etapa no cambia hasta que un Revisor la apruebe.");
    expect(c.querySelector("[data-aviso-solicitudes]")!.closest('[role="status"]') ?? c.querySelector('[data-aviso-solicitudes][role="status"]')).not.toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.9 · Antecedentes, escrituras y persistencia", () => {
  it("AU22. los antecedentes confirmados se conservan íntegros tras las prevenciones R-20 y R-22", () => {
    const { c, agenda } = abrirApp();
    const antes = estadoDe(agenda);
    const eventos = JSON.stringify(antes.eventos);
    const rechazados = JSON.stringify(antes.antecedentesRechazados);
    const solicitudes = JSON.stringify(antes.solicitudes);
    abrirFicha(c, org(7));
    pedirCorreccion(c, { contactoRol: "Secretaría de Administración" }, "Repetido");
    clic(boton(c, "Cancelar"));
    volver(c);
    abrirFicha(c, org(6));
    clic(accionContacto(ficha(c)));
    clic(accionContacto(ficha(c))); // desactivado: nada
    const despues = estadoDe(agenda);
    expect(JSON.stringify(despues.eventos.slice(0, 6))).toBe(eventos);
    expect(JSON.stringify(despues.antecedentesRechazados)).toBe(rechazados);
    expect(JSON.stringify(despues.solicitudes)).toBe(solicitudes);
    expect(despues.eventos).toHaveLength(7); // solo el registro de contacto legítimo
  });

  it("AU23. consultar no escribe ni envía comandos (los tres perfiles)", () => {
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      const { c, ejecutar } = abrirApp(perfil);
      const escrituras = setItem.mock.calls.length;
      abrirFicha(c, org(7));
      for (const b of c.querySelectorAll<HTMLButtonElement>("[data-ficha] button[aria-expanded]")) clic(b);
      volver(c);
      clic(c.querySelector("[data-ir-historial]"));
      const detalle = boton(c, "Ver detalle");
      if (detalle) clic(detalle);
      volver(c);
      clic(c.querySelector("[data-ir-archivadas]"));
      volver(c);
      expect(ejecutar, perfil).not.toHaveBeenCalled();
      expect(setItem.mock.calls.length, perfil).toBe(escrituras);
      desmontar();
      document.body.innerHTML = "";
    }
  });

  it("AU24. persiste tras recargar: «Contacto registrado hoy» y la detección de duplicados siguen vigentes", () => {
    const { reloj } = relojMovil();
    const { c } = abrirApp("operacion", crearAgenda({ reloj }));
    abrirFicha(c, org(6));
    clic(accionContacto(ficha(c)));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Antes de recargar");
    enviar(c);
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    desmontar();
    setItem.mockClear();
    const { c: c2, ejecutar } = abrirApp("operacion", crearAgenda({ reloj }));
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
    abrirFicha(c2, org(6));
    expect(nombreAccesible(accionContacto(ficha(c2))!)).toBe("Contacto registrado hoy");
    pedirCorreccion(c2, { contactoRol: "Tesorería" }, "Después de recargar");
    expect(aviso(c2)).not.toBeNull();
    expect(ejecutar).not.toHaveBeenCalled();
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
    expect(guardado().schemaVersion).toBe(2);
  });

  it("AU25. se conservan las funcionalidades anteriores (etapa, propuesta, decisión, filtros e historial)", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-trabajo-en-curso"));
    clic(boton(c, "Guardá la etapa"));
    expect(orgDe(agenda, org(6)).etapa).toBe("trabajo-en-curso");
    clic(c.querySelector('[data-retorno="nueva-propuesta"]'));
    expect(document.activeElement?.textContent).toContain("propuesta");
    clic(boton(c, "Cancelar"));
    pedirCorreccion(c, { contactoRol: "Tesorería" }, "Rol nuevo");
    enviar(c);
    volver(c);
    cambiarPerfil(c, "revisor");
    const sol = pendientesDe(agenda, org(6))[0];
    clic(boton(c.querySelector(`[data-por-revisar] [data-solicitud="${sol.id}"]`)!, "Revisar solicitud"));
    clic(c.querySelector(`#decidir-${sol.id}-aprobada`));
    clic(boton(c, "Continuar"));
    clic(boton(c, "Confirmar decisión"));
    expect(orgDe(agenda, org(6)).contactoRol).toBe("Tesorería");
    escribir(c.querySelector<HTMLInputElement>('input[type="search"]')!, "Salud");
    expect(c.querySelectorAll('[aria-label="Etapas de la relación"] [data-abrir-org]')).toHaveLength(1);
    clic(c.querySelector("[data-ir-historial]"));
    expect(c.querySelectorAll('[aria-label="Movimientos confirmados"] [data-movimiento]').length).toBeGreaterThan(6);
  });
});
