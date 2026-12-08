// @vitest-environment jsdom
/**
 * Fase 5.4 · Correcciones finales (estructura del CSV, fórmulas, color de la advertencia de Copias) y comprobación
 * INTEGRAL de CA-14 en la app: filtro → panel → CSV → operación confirmada → panel y CSV actualizados, sin escrituras
 * en las consultas. El resto de CA-14 ya está cubierto por CN, PC y EX (ver docs §32). FZ1…FZ4.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda } from "@/estado/agenda";
import { generarCopia } from "@/lib/copias";
import { FILTROS_INICIALES } from "@/lib/consultas";
import { BOM, conciliarCsv, FIN_DE_LINEA, generarCsv, leerCsv, protegerFormula } from "@/lib/exportacionCsv";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;
const INSTANTE = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(INSTANTE);
const semilla = () => generarSemilla(RELOJ);

let setItem: ReturnType<typeof vi.spyOn>;
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
let desmontar = () => {};
const descargas: Blob[] = [];
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(semilla()));
  setItem = vi.spyOn(Storage.prototype, "setItem");
  descargas.length = 0;
  let ultimo: Blob | null = null;
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((b: Blob) => ((ultimo = b), "blob:prueba")) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => void descargas.push(ultimo!));
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});
const leer = (b: Blob) =>
  new Promise<string>((ok) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.readAsText(b);
  });
function montar(perfil: "operacion" | "revisor" | "auditor" = "operacion") {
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
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("Falta el control");
  act(() => (el as HTMLElement).click());
};
const boton = (c: ParentNode, t: string) => [...c.querySelectorAll("button")].find((b) => b.textContent?.trim() === t);

describe("Fase 5.4 · Correcciones y CA-14 integral", () => {
  it("FZ1. el CSV con columnas de más o de menos, o con una comilla sin cerrar, es una diferencia de estructura", () => {
    const e = semilla();
    const t = generarCsv(e, FILTROS_INICIALES, "activas").texto;
    const ls = t.slice(BOM.length).split(FIN_DE_LINEA);
    const con = (nuevas: string[]) => BOM + nuevas.join(FIN_DE_LINEA);
    const estructura = (texto: string) => conciliarCsv(e, FILTROS_INICIALES, "activas", texto).diferencias.filter((d) => d.tipo === "estructura");
    expect(estructura(con([ls[0], `${ls[1]};extra`, ...ls.slice(2)]))).toEqual([expect.objectContaining({ esperado: 8, obtenido: 9, detalle: "La fila 2 tiene 9 columnas y se esperaban 8." })]);
    expect(estructura(con([ls[0], ls[1].split(";").slice(0, 7).join(";"), ...ls.slice(2)]))).toEqual([expect.objectContaining({ obtenido: 7 })]);
    const sinCerrar = estructura(con([ls[0], ls[1].replace(";", ';"'), ...ls.slice(2)]));
    expect(sinCerrar.map((d) => d.obtenido)).toContain("comilla sin cerrar");
    expect(conciliarCsv(e, FILTROS_INICIALES, "activas", t).concilia).toBe(true);
  });

  it("FZ2. neutraliza fórmulas con espacios iniciales, saltos de línea y caracteres de control", () => {
    for (const peligroso of [" =1+1", "  -2+3", "\n=CMD()", "\r+1", "\t@SUMA(A1)", "\u0007texto", "\u001f=1", "＝SUMA(A1)", " ＠x"]) {
      expect(protegerFormula(peligroso)).toBe(`'${peligroso}`);
    }
    for (const seguro of ["Cooperativa - Norte", "Gremial", "Paysandú", "100 socios", ""]) expect(protegerFormula(seguro)).toBe(seguro);
    const e = semilla() as Copia;
    e.organizaciones[0].nombre = " =HIPERVINCULO(1)";
    e.organizaciones[1].contactoRol = "\n=1";
    const csv = generarCsv(e, FILTROS_INICIALES, "activas").texto;
    const filas = leerCsv(csv);
    expect(filas.find((f) => f[0] === e.organizaciones[0].id)![1]).toBe("' =HIPERVINCULO(1)");
    expect(filas.find((f) => f[0] === e.organizaciones[1].id)![4]).toBe("'\n=1");
    expect(conciliarCsv(e, FILTROS_INICIALES, "activas", csv).concilia).toBe(true);
  });

  it("FZ3. la advertencia de sustitución de Copias ya no usa el color reservado a «Sin contacto»", async () => {
    const { c } = montar();
    pulsar(c.querySelector("[data-ir-copias]"));
    const entrada = c.querySelector<HTMLInputElement>("#archivo-copia")!;
    Object.defineProperty(entrada, "files", { configurable: true, value: [new File([generarCopia(semilla())], "copia.json")] });
    await act(async () => {
      entrada.dispatchEvent(new Event("change", { bubbles: true }));
    });
    for (let i = 0; i < 50 && !c.querySelector("[data-advertencia-sustitucion]"); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 2));
      });
    }
    const aviso = c.querySelector("[data-advertencia-sustitucion]")!;
    expect(aviso.className).not.toMatch(/ladrillo/);
    expect(aviso.textContent).toContain("Restaurar reemplaza todos los datos actuales.");
    expect([...c.querySelectorAll("[class*='ladrillo']")].every((x) => x.closest('[aria-label="Organizaciones sin contacto"], [aria-labelledby="titulo-sin-contacto"]'))).toBe(true);
  });

  it("FZ4. CA-14 integral: filtro, panel y CSV concilian, se actualizan tras una operación y las consultas no escriben", async () => {
    const { c, agenda } = montar();
    escribir(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!, "cooperativa");
    const pantalla = Number(c.querySelector("[data-resultados]")!.textContent!.split(" ")[0]);
    // Panel: los totales filtrados coinciden con la pantalla; cobertura parcial (semilla), sin diferencias.
    pulsar(c.querySelector("[data-ir-conciliacion]"));
    const fila = () => [...c.querySelectorAll('[data-tabla="totales-filtrados"] [data-fila="Activas que coinciden"] td')].map((x) => x.textContent);
    expect(fila()).toEqual([String(pantalla), String(pantalla), "✓"]);
    expect(c.querySelector("[data-resultado-conciliacion]")?.getAttribute("data-resultado-conciliacion")).toBe("parcial");
    expect(c.querySelector('[data-indicador="finalizado"] dd')?.textContent).toContain("Sin datos");
    pulsar(boton(c, "← Volver al pizarrón"));
    // CSV: las mismas filas que la pantalla, conciliadas.
    pulsar(c.querySelector("[data-descargar-csv]"));
    const estado = () => (agenda.instantanea() as Copia).estado as PersistenciaV2;
    const filtros = { ...FILTROS_INICIALES, texto: "cooperativa" };
    const texto = await leer(descargas[0]);
    expect(leerCsv(texto).length - 1).toBe(pantalla);
    expect(conciliarCsv(estado(), filtros, "activas", BOM + texto).concilia).toBe(true);
    expect(escrituras()).toBe(0); // consultas y exportación sin escrituras
    // Operación confirmada que entra en el filtro: pantalla, panel y CSV se actualizan y siguen conciliando.
    act(() => {
      expect(agenda.ejecutar({
        id: "cmd_fz4_alta", tipo: "crear-organizacion", entidad: { tipo: "organizacion", id: "org_fz4" }, actor: "act_operacion", instante: INSTANTE, revisionEsperada: 0,
        datos: { nombre: "Cooperativa Integral de Cierre (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Rocha", contactoRol: "Presidencia", areaTrabajo: "formacion", fechaUltimoContacto: "2026-12-01" },
      }).estado).toBe("aplicado");
    });
    expect(escrituras()).toBe(1);
    expect(Number(c.querySelector("[data-resultados]")!.textContent!.split(" ")[0])).toBe(pantalla + 1);
    pulsar(c.querySelector("[data-descargar-csv]"));
    const texto2 = await leer(descargas[1]);
    expect(leerCsv(texto2).map((f) => f[0])).toContain("org_fz4");
    expect(conciliarCsv(estado(), filtros, "activas", BOM + texto2).concilia).toBe(true);
    pulsar(c.querySelector("[data-ir-conciliacion]"));
    expect(fila()).toEqual([String(pantalla + 1), String(pantalla + 1), "✓"]);
    expect(c.querySelector('[data-todos-los-registros]')?.textContent).toContain("Cooperativa Integral de Cierre (ejemplo): historial completo");
    expect(escrituras()).toBe(1);
  });
});
