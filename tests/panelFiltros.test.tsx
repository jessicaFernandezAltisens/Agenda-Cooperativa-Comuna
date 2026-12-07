// @vitest-environment jsdom
/**
 * Fase 3.7 · Buscador, filtros, panel y organizaciones archivadas (R-19), con la interfaz y el motor integrados.
 * App real en StrictMode, semilla real (sin alterarla), reloj fijo o inyectable, `setInterval` simulado y el
 * localStorage de jsdom. BF1…BF34 corresponden, en orden, a las pruebas 1…34 de la Fase 3.7.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { INTERVALO_CALENDARIO_MS } from "@/estado/calendario";
import { FILTROS_INICIALES, filtrarOrganizaciones } from "@/lib/consultas";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import { cerrarSesion, entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");
const AHORA = "2026-12-04T15:00:00.000Z";

let desmontar: () => void = () => {};
let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la aplicación nunca usa clear()
  window.sessionStorage.clear();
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
const boton = (c: ParentNode, t: string) => [...c.querySelectorAll("button")].find((b) => nombreAccesible(b) === t || b.getAttribute("aria-label") === t);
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

// Panel activo
const buscar = (c: HTMLElement, t: string, pref = "filtro-activas") => escribir(c.querySelector<HTMLInputElement>(`#${pref}-texto`)!, t);
const porEtapa = (c: HTMLElement, e: string, pref = "filtro-activas") => elegir(c.querySelector<HTMLSelectElement>(`#${pref}-etapa`)!, e);
const porTipo = (c: HTMLElement, t: string, pref = "filtro-activas") => elegir(c.querySelector<HTMLSelectElement>(`#${pref}-tipo`)!, t);
const visibles = (c: HTMLElement) =>
  [...c.querySelectorAll('[aria-label="Etapas de la relación"] [data-abrir-org]')].map((b) => b.getAttribute("data-abrir-org")).sort();
const ids = (...ns: number[]) => ns.map((n) => org(n)).sort();
const resultados = (c: HTMLElement) => texto(c.querySelector("[data-filtros] [data-resultados]"));
const columna = (c: HTMLElement, etapa: string) => texto(c.querySelector(`[aria-labelledby="etapa-${etapa}"] .sr-only`));
const totalGlobal = (c: HTMLElement) => texto(c.querySelector("[data-total-activas]"));
const globalEtapa = (c: HTMLElement, etapa: string) => texto(c.querySelector(`[data-global-etapa="${etapa}"] strong`));
const sinContacto = (c: HTMLElement) =>
  [...c.querySelectorAll('[aria-label="Organizaciones sin contacto"] [data-abrir-org]')].map((b) => b.getAttribute("data-abrir-org")).sort();
const contadorSinContacto = (c: HTMLElement) => texto(c.querySelector('[aria-labelledby="titulo-sin-contacto"] .sr-only'));
const sinResultados = (c: HTMLElement) => c.querySelector("[data-sin-resultados]");
const abrirFicha = (c: HTMLElement, id: string) => clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
const volver = (c: HTMLElement) => clic(boton(c, "← Volver al pizarrón") ?? boton(c, "← Volver a archivadas"));
// Archivadas
const irArchivadas = (c: HTMLElement) => clic(c.querySelector("[data-ir-archivadas]"));
const archivadasVisibles = (c: HTMLElement) =>
  [...c.querySelectorAll('[aria-label="Organizaciones archivadas"] [data-abrir-archivada]')].map((b) => b.getAttribute("data-abrir-archivada")).sort();
const abrirArchivada = (c: HTMLElement, id: string) => clic(c.querySelector(`[data-abrir-archivada="${id}"]`));
const datoFicha = (c: HTMLElement, etiqueta: string) =>
  [...(c.querySelector("[data-ficha]")?.querySelectorAll("dl > div") ?? [])].find((d) => d.querySelector("dt")?.textContent === etiqueta)?.querySelector("dd")?.textContent;

/** Archiva por la interfaz (Operación) desde la ficha y vuelve al pizarrón. */
function archivarUI(c: HTMLElement, id: string) {
  abrirFicha(c, id);
  clic(boton(c, "Archivar organización"));
  clic(boton(c, "Sí, archivar"));
  volver(c);
}
const cambiarPerfil = (c: HTMLElement, perfil: PerfilId) => {
  cerrarSesion(c);
  entrar(c, { perfil });
};

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Buscador", () => {
  it("BF1. búsqueda por nombre completo", () => {
    const { c } = abrirApp();
    buscar(c, "Sindicato de la Salud Privada (ejemplo)");
    expect(visibles(c)).toEqual(ids(6));
    expect(resultados(c)).toBe("1 de 10 organizaciones activas coincide con la búsqueda.");
  });

  it("BF2. búsqueda parcial", () => {
    const { c } = abrirApp();
    buscar(c, "cooperativa");
    expect(visibles(c)).toEqual(ids(2, 3, 7, 10));
    buscar(c, "litoral");
    expect(visibles(c)).toEqual(ids(2));
  });

  it("BF3. no distingue mayúsculas", () => {
    const { c } = abrirApp();
    buscar(c, "SINDICATO");
    expect(visibles(c)).toEqual(ids(1, 6));
    buscar(c, "sInDiCaTo De La SaLuD");
    expect(visibles(c)).toEqual(ids(6));
  });

  it("BF4. no distingue tildes", () => {
    const { c } = abrirApp();
    buscar(c, "graficos");
    expect(visibles(c)).toEqual(ids(1));
    buscar(c, "FEDERACION");
    expect(visibles(c)).toEqual(ids(2));
    buscar(c, "pequenos");
    expect(visibles(c)).toEqual(ids(5));
    buscar(c, "Pequéños"); // tilde de más: también coincide
    expect(visibles(c)).toEqual(ids(5));
  });

  it("BF5. normaliza los espacios", () => {
    const { c } = abrirApp();
    buscar(c, "   salud     privada  ");
    expect(visibles(c)).toEqual(ids(6));
    buscar(c, "     ");
    expect(visibles(c)).toHaveLength(10); // solo espacios = sin búsqueda
    expect(resultados(c)).toBe("Mostrando las 10 organizaciones activas.");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Filtros", () => {
  it("BF6. filtro por etapa (catálogo oficial, sin «Sin contacto»)", () => {
    const { c } = abrirApp();
    const opciones = [...c.querySelectorAll<HTMLOptionElement>("#filtro-activas-etapa option")].map((o) => [o.value, o.textContent]);
    expect(opciones).toEqual([
      ["todas", "Todas las etapas"],
      ["consulta", "Consulta"],
      ["propuesta-enviada", "Propuesta enviada"],
      ["trabajo-en-curso", "Trabajo en curso"],
      ["finalizado", "Finalizado"],
      ["en-pausa", "En pausa"],
    ]);
    porEtapa(c, "propuesta-enviada");
    expect(visibles(c)).toEqual(ids(1, 2, 10));
    porEtapa(c, "en-pausa");
    expect(visibles(c)).toEqual(ids(9));
  });

  it("BF7. filtro por tipo (catálogo aprobado)", () => {
    const { c } = abrirApp();
    const opciones = [...c.querySelectorAll<HTMLOptionElement>("#filtro-activas-tipo option")].map((o) => o.textContent);
    expect(opciones).toEqual([
      "Todos los tipos",
      "Sindicato",
      "Cooperativa de primer grado",
      "Cooperativa de segundo grado",
      "Organización social",
      "Gremial",
      "Otra institución",
    ]);
    porTipo(c, "cooperativa-primer-grado");
    expect(visibles(c)).toEqual(ids(3, 7, 10));
    porTipo(c, "organizacion-social");
    expect(visibles(c)).toEqual(ids(4, 8));
  });

  it("BF8. etapa y tipo se combinan (AND)", () => {
    const { c } = abrirApp();
    porEtapa(c, "propuesta-enviada");
    porTipo(c, "cooperativa-primer-grado");
    expect(visibles(c)).toEqual(ids(10));
    porEtapa(c, "finalizado");
    expect(visibles(c)).toEqual(ids(7));
  });

  it("BF9. búsqueda y ambos filtros se combinan (AND)", () => {
    const { c } = abrirApp();
    buscar(c, "cooperativa");
    porEtapa(c, "trabajo-en-curso");
    porTipo(c, "cooperativa-primer-grado");
    expect(visibles(c)).toEqual(ids(3));
    expect([...c.querySelectorAll('[aria-label="Filtros activos"] li')].map((li) => li.textContent)).toEqual([
      "Nombre contiene «cooperativa»",
      "Etapa: Trabajo en curso",
      "Tipo: Cooperativa de primer grado",
    ]);
  });

  it("BF10. estado vacío sin coincidencias", () => {
    const { c } = abrirApp();
    buscar(c, "sindicato");
    porTipo(c, "gremial");
    expect(visibles(c)).toEqual([]);
    expect(texto(sinResultados(c))).toContain("No encontramos organizaciones con estos filtros.");
    expect(boton(sinResultados(c)!, "Limpiar filtros")).toBeDefined();
    expect(resultados(c)).toBe("0 de 10 organizaciones activas coinciden con la búsqueda.");
    expect(texto(c.querySelector('[aria-labelledby="etapa-consulta"]'))).toContain("Ninguna coincide en esta etapa.");
  });

  it("BF11. limpiar filtros vuelve a mostrar todo, sin escribir ni enviar comandos", () => {
    const { c, ejecutar } = abrirApp();
    const escrituras = setItem.mock.calls.length;
    buscar(c, "zzz");
    porEtapa(c, "consulta");
    porTipo(c, "gremial");
    clic(boton(sinResultados(c)!, "Limpiar filtros"));
    expect(visibles(c)).toHaveLength(10);
    expect(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!.value).toBe("");
    expect(c.querySelector<HTMLSelectElement>("#filtro-activas-etapa")!.value).toBe("todas");
    expect(c.querySelector<HTMLSelectElement>("#filtro-activas-tipo")!.value).toBe("todos");
    expect(c.querySelector("[data-filtros-activos]")).toBeNull();
    // «Limpiar filtros» de la barra (con resultados) también restablece texto, etapa y tipo.
    buscar(c, "coop");
    porEtapa(c, "propuesta-enviada");
    porTipo(c, "cooperativa-segundo-grado");
    expect(visibles(c)).toEqual(ids(2));
    clic(boton(c.querySelector("[data-filtros]")!, "Limpiar filtros"));
    expect(c.querySelector<HTMLSelectElement>("#filtro-activas-tipo")!.value).toBe("todos");
    expect(c.querySelector<HTMLSelectElement>("#filtro-activas-etapa")!.value).toBe("todas");
    expect(visibles(c)).toHaveLength(10);
    // Borrar solo el texto: botón ✕ y tecla Escape.
    buscar(c, "salud");
    clic(boton(c, "Borrar la búsqueda"));
    expect(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!.value).toBe("");
    expect(document.activeElement?.id).toBe("filtro-activas-texto");
    buscar(c, "salud");
    act(() => {
      c.querySelector("#filtro-activas-texto")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(visibles(c)).toHaveLength(10);
    expect(setItem.mock.calls.length).toBe(escrituras);
    expect(ejecutar).not.toHaveBeenCalled();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Contadores globales y resultados filtrados", () => {
  it("BF12. los contadores globales y «Sin contacto» no cambian con los filtros", () => {
    const { c } = abrirApp();
    const antes = { total: totalGlobal(c), consulta: globalEtapa(c, "consulta"), propuesta: globalEtapa(c, "propuesta-enviada"), sc: sinContacto(c) };
    expect(antes.total).toBe("10 organizaciones activas");
    expect(texto(c.querySelector("[data-resumen-general]"))).toContain("Todas las organizaciones activas, sin filtros.");
    expect(texto(c.querySelector("[data-alcance-sin-contacto]"))).toBe("Alcance general: todas las organizaciones activas, sin búsqueda ni filtros.");
    buscar(c, "salud");
    porEtapa(c, "consulta");
    expect({ total: totalGlobal(c), consulta: globalEtapa(c, "consulta"), propuesta: globalEtapa(c, "propuesta-enviada"), sc: sinContacto(c) }).toEqual(antes);
    expect(antes.sc).toEqual(ids(1, 2, 5)); // la Gremial sigue en «Sin contacto» aunque no coincida
    expect(contadorSinContacto(c)).toBe("3 organizaciones sin contacto");
  });

  it("BF13. la cantidad de resultados y las columnas cuentan solo lo que coincide", () => {
    const { c } = abrirApp();
    expect(columna(c, "propuesta-enviada")).toBe("3 organizaciones"); // sin filtros: igual que antes
    porEtapa(c, "propuesta-enviada");
    buscar(c, "cooperativa");
    expect(resultados(c)).toBe("2 de 10 organizaciones activas coinciden con la búsqueda.");
    expect(columna(c, "propuesta-enviada")).toBe("2 organizaciones coinciden con los filtros");
    expect(columna(c, "consulta")).toBe("0 organizaciones coinciden con los filtros");
    expect(globalEtapa(c, "propuesta-enviada")).toBe("3"); // el global no cambia
    expect(c.querySelector("[data-filtros] [data-resultados]")!.getAttribute("aria-live")).toBe("polite");
  });

  it("BF14. las archivadas no están en el pizarrón activo, sus contadores ni «Sin contacto»", () => {
    const { c } = abrirApp();
    archivarUI(c, org(5));
    buscar(c, "gremial");
    expect(visibles(c)).toEqual([]);
    expect(totalGlobal(c)).toBe("9 organizaciones activas");
    expect(globalEtapa(c, "consulta")).toBe("1");
    expect(sinContacto(c)).toEqual(ids(1, 2));
    expect(resultados(c)).toBe("0 de 9 organizaciones activas coinciden con la búsqueda.");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Organizaciones archivadas (R-19)", () => {
  it("BF15. vista de archivadas con fecha de archivo", () => {
    const { c } = abrirApp();
    expect(texto(c.querySelector("[data-ir-archivadas]"))).toBe("Organizaciones archivadas (0)");
    archivarUI(c, org(5));
    archivarUI(c, org(8));
    expect(texto(c.querySelector("[data-ir-archivadas]"))).toBe("Organizaciones archivadas (2)");
    irArchivadas(c);
    expect(document.activeElement?.textContent).toBe("Organizaciones archivadas");
    expect(archivadasVisibles(c)).toEqual(ids(5, 8));
    const fecha = c.querySelector<HTMLElement>(`[data-abrir-archivada="${org(5)}"] [data-fecha-archivo]`)!;
    expect(texto(fecha)).toBe("Archivada el 04/12/2026");
    expect(fecha.hidden).toBe(false);
    expect(c.querySelector('[aria-label="Etapas de la relación"]')).toBeNull(); // vista diferenciada
    clic(boton(c, "← Volver al pizarrón"));
    expect(c.querySelector('[aria-label="Etapas de la relación"]')).not.toBeNull();
  });

  it("BF16. búsqueda y filtros sobre archivadas", () => {
    const { c } = abrirApp();
    for (const n of [5, 7, 8]) archivarUI(c, org(n));
    irArchivadas(c);
    buscar(c, "HUERTAS", "filtro-archivadas");
    expect(archivadasVisibles(c)).toEqual(ids(8));
    buscar(c, "", "filtro-archivadas");
    porTipo(c, "gremial", "filtro-archivadas");
    expect(archivadasVisibles(c)).toEqual(ids(5));
    porTipo(c, "todos", "filtro-archivadas");
    porEtapa(c, "finalizado", "filtro-archivadas");
    expect(archivadasVisibles(c)).toEqual(ids(7, 8));
    porTipo(c, "organizacion-social", "filtro-archivadas");
    expect(archivadasVisibles(c)).toEqual(ids(8));
    expect(texto(c.querySelector('[data-filtros="archivadas"] [data-resultados]'))).toBe("1 de 3 organizaciones archivadas coincide con la búsqueda.");
    buscar(c, "zzz", "filtro-archivadas");
    expect(texto(sinResultados(c))).toContain("No encontramos organizaciones con estos filtros.");
    clic(boton(sinResultados(c)!, "Limpiar filtros"));
    expect(archivadasVisibles(c)).toEqual(ids(5, 7, 8));
  });

  it("BF17. se abre la ficha archivada y se vuelve a la vista de archivadas", () => {
    const { c } = abrirApp("auditor");
    // Operación archiva; el Auditor consulta.
    cambiarPerfil(c, "operacion");
    archivarUI(c, org(9));
    cambiarPerfil(c, "auditor");
    irArchivadas(c);
    abrirArchivada(c, org(9));
    expect(texto(c.querySelector("[data-ficha] h2"))).toBe("Instituto de Estudios Laborales (ejemplo)");
    expect(texto(c.querySelector("[data-archivada]"))).toBe("Archivada el 04/12/2026");
    expect(datoFicha(c, "Estado")).toBe("Archivada");
    clic(boton(c, "← Volver a archivadas"));
    expect(document.activeElement).toBe(c.querySelector(`[data-abrir-archivada="${org(9)}"]`));
  });

  it("BF18. la ficha archivada conserva propuestas, solicitudes y antecedentes", () => {
    const { c, agenda } = abrirApp();
    const propuestas = estadoDe(agenda).propuestas.filter((p) => p.organizacionId === org(1));
    archivarUI(c, org(1));
    archivarUI(c, org(7));
    irArchivadas(c);
    abrirArchivada(c, org(1));
    expect(c.querySelector('[data-propuesta="prp_semilla_01"]')).not.toBeNull();
    expect(estadoDe(agenda).propuestas.filter((p) => p.organizacionId === org(1))).toEqual(propuestas);
    clic(boton(c, "← Volver a archivadas"));
    abrirArchivada(c, org(7));
    const sol = [...c.querySelectorAll("[data-solicitudes] [data-solicitud]")].map((s) => s.getAttribute("data-solicitud")).sort();
    expect(sol).toEqual(["sol_semilla_ajuste_07", "sol_semilla_cierre_07"]);
    expect(texto(c.querySelector('[data-solicitud="sol_semilla_cierre_07"] [data-estado-solicitud]'))).toBe("✓Aprobada");
  });

  it("BF19. sobre archivadas no hay acciones de escritura y el motor las rechaza", () => {
    const { c, agenda } = abrirApp();
    archivarUI(c, org(1));
    irArchivadas(c);
    abrirArchivada(c, org(1));
    const botones = [...c.querySelector("[data-ficha]")!.querySelectorAll("button")].map((b) => nombreAccesible(b));
    // Fase 3.8: «Historial de movimientos» es navegación de solo lectura, no una acción de escritura.
    expect(botones.every((b) => b === "← Volver a archivadas" || b === "Historial de movimientos" || b?.startsWith("Ver revisiones"))).toBe(true);
    expect(c.querySelector("[data-ficha] input, [data-ficha] select, [data-ficha] textarea")).toBeNull();
    const o = orgDe(agenda, org(1));
    const base = { entidad: { tipo: "organizacion", id: org(1) }, actor: "act_operacion", instante: AHORA, revisionEsperada: o.version };
    const intentos: object[] = [
      { ...base, id: "cmd_bf19_e", tipo: "editar-organizacion", datos: { campos: { localidad: "X" } } },
      { ...base, id: "cmd_bf19_a", tipo: "archivar-organizacion", datos: {} },
      { ...base, id: "cmd_bf19_c", tipo: "registrar-contacto", datos: { fecha: "2026-12-04" } },
      { ...base, id: "cmd_bf19_t", tipo: "cambiar-etapa", datos: { etapa: "consulta" } },
      { ...base, id: "cmd_bf19_p", tipo: "crear-propuesta", entidad: { tipo: "propuesta", id: "prp_bf19" }, revisionEsperada: 0, datos: { organizacionId: org(1), importe: null } },
      {
        ...base,
        id: "cmd_bf19_s",
        tipo: "crear-solicitud",
        entidad: { tipo: "solicitud", id: "sol_bf19" },
        revisionEsperada: 0,
        datos: { partida: { entidad: { tipo: "organizacion", id: org(1) }, versionPartida: o.version }, cambios: { tipo: "paso-a-finalizado" }, motivo: "X" },
      },
    ];
    for (const cmd of intentos) expect(directo(agenda, cmd)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(orgDe(agenda, org(1))).toEqual(o);
  });

  /** Archiva la Cooperativa Textil (con un ajuste pendiente) y abre su ficha archivada como Revisor. */
  function ajustePendienteArchivado() {
    const ctx = abrirApp();
    archivarUI(ctx.c, org(7));
    cambiarPerfil(ctx.c, "revisor");
    irArchivadas(ctx.c);
    abrirArchivada(ctx.c, org(7));
    clic(boton(ctx.c.querySelector('[data-solicitud="sol_semilla_ajuste_07"]')!, "Revisar solicitud"));
    return ctx;
  }

  it("BF20. Revisor puede rechazar una solicitud pendiente de una archivada", () => {
    const { c, agenda } = ajustePendienteArchivado();
    const o = orgDe(agenda, org(7));
    clic(c.querySelector("#decidir-sol_semilla_ajuste_07-rechazada"));
    escribirTextarea(c.querySelector("#decidir-sol_semilla_ajuste_07-motivo")!, "Organización archivada");
    clic(boton(c, "Continuar"));
    clic(boton(c, "Confirmar decisión"));
    expect(estadoDe(agenda).solicitudes.find((s) => s.id === "sol_semilla_ajuste_07")!.decision).toMatchObject({ estado: "rechazada", motivo: "Organización archivada" });
    expect(orgDe(agenda, org(7))).toEqual(o);
  });

  it("BF21. Revisor no puede aprobar una solicitud de una archivada", () => {
    const { c, agenda } = ajustePendienteArchivado();
    expect(c.querySelector<HTMLInputElement>("#decidir-sol_semilla_ajuste_07-aprobada")!.disabled).toBe(true);
    expect(texto(c.querySelector("[data-aviso-archivada]"))).toBe("La organización está archivada: esta solicitud solo se puede rechazar.");
    expect(
      directo(agenda, { id: "cmd_bf21", tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: "sol_semilla_ajuste_07" }, actor: "act_revisor", instante: AHORA, revisionEsperada: 1, datos: { decision: "aprobada", motivo: null } }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });

  it("BF22. desde «Solicitudes por revisar» se abre la ficha archivada", () => {
    const { c } = abrirApp();
    archivarUI(c, org(7));
    cambiarPerfil(c, "revisor");
    const t = c.querySelector('[data-por-revisar] [data-solicitud="sol_semilla_ajuste_07"]')!;
    clic(boton(t, "Ver ficha"));
    expect(texto(c.querySelector("[data-ficha] h2"))).toBe("Cooperativa Textil Las Piedras (ejemplo)");
    expect(c.querySelector("[data-archivada]")).not.toBeNull();
    expect(boton(c.querySelector('[data-solicitud="sol_semilla_ajuste_07"]')!, "Revisar solicitud")).toBeDefined();
    clic(boton(c, "← Volver al pizarrón"));
    expect(c.querySelector("[data-por-revisar]")).not.toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Actualización reactiva", () => {
  it("BF23. tras crear una organización", () => {
    const { c } = abrirApp();
    buscar(c, "filtrada");
    expect(visibles(c)).toEqual([]);
    clic(boton(c, "Nueva organización"));
    escribir(c.querySelector<HTMLInputElement>("#nueva-nombre")!, "Organización Filtrada de Prueba");
    elegir(c.querySelector<HTMLSelectElement>("#nueva-tipo")!, "gremial");
    elegir(c.querySelector<HTMLSelectElement>("#nueva-areaTrabajo")!, "formacion");
    escribir(c.querySelector<HTMLInputElement>("#nueva-contactoRol")!, "Secretaría");
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    expect(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!.value).toBe("filtrada"); // el filtro se conserva
    expect(visibles(c)).toHaveLength(1);
    expect(resultados(c)).toBe("1 de 11 organizaciones activas coincide con la búsqueda.");
    expect(totalGlobal(c)).toBe("11 organizaciones activas");
  });

  it("BF24. tras editar", () => {
    const { c } = abrirApp();
    buscar(c, "salud");
    expect(visibles(c)).toEqual(ids(6));
    abrirFicha(c, org(6));
    clic(boton(c, "Editar datos"));
    escribir(c.querySelector<HTMLInputElement>("#editar-nombre")!, "Sindicato Renombrado (ejemplo)");
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    volver(c);
    expect(visibles(c)).toEqual([]); // ya no contiene «salud»
    buscar(c, "renombrado");
    expect(visibles(c)).toEqual(ids(6));
  });

  it("BF25. tras cambiar la etapa", () => {
    const { c } = abrirApp();
    porEtapa(c, "en-pausa");
    expect(visibles(c)).toEqual(ids(9));
    porEtapa(c, "todas");
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-en-pausa"));
    clic(boton(c, "Guardá la etapa"));
    volver(c);
    porEtapa(c, "en-pausa");
    expect(visibles(c)).toEqual(ids(6, 9));
    expect(globalEtapa(c, "en-pausa")).toBe("2");
  });

  it("BF26. tras registrar contacto", () => {
    const { c } = abrirApp();
    buscar(c, "gremial");
    expect(visibles(c)).toEqual(ids(5));
    clic(c.querySelector(`[aria-label="Organizaciones sin contacto"] [data-abrir-org="${org(5)}"]`)!.closest("li")!.querySelector('[data-accion="registrar-contacto"]'));
    expect(sinContacto(c)).toEqual(ids(1, 2));
    expect(contadorSinContacto(c)).toBe("2 organizaciones sin contacto");
    expect(visibles(c)).toEqual(ids(5)); // sigue en Consulta y coincidiendo
    abrirFicha(c, org(5));
    expect(datoFicha(c, "Días sin contacto")).toBe("0 días (límite: 30)");
  });

  it("BF27. tras archivar", () => {
    const { c } = abrirApp();
    porTipo(c, "gremial");
    expect(visibles(c)).toEqual(ids(5));
    archivarUI(c, org(5));
    expect(visibles(c)).toEqual([]);
    expect(sinResultados(c)).not.toBeNull();
    expect(texto(c.querySelector("[data-ir-archivadas]"))).toBe("Organizaciones archivadas (1)");
  });

  it("BF28. tras aprobar un cierre", () => {
    const { c, agenda } = abrirApp();
    porEtapa(c, "finalizado");
    expect(visibles(c)).toEqual(ids(7, 8));
    porEtapa(c, "todas");
    abrirFicha(c, org(6));
    clic(boton(c.querySelector("[data-solicitudes]")!, "Solicitar cierre"));
    escribirTextarea(c.querySelector("#cierre-motivo")!, "Trabajo entregado");
    clic(boton(c, "Continuar"));
    clic(boton(c, "Enviá la solicitud"));
    volver(c);
    const s = estadoDe(agenda).solicitudes.at(-1)!;
    cambiarPerfil(c, "revisor");
    porEtapa(c, "finalizado"); // los filtros son de la sesión: se vuelven a elegir
    clic(boton(c.querySelector(`[data-por-revisar] [data-solicitud="${s.id}"]`)!, "Revisar solicitud"));
    clic(c.querySelector(`#decidir-${s.id}-aprobada`));
    clic(boton(c, "Continuar"));
    clic(boton(c, "Confirmar decisión"));
    expect(visibles(c)).toEqual(ids(6, 7, 8));
    expect(globalEtapa(c, "finalizado")).toBe("3");
  });

  it("BF29. tras aprobar una corrección y un ajuste", () => {
    const { c, agenda } = abrirApp();
    // Corrección de nombre (organización activa) y ajuste de tipo (organización en Finalizado).
    const pedir = (id: string, campo: string, valor: string) => {
      abrirFicha(c, id);
      clic(boton(c.querySelector("[data-solicitudes]")!, id === org(7) ? "Solicitar ajuste" : "Solicitar corrección"));
      clic(c.querySelector(`#corr-elegir-${campo}`));
      const control = c.querySelector(`#corr-${campo}`)!;
      if (control.tagName === "SELECT") elegir(control as HTMLSelectElement, valor);
      else escribir(control as HTMLInputElement, valor);
      escribirTextarea(c.querySelector("#corr-motivo")!, "Dato actualizado");
      clic(boton(c, "Continuar"));
      clic(boton(c, "Enviá la solicitud"));
      volver(c);
      return estadoDe(agenda).solicitudes.at(-1)!.id;
    };
    const correccion = pedir(org(10), "nombre", "Cooperativa del Este Renovada");
    const ajuste = pedir(org(7), "tipo", "otra-institucion");
    cambiarPerfil(c, "revisor");
    buscar(c, "renovada");
    expect(visibles(c)).toEqual([]);
    for (const id of [correccion, ajuste]) {
      clic(boton(c.querySelector(`[data-por-revisar] [data-solicitud="${id}"]`)!, "Revisar solicitud"));
      clic(c.querySelector(`#decidir-${id}-aprobada`));
      clic(boton(c, "Continuar"));
      clic(boton(c, "Confirmar decisión"));
    }
    expect(visibles(c)).toEqual(ids(10));
    buscar(c, "");
    porTipo(c, "otra-institucion");
    expect(visibles(c)).toEqual(ids(7, 9));
  });

  it("BF30. «Sin contacto» se actualiza al cambiar el día, con filtros activos", () => {
    let t = new Date(AHORA);
    const reloj: Reloj = { ahora: () => new Date(t) };
    const agenda = crearAgenda({ reloj });
    const { c } = abrirApp("operacion", agenda);
    directo(agenda, {
      id: "cmd_bf30",
      tipo: "crear-organizacion",
      entidad: { tipo: "organizacion", id: "org_bf30" },
      actor: "act_operacion",
      instante: AHORA,
      revisionEsperada: 0,
      datos: { nombre: "Organización del Límite", tipo: "gremial", localidad: null, contactoRol: "Secretaría", areaTrabajo: "formacion", fechaUltimoContacto: "2026-11-04" },
    });
    buscar(c, "zzz"); // ningún resultado en el pizarrón
    expect(sinContacto(c)).not.toContain("org_bf30"); // 30 días: todavía no
    t = new Date("2026-12-05T15:00:00.000Z");
    act(() => vi.advanceTimersByTime(INTERVALO_CALENDARIO_MS));
    expect(sinContacto(c)).toContain("org_bf30"); // 31 días, alcance global aunque el pizarrón esté filtrado
    expect(contadorSinContacto(c)).toBe("4 organizaciones sin contacto");
    expect(visibles(c)).toEqual([]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.7 · Perfiles, escrituras y estados vacíos", () => {
  it("BF31. búsqueda, filtros y archivadas disponibles para los tres perfiles", () => {
    const { c } = abrirApp();
    archivarUI(c, org(8));
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      cambiarPerfil(c, perfil);
      buscar(c, "sindicato");
      porTipo(c, "sindicato");
      expect(visibles(c)).toEqual(ids(1, 6));
      irArchivadas(c);
      expect(archivadasVisibles(c)).toEqual(ids(8));
      abrirArchivada(c, org(8));
      expect(c.querySelector("[data-archivada]")).not.toBeNull();
      clic(boton(c, "← Volver a archivadas"));
      clic(boton(c, "← Volver al pizarrón"));
    }
  });

  it("BF32. buscar, filtrar y consultar no escribe, no envía comandos ni genera eventos", () => {
    const { c, agenda, ejecutar } = abrirApp("auditor");
    const fase = agenda.instantanea();
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    setItem.mockClear();
    buscar(c, "coop");
    porEtapa(c, "finalizado");
    porTipo(c, "cooperativa-primer-grado");
    abrirFicha(c, org(7));
    volver(c);
    clic(boton(c, "Limpiar filtros"));
    irArchivadas(c);
    clic(boton(c, "← Volver al pizarrón"));
    expect(setItem).not.toHaveBeenCalled();
    expect(ejecutar).not.toHaveBeenCalled();
    expect(agenda.instantanea()).toBe(fase);
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
    expect(window.sessionStorage.length).toBe(0);
    expect(window.location.search + window.location.hash).toBe("");
  });

  it("BF33. estados vacíos: sin activas, sin archivadas y sin «Sin contacto»", () => {
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(estadoVacio()));
    const { c } = abrirApp();
    expect(texto(c)).toContain("Todavía no cargaste ninguna organización.");
    expect(c.querySelector("[data-filtros]")).toBeNull(); // no hay nada que filtrar
    expect(totalGlobal(c)).toBe("0 organizaciones activas");
    expect(texto(c.querySelector("[data-sin-contacto-vacio]"))).toBe("No hay organizaciones sin contacto: nadie superó el límite de días de su etapa.");
    irArchivadas(c);
    expect(texto(c.querySelector("[data-sin-archivadas]"))).toBe("Todavía no hay organizaciones archivadas.");
    expect(c.querySelector("[data-filtros]")).toBeNull();
  });

  it("BF34. se conservan las funcionalidades anteriores con filtros activos", () => {
    const { c, agenda } = abrirApp();
    porEtapa(c, "consulta");
    // 3.3 crear, 3.4 contacto y etapa, 3.5 propuesta, 3.6 solicitud, 3.2 perfiles: todo sigue funcionando.
    abrirFicha(c, org(6));
    clic(c.querySelector("[data-ficha] [data-accion='registrar-contacto']"));
    clic(boton(c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
    escribir(c.querySelector<HTMLInputElement>('[data-panel="nueva-propuesta"] input')!, "50.000");
    act(() => c.querySelector<HTMLFormElement>('form[data-panel="nueva-propuesta"]')!.requestSubmit());
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-propuesta-enviada"));
    clic(boton(c, "Guardá la etapa"));
    volver(c);
    expect(visibles(c)).toEqual(ids(5)); // ya no está en Consulta
    porEtapa(c, "propuesta-enviada");
    expect(visibles(c)).toEqual(ids(1, 2, 6, 10));
    const o = orgDe(agenda, org(6));
    expect(o).toMatchObject({ etapa: "propuesta-enviada", fechaUltimoContacto: "2026-12-04" });
    expect(estadoDe(agenda).propuestas.filter((p) => p.organizacionId === org(6))).toHaveLength(1);
    // La consulta central coincide con lo que muestra la interfaz.
    expect(filtrarOrganizaciones(estadoDe(agenda), { ...FILTROS_INICIALES, etapa: "propuesta-enviada" }, "activas").map((x) => x.id).sort()).toEqual(visibles(c));
    cambiarPerfil(c, "auditor");
    expect(visibles(c)).toHaveLength(10); // los filtros no se guardan entre sesiones
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
  });
});
