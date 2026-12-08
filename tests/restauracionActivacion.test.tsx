// @vitest-environment jsdom
/**
 * Fase 4.4 · O-2: escritura de restauración CORRECTA y activación posterior fallida.
 *
 * Adaptador de prueba: el de localStorage, con la lectura que sigue a una restauración guardada sustituida por un fallo
 * controlado (excepción, copia inválida, versión desconocida, clave inexistente u otra copia válida). Puede fallar una
 * sola vez (el reintento lee bien) o siempre. Fixtures sintéticas: la semilla (copia anterior, 10 organizaciones) y una
 * copia restaurada de 3 organizaciones. AR1…AR19 = pruebas 1…19 de la sección 6 del encargo.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda, type Agenda, type RestauracionPreparada } from "@/estado/agenda";
import { generarCopia } from "@/lib/copias";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";
import { entrar } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");
const HOY = "2026-12-04";
const motoresCreados = vi.hoisted(() => [] as { ejecutar(c: unknown): { estado: string } }[]);
vi.mock("@/motor/motor", async (original) => {
  const m = await original<typeof import("@/motor/motor")>();
  return { ...m, crearMotor: (o: Parameters<typeof m.crearMotor>[0]) => (motoresCreados.push(m.crearMotor(o)), motoresCreados.at(-1)!) };
});

type Modo = "lanzar" | "invalida" | "formato-desconocido" | "inexistente" | "otra-copia";
const SEMILLA = () => generarSemilla(RELOJ);
function restaurada(): PersistenciaV2 {
  const s = SEMILLA();
  return { ...s, organizaciones: s.organizaciones.slice(0, 3), propuestas: [], solicitudes: [], eventos: [], comandosAplicados: [], antecedentesRechazados: [], revision: 0 };
}

/** Adaptador cuya lectura tras una restauración guardada falla `veces` veces (Infinity = siempre). */
function adaptadorConActivacionFallida(modo: Modo, veces = 1) {
  let restantes = 0;
  const llamadas = { leer: 0, restaurar: 0, guardar: 0 };
  const lecturaFallida = (hoy: string): LecturaPersistencia => {
    if (modo === "lanzar") throw new Error("Lectura fallida simulada");
    if (modo === "invalida") return { estado: "invalida", motivo: "json-invalido", detalle: "simulada" };
    if (modo === "formato-desconocido") return { estado: "formato-desconocido", schemaVersion: 9 };
    if (modo === "inexistente") return { estado: "inexistente" };
    void hoy;
    return { estado: "valida", datos: SEMILLA() }; // otra copia válida, distinta de la restaurada
  };
  const adaptador: AdaptadorPersistencia = {
    ...adaptadorLocalStorage,
    leer: (hoy) => {
      llamadas.leer++;
      if (restantes > 0) {
        restantes--;
        return lecturaFallida(hoy);
      }
      return adaptadorLocalStorage.leer(hoy);
    },
    guardar: (e, hoy) => (llamadas.guardar++, adaptadorLocalStorage.guardar(e, hoy)),
    restaurar: (c, t, hoy) => {
      llamadas.restaurar++;
      const r = adaptadorLocalStorage.restaurar!(c, t, hoy);
      if (r.ok) restantes = veces;
      return r;
    },
  };
  return { adaptador, llamadas };
}

