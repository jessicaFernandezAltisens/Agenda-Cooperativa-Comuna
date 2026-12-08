// @vitest-environment jsdom
/**
 * Fase 3.4 · Etapas, registro de contacto y calendario de referencia (R-17), con la interfaz y el motor integrados.
 * App real en StrictMode, semilla real, reloj inyectable (móvil), `setInterval` simulado y el localStorage de jsdom.
 * EC1…EC30 corresponden, en orden, a las pruebas 1…30 pedidas en la Fase 3.4.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { INTERVALO_CALENDARIO_MS } from "@/estado/calendario";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import type { Reloj } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { cerrarSesion, entrar, salirSinGuardar } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const INICIO = "2026-12-04T15:00:00.000Z"; // 12:00 en Montevideo: hoy = 2026-12-04

/** Reloj inyectable que se puede mover. */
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
const texto = (c: Element) => c.textContent ?? "";
const nombreAccesible = (el: Element) => {
  const copia = el.cloneNode(true) as Element;
  copia.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return copia.textContent?.trim();
};
const boton = (c: ParentNode, t: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent === t || nombreAccesible(b) === t);
const clic = (el: Element | null | undefined) => {
  if (!el) throw new Error("elemento inexistente");
  act(() => (el as HTMLElement).click());
};
const estadoDe = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error("agenda no lista");
  return f.estado;
};
const orgDe = (a: Agenda, id: string) => estadoDe(a).organizaciones.find((o) => o.id === id)!;
const guardado = (): PersistenciaV2 => JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
const tarjeta = (c: HTMLElement, id: string) => c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`);
const enColumna = (c: HTMLElement, etapa: string, id: string) => c.querySelector(`[aria-labelledby="etapa-${etapa}"] [data-abrir-org="${id}"]`) !== null;
const cantidadEnEtapa = (c: HTMLElement, etapa: string) => c.querySelector(`[aria-labelledby="etapa-${etapa}"] .sr-only`)?.textContent;
const filas = () => [...document.querySelectorAll('[aria-label="Organizaciones sin contacto"] li')];
const filaDe = (id: string) => filas().find((li) => li.querySelector(`[data-abrir-org="${id}"]`));
const idsSinContacto = () => filas().map((li) => li.querySelector("[data-abrir-org]")!.getAttribute("data-abrir-org"));
const contadorSinContacto = (c: HTMLElement) => c.querySelector('[aria-labelledby="titulo-sin-contacto"] .sr-only')?.textContent;
const alerta = (c: ParentNode) => c.querySelector('[role="alert"]')?.textContent ?? null;
const statusTexto = (c: ParentNode) => [...c.querySelectorAll('[role="status"]')].map((s) => s.textContent).join("");
const ficha = (c: HTMLElement) => c.querySelector("[data-ficha]")!;
const filaFicha = (c: HTMLElement, etiqueta: string) =>
  [...ficha(c).querySelectorAll("dl > div")].find((d) => d.querySelector("dt")?.textContent === etiqueta)?.querySelector("dd")?.textContent;
const abrirFicha = (c: HTMLElement, id: string) => clic(tarjeta(c, id));
const volver = (c: HTMLElement) => clic(boton(c, "← Volver al pizarrón"));

function cambiarEtapaUI(c: HTMLElement, id: string, destino: string, { abrir = true } = {}) {
  if (abrir) abrirFicha(c, id);
  clic(boton(c, "Cambiar etapa"));
  clic(c.querySelector(`#destino-${destino}`));
  clic(boton(c, "Guardá la etapa"));
}
const registrarEnFila = (id: string) => clic(filaDe(id)?.querySelector('[data-accion="registrar-contacto"]'));
const registrarEnFicha = (c: HTMLElement) => clic(ficha(c).querySelector('[data-accion="registrar-contacto"]'));

