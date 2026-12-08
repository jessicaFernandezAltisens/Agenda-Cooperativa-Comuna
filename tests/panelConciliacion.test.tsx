// @vitest-environment jsdom
/**
 * Fase 5.2 · Panel de conciliación: interfaz, tres resultados (completa / parcial / diferencias), valores de las vistas
 * no omitibles, filtros, «Sin datos» frente a 0, actualización, permisos, protección al navegar y ausencia de
 * escrituras. Datos sintéticos (semilla, estados del motor y copia vacía). PC1…PC9.
 */
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { PanelConciliacion } from "@/components/conciliacion/PanelConciliacion";
import { ETAPAS } from "@/config/etapas";
import { crearAgenda } from "@/estado/agenda";
import { conciliar } from "@/lib/conciliacion";
import { FILTROS_INICIALES } from "@/lib/consultas";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { aMostrados, CLAVES_VISTAS, valoresDeLasVistas } from "@/lib/valoresVistas";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;
const INSTANTE = "2026-12-04T15:00:00.000Z";
const HOY = "2026-12-04";
const RELOJ = relojFijo(INSTANTE);
const ALTA = { nombre: "Gremial Conciliada (ejemplo)", tipo: "gremial", localidad: "Florida", contactoRol: "Secretaría", areaTrabajo: "analisis-economico", fechaUltimoContacto: "2026-10-01" };
const alta = (id = "org_pc") => ({ id: `cmd_${id}`, tipo: "crear-organizacion", entidad: { tipo: "organizacion", id }, actor: "act_operacion", instante: INSTANTE, revisionEsperada: 0, datos: ALTA });

let setItem: ReturnType<typeof vi.spyOn>;
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
let desmontar = () => {};
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(RELOJ)));
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function montarApp(perfil: "operacion" | "revisor" | "auditor" = "operacion") {
  const agenda = crearAgenda({ reloj: RELOJ });
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  act(() => root.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => root.unmount());
  entrar(c, { perfil });
  setItem.mockClear();
  return { c, agenda };
}
function montarPanel(estado: PersistenciaV2, hoy = HOY, filtros = FILTROS_INICIALES) {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root: Root = createRoot(c);
  const render = (e: PersistenciaV2, h: string, f = filtros) =>
    act(() => root.render(<PanelConciliacion estado={e} hoy={h} filtrosActivas={f} filtrosArchivadas={FILTROS_INICIALES} />));
  render(estado, hoy);
  desmontar = () => act(() => root.unmount());
  return { c, render };
}
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("Falta el control");
  act(() => (el as HTMLElement).click());
};
const resultado = (c: ParentNode) => c.querySelector("[data-resultado-conciliacion]")!;
const fila = (c: ParentNode, tabla: string, etiqueta: string) => c.querySelector(`[data-tabla="${tabla}"] [data-fila="${etiqueta}"]`)!;
const celdas = (f: Element) => [...f.querySelectorAll("td")].map((x) => x.textContent);
/** Estado con historial completo: copia vacía + un alta real del motor. */
function estadoCompleto(): PersistenciaV2 {
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(estadoVacio()));
  const a = crearAgenda({ reloj: RELOJ });
  a.iniciar();
  expect(a.ejecutar(alta()).estado).toBe("aplicado");
  return JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
}