let setItem: ReturnType<typeof vi.spyOn>;
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = () => JSON.parse(crudo()!) as PersistenciaV2;
let desmontar = () => {};
beforeEach(() => {
  motoresCreados.length = 0;
  window.localStorage.clear();
  window.localStorage.setItem("otra-app:datos", "intacto");
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(SEMILLA()));
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function preparar(modo: Modo, veces = 1) {
  const { adaptador, llamadas } = adaptadorConActivacionFallida(modo, veces);
  const a = crearAgenda({ reloj: RELOJ, adaptador });
  a.iniciar();
  const anterior = motoresCreados.at(-1)!; // el motor operativo antes de restaurar (las fixtures crean los suyos después)
  const p = a.prepararRestauracion(generarCopia(restaurada()), "act_operacion");
  if (p.estado !== "preparada") throw new Error(p.estado);
  setItem.mockClear();
  return { a, p: p.preparada, llamadas, anterior };
}
const restaurar = (a: Agenda, p: RestauracionPreparada) => a.restaurar(p, "act_operacion", { confirmada: true });
const editar = (id: string, rev: number) => ({
  id, tipo: "editar-organizacion", entidad: { tipo: "organizacion", id: idOrganizacionSemilla(1) }, actor: "act_operacion",
  instante: "2026-12-04T15:00:00.000Z", revisionEsperada: rev, datos: { campos: { localidad: "Florida" } },
});

function montar(agenda: Agenda) {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  act(() => root.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => root.unmount());
  entrar(c);
  return c;
}
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("Falta el control");
  act(() => (el as HTMLElement).click());
};
const boton = (c: ParentNode, t: string) => [...c.querySelectorAll("button")].find((b) => b.textContent?.trim() === t);
async function restaurarDesdeLaInterfaz(c: HTMLElement) {
  pulsar(c.querySelector("[data-ir-copias]"));
  const entrada = c.querySelector<HTMLInputElement>("#archivo-copia")!;
  Object.defineProperty(entrada, "files", { configurable: true, value: [new File([generarCopia(restaurada())], "copia.json")] });
  await act(async () => {
    entrada.dispatchEvent(new Event("change", { bubbles: true }));
  });
  for (let i = 0; i < 50 && !c.querySelector("[data-resumen-copia]"); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2));
    });
  }
  setItem.mockClear();
  pulsar(c.querySelector("#confirmar-restauracion"));
  pulsar(c.querySelector("[data-confirmar-restauracion]"));
}

const MODOS: { modo: Modo; n: number; titulo: string }[] = [
  { modo: "lanzar", n: 1, titulo: "una excepción de lectura" },
  { modo: "invalida", n: 2, titulo: "una lectura inválida" },
  { modo: "formato-desconocido", n: 3, titulo: "una versión desconocida" },
  { modo: "inexistente", n: 4, titulo: "una clave inexistente" },
  { modo: "otra-copia", n: 5, titulo: "una lectura válida pero distinta de la candidata" },
];

