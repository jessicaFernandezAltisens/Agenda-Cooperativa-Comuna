// @vitest-environment jsdom
/**
 * Fase 3.1 · Conexión con React: la pantalla real (App) en StrictMode, con el localStorage de jsdom,
 * la semilla real y reloj fijo. Sin librerías de pruebas adicionales: react-dom/client + act de React 18.3.
 *
 * Fase 3.2: el pizarrón ya no se abre directamente. Solo se adaptó la PREPARACIÓN (`montar` entra con la clave
 * de la demo y el perfil Operación); las comprobaciones funcionales son las mismas. Única excepción de selector:
 * RX5 buscaba «ningún botón salvo el selector de perfil»; ahora el encabezado tiene «Cerrar sesión», así que
 * la misma comprobación (no hay botón de reintento) se limita al contenido principal (`main button`).
 */
import { adaptadorLocalStorage } from "@/motor/persistencia";
import { act, StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { CATALOGO, idOrganizacionSemilla as org } from "@/semilla/semilla";
import { entrar } from "./apoyoReact";
import { copiaV1 } from "./fixtures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");

let desmontar: () => void = () => {};
let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la aplicación nunca usa clear()
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function montar(agenda: Agenda, elemento: ReactElement = <App agenda={agenda} />) {
  const contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  const raiz = createRoot(contenedor);
  act(() => raiz.render(<StrictMode>{elemento}</StrictMode>));
  desmontar = () => act(() => raiz.unmount());
  entrar(contenedor); // Fase 3.2: acceso válido antes de ver el pizarrón
  return contenedor;
}
const texto = (c: HTMLElement) => c.textContent ?? "";
const sinContacto = (c: HTMLElement) =>
  [...c.querySelectorAll('[aria-label="Organizaciones sin contacto"] li')].map((li) => li.textContent ?? "");
const cantidadEnEtapa = (c: HTMLElement, etapa: string) =>
  c.querySelector(`[aria-labelledby="etapa-${etapa}"] .sr-only`)?.textContent;
const contactoFederacion = (id = "cmd_react_contacto") => ({
  id,
  tipo: "registrar-contacto",
  entidad: { tipo: "organizacion", id: org(2) },
  actor: "act_operacion",
  instante: "2026-12-04T15:00:00.000Z",
  revisionEsperada: 1,
  datos: { fecha: "2026-12-04" },
});