describe("Fase 5.2 · Panel de conciliación", () => {
  it("PC1. accesible para los tres perfiles, con teclado y foco, y sin escrituras", () => {
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      const { c, agenda } = montarApp(perfil);
      const boton = c.querySelector<HTMLButtonElement>("[data-ir-conciliacion]")!;
      expect(boton.textContent).toBe("Conciliación");
      pulsar(boton);
      expect(c.querySelector('[data-vista="conciliacion"]')).not.toBeNull();
      expect(document.activeElement?.id).toBe("conciliacion-titulo");
      expect(c.querySelector("[data-cobertura] summary")).not.toBeNull(); // detalle desplegable con teclado
      pulsar([...c.querySelectorAll("button")].find((b) => b.textContent === "← Volver al pizarrón"));
      expect(document.activeElement?.hasAttribute("data-ir-conciliacion")).toBe(true);
      expect(escrituras()).toBe(0);
      expect(agenda.instantanea()).toMatchObject({ estado: { revision: generarSemilla(RELOJ).revision } });
      desmontar();
    }
  });

  it("PC2. semilla: sin diferencias y cobertura PARCIAL, con los registros no reconstruibles identificados", () => {
    const e = generarSemilla(RELOJ);
    const { c } = montarPanel(e);
    const r = conciliar(e, { hoy: HOY });
    expect(resultado(c).getAttribute("data-resultado-conciliacion")).toBe("parcial");
    expect(resultado(c).getAttribute("role")).toBe("status");
    expect(resultado(c).textContent).toContain("Sin diferencias detectadas. Cobertura histórica parcial.");
    expect(c.querySelectorAll("[data-no-reconstruibles] li")).toHaveLength(r.noReconstruibles.length);
    expect(c.querySelector(`[data-no-reconstruibles] [data-registro="${e.organizaciones[0].id}"]`)?.textContent).toContain(e.organizaciones[0].nombre);
    expect(celdas(fila(c, "totales-generales", "Organizaciones activas"))).toEqual(["10", "10", "✓"]);
    expect([...c.querySelectorAll("[data-fila]")].every((f) => f.getAttribute("data-coincide") === "true")).toBe(true);
    expect(c.querySelector("[data-diferencias]")?.textContent).toContain("No se detectaron diferencias.");
  });

  it("PC3. historial completo y sin diferencias: resultado COMPLETO", () => {
    const { c } = montarPanel(estadoCompleto());
    expect(resultado(c).getAttribute("data-resultado-conciliacion")).toBe("completa");
    expect(resultado(c).textContent).toBe("Sin diferencias detectadas. Cobertura histórica completa.");
    expect(c.querySelector("[data-cobertura-resumen]")?.textContent).toContain("1 con historial completo · 0 con historial parcial · 0 sin historial");
    expect(c.querySelector("[data-no-reconstruibles]")).toBeNull();
  });

  it("PC4. con diferencias nunca muestra un resultado satisfactorio, aunque la cobertura sea completa", () => {
    const e = estadoCompleto() as Copia;
    e.organizaciones[0].etapa = "trabajo-en-curso"; // cambio sin evento
    expect(conciliar(e, { hoy: HOY }).verificable).toBe("completa");
    const { c } = montarPanel(e);
    expect(resultado(c).getAttribute("data-resultado-conciliacion")).toBe("diferencias");
    expect(resultado(c).getAttribute("role")).toBe("alert");
    expect(c.textContent).not.toContain("Sin diferencias detectadas");
    const historial = c.querySelector('[data-diferencia="historial"]')!;
    expect(historial.textContent).toContain("Historial · Gremial Conciliada (ejemplo)");
    expect(historial.textContent).toContain("Esperado: etapa");
    const consulta = fila(c, "totales-generales", "Activas en Consulta");
    expect(consulta.getAttribute("data-coincide")).toBe("false");
    expect(consulta.textContent).toContain("Difiere");
  });

  it("PC5. los valores de las vistas no se pueden omitir en silencio de la comparación", () => {
    const e = generarSemilla(RELOJ);
    const v = valoresDeLasVistas(e, HOY, FILTROS_INICIALES, FILTROS_INICIALES);
    expect(CLAVES_VISTAS.every((k) => v[k] !== undefined)).toBe(true);
    const ids = e.organizaciones.map((o) => o.id);
    expect(conciliar(e, { hoy: HOY, mostrados: aMostrados(v, ids) }).concilia).toBe(true);
    // Si una vista no aporta sus valores, llegan como null y se informan como diferencia.
    const { totalActivas: _t, fichas: _f, ...sinAlgunos } = v;
    void _t; void _f;
    const r = conciliar(e, { hoy: HOY, mostrados: aMostrados(sinAlgunos, ids) });
    expect(r.concilia).toBe(false);
    expect(r.diferencias.filter((d) => d.ambito === "mostrado").map((d) => d.clave)).toEqual([
      "total-activas",
      ...ids.flatMap((id) => [`${id}:propuestas`, `${id}:solicitudes`]),
    ]);
    expect(r.diferencias.every((d) => d.obtenido === null)).toBe(true);
  });

  it("PC6. respeta los filtros vigentes del pizarrón y distingue generales y filtrados; «Sin datos» no es 0", () => {
    const { c } = montarApp();
    escribir(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!, "cooperativa");
    pulsar(c.querySelector("[data-ir-conciliacion]"));
    expect(c.querySelector("[data-referencia-conciliacion]")?.textContent).toContain("Pizarrón: «cooperativa»");
    const filtradas = celdas(fila(c, "totales-filtrados", "Activas que coinciden"));
    expect(Number(filtradas[0])).toBeGreaterThan(0);
    expect(Number(filtradas[0])).toBeLessThan(10);
    expect(filtradas[0]).toBe(filtradas[1]);
    expect(celdas(fila(c, "totales-generales", "Organizaciones activas"))).toEqual(["10", "10", "✓"]);
    const indicadores = [...c.querySelectorAll("[data-indicador]")];
    const sinDatos = indicadores.filter((x) => x.getAttribute("data-aplicable") === "false");
    const aplicables = indicadores.filter((x) => x.getAttribute("data-aplicable") === "true");
    for (const x of sinDatos) {
      expect(x.querySelector("dd")?.textContent).toMatch(/^Sin datos (La etapa no tiene límite|No hay organizaciones activas)/);
    }
    expect(c.querySelector('[data-indicador="finalizado"] dd')?.textContent).toContain("La etapa no tiene límite de días sin contacto.");
    for (const x of aplicables) expect(x.querySelector("dd")?.textContent).toMatch(/^\d+$/);
    expect(aplicables.length + sinDatos.length).toBe(ETAPAS.length);
    expect(escrituras()).toBe(0);
  });

  it("PC7. se actualiza al cambiar datos confirmados, fecha de referencia y filtros", () => {
    const e = generarSemilla(RELOJ);
    const { c, render } = montarPanel(e);
    const antes = celdas(fila(c, "totales-generales", "Sin contacto"))[0];
    render(e, "2027-03-01"); // otra fecha de referencia: más organizaciones superan su límite
    expect(Number(celdas(fila(c, "totales-generales", "Sin contacto"))[0])).toBeGreaterThan(Number(antes));
    expect(c.querySelector("[data-referencia-conciliacion]")?.textContent).toContain("2027-03-01");
    render(e, HOY, { ...FILTROS_INICIALES, texto: "zzz" });
    expect(celdas(fila(c, "totales-filtrados", "Activas que coinciden"))).toEqual(["0", "0", "✓"]); // 0 válido
    expect([...c.querySelectorAll("[data-indicador]")].every((x) => x.getAttribute("data-aplicable") === "false")).toBe(true);
    // Datos confirmados nuevos (desde la agenda, con el panel abierto en la app).
    desmontar();
    const { c: d, agenda } = montarApp();
    pulsar(d.querySelector("[data-ir-conciliacion]"));
    act(() => {
      expect(agenda.ejecutar(alta("org_pc7")).estado).toBe("aplicado");
    });
    expect(celdas(fila(d, "totales-generales", "Organizaciones activas"))).toEqual(["11", "11", "✓"]);
    expect(d.querySelector('[data-todos-los-registros]')?.textContent).toContain("Gremial Conciliada (ejemplo): historial completo");
  });

  it("PC8. al navegar respeta la protección de operaciones con guardado fallido", () => {
    const { c } = montarApp();
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    pulsar(c.querySelector('[aria-label="Organizaciones sin contacto"] [data-accion="registrar-contacto"]'));
    pulsar(c.querySelector("[data-ir-conciliacion]"));
    expect(document.querySelector("[data-dialogo-salida]")).not.toBeNull();
    pulsar(document.querySelector("[data-seguir-editando]"));
    expect(c.querySelector('[data-vista="conciliacion"]')).toBeNull();
  });

  it("PC9. abrir y recalcular el panel no escribe ni genera eventos", () => {
    const { c, agenda } = montarApp("auditor");
    const antes = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    pulsar(c.querySelector("[data-ir-conciliacion]"));
    pulsar(c.querySelector("[data-cobertura] summary"));
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(antes);
    expect((agenda.instantanea() as Copia).estado.eventos).toHaveLength(generarSemilla(RELOJ).eventos.length);
  });
});