describe("Fase 4.4 · O-2 · escritura correcta y activación fallida", () => {
  for (const { modo, n, titulo } of MODOS) {
    it(`AR${n}. escritura correcta seguida de ${titulo}: guardada, sin activar y sin motor operativo`, () => {
      const { a, p, llamadas } = preparar(modo);
      const r = restaurar(a, p);
      expect(r.estado).toBe("guardada-sin-activar");
      expect(a.instantanea()).toMatchObject({ fase: "restauracion-sin-activar", intentos: 0 });
      expect(guardado()).toEqual(restaurada()); // la restaurada YA está guardada
      expect(escrituras()).toBe(1);
      expect(llamadas.restaurar).toBe(1);
      // Nunca se acepta un estado vacío provisional ni otra copia.
      expect(a.ejecutar(editar("cmd_ar", 1)).estado).toBe("no-disponible");
      expect(escrituras()).toBe(1);
    });
  }

  it("AR6. el motor anterior queda desconectado e inhabilitado en cuanto se guarda la restauración", () => {
    const { a, p, anterior } = preparar("lanzar");
    const vistas: unknown[] = [];
    a.suscribir(() => vistas.push(a.instantanea()));
    restaurar(a, p);
    expect(vistas).toHaveLength(1); // solo el paso a la fase de recuperación
    setItem.mockClear();
    expect(anterior.ejecutar(editar("cmd_ar6", 1)).estado).toBe("no-disponible");
    expect(escrituras()).toBe(0);
    expect(guardado()).toEqual(restaurada()); // el motor anterior ya no puede devolver la copia anterior
    expect(vistas).toHaveLength(1);
  });

  it("AR7. durante la recuperación no se ejecuta ningún comando (agenda ni interfaz)", async () => {
    const { adaptador } = adaptadorConActivacionFallida("invalida", Infinity);
    const a = crearAgenda({ reloj: RELOJ, adaptador });
    const c = montar(a);
    await restaurarDesdeLaInterfaz(c);
    expect(a.instantanea().fase).toBe("restauracion-sin-activar");
    expect(a.ejecutar(editar("cmd_ar7", 1))).toMatchObject({ estado: "no-disponible" });
    expect(c.querySelector("[data-total-activas], [data-ir-copias], [data-nueva-organizacion], form")).toBeNull();
    expect(escrituras()).toBe(1);
  });

  it("AR8. hay una sola escritura de restauración", () => {
    const { a, p, llamadas } = preparar("inexistente");
    restaurar(a, p);
    expect(llamadas.restaurar).toBe(1);
    expect(llamadas.guardar).toBe(0);
    expect(setItem.mock.calls.map(([k]) => k)).toEqual([CLAVE_PERSISTENCIA]);
  });

  it("AR9. mientras dura el fallo no hay escrituras posteriores (reintentos, comandos ni restauraciones)", () => {
    const { a, p, llamadas } = preparar("invalida", Infinity);
    restaurar(a, p);
    setItem.mockClear();
    for (let i = 0; i < 3; i++) a.reintentar();
    a.ejecutar(editar("cmd_ar9", 1));
    expect(restaurar(a, p)).toMatchObject({ estado: "no-disponible" });
    expect(todas()).toBe(0);
    expect(llamadas.restaurar).toBe(1);
    expect(a.instantanea()).toMatchObject({ fase: "restauracion-sin-activar", intentos: 3 });
  });
  const todas = () => setItem.mock.calls.length;

  it("AR10. no se carga la semilla, ni siquiera si la clave desaparece", () => {
    const { a, p } = preparar("inexistente", Infinity);
    restaurar(a, p);
    setItem.mockClear();
    window.localStorage.removeItem(CLAVE_PERSISTENCIA); // p. ej., otra pestaña la borró
    a.reintentar();
    a.reintentar();
    expect(todas()).toBe(0);
    expect(crudo()).toBeNull();
    expect(a.instantanea().fase).toBe("restauracion-sin-activar");
  });

  it("AR11. no hay reversión automática: la copia anterior no vuelve", () => {
    const anterior = crudo();
    const { a, p } = preparar("lanzar", Infinity);
    restaurar(a, p);
    a.reintentar();
    expect(crudo()).not.toBe(anterior);
    expect(guardado()).toEqual(restaurada());
  });

  it("AR12. el resultado es «guardada-sin-activar», con el detalle del fallo", () => {
    expect(restaurar(...(Object.values(preparar("lanzar")).slice(0, 2) as [Agenda, RestauracionPreparada]))).toEqual({
      estado: "guardada-sin-activar",
      detalle: "No se pudo leer la copia guardada: Lectura fallida simulada",
    });
    const b = preparar("otra-copia");
    expect(restaurar(b.a, b.p)).toEqual({ estado: "guardada-sin-activar", detalle: "La copia leída no coincide con la restaurada." });
    const d = preparar("inexistente");
    expect(restaurar(d.a, d.p)).toEqual({ estado: "guardada-sin-activar", detalle: "La copia leída no se puede usar (inexistente)." });
  });

  it("AR13. el mensaje distingue el caso B: la restauración se guardó y no se afirma que lo anterior siga intacto", async () => {
    const { adaptador } = adaptadorConActivacionFallida("lanzar");
    const a = crearAgenda({ reloj: RELOJ, adaptador });
    const c = montar(a);
    await restaurarDesdeLaInterfaz(c);
    const aviso = c.querySelector('[role="alert"]')!;
    expect(aviso.querySelector("h2")?.textContent).toBe("Guardamos la copia restaurada, pero no pudimos abrir la agenda");
    expect(aviso.textContent).toContain(
      "Guardamos la copia restaurada, pero no pudimos abrir la agenda con ella. Probá de nuevo o recargá la página. No hace falta volver a restaurar.",
    );
    for (const falso of ["siguen como estaban", "No los modificamos", "No restauramos nada", "intactos"]) expect(c.textContent).not.toContain(falso);
    expect(c.querySelector("[data-copia-restaurada]")).toBeNull();
    expect(boton(c, "Probar de nuevo")).toBeDefined();
  });

  it("AR14. no se ofrece repetir la restauración desde la fase de recuperación", async () => {
    const { adaptador } = adaptadorConActivacionFallida("invalida", Infinity);
    const a = crearAgenda({ reloj: RELOJ, adaptador });
    const c = montar(a);
    await restaurarDesdeLaInterfaz(c);
    expect(c.querySelector("#archivo-copia, [data-recuperar-con-copia], [data-confirmar-restauracion]")).toBeNull();
    expect(a.prepararRestauracion(generarCopia(restaurada()), "act_operacion")).toMatchObject({ estado: "no-disponible" });
    expect(escrituras()).toBe(1);
  });

  it("AR15. «Probar de nuevo» solo lee y abre la agenda con la copia restaurada", async () => {
    const { adaptador, llamadas } = adaptadorConActivacionFallida("lanzar", 1);
    const a = crearAgenda({ reloj: RELOJ, adaptador });
    const c = montar(a);
    await restaurarDesdeLaInterfaz(c);
    setItem.mockClear();
    const lecturas = llamadas.leer;
    pulsar(boton(c, "Probar de nuevo"));
    expect(llamadas.leer).toBe(lecturas + 1);
    expect(todas()).toBe(0);
    expect(a.instantanea()).toMatchObject({ fase: "lista", origen: "restaurado", estado: restaurada() });
    expect(c.querySelector("[data-copia-restaurada]")?.textContent).toContain("3 organizaciones");
  });

  it("AR16. un reintento fallido mantiene la recuperación, informa y no escribe", async () => {
    const { adaptador } = adaptadorConActivacionFallida("otra-copia", Infinity);
    const a = crearAgenda({ reloj: RELOJ, adaptador });
    const c = montar(a);
    await restaurarDesdeLaInterfaz(c);
    setItem.mockClear();
    pulsar(boton(c, "Probar de nuevo"));
    pulsar(boton(c, "Probar de nuevo"));
    expect(a.instantanea()).toMatchObject({ fase: "restauracion-sin-activar", intentos: 2 });
    expect(c.querySelector("[data-reintento-apertura]")?.textContent).toBe(
      "Volvimos a leer la copia guardada y todavía no pudimos abrirla (intento 2). No escribimos nada.",
    );
    expect(todas()).toBe(0);
    expect(guardado()).toEqual(restaurada());
  });

  it("AR17. al recargar se abre la copia restaurada persistida, sin escrituras", () => {
    const { a, p } = preparar("lanzar", Infinity);
    restaurar(a, p);
    setItem.mockClear();
    const recargada = crearAgenda({ reloj: RELOJ });
    recargada.iniciar();
    expect(recargada.instantanea()).toMatchObject({ fase: "lista", origen: "existente", estado: restaurada() });
    expect(todas()).toBe(0);
  });

  it("AR18. tras abrirse, las operaciones posteriores funcionan sobre la copia restaurada", () => {
    const { a, p } = preparar("invalida", 1);
    restaurar(a, p);
    a.reintentar();
    expect(a.instantanea()).toMatchObject({ fase: "lista", origen: "restaurado" });
    setItem.mockClear();
    expect(a.ejecutar(editar("cmd_ar18", 1)).estado).toBe("aplicado");
    expect(escrituras()).toBe(1);
    expect(guardado()).toMatchObject({ revision: 1 });
    expect(guardado().organizaciones).toHaveLength(3);
    expect(window.localStorage.getItem("otra-app:datos")).toBe("intacto");
  });

  it("AR19. un fallo ANTES de guardar conserva su comportamiento: datos y motor anteriores intactos", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    const anterior = crudo();
    const fase = a.instantanea();
    pulsar(c.querySelector("[data-ir-copias]"));
    const entrada = c.querySelector<HTMLInputElement>("#archivo-copia")!;
    Object.defineProperty(entrada, "files", { configurable: true, value: [new File([generarCopia(restaurada())], "copia.json")] });
    await act(async () => {
      entrada.dispatchEvent(new Event("change", { bubbles: true }));
    });
    for (let i = 0; i < 50 && !c.querySelector("[data-resumen-copia]"); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 2));
      });
    }
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    pulsar(c.querySelector("#confirmar-restauracion"));
    pulsar(c.querySelector("[data-confirmar-restauracion]"));
    expect(c.querySelector("[data-fallo-restauracion]")?.textContent).toContain("Los datos anteriores siguen como estaban");
    expect(crudo()).toBe(anterior);
    expect(a.instantanea()).toBe(fase);
    expect(a.ejecutar(editar("cmd_ar19", 1)).estado).toBe("aplicado"); // el motor anterior sigue operativo
    expect(HOY).toBe("2026-12-04");
  });
});