/** Datos sintéticos adicionales, creados por el motor como lo haría la interfaz (no se toca la semilla). */
function crearDirecta(agenda: Agenda, n: number, fecha: string, etapa: string) {
  const id = `org_prueba_${n}`;
  act(() => {
    expect(
      agenda.ejecutar({
        id: `cmd_prueba_crear_${n}`,
        tipo: "crear-organizacion",
        entidad: { tipo: "organizacion", id },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: 0,
        datos: { nombre: `Organización de prueba ${n}`, tipo: "gremial", localidad: null, contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: fecha },
      }).estado,
    ).toBe("aplicado");
    if (etapa !== "consulta") {
      expect(
        agenda.ejecutar({
          id: `cmd_prueba_etapa_${n}`,
          tipo: "cambiar-etapa",
          entidad: { tipo: "organizacion", id },
          actor: "act_operacion",
          instante: agenda.instante(),
          revisionEsperada: 1,
          datos: { etapa },
        }).estado,
      ).toBe("aplicado");
    }
  });
  return id;
}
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

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Cambio de etapa", () => {
  it("EC1. cambio válido: comando aprobado con la versión visible, confirmado por el motor", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    expect(document.activeElement?.textContent).toBe("Cambiar etapa"); // título del panel
    expect(c.querySelector<HTMLInputElement>("#destino-consulta")!.checked).toBe(true); // etapa actual
    clic(c.querySelector("#destino-trabajo-en-curso"));
    clic(boton(c, "Guardá la etapa"));
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar.mock.calls[0][0]).toMatchObject({
      tipo: "cambiar-etapa",
      entidad: { tipo: "organizacion", id: org(6) },
      actor: "act_operacion",
      revisionEsperada: 1,
      datos: { etapa: "trabajo-en-curso" },
    });
    expect(orgDe(agenda, org(6))).toMatchObject({ etapa: "trabajo-en-curso", version: 2 });
    expect(statusTexto(c)).toBe("Etapa cambiada a Trabajo en curso.");
    expect(filaFicha(c, "Etapa actual")).toBe("Trabajo en curso");
    expect(document.activeElement).toBe(boton(c, "Cambiar etapa"));
    const evento = estadoDe(agenda).eventos.at(-1)!;
    expect(evento).toMatchObject({ efecto: "Etapa: Consulta → Trabajo en curso", versionAnterior: 1, versionNueva: 2 });
  });

  it("EC2. el pizarrón se actualiza al instante", () => {
    const { c } = abrirApp();
    expect(enColumna(c, "consulta", org(6))).toBe(true);
    cambiarEtapaUI(c, org(6), "en-pausa");
    volver(c);
    expect(enColumna(c, "consulta", org(6))).toBe(false);
    expect(enColumna(c, "en-pausa", org(6))).toBe(true);
  });

  it("EC3. los contadores se actualizan sin recargar", () => {
    const { c } = abrirApp();
    expect([cantidadEnEtapa(c, "consulta"), cantidadEnEtapa(c, "propuesta-enviada")]).toEqual(["2 organizaciones", "3 organizaciones"]);
    cambiarEtapaUI(c, org(6), "propuesta-enviada");
    volver(c);
    expect([cantidadEnEtapa(c, "consulta"), cantidadEnEtapa(c, "propuesta-enviada")]).toEqual(["1 organización", "4 organizaciones"]);
    expect(setItem).toHaveBeenCalledTimes(2); // siembra + el cambio; nada más (ningún contador se guarda)
  });

  it("EC4. cambiar la etapa conserva la fecha de último contacto y el resto de los datos", () => {
    const { c, agenda } = abrirApp();
    const antes = orgDe(agenda, org(4));
    cambiarEtapaUI(c, org(4), "consulta");
    const despues = orgDe(agenda, org(4));
    expect(despues).toEqual({ ...antes, etapa: "consulta", version: antes.version + 1 });
    expect(filaFicha(c, "Último contacto")).toBe("22/11/2026");
  });

  it("EC5. «Sin contacto» se recalcula con el límite de la nueva etapa (en ambos sentidos)", () => {
    const { c } = abrirApp();
    expect(idsSinContacto()).toEqual([org(5), org(1), org(2)]);
    // Federación: 18 días; en Propuesta enviada (límite 15) está; en Consulta (límite 30) no.
    cambiarEtapaUI(c, org(2), "consulta");
    volver(c);
    expect(idsSinContacto()).toEqual([org(5), org(1)]);
    expect(contadorSinContacto(c)).toBe("2 organizaciones sin contacto");
    // Instituto: 60 días en En pausa (sin límite); en Consulta entra.
    cambiarEtapaUI(c, org(9), "consulta");
    volver(c);
    expect(idsSinContacto()).toEqual([org(9), org(5), org(1)]);
    expect(texto(filaDe(org(9))!)).toContain("60 días sin contacto (límite: 30)");
  });

  it("EC6. si la etapa elegida es la actual no se envía ningún comando", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(boton(c, "Guardá la etapa"));
    expect(statusTexto(c)).toContain("Ya está en Consulta: no hay nada que cambiar.");
    clic(c.querySelector("#destino-en-pausa"));
    clic(c.querySelector("#destino-consulta"));
    clic(boton(c, "Guardá la etapa"));
    expect(ejecutar).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("EC7. Finalizado no se puede elegir como destino y el motor también lo rechaza", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    const destinos = [...c.querySelectorAll<HTMLInputElement>('input[name="destino-etapa"]')].map((i) => i.value);
    expect(destinos).toEqual(["consulta", "propuesta-enviada", "trabajo-en-curso", "en-pausa"]);
    expect(c.querySelector("#destino-finalizado")).toBeNull();
    expect(c.querySelector("[data-aviso-cierre]")?.textContent).toContain("Para finalizar esta organización tenés que solicitar un cierre. Un Revisor deberá aprobarlo.");
    expect(ejecutar).not.toHaveBeenCalled();
    const r = directo(agenda, {
      id: "cmd_ec7",
      tipo: "cambiar-etapa",
      entidad: { tipo: "organizacion", id: org(6) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { etapa: "finalizado" },
    });
    expect(r).toMatchObject({ estado: "rechazado", codigo: "datos-invalidos" });
    expect(orgDe(agenda, org(6)).etapa).toBe("consulta");
  });

  it("EC8. desde Finalizado se puede salir a las etapas aprobadas (A-2)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(7));
    clic(boton(c, "Cambiar etapa"));
    expect(c.querySelectorAll('input[name="destino-etapa"]:checked')).toHaveLength(0); // sin preselección
    expect(c.querySelector("[data-aviso-cierre]")?.textContent).toContain("volver exige otro cierre aprobado");
    clic(boton(c, "Guardá la etapa"));
    expect(statusTexto(c)).toContain("Elegí la nueva etapa.");
    expect(ejecutar).not.toHaveBeenCalled();
    clic(c.querySelector("#destino-en-pausa"));
    clic(boton(c, "Guardá la etapa"));
    expect(orgDe(agenda, org(7)).etapa).toBe("en-pausa");
    volver(c);
    cambiarEtapaUI(c, org(8), "trabajo-en-curso");
    expect(orgDe(agenda, org(8)).etapa).toBe("trabajo-en-curso");
  });

  it("EC9. una organización archivada no ofrece cambiar etapa ni registrar contacto; el motor tampoco lo admite", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    expect(ficha(c).querySelector("[data-archivada]")).not.toBeNull();
    expect(boton(c, "Cambiar etapa")).toBeUndefined();
    expect(ficha(c).querySelector('[data-accion="registrar-contacto"]')).toBeNull();
    const version = orgDe(agenda, org(6)).version;
    const base = { entidad: { tipo: "organizacion", id: org(6) }, actor: "act_operacion", instante: agenda.instante(), revisionEsperada: version };
    expect(directo(agenda, { ...base, id: "cmd_ec9a", tipo: "cambiar-etapa", datos: { etapa: "en-pausa" } })).toMatchObject({ codigo: "regla-incumplida" });
    expect(directo(agenda, { ...base, id: "cmd_ec9b", tipo: "registrar-contacto", datos: { fecha: "2026-12-04" } })).toMatchObject({ codigo: "regla-incumplida" });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Registrar contacto", () => {
  it("EC10. registro directo desde «Sin contacto»: sin formulario, mensaje breve y foco en la fila siguiente", () => {
    const { c, agenda, ejecutar } = abrirApp();
    const accion = filaDe(org(5))!.querySelector('[data-accion="registrar-contacto"]')!;
    expect(accion.getAttribute("aria-label")).toBe("Registrar contacto con Gremial de Pequeños Comercios (ejemplo)");
    registrarEnFila(org(5));
    // Fase 3.7: el buscador y los filtros del panel no son un formulario de contacto; se excluyen.
    expect([...c.querySelectorAll("form, input, select")].filter((x) => !x.closest("[data-filtros]"))).toEqual([]);
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ tipo: "registrar-contacto", revisionEsperada: 1, datos: { fecha: "2026-12-04" } });
    expect(orgDe(agenda, org(5)).fechaUltimoContacto).toBe("2026-12-04");
    expect(idsSinContacto()).toEqual([org(1), org(2)]);
    expect(statusTexto(c)).toBe("Contacto registrado: Gremial de Pequeños Comercios (ejemplo).");
    // La fila desapareció: el foco pasa a la acción de la siguiente.
    expect(document.activeElement).toBe(filaDe(org(1))!.querySelector('[data-accion="registrar-contacto"]'));
    // Al vaciarse la lista, el foco va al título.
    registrarEnFila(org(1));
    registrarEnFila(org(2));
    expect(idsSinContacto()).toEqual([]);
    expect(document.activeElement?.id).toBe("titulo-sin-contacto");
  });

  it("EC11. registro desde la ficha: 0 días y fecha de hoy", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    expect(filaFicha(c, "Días sin contacto")).toBe("8 días (límite: 30)");
    registrarEnFicha(c);
    expect(statusTexto(c)).toBe("Contacto registrado. Último contacto: hoy.");
    expect(filaFicha(c, "Días sin contacto")).toBe("0 días (límite: 30)");
    expect(filaFicha(c, "Último contacto")).toBe("04/12/2026");
    expect(orgDe(agenda, org(6))).toMatchObject({ fechaUltimoContacto: "2026-12-04", version: 2 });
  });

  it("EC12. caso de aceptación: Federación de Cooperativas del Litoral (ejemplo)", () => {
    const { reloj } = relojMovil();
    const agenda = crearAgenda({ reloj });
    const { c, ejecutar } = abrirApp("operacion", agenda);
    const antes = estadoDe(agenda);
    const fed = orgDe(agenda, org(2));
    // Estado inicial (semilla real, sin alterar).
    expect(fed).toMatchObject({ nombre: "Federación de Cooperativas del Litoral (ejemplo)", etapa: "propuesta-enviada" });
    expect(texto(filaDe(org(2))!)).toContain("18 días sin contacto (límite: 15)");
    expect(contadorSinContacto(c)).toBe("3 organizaciones sin contacto");
    // Desde «Sin contacto», «Registrar contacto».
    registrarEnFila(org(2));
    // Ningún formulario (Fase 3.7: se excluyen el buscador y los filtros del panel).
    expect([...c.querySelectorAll("form, input, select, [data-panel]")].filter((x) => !x.closest("[data-filtros]"))).toEqual([]);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    const despues = estadoDe(agenda);
    expect(orgDe(agenda, org(2))).toEqual({ ...fed, fechaUltimoContacto: "2026-12-04", version: fed.version + 1 });
    expect(filaDe(org(2))).toBeUndefined();
    expect(contadorSinContacto(c)).toBe("2 organizaciones sin contacto");
    expect(enColumna(c, "propuesta-enviada", org(2))).toBe(true);
    abrirFicha(c, org(2));
    expect(filaFicha(c, "Días sin contacto")).toBe("0 días (límite: 15)");
    expect(filaFicha(c, "Etapa actual")).toBe("Propuesta enviada");
    // Un único evento de dominio.
    const nuevos = despues.eventos.slice(antes.eventos.length);
    expect(nuevos).toHaveLength(1);
    expect(nuevos[0]).toMatchObject({ efecto: "Contacto registrado", entidad: { id: org(2) }, actor: "act_operacion", perfil: "operacion" });
    expect(despues.antecedentesRechazados).toEqual(antes.antecedentesRechazados);
    expect(despues.revision).toBe(antes.revision + 1);
    // Se conserva al recargar y volver a ingresar.
    desmontar();
    const otra = abrirApp("auditor", crearAgenda({ reloj }));
    expect(filaDe(org(2))).toBeUndefined();
    expect(contadorSinContacto(otra.c)).toBe("2 organizaciones sin contacto");
    expect(guardado().organizaciones.find((o) => o.id === org(2))).toMatchObject({ fechaUltimoContacto: "2026-12-04", etapa: "propuesta-enviada" });
    cerrarSesion(otra.c);
    entrar(otra.c, { perfil: "revisor" });
    abrirFicha(otra.c, org(2));
    expect(filaFicha(otra.c, "Días sin contacto")).toBe("0 días (límite: 15)");
  });

  it("EC13. registrar contacto conserva la etapa y solo cambia la fecha", () => {
    const { agenda } = abrirApp();
    const antes = orgDe(agenda, org(1));
    registrarEnFila(org(1));
    expect(orgDe(agenda, org(1))).toEqual({ ...antes, fechaUltimoContacto: "2026-12-04", version: antes.version + 1 });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Límites de «Sin contacto»", () => {
  const limite = (n: number, etapa: string, nombreEtapa: string, dias: number, fechaIgual: string, fechaMas: string) =>
    it(`EC${n}. ${nombreEtapa}: ${dias} días no activa la marca; ${dias + 1} sí`, () => {
      const { c, agenda } = abrirApp();
      const igual = crearDirecta(agenda, n * 10, fechaIgual, etapa);
      const mas = crearDirecta(agenda, n * 10 + 1, fechaMas, etapa);
      expect(idsSinContacto()).toContain(mas);
      expect(idsSinContacto()).not.toContain(igual);
      expect(texto(filaDe(mas)!)).toContain(`${dias + 1} días sin contacto (límite: ${dias})`);
      clic(tarjeta(c, igual));
      expect(filaFicha(c, "Días sin contacto")).toBe(`${dias} días (límite: ${dias})`);
      // Nada derivado se guarda.
      const o = guardado().organizaciones.find((x) => x.id === mas)!;
      expect(Object.keys(o).sort()).toEqual(
        ["archivadaEn", "areaTrabajo", "contactoRol", "creadaEn", "etapa", "fechaUltimoContacto", "id", "localidad", "nombre", "tipo", "version"].sort(),
      );
    });
  limite(14, "consulta", "Consulta", 30, "2026-11-04", "2026-11-03");
  limite(15, "propuesta-enviada", "Propuesta enviada", 15, "2026-11-19", "2026-11-18");
  limite(16, "trabajo-en-curso", "Trabajo en curso", 21, "2026-11-13", "2026-11-12");

  it("EC17. Finalizado, En pausa y archivadas nunca aparecen en «Sin contacto»", () => {
    const { c, agenda } = abrirApp();
    const pausa = crearDirecta(agenda, 170, "2025-01-01", "en-pausa");
    for (const id of [org(7), org(8), org(9), pausa]) expect(idsSinContacto()).not.toContain(id);
    abrirFicha(c, org(8));
    expect(filaFicha(c, "Días sin contacto")).toBe("90 días (sin límite en esta etapa)");
    volver(c);
    abrirFicha(c, org(5));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    volver(c);
    expect(idsSinContacto()).not.toContain(org(5));
  });

  it("EC18. se puede registrar contacto en Finalizado y en En pausa (decisión aprobada)", () => {
    const { c, agenda } = abrirApp();
    for (const [id, etapa] of [[org(7), "finalizado"], [org(9), "en-pausa"]] as const) {
      abrirFicha(c, id);
      registrarEnFicha(c);
      expect(statusTexto(c)).toBe("Contacto registrado. Último contacto: hoy.");
      expect(orgDe(agenda, id)).toMatchObject({ etapa, fechaUltimoContacto: "2026-12-04" });
      expect(filaFicha(c, "Días sin contacto")).toBe("0 días (sin límite en esta etapa)");
      volver(c);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Permisos", () => {
  const sinEscritura = (perfil: PerfilId) => {
    const { c, agenda } = abrirApp(perfil);
    expect(idsSinContacto()).toEqual([org(5), org(1), org(2)]); // consulta las marcas
    expect(c.querySelector('[data-accion="registrar-contacto"]')).toBeNull();
    expect(texto(filaDe(org(2))!)).toContain("18 días sin contacto");
    for (const id of [org(2), org(7)]) {
      abrirFicha(c, id);
      expect(filaFicha(c, "Etapa actual")).toBeTruthy();
      expect(filaFicha(c, "Días sin contacto")).toBeTruthy();
      expect(boton(c, "Cambiar etapa")).toBeUndefined();
      expect(boton(c, "Registrar contacto")).toBeUndefined();
      volver(c);
    }
    const actor = perfil === "revisor" ? "act_revisor" : "act_auditor";
    const base = { entidad: { tipo: "organizacion", id: org(2) }, actor, instante: agenda.instante(), revisionEsperada: 1 };
    expect(directo(agenda, { ...base, id: `cmd_${perfil}_c`, tipo: "registrar-contacto", datos: { fecha: "2026-12-04" } })).toMatchObject({ codigo: "sin-permiso" });
    expect(directo(agenda, { ...base, id: `cmd_${perfil}_e`, tipo: "cambiar-etapa", datos: { etapa: "en-pausa" } })).toMatchObject({ codigo: "sin-permiso" });
    expect(orgDe(agenda, org(2))).toMatchObject({ etapa: "propuesta-enviada", fechaUltimoContacto: "2026-11-16" });
  };
  it("EC19. Revisor: consulta etapas y días, sin acciones de escritura", () => sinEscritura("revisor"));
  it("EC20. Auditor: consulta etapas y días, sin acciones de escritura", () => sinEscritura("auditor"));
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Errores, reintentos y conflictos", () => {
  it("EC21. un fallo de persistencia no cambia la pantalla como si se hubiera guardado", () => {
    const { c, agenda } = abrirApp();
    const estadoAntes = agenda.instantanea();
    fallaUnaEscritura();
    registrarEnFila(org(2));
    expect(alerta(filaDe(org(2))!)).toBe("No pudimos guardar el contacto. Probá de nuevo.");
    expect(texto(filaDe(org(2))!)).toContain("18 días sin contacto");
    expect(contadorSinContacto(c)).toBe("3 organizaciones sin contacto");
    expect(statusTexto(c)).toBe("");
    expect(agenda.instantanea()).toBe(estadoAntes);
    expect(document.activeElement).toBe(filaDe(org(2))!.querySelector('[role="alert"]')!.parentElement);
    // Etapa: tampoco cambia nada visible. (Fase 4.4, O-1: salir con el contacto sin guardar pide confirmación.)
    abrirFicha(c, org(6));
    salirSinGuardar();
    fallaUnaEscritura();
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    clic(boton(c, "Guardá la etapa"));
    expect(alerta(c)).toBe("No pudimos guardar la etapa. Probá de nuevo.");
    expect(filaFicha(c, "Etapa actual")).toBe("Consulta");
    expect(statusTexto(c)).toBe("");
    expect(orgDe(agenda, org(6)).etapa).toBe("consulta");
  });

  it("EC22. «Probá de nuevo» reenvía el mismo comando (mismo id y misma fecha), incluso si cambió el día", () => {
    const { reloj, mover } = relojMovil();
    const agenda = crearAgenda({ reloj });
    const { c, ejecutar } = abrirApp("operacion", agenda);
    fallaUnaEscritura();
    registrarEnFila(org(2));
    clic(boton(filaDe(org(2))!, "Probá de nuevo"));
    expect(ejecutar).toHaveBeenCalledTimes(2);
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]);
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado", repetido: false });
    expect(filaDe(org(2))).toBeUndefined();
    // Etapa: el reintento también reenvía el comando original.
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    fallaUnaEscritura();
    clic(boton(c, "Guardá la etapa"));
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[3][0]).toEqual(ejecutar.mock.calls[2][0]);
    expect(orgDe(agenda, org(6)).etapa).toBe("en-pausa");
    volver(c);
    // R-8 no se resuelve aquí: tras cambiar el día, el reintento NO cambia la fecha ni el id del comando pendiente.
    fallaUnaEscritura();
    registrarEnFila(org(1));
    mover("2026-12-05T15:00:00.000Z");
    clic(boton(filaDe(org(1))!, "Probá de nuevo"));
    expect(ejecutar.mock.calls[5][0]).toEqual(ejecutar.mock.calls[4][0]);
    expect((ejecutar.mock.calls[5][0] as { datos: { fecha: string } }).datos.fecha).toBe("2026-12-04");
  });

  it("EC23. un doble clic no duplica efectos", () => {
    const { c, agenda } = abrirApp();
    const eventos = () => estadoDe(agenda).eventos.length;
    const n0 = eventos();
    const accion = filaDe(org(2))!.querySelector<HTMLButtonElement>('[data-accion="registrar-contacto"]')!;
    act(() => {
      accion.click();
      accion.click();
    });
    expect(eventos()).toBe(n0 + 1);
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    const guardar = boton(c, "Guardá la etapa")!;
    act(() => {
      guardar.click();
      guardar.click();
    });
    expect(eventos()).toBe(n0 + 2);
    // Seguimos en la ficha: doble clic en «Registrar contacto».
    const enFicha = ficha(c).querySelector<HTMLButtonElement>('[data-accion="registrar-contacto"]')!;
    act(() => {
      enFicha.click();
      enFicha.click();
    });
    expect(eventos()).toBe(n0 + 3);
    expect(estadoDe(agenda).antecedentesRechazados).toHaveLength(1); // solo el de la semilla
  });

  it("EC24. conflicto de versión: no se sobrescribe, se explica y se puede revisar antes de una operación nueva", () => {
    const { c, agenda, ejecutar } = abrirApp();
    // Contacto: falla el guardado, otra operación cambia la organización y el reintento choca.
    fallaUnaEscritura();
    registrarEnFila(org(2));
    directo(agenda, {
      id: "cmd_ec24_ajeno",
      tipo: "editar-organizacion",
      entidad: { tipo: "organizacion", id: org(2) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { campos: { contactoRol: "Mesa Directiva" } },
    });
    clic(boton(filaDe(org(2))!, "Probá de nuevo"));
    expect(alerta(filaDe(org(2))!)).toBe(
      "La organización cambió desde tu intento (se esperaba la versión 1 y ahora está en la 2). No registramos nada.",
    );
    expect(orgDe(agenda, org(2))).toMatchObject({ contactoRol: "Mesa Directiva", fechaUltimoContacto: "2026-11-16", version: 2 });
    clic(boton(filaDe(org(2))!, "Revisá el estado actualizado"));
    expect(document.activeElement).toBe(filaDe(org(2))!.querySelector('[data-accion="registrar-contacto"]'));
    registrarEnFila(org(2));
    const ultimo = ejecutar.mock.calls.at(-1)![0] as { id: string; revisionEsperada: number };
    expect(ultimo.revisionEsperada).toBe(2);
    expect(ultimo.id).not.toBe((ejecutar.mock.calls[0][0] as { id: string }).id);
    expect(orgDe(agenda, org(2))).toMatchObject({ contactoRol: "Mesa Directiva", fechaUltimoContacto: "2026-12-04", version: 3 });

    // Etapa: la organización cambia mientras el panel está abierto.
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-trabajo-en-curso"));
    directo(agenda, {
      id: "cmd_ec24_etapa_ajena",
      tipo: "cambiar-etapa",
      entidad: { tipo: "organizacion", id: org(6) },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { etapa: "en-pausa" },
    });
    clic(boton(c, "Guardá la etapa"));
    expect(alerta(c)).toBe("La organización cambió mientras elegías: ahora está en En pausa (versión 2). No cambiamos nada.");
    expect(orgDe(agenda, org(6))).toMatchObject({ etapa: "en-pausa", version: 2 });
    clic(boton(c, "Revisá el estado actualizado"));
    expect(c.querySelector("[data-panel]")?.textContent).toContain("Ahora está en En pausa.");
    clic(boton(c, "Guardá la etapa"));
    expect(orgDe(agenda, org(6))).toMatchObject({ etapa: "trabajo-en-curso", version: 3 });
  });

  it("EC25. los resultados se conservan al recargar", () => {
    const { reloj } = relojMovil();
    const { c } = abrirApp("operacion", crearAgenda({ reloj }));
    cambiarEtapaUI(c, org(6), "propuesta-enviada");
    volver(c);
    registrarEnFila(org(5));
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    desmontar();
    setItem.mockClear();
    const { c: c2 } = abrirApp("revisor", crearAgenda({ reloj }));
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
    expect(enColumna(c2, "propuesta-enviada", org(6))).toBe(true);
    expect(idsSinContacto()).toEqual([org(1), org(2)]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.4 · Calendario de referencia (R-17)", () => {
  it("EC26. al cambiar el día en Montevideo se actualizan días, «Sin contacto», contadores y la ficha abierta", () => {
    const { reloj, mover } = relojMovil("2026-12-05T02:58:00.000Z"); // 23:58 del 4 en Montevideo (en UTC ya es el 5)
    const agenda = crearAgenda({ reloj });
    const { c } = abrirApp("operacion", agenda);
    const limite = crearDirecta(agenda, 260, "2026-11-04", "consulta"); // 30 días: todavía no
    expect(idsSinContacto()).not.toContain(limite);
    expect(texto(filaDe(org(2))!)).toContain("18 días");
    // Pasa un minuto, pero sigue siendo el 4 en Montevideo: nada cambia.
    mover("2026-12-05T02:59:30.000Z");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(texto(filaDe(org(2))!)).toContain("18 días");
    // Medianoche en Montevideo.
    mover("2026-12-05T03:00:10.000Z");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(texto(filaDe(org(2))!)).toContain("19 días");
    expect(idsSinContacto()).toContain(limite);
    expect(texto(filaDe(limite)!)).toContain("31 días sin contacto (límite: 30)");
    expect(contadorSinContacto(c)).toBe("4 organizaciones sin contacto");
    // Ficha abierta.
    abrirFicha(c, org(6));
    expect(filaFicha(c, "Días sin contacto")).toBe("9 días (límite: 30)");
    mover("2026-12-06T03:00:10.000Z");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(filaFicha(c, "Días sin contacto")).toBe("10 días (límite: 30)");
    // Registrar contacto usa el «hoy» vigente de Montevideo.
    registrarEnFicha(c);
    expect(orgDe(agenda, org(6)).fechaUltimoContacto).toBe("2026-12-06");
  });

  it("EC27. se actualiza al recuperar el foco o al volver a una pestaña suspendida", () => {
    const { reloj, mover } = relojMovil();
    const { c } = abrirApp("operacion", crearAgenda({ reloj }));
    mover("2026-12-05T15:00:00.000Z");
    expect(texto(filaDe(org(2))!)).toContain("18 días"); // sin temporizador ni foco, todavía no
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(texto(filaDe(org(2))!)).toContain("19 días");
    // Pestaña oculta: no se recalcula hasta volver a verse.
    mover("2026-12-06T15:00:00.000Z");
    const visibilidad = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(texto(filaDe(org(2))!)).toContain("19 días");
    visibilidad.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(texto(filaDe(org(2))!)).toContain("20 días");
    expect(contadorSinContacto(c)).toBe("3 organizaciones sin contacto");
  });

  it("EC28. la actualización del calendario no escribe, no envía comandos ni genera eventos", () => {
    const { reloj, mover } = relojMovil();
    const agenda = crearAgenda({ reloj });
    const { ejecutar } = abrirApp("operacion", agenda);
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    const fase = agenda.instantanea();
    setItem.mockClear();
    for (const dia of ["05", "06", "07"]) {
      mover(`2026-12-${dia}T15:00:00.000Z`);
      act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
    }
    expect(texto(filaDe(org(2))!)).toContain("21 días");
    expect(setItem).not.toHaveBeenCalled();
    expect(ejecutar).not.toHaveBeenCalled();
    expect(agenda.instantanea()).toBe(fase);
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
  });

  it("EC29. se liberan el temporizador y los oyentes al salir y al desmontar", () => {
    const agrega = vi.spyOn(window, "addEventListener");
    const quita = vi.spyOn(window, "removeEventListener");
    const agregaDoc = vi.spyOn(document, "addEventListener");
    const quitaDoc = vi.spyOn(document, "removeEventListener");
    const agenda = crearAgenda({ reloj: relojMovil().reloj });
    const { c } = abrirApp("operacion", agenda);
    const activos = (tipo: string, a: typeof agrega, q: typeof quita) =>
      a.mock.calls.filter(([t]) => t === tipo).length - q.mock.calls.filter(([t]) => t === tipo).length;
    expect(vi.getTimerCount()).toBe(1);
    expect(activos("focus", agrega, quita)).toBe(1);
    expect(activos("pageshow", agrega, quita)).toBe(1);
    expect(activos("visibilitychange", agregaDoc, quitaDoc)).toBe(1);
    cerrarSesion(c); // el panel se desmonta
    expect(vi.getTimerCount()).toBe(0);
    expect(activos("focus", agrega, quita)).toBe(0);
    expect(activos("pageshow", agrega, quita)).toBe(0);
    expect(activos("visibilitychange", agregaDoc, quitaDoc)).toBe(0);
    expect(agenda.suscriptores()).toBe(0);
    entrar(c);
    expect(vi.getTimerCount()).toBe(1);
    desmontar();
    expect(vi.getTimerCount()).toBe(0);
    expect(activos("focus", agrega, quita)).toBe(0);
    expect(agenda.suscriptores()).toBe(0);
  });

  it("EC30. en StrictMode queda un único temporizador (sin duplicados)", () => {
    const comprobar = vi.spyOn(window, "setInterval");
    const { reloj, mover } = relojMovil();
    const agenda = crearAgenda({ reloj });
    const hoy = vi.spyOn(agenda, "hoy");
    abrirApp("operacion", agenda); // montar usa <StrictMode>: el efecto se monta, se limpia y se vuelve a montar
    expect(comprobar.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(vi.getTimerCount()).toBe(1);
    hoy.mockClear();
    mover("2026-12-05T15:00:00.000Z");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(hoy).toHaveBeenCalledTimes(1); // una sola comprobación por intervalo
    expect(texto(filaDe(org(2))!)).toContain("19 días");
  });
});