describe("Fase 3.1 · Pantalla inicial conectada a la agenda", () => {
  it("RX1. carga inicial en StrictMode: una sola semilla y los datos reales en pantalla", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    expect(setItem).toHaveBeenCalledTimes(1);
    for (const fila of CATALOGO) expect(texto(c)).toContain(fila.nombre);
    expect(cantidadEnEtapa(c, "consulta")).toBe("2 organizaciones");
    expect(cantidadEnEtapa(c, "propuesta-enviada")).toBe("3 organizaciones");
    expect(cantidadEnEtapa(c, "trabajo-en-curso")).toBe("2 organizaciones");
    expect(cantidadEnEtapa(c, "finalizado")).toBe("2 organizaciones");
    expect(cantidadEnEtapa(c, "en-pausa")).toBe("1 organización");
    expect(sinContacto(c)).toEqual([
      expect.stringMatching(/^Gremial de Pequeños Comercios \(ejemplo\).*35 días/),
      expect.stringMatching(/^Sindicato de Trabajadores Gráficos \(ejemplo\).*20 días/),
      expect.stringMatching(/^Federación de Cooperativas del Litoral \(ejemplo\).*18 días/),
    ]);
    expect(texto(c)).toContain("3 organizaciones sin contacto");
  });

  it("RX2. tras una confirmación del motor la pantalla se actualiza", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    act(() => {
      expect(agenda.ejecutar(contactoFederacion()).estado).toBe("aplicado");
    });
    expect(sinContacto(c)).toHaveLength(2);
    expect(sinContacto(c).join()).not.toContain("Federación");
    expect(texto(c)).toContain("2 organizaciones sin contacto");
    expect(cantidadEnEtapa(c, "propuesta-enviada")).toBe("3 organizaciones");
  });

  it("RX3. tras un fallo de persistencia la pantalla no cambia", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    const antes = c.innerHTML;
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => {
      expect(agenda.ejecutar(contactoFederacion()).estado).toBe("fallo-persistencia");
    });
    expect(c.innerHTML).toBe(antes);
    expect(sinContacto(c)).toHaveLength(3);
  });

  it("RX4. fallo del guardado inicial: aviso, sin datos provisionales, y «Probar de nuevo» carga la semilla", () => {
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    expect(c.querySelector('[role="alert"]')?.textContent).toContain("No pudimos preparar la agenda");
    expect(texto(c)).not.toContain("(ejemplo)");
    expect(c.querySelector('[aria-label="Etapas de la relación"]')).toBeNull();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBeNull();
    const boton = [...c.querySelectorAll("button")].find((b) => b.textContent === "Probar de nuevo")!;
    act(() => boton.click());
    expect(c.querySelector('[role="alert"]')).toBeNull();
    expect(sinContacto(c)).toHaveLength(3);
  });

  it("RX5. copia inválida, desconocida o v1: mensaje sin reintento, sin motor y sin tocar los datos", () => {
    // Fase 4.3: la v1 VÁLIDA se migra con el adaptador real (tests/migracion.test.ts); el mensaje de «versión
    // anterior» se conserva con un adaptador sin migración. Una v1 inválida muestra el mensaje de copia dañada.
    const sinMigracion = { leer: adaptadorLocalStorage.leer, guardar: adaptadorLocalStorage.guardar };
    const casos: [string, string, boolean][] = [
      ["{\"schemaVersion\":2,", "están dañados o incompletos", true],
      [JSON.stringify({ schemaVersion: 9 }), "no reconoce", true],
      [JSON.stringify(copiaV1()), "versión anterior", false],
      [JSON.stringify({ ...copiaV1(), solicitudes: null }), "están dañados o incompletos", true],
    ];
    for (const [guardado, mensaje, real] of casos) {
      window.localStorage.setItem(CLAVE_PERSISTENCIA, guardado);
      setItem.mockClear();
      const agenda = real ? crearAgenda({ reloj: RELOJ }) : crearAgenda({ reloj: RELOJ, adaptador: sinMigracion });
      const c = montar(agenda);
      expect(c.querySelector('[role="alert"]')?.textContent).toContain(mensaje);
      expect(texto(c)).toContain("No los modificamos ni los borramos.");
      expect(c.querySelector("main button")).toBeNull();
      expect(agenda.ejecutar(contactoFederacion())).toMatchObject({ estado: "no-disponible" });
      expect(setItem).not.toHaveBeenCalled();
      expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(guardado);
      desmontar();
    }
  });

  it("RX6. estado válido vacío: se conserva y se indica que no hay organizaciones", () => {
    const vacio = JSON.stringify(estadoVacio());
    window.localStorage.setItem(CLAVE_PERSISTENCIA, vacio);
    setItem.mockClear();
    const c = montar(crearAgenda({ reloj: RELOJ }));
    expect(texto(c)).toContain("Todavía no cargaste ninguna organización.");
    expect(texto(c)).toContain("0 organizaciones sin contacto");
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(vacio);
  });

  it("RX7. recargar no regenera la semilla: se muestran los datos guardados", () => {
    montar(crearAgenda({ reloj: RELOJ }));
    desmontar();
    // Un cambio confirmado antes de «recargar».
    const otra = crearAgenda({ reloj: RELOJ });
    otra.iniciar();
    expect(otra.ejecutar(contactoFederacion()).estado).toBe("aplicado");
    setItem.mockClear();
    const c = montar(crearAgenda({ reloj: RELOJ })); // recarga
    expect(setItem).not.toHaveBeenCalled();
    expect(sinContacto(c)).toHaveLength(2);
  });

  it("RX8. al desmontar se liberan las suscripciones de React", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    montar(agenda);
    expect(agenda.suscriptores()).toBeGreaterThan(0);
    desmontar();
    desmontar = () => {};
    expect(agenda.suscriptores()).toBe(0);
  });
});
