// @vitest-environment jsdom
/**
 * Fase 3.5 · Propuestas comerciales y revisiones desde la interfaz, con el motor integrado.
 * App real en StrictMode, semilla real (sin alterar su catálogo), reloj fijo y el localStorage de jsdom.
 * El caso de aceptación usa una organización sintética propia creada en la prueba (fixture aislada).
 * PU1…PU34 corresponden, en orden, a las pruebas 1…34 pedidas en la Fase 3.5.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { formatoImporte, leerImporte } from "@/lib/importes";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { CATALOGO, idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { cerrarSesion, entrar, escribir, salirSinGuardar } from "./apoyoReact";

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
  copia.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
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
const guardado = (): PersistenciaV2 => JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
const propuestaDe = (a: Agenda, id: string) => estadoDe(a).propuestas.find((p) => p.id === id)!;
const propuestasDeOrg = (a: Agenda, id: string) => estadoDe(a).propuestas.filter((p) => p.organizacionId === id);
const seccion = (c: HTMLElement) => c.querySelector("[data-propuestas]")!;
const tarjetaPropuesta = (c: HTMLElement, id: string) => c.querySelector(`[data-propuesta="${id}"]`)!;
const abrirFicha = (c: HTMLElement, id: string) => clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
const volver = (c: HTMLElement) => clic(boton(c, "← Volver al pizarrón"));
const statusPropuestas = (c: HTMLElement) => texto(c.querySelector("[data-aviso-propuestas]"));
const alerta = (c: ParentNode) => c.querySelector('[role="alert"]')?.textContent ?? null;
const datoDe = (raiz: Element, etiqueta: string) =>
  [...raiz.querySelectorAll("dl > div")].find((d) => d.querySelector("dt")?.textContent === etiqueta)?.querySelector("dd")?.textContent;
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
const campoImporte = (c: HTMLElement) => c.querySelector<HTMLInputElement>('[data-panel] input[inputmode="decimal"]')!;
const enviarFormulario = (c: HTMLElement) => act(() => c.querySelector<HTMLFormElement>("form[data-panel]")!.requestSubmit());

function crearPropuestaUI(c: HTMLElement, importe: string) {
  clic(boton(seccion(c), "Nueva propuesta"));
  escribir(campoImporte(c), importe);
  enviarFormulario(c);
}
function decidirUI(c: HTMLElement, propuestaId: string, decision: "aceptada" | "rechazada", motivo = "") {
  clic(boton(tarjetaPropuesta(c, propuestaId), "Registrar decisión"));
  clic(c.querySelector(`#decision-${propuestaId}-${decision}`));
  if (motivo) act(() => escribirTextarea(c.querySelector<HTMLTextAreaElement>(`#decision-${propuestaId}-motivo`)!, motivo));
  clic(boton(c, "Continuar"));
  clic(boton(c, "Confirmar decisión"));
}
function escribirTextarea(t: HTMLTextAreaElement, valor: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, valor);
  t.dispatchEvent(new Event("input", { bubbles: true }));
}
function nuevaRevisionUI(c: HTMLElement, propuestaId: string, importe: string) {
  clic(boton(tarjetaPropuesta(c, propuestaId), "Nueva revisión"));
  escribir(campoImporte(c), importe);
  enviarFormulario(c);
}
const verRevisiones = (c: HTMLElement, propuestaId: string) =>
  clic([...tarjetaPropuesta(c, propuestaId).querySelectorAll("button")].find((b) => b.textContent?.startsWith("Ver revisiones")));
const revisionLi = (c: HTMLElement, numero: number) => c.querySelector(`[data-revision="${numero}"]`)!;
const nuevaPropuesta = (a: Agenda, orgId: string, antes: number) => {
  const ps = propuestasDeOrg(a, orgId);
  expect(ps).toHaveLength(antes + 1);
  return ps[ps.length - 1];
};

/** Fixture aislada: organización sintética activa creada por el motor (no toca el catálogo de la semilla). */
const ORG_PRUEBA = "org_prueba_comercial";
function crearOrgPrueba(agenda: Agenda) {
  expect(
    directo(agenda, {
      id: "cmd_prueba_org_comercial",
      tipo: "crear-organizacion",
      entidad: { tipo: "organizacion", id: ORG_PRUEBA },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 0,
      datos: {
        nombre: "Cooperativa de Prueba Comercial (sintética)",
        tipo: "cooperativa-primer-grado",
        localidad: "Florida",
        contactoRol: "Consejo Directivo",
        areaTrabajo: "analisis-economico",
        fechaUltimoContacto: "2026-12-01",
      },
    }).estado,
  ).toBe("aplicado");
}

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Consulta de propuestas", () => {
  it("PU1. muestra las propuestas de la semilla con todos sus datos", () => {
    const { c } = abrirApp("auditor");
    abrirFicha(c, org(2));
    const t = tarjetaPropuesta(c, "prp_semilla_02");
    expect(texto(t.querySelector("h4"))).toBe("Propuesta prp_semilla_02");
    expect(t.querySelector("[data-estado-decision]")?.textContent).toBe("…Pendiente");
    expect(datoDe(t, "Revisión vigente")).toBe("Revisión 1");
    expect(datoDe(t, "Importe")).toBe("$U 140.000");
    expect(datoDe(t, "Creada")).toBe("16/11/2026 12:00 · Operación (demo)");
    expect(datoDe(t, "Decidió")).toBeUndefined(); // sin decisión todavía
    expect(c.querySelectorAll("[data-propuesta]")).toHaveLength(1);
  });

  it("PU2. estado vacío comprensible cuando no hay propuestas", () => {
    const { c } = abrirApp("revisor");
    abrirFicha(c, org(6));
    expect(texto(seccion(c).querySelector("[data-sin-propuestas]"))).toBe("Todavía no hay propuestas para esta organización.");
    expect(seccion(c).querySelector("[data-propuesta]")).toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Crear propuesta", () => {
  it("PU3. creación válida: comando aprobado y éxito solo tras confirmar", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Nueva propuesta"));
    expect(document.activeElement?.textContent).toBe("Nueva propuesta");
    escribir(campoImporte(c), "120.000");
    enviarFormulario(c);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    const cmd = ejecutar.mock.calls[0][0] as { id: string; entidad: { tipo: string; id: string } };
    expect(cmd).toMatchObject({
      tipo: "crear-propuesta",
      actor: "act_operacion",
      revisionEsperada: 0,
      datos: { organizacionId: org(6), importe: { moneda: "UYU", centesimos: 12_000_000 } },
    });
    expect(cmd.entidad).toMatchObject({ tipo: "propuesta", id: expect.stringMatching(/^prp_[0-9a-f-]{36}$/) });
    const p = propuestaDe(agenda, cmd.entidad.id);
    expect(guardado().propuestas.some((x) => x.id === p.id)).toBe(true);
    expect(statusPropuestas(c)).toBe("Propuesta creada: revisión 1, pendiente de decisión.");
    expect(document.activeElement).toBe(c.querySelector("[data-aviso-propuestas]"));
    expect(datoDe(tarjetaPropuesta(c, p.id), "Importe")).toBe("$U 120.000");
    const evento = estadoDe(agenda).eventos.at(-1)!;
    expect(evento).toMatchObject({ efecto: "Propuesta creada: revisión 1 pendiente", entidad: { tipo: "propuesta", id: p.id }, versionNueva: 1 });
  });

  it("PU4. la propuesta queda vinculada a la organización correcta y a ninguna otra", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    crearPropuestaUI(c, "50.000");
    const p = nuevaPropuesta(agenda, org(6), 0);
    expect(p.organizacionId).toBe(org(6));
    volver(c);
    abrirFicha(c, org(5));
    expect(c.querySelector(`[data-propuesta="${p.id}"]`)).toBeNull();
    expect(texto(seccion(c))).toContain("Todavía no hay propuestas para esta organización.");
    // Las propuestas de la semilla no cambian.
    expect(estadoDe(agenda).propuestas.filter((x) => x.id.startsWith("prp_semilla_")).map((x) => x.version)).toEqual([1, 1, 1]);
  });

  it("PU5. revisión inicial número 1, sin anterior, creada por Operación y Pendiente", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    crearPropuestaUI(c, "10.000");
    const p = nuevaPropuesta(agenda, org(6), 0);
    expect(p.creadaPor).toBe("act_operacion");
    expect(p.revisiones).toHaveLength(1);
    expect(p.revisiones[0]).toMatchObject({
      numero: 1,
      revisionAnteriorId: null,
      creadaPor: "act_operacion",
      decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null },
    });
    expect(tarjetaPropuesta(c, p.id).querySelector("[data-estado-decision]")?.getAttribute("data-estado-decision")).toBe("pendiente");
  });

  it("PU6. convierte el importe a centésimos enteros sin errores de precisión", () => {
    const casos: [string, number][] = [
      ["120.000", 12_000_000],
      ["98.000,50", 9_800_050],
      ["0,29", 29],
      ["0,1", 10],
      ["1.234.567,89", 123_456_789],
      ["$U 4.500", 450_000],
      ["  1500 ", 150_000],
      ["0,07", 7],
    ];
    for (const [entrada, centesimos] of casos) {
      expect(leerImporte(entrada)).toEqual({ ok: true, importe: { moneda: "UYU", centesimos } });
    }
    // Por la interfaz: 0,29 y 1.234.567,89 se guardan exactos y se muestran en es-UY.
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    crearPropuestaUI(c, "0,29");
    crearPropuestaUI(c, "1.234.567,89");
    const [a, b] = propuestasDeOrg(agenda, org(6));
    expect(a.revisiones[0].importe).toEqual({ moneda: "UYU", centesimos: 29 });
    expect(b.revisiones[0].importe).toEqual({ moneda: "UYU", centesimos: 123_456_789 });
    expect(datoDe(tarjetaPropuesta(c, a.id), "Importe")).toBe("$U 0,29");
    expect(datoDe(tarjetaPropuesta(c, b.id), "Importe")).toBe("$U 1.234.567,89");
  });

  it("PU7. distingue un importe de cero de un importe no informado", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    crearPropuestaUI(c, "");
    crearPropuestaUI(c, "0");
    const [sin, cero] = propuestasDeOrg(agenda, org(6));
    expect(sin.revisiones[0].importe).toBeNull();
    expect(cero.revisiones[0].importe).toEqual({ moneda: "UYU", centesimos: 0 });
    expect(datoDe(tarjetaPropuesta(c, sin.id), "Importe")).toBe("Sin importe");
    expect(datoDe(tarjetaPropuesta(c, cero.id), "Importe")).toBe("$U 0");
    expect(formatoImporte(null)).not.toBe(formatoImporte({ moneda: "UYU", centesimos: 0 }));
  });

  it("PU8. rechaza importes inválidos en el campo, sin enviar comandos", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Nueva propuesta"));
    const casos: [string, string][] = [
      ["-5.000", "El importe no puede ser negativo."],
      ["12,345", "Escribí el importe así: 98.000 o 98.000,50."],
      ["98.5", "Escribí el importe así: 98.000 o 98.000,50."],
      ["1.00.000", "Escribí el importe así: 98.000 o 98.000,50."],
      ["cien mil", "Escribí el importe así: 98.000 o 98.000,50."],
      ["1e5", "Escribí el importe así: 98.000 o 98.000,50."],
      ["99.999.999.999.999.999", "El importe es demasiado grande."],
    ];
    for (const [entrada, mensaje] of casos) {
      escribir(campoImporte(c), entrada);
      enviarFormulario(c);
      const campo = campoImporte(c);
      const error = c.querySelector(`#${campo.id}-error`);
      expect(error?.textContent).toBe(mensaje);
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      expect(campo.getAttribute("aria-describedby")).toContain(`${campo.id}-error`);
      expect(document.activeElement).toBe(campo);
    }
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it("PU9. crear una propuesta conserva la etapa y no toca ningún otro registro", () => {
    const { c, agenda } = abrirApp();
    const antes = estadoDe(agenda);
    abrirFicha(c, org(2));
    crearPropuestaUI(c, "75.000");
    const despues = estadoDe(agenda);
    expect(despues.organizaciones).toEqual(antes.organizaciones);
    expect(despues.propuestas.slice(0, antes.propuestas.length)).toEqual(antes.propuestas);
    expect(despues.solicitudes).toEqual(antes.solicitudes);
    expect(despues.propuestas).toHaveLength(antes.propuestas.length + 1);
    expect(despues.eventos.length).toBe(antes.eventos.length + 1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Decisiones comerciales", () => {
  it("PU10. Revisor registra una decisión aceptada, revisando los datos antes de confirmar", () => {
    const { c, agenda, ejecutar } = abrirApp("revisor");
    const orgAntes = estadoDe(agenda).organizaciones.find((o) => o.id === org(2));
    abrirFicha(c, org(2));
    clic(boton(tarjetaPropuesta(c, "prp_semilla_02"), "Registrar decisión"));
    expect(document.activeElement?.textContent).toBe("Registrar decisión");
    clic(boton(c, "Continuar"));
    expect(alerta(c)).toBe("Elegí si la propuesta se acepta o se rechaza.");
    clic(c.querySelector("#decision-prp_semilla_02-aceptada"));
    clic(boton(c, "Continuar"));
    expect(document.activeElement?.textContent).toBe("Revisá los datos antes de confirmar");
    const resumen = c.querySelector('[aria-label="Datos de la decisión"]')!;
    expect(Object.fromEntries([...resumen.querySelectorAll("div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]))).toEqual({
      Organización: "Federación de Cooperativas del Litoral (ejemplo)",
      Propuesta: "prp_semilla_02",
      Revisión: "Revisión 1",
      Importe: "$U 140.000",
      Decisión: "Aceptada",
      Motivo: "Sin motivo",
    });
    expect(ejecutar).not.toHaveBeenCalled(); // nada se envía antes de confirmar
    clic(boton(c, "Confirmar decisión"));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({
      tipo: "registrar-decision-comercial",
      entidad: { tipo: "propuesta", id: "prp_semilla_02" },
      actor: "act_revisor",
      revisionEsperada: 1,
      datos: { revisionId: "rpc_semilla_02_1", estado: "aceptada", motivo: null },
    });
    expect(statusPropuestas(c)).toBe("Propuesta aceptada.");
    expect(tarjetaPropuesta(c, "prp_semilla_02").querySelector("[data-estado-decision]")?.getAttribute("data-estado-decision")).toBe("aceptada");
    // La decisión comercial no cambia la etapa.
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(2))).toEqual(orgAntes);
  });

  it("PU11. Revisor registra una decisión rechazada", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada");
    expect(statusPropuestas(c)).toBe("Propuesta rechazada.");
    expect(propuestaDe(agenda, "prp_semilla_01").revisiones[0].decision).toMatchObject({ estado: "rechazada", registradaPor: "act_revisor", motivo: null });
    expect(datoDe(tarjetaPropuesta(c, "prp_semilla_01"), "Motivo")).toBe("Sin motivo");
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(1))!.etapa).toBe("propuesta-enviada");
  });

  it("PU12. el motivo de rechazo se conserva exactamente, también tras una nueva revisión", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada", "  Excede el presupuesto anual  ");
    expect(propuestaDe(agenda, "prp_semilla_01").revisiones[0].decision.motivo).toBe("Excede el presupuesto anual");
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(1));
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    expect(propuestaDe(agenda, "prp_semilla_01").revisiones[0].decision.motivo).toBe("Excede el presupuesto anual");
    verRevisiones(c, "prp_semilla_01");
    expect(datoDe(revisionLi(c, 1), "Motivo")).toBe("Excede el presupuesto anual");
  });

  it("PU13. creador y decisor son actores sintéticos distintos; el creador no puede decidir", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(2));
    decidirUI(c, "prp_semilla_02", "rechazada", "Fuera de plazo");
    const r1 = propuestaDe(agenda, "prp_semilla_02").revisiones[0];
    expect(r1.creadaPor).toBe("act_operacion");
    expect(r1.decision.registradaPor).toBe("act_revisor");
    // Operación (creadora) no puede registrar la decisión de una revisión, ni invocando el motor.
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(2));
    nuevaRevisionUI(c, "prp_semilla_02", "120.000");
    const p = propuestaDe(agenda, "prp_semilla_02");
    expect(
      directo(agenda, {
        id: "cmd_pu13",
        tipo: "registrar-decision-comercial",
        entidad: { tipo: "propuesta", id: p.id },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: p.version,
        datos: { revisionId: p.revisiones[1].id, estado: "aceptada", motivo: null },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
  });

  it("PU14. no se puede decidir una revisión que ya tiene decisión definitiva", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(10));
    decidirUI(c, "prp_semilla_10", "aceptada");
    expect(boton(tarjetaPropuesta(c, "prp_semilla_10"), "Registrar decisión")).toBeUndefined();
    const p = propuestaDe(agenda, "prp_semilla_10");
    expect(
      directo(agenda, {
        id: "cmd_pu14",
        tipo: "registrar-decision-comercial",
        entidad: { tipo: "propuesta", id: p.id },
        actor: "act_revisor",
        instante: agenda.instante(),
        revisionEsperada: p.version,
        datos: { revisionId: "rpc_semilla_10_1", estado: "rechazada", motivo: "Cambio de idea" },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(propuestaDe(agenda, "prp_semilla_10").revisiones[0].decision.estado).toBe("aceptada");
  });

  it("PU15. no hay ninguna edición genérica de una decisión (para ningún perfil)", () => {
    const { c } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada", "Excede el presupuesto anual");
    for (const perfil of ["revisor", "operacion", "auditor"] as const) {
      cerrarSesion(c);
      entrar(c, { perfil });
      abrirFicha(c, org(1));
      verRevisiones(c, "prp_semilla_01");
      const s = seccion(c);
      expect(s.querySelector("input, select, textarea, [contenteditable]")).toBeNull();
      const botones = [...s.querySelectorAll("button")].map((b) => nombreAccesible(b));
      expect(botones.filter((b) => /editar|aceptar|cambiar|modificar|registrar decisión/i.test(b ?? ""))).toEqual([]);
      expect(botones).toContain("Ocultar revisiones");
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Nuevas revisiones", () => {
  /** Rechaza la revisión 1 de prp_semilla_01 como Revisor y vuelve como Operación a la ficha de org 1. */
  function rechazadaComoOperacion() {
    const ctx = abrirApp("revisor");
    abrirFicha(ctx.c, org(1));
    decidirUI(ctx.c, "prp_semilla_01", "rechazada", "Excede el presupuesto anual");
    cerrarSesion(ctx.c);
    entrar(ctx.c, { perfil: "operacion" });
    abrirFicha(ctx.c, org(1));
    return ctx;
  }

  it("PU16. tras un rechazo, Operación crea una revisión vinculada a la anterior", () => {
    const { c, agenda, ejecutar } = rechazadaComoOperacion();
    ejecutar.mockClear();
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    const cmd = ejecutar.mock.calls[0][0] as { id: string };
    expect(cmd).toMatchObject({
      tipo: "crear-revision-propuesta",
      entidad: { tipo: "propuesta", id: "prp_semilla_01" },
      actor: "act_operacion",
      revisionEsperada: 2,
      datos: { importe: { moneda: "UYU", centesimos: 7_000_000 } },
    });
    const p = propuestaDe(agenda, "prp_semilla_01");
    expect(p.id).toBe("prp_semilla_01");
    expect(p.revisiones[1]).toMatchObject({
      id: `rpc_${cmd.id.slice(4)}`,
      revisionAnteriorId: "rpc_semilla_01_1",
      creadaPor: "act_operacion",
      decision: { estado: "pendiente", registradaPor: null, motivo: null },
    });
    expect(statusPropuestas(c)).toBe("Revisión 2 creada: pendiente de decisión.");
  });

  it("PU17. el número de revisión se incrementa de uno en uno", () => {
    const { c, agenda } = rechazadaComoOperacion();
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada");
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(1));
    nuevaRevisionUI(c, "prp_semilla_01", "65.000");
    const p = propuestaDe(agenda, "prp_semilla_01");
    expect(p.revisiones.map((r) => [r.numero, r.revisionAnteriorId])).toEqual([
      [1, null],
      [2, p.revisiones[0].id],
      [3, p.revisiones[1].id],
    ]);
    expect(datoDe(tarjetaPropuesta(c, p.id), "Revisión vigente")).toBe("Revisión 3");
  });

  it("PU18. el importe histórico de la revisión anterior no cambia", () => {
    const { c, agenda } = rechazadaComoOperacion();
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    const p = propuestaDe(agenda, "prp_semilla_01");
    expect(p.revisiones[0].importe).toEqual({ moneda: "UYU", centesimos: 8_500_000 });
    verRevisiones(c, "prp_semilla_01");
    expect(datoDe(revisionLi(c, 1), "Importe")).toBe("$U 85.000");
    expect(datoDe(revisionLi(c, 2), "Importe")).toBe("$U 70.000");
  });

  it("PU19. la revisión anterior y su decisión se conservan íntegras", () => {
    const { c, agenda } = rechazadaComoOperacion();
    const r1 = propuestaDe(agenda, "prp_semilla_01").revisiones[0];
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    expect(propuestaDe(agenda, "prp_semilla_01").revisiones[0]).toEqual(r1);
    expect(guardado().propuestas.find((p) => p.id === "prp_semilla_01")!.revisiones[0]).toEqual(r1);
  });

  it("PU20. no hay nuevas revisiones sobre una propuesta aceptada (R-10)", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(10));
    decidirUI(c, "prp_semilla_10", "aceptada");
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(10));
    expect(boton(tarjetaPropuesta(c, "prp_semilla_10"), "Nueva revisión")).toBeUndefined();
    const p = propuestaDe(agenda, "prp_semilla_10");
    expect(
      directo(agenda, {
        id: "cmd_pu20",
        tipo: "crear-revision-propuesta",
        entidad: { tipo: "propuesta", id: p.id },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: p.version,
        datos: { importe: null },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });

  it("PU21. no hay nuevas revisiones sobre una propuesta pendiente", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(2));
    expect(boton(tarjetaPropuesta(c, "prp_semilla_02"), "Nueva revisión")).toBeUndefined();
    expect(
      directo(agenda, {
        id: "cmd_pu21",
        tipo: "crear-revision-propuesta",
        entidad: { tipo: "propuesta", id: "prp_semilla_02" },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: 1,
        datos: { importe: { moneda: "UYU", centesimos: 100 } },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(propuestaDe(agenda, "prp_semilla_02").revisiones).toHaveLength(1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Caso de aceptación obligatorio", () => {
  it("PU22. dos revisiones: rechazada por $U 120.000 y aceptada por $U 98.000", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const { c, ejecutar } = abrirApp("operacion", agenda);
    crearOrgPrueba(agenda);
    ejecutar.mockClear(); // a partir de aquí, solo lo que envía la interfaz
    const catalogoAntes = JSON.stringify(CATALOGO);
    const semillaAntes = estadoDe(agenda).propuestas;
    const orgAntes = estadoDe(agenda).organizaciones.find((o) => o.id === ORG_PRUEBA)!;
    const eventosAntes = estadoDe(agenda).eventos.length;
    abrirFicha(c, ORG_PRUEBA);
    // 1. Operación crea una propuesta por $U 120.000.
    crearPropuestaUI(c, "120.000");
    const id = nuevaPropuesta(agenda, ORG_PRUEBA, 0).id;
    // 2-3. Revisor rechaza la revisión 1 con motivo.
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, ORG_PRUEBA);
    decidirUI(c, id, "rechazada", "Excede el presupuesto anual");
    // 4. Ninguna acción genérica permite convertirla en aceptada.
    expect(boton(tarjetaPropuesta(c, id), "Registrar decisión")).toBeUndefined();
    expect(seccion(c).querySelector("input, select, textarea")).toBeNull();
    // 5-7. Operación crea la revisión 2 por $U 98.000, vinculada y pendiente.
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, ORG_PRUEBA);
    nuevaRevisionUI(c, id, "98.000");
    let p = propuestaDe(agenda, id);
    expect(p.revisiones[1]).toMatchObject({ numero: 2, revisionAnteriorId: p.revisiones[0].id, decision: { estado: "pendiente" } });
    expect(tarjetaPropuesta(c, id).querySelector("[data-estado-decision]")?.getAttribute("data-estado-decision")).toBe("pendiente");
    // 8-9. Revisor acepta la revisión 2.
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, ORG_PRUEBA);
    decidirUI(c, id, "aceptada");
    // 10. Consulta ambas revisiones.
    const comprobar = (raiz: HTMLElement, a: Agenda) => {
      const q = propuestaDe(a, id);
      expect(propuestasDeOrg(a, ORG_PRUEBA)).toHaveLength(1);
      expect(q.revisiones).toHaveLength(2);
      const [r1, r2] = q.revisiones;
      expect(r1).toMatchObject({
        numero: 1,
        importe: { moneda: "UYU", centesimos: 12_000_000 },
        creadaPor: "act_operacion",
        decision: { estado: "rechazada", registradaPor: "act_revisor", motivo: "Excede el presupuesto anual" },
      });
      expect(r2).toMatchObject({
        numero: 2,
        revisionAnteriorId: r1.id,
        importe: { moneda: "UYU", centesimos: 9_800_000 },
        creadaPor: "act_operacion",
        decision: { estado: "aceptada", registradaPor: "act_revisor", motivo: null },
      });
      verRevisiones(raiz, id);
      expect(texto(revisionLi(raiz, 1).querySelector("[data-estado-decision]"))).toBe("✕Rechazada");
      expect(datoDe(revisionLi(raiz, 1), "Importe")).toBe("$U 120.000");
      expect(datoDe(revisionLi(raiz, 1), "Motivo")).toBe("Excede el presupuesto anual");
      expect(texto(revisionLi(raiz, 2).querySelector("[data-estado-decision]"))).toBe("✓Aceptada");
      expect(datoDe(revisionLi(raiz, 2), "Importe")).toBe("$U 98.000");
      expect(texto(revisionLi(raiz, 2))).toContain("Vigente");
      // Ninguna modificación automática de la etapa.
      expect(estadoDe(a).organizaciones.find((o) => o.id === ORG_PRUEBA)).toEqual(orgAntes);
    };
    comprobar(c, agenda);
    p = propuestaDe(agenda, id);
    // Cuatro eventos confirmados de la propuesta, conservados.
    const eventos = estadoDe(agenda).eventos.slice(eventosAntes).filter((e) => e.entidad.id === id);
    expect(eventos.map((e) => [e.efecto, e.actor])).toEqual([
      ["Propuesta creada: revisión 1 pendiente", "act_operacion"],
      ["Revisión 1 rechazada", "act_revisor"],
      ["Revisión 2 creada a partir de la revisión 1", "act_operacion"],
      ["Revisión 2 aceptada", "act_revisor"],
    ]);
    expect(ejecutar).toHaveBeenCalledTimes(4);
    // El catálogo y las propuestas de la semilla no cambian.
    expect(JSON.stringify(CATALOGO)).toBe(catalogoAntes);
    expect(estadoDe(agenda).propuestas.filter((x) => x.id.startsWith("prp_semilla_"))).toEqual(semillaAntes);
    // 11. Recarga y vuelve a comprobar.
    desmontar();
    setItem.mockClear();
    const otra = abrirApp("auditor", crearAgenda({ reloj: RELOJ }));
    expect(setItem).not.toHaveBeenCalled();
    abrirFicha(otra.c, ORG_PRUEBA);
    comprobar(otra.c, otra.agenda);
    expect(propuestaDe(otra.agenda, id)).toEqual(p);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Archivadas y permisos", () => {
  it("PU23. con la organización archivada no hay acciones y el motor rechaza decidir o crear (R-9)", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(1));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    expect(boton(seccion(c), "Nueva propuesta")).toBeUndefined();
    expect(datoDe(tarjetaPropuesta(c, "prp_semilla_01"), "Importe")).toBe("$U 85.000"); // se sigue consultando
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    // La archivada ya no está en el pizarrón: se comprueba el motor directamente.
    expect(c.querySelector(`[data-abrir-org="${org(1)}"]`)).toBeNull();
    expect(
      directo(agenda, {
        id: "cmd_pu23_dec",
        tipo: "registrar-decision-comercial",
        entidad: { tipo: "propuesta", id: "prp_semilla_01" },
        actor: "act_revisor",
        instante: agenda.instante(),
        revisionEsperada: 1,
        datos: { revisionId: "rpc_semilla_01_1", estado: "aceptada", motivo: null },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(
      directo(agenda, {
        id: "cmd_pu23_crear",
        tipo: "crear-propuesta",
        entidad: { tipo: "propuesta", id: "prp_pu23" },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: 0,
        datos: { organizacionId: org(1), importe: null },
      }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(propuestaDe(agenda, "prp_semilla_01").revisiones[0].decision.estado).toBe("pendiente");
  });

  it("PU24. Operación no tiene acciones de decisión comercial", () => {
    const { c, agenda } = abrirApp("operacion");
    for (const o of [org(1), org(2), org(10)]) {
      abrirFicha(c, o);
      expect(boton(seccion(c), "Registrar decisión")).toBeUndefined();
      volver(c);
    }
    expect(
      directo(agenda, {
        id: "cmd_pu24",
        tipo: "registrar-decision-comercial",
        entidad: { tipo: "propuesta", id: "prp_semilla_02" },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: 1,
        datos: { revisionId: "rpc_semilla_02_1", estado: "aceptada", motivo: null },
      }),
    ).toMatchObject({ codigo: "sin-permiso" });
  });

  it("PU25. Revisor no tiene acciones de creación de propuestas ni de revisiones", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada"); // aun con una rechazada, no ofrece «Nueva revisión»
    for (const o of [org(1), org(6)]) {
      volver(c);
      abrirFicha(c, o);
      expect(boton(seccion(c), "Nueva propuesta")).toBeUndefined();
      expect(boton(seccion(c), "Nueva revisión")).toBeUndefined();
    }
    const base = { actor: "act_revisor", instante: agenda.instante() };
    expect(
      directo(agenda, { ...base, id: "cmd_pu25a", tipo: "crear-propuesta", entidad: { tipo: "propuesta", id: "prp_pu25" }, revisionEsperada: 0, datos: { organizacionId: org(6), importe: null } }),
    ).toMatchObject({ codigo: "sin-permiso" });
    expect(
      directo(agenda, { ...base, id: "cmd_pu25b", tipo: "crear-revision-propuesta", entidad: { tipo: "propuesta", id: "prp_semilla_01" }, revisionEsperada: 2, datos: { importe: null } }),
    ).toMatchObject({ codigo: "sin-permiso" });
  });

  it("PU26. Auditor consulta propuestas, decisiones y antecedentes sin acciones de escritura", () => {
    const ctx = abrirApp("revisor");
    abrirFicha(ctx.c, org(1));
    decidirUI(ctx.c, "prp_semilla_01", "rechazada", "Excede el presupuesto anual");
    cerrarSesion(ctx.c);
    entrar(ctx.c, { perfil: "auditor" });
    for (const o of [org(1), org(2), org(6)]) {
      abrirFicha(ctx.c, o);
      const botones = [...seccion(ctx.c).querySelectorAll("button")].map((b) => nombreAccesible(b));
      expect(botones.every((b) => b?.startsWith("Ver revisiones"))).toBe(true);
      volver(ctx.c);
    }
    abrirFicha(ctx.c, org(1));
    verRevisiones(ctx.c, "prp_semilla_01");
    expect(datoDe(revisionLi(ctx.c, 1), "Motivo")).toBe("Excede el presupuesto anual");
    const base = { actor: "act_auditor", instante: ctx.agenda.instante() };
    expect(
      directo(ctx.agenda, { ...base, id: "cmd_pu26", tipo: "crear-revision-propuesta", entidad: { tipo: "propuesta", id: "prp_semilla_01" }, revisionEsperada: 2, datos: { importe: null } }),
    ).toMatchObject({ codigo: "sin-permiso" });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.5 · Errores, reintentos, conflictos y persistencia", () => {
  it("PU27. un fallo de persistencia no muestra éxito ni cambia la pantalla", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    const fase = agenda.instantanea();
    fallaUnaEscritura();
    crearPropuestaUI(c, "120.000");
    expect(alerta(seccion(c))).toBe("No pudimos guardar la propuesta. Probá de nuevo.");
    expect(statusPropuestas(c)).toBe("");
    expect(seccion(c).querySelector("[data-propuesta]")).toBeNull();
    expect(agenda.instantanea()).toBe(fase);
    // Decisión: tampoco. (Fase 4.4, O-1: salir con el guardado fallido pide confirmar el descarte.)
    volver(c);
    salirSinGuardar();
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, org(2));
    fallaUnaEscritura();
    decidirUI(c, "prp_semilla_02", "aceptada");
    expect(alerta(seccion(c))).toBe("No pudimos guardar la decisión. Probá de nuevo.");
    expect(statusPropuestas(c)).toBe("");
    expect(tarjetaPropuesta(c, "prp_semilla_02").querySelector("[data-estado-decision]")?.getAttribute("data-estado-decision")).toBe("pendiente");
  });

  it("PU28. ante el fallo se conservan el formulario, los valores y el identificador", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    fallaUnaEscritura();
    crearPropuestaUI(c, "98.000,50");
    expect(c.querySelector("form[data-panel='nueva-propuesta']")).not.toBeNull();
    expect(campoImporte(c).value).toBe("98.000,50");
    expect(boton(c, "Probá de nuevo")?.getAttribute("type")).toBe("submit");
    fallaUnaEscritura();
    clic(boton(c, "Probá de nuevo"));
    const [a, b] = ejecutar.mock.calls.map(([x]) => x as { id: string; entidad: { id: string }; instante: string });
    expect(b.id).toBe(a.id);
    expect(b.entidad.id).toBe(a.entidad.id);
    expect(b.instante).toBe(a.instante);
    expect(campoImporte(c).value).toBe("98.000,50");
  });

  it("PU29. «Probá de nuevo» reenvía exactamente el mismo comando", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    fallaUnaEscritura();
    crearPropuestaUI(c, "120.000");
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]);
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado", repetido: false });
    expect(propuestasDeOrg(agenda, org(6))).toHaveLength(1);
    expect(statusPropuestas(c)).toBe("Propuesta creada: revisión 1, pendiente de decisión.");
    volver(c);
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, org(2));
    fallaUnaEscritura();
    decidirUI(c, "prp_semilla_02", "rechazada", "Sin presupuesto");
    expect(c.querySelector('[aria-label="Datos de la decisión"]')).not.toBeNull(); // el resumen sigue a la vista
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[3][0]).toEqual(ejecutar.mock.calls[2][0]);
    expect(propuestaDe(agenda, "prp_semilla_02").revisiones[0].decision).toMatchObject({ estado: "rechazada", motivo: "Sin presupuesto" });
  });

  it("PU30. un doble clic no duplica efectos", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Nueva propuesta"));
    escribir(campoImporte(c), "10.000");
    const crear = boton(c, "Creá la propuesta")!;
    const n0 = estadoDe(agenda).eventos.length;
    act(() => {
      crear.click();
      crear.click();
    });
    expect(propuestasDeOrg(agenda, org(6))).toHaveLength(1);
    expect(estadoDe(agenda).eventos.length).toBe(n0 + 1);
    volver(c);
    cerrarSesion(c);
    entrar(c, { perfil: "revisor" });
    abrirFicha(c, org(2));
    clic(boton(tarjetaPropuesta(c, "prp_semilla_02"), "Registrar decisión"));
    clic(c.querySelector("#decision-prp_semilla_02-aceptada"));
    clic(boton(c, "Continuar"));
    const confirmar = boton(c, "Confirmar decisión")!;
    act(() => {
      confirmar.click();
      confirmar.click();
    });
    expect(estadoDe(agenda).eventos.length).toBe(n0 + 2);
    expect(propuestaDe(agenda, "prp_semilla_02").version).toBe(2);
    expect(estadoDe(agenda).antecedentesRechazados).toHaveLength(1); // solo el de la semilla
  });

  it("PU31. conflicto de versión: no se sobrescribe, se explica y se conserva el borrador", () => {
    const { c, agenda, ejecutar } = abrirApp("revisor");
    abrirFicha(c, org(2));
    clic(boton(tarjetaPropuesta(c, "prp_semilla_02"), "Registrar decisión"));
    clic(c.querySelector("#decision-prp_semilla_02-aceptada"));
    clic(boton(c, "Continuar"));
    // Mientras tanto, otra sesión del Revisor la rechaza.
    directo(agenda, {
      id: "cmd_pu31_ajeno",
      tipo: "registrar-decision-comercial",
      entidad: { tipo: "propuesta", id: "prp_semilla_02" },
      actor: "act_revisor",
      instante: agenda.instante(),
      revisionEsperada: 1,
      datos: { revisionId: "rpc_semilla_02_1", estado: "rechazada", motivo: "Decisión anterior" },
    });
    ejecutar.mockClear();
    clic(boton(c, "Confirmar decisión"));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ revisionEsperada: 1 });
    expect(alerta(seccion(c))).toBe("La propuesta cambió mientras decidías. No guardamos tu decisión; la tenés acá.");
    expect(texto(c.querySelector('[aria-label="Qué cambió"]'))).toBe("La revisión 1 quedó rechazada (decidió Revisor (demo)).");
    expect(datoDe(c.querySelector('[aria-label="Datos de la decisión"]')!, "Decisión")).toBe("Aceptada"); // borrador
    expect(propuestaDe(agenda, "prp_semilla_02").revisiones[0].decision).toMatchObject({ estado: "rechazada", motivo: "Decisión anterior" });
    clic(boton(c, "Revisá el estado actualizado"));
    expect(texto(c.querySelector('[data-panel="registrar-decision"]'))).toContain("Esta revisión ya tiene una decisión");
    expect(boton(c, "Continuar")?.hasAttribute("disabled")).toBe(true);
    expect(ejecutar).toHaveBeenCalledTimes(1);

    // Nueva revisión: otra creación entretanto.
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(2));
    clic(boton(tarjetaPropuesta(c, "prp_semilla_02"), "Nueva revisión"));
    escribir(campoImporte(c), "130.000");
    directo(agenda, {
      id: "cmd_pu31_rev_ajena",
      tipo: "crear-revision-propuesta",
      entidad: { tipo: "propuesta", id: "prp_semilla_02" },
      actor: "act_operacion",
      instante: agenda.instante(),
      revisionEsperada: 2,
      datos: { importe: { moneda: "UYU", centesimos: 12_500_000 } },
    });
    enviarFormulario(c);
    expect(alerta(seccion(c))).toBe("La propuesta cambió mientras escribías. No guardamos nada; lo que escribiste sigue acá.");
    expect(texto(c.querySelector('[aria-label="Qué cambió"]'))).toBe("Se creó la revisión 2 ($U 125.000), pendiente.");
    expect(campoImporte(c).value).toBe("130.000");
    expect(propuestaDe(agenda, "prp_semilla_02").revisiones).toHaveLength(2);
    clic(boton(c, "Revisá el estado actualizado"));
    expect(texto(c.querySelector('[data-panel="nueva-revision"]'))).toContain("Ya no se puede crear una revisión");
    expect(boton(c, "Creá la revisión")).toBeUndefined();
  });

  it("PU32. los resultados se conservan al recargar", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada", "Excede el presupuesto anual");
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(1));
    nuevaRevisionUI(c, "prp_semilla_01", "70.000");
    volver(c);
    abrirFicha(c, org(6));
    crearPropuestaUI(c, "");
    const estado = estadoDe(agenda);
    desmontar();
    setItem.mockClear();
    const otra = abrirApp("auditor", crearAgenda({ reloj: RELOJ }));
    expect(setItem).not.toHaveBeenCalled();
    expect(estadoDe(otra.agenda).propuestas).toEqual(estado.propuestas);
    abrirFicha(otra.c, org(1));
    expect(datoDe(tarjetaPropuesta(otra.c, "prp_semilla_01"), "Revisión vigente")).toBe("Revisión 2");
  });

  it("PU33. la vista de revisiones muestra íntegros todos los antecedentes, en orden y de solo lectura", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(1));
    decidirUI(c, "prp_semilla_01", "rechazada", "Excede el presupuesto anual");
    cerrarSesion(c);
    entrar(c, { perfil: "operacion" });
    abrirFicha(c, org(1));
    nuevaRevisionUI(c, "prp_semilla_01", "");
    const p = propuestaDe(agenda, "prp_semilla_01");
    const toggle = [...tarjetaPropuesta(c, p.id).querySelectorAll("button")].find((b) => b.textContent?.startsWith("Ver revisiones"))!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    clic(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const lista = c.querySelector(`[aria-label="Revisiones de la propuesta ${p.id}"]`)!;
    expect(lista.tagName).toBe("OL");
    expect([...lista.querySelectorAll("[data-revision]")].map((li) => li.getAttribute("data-revision"))).toEqual(["1", "2"]);
    const filas = (n: number) =>
      Object.fromEntries([...revisionLi(c, n).querySelectorAll("dl > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]));
    expect(filas(1)).toEqual({
      Identificador: "rpc_semilla_01_1",
      "Revisión anterior": "Ninguna (es la primera)",
      Importe: "$U 85.000",
      "Creada por": "Operación (demo) · 14/11/2026 12:00",
      Decisión: "Revisor (demo) · 04/12/2026 12:00",
      Motivo: "Excede el presupuesto anual",
    });
    expect(filas(2)).toEqual({
      Identificador: p.revisiones[1].id,
      "Revisión anterior": "Revisión 1 (rpc_semilla_01_1)",
      Importe: "Sin importe",
      "Creada por": "Operación (demo) · 04/12/2026 12:00",
      Decisión: "Sin decisión todavía",
      Motivo: "—",
    });
    expect(texto(revisionLi(c, 2))).toContain("Vigente");
    expect(texto(revisionLi(c, 1))).not.toContain("Vigente");
    expect(lista.querySelector("button, input, select, textarea")).toBeNull();
  });

  it("PU34. se conservan las funcionalidades de las fases anteriores", () => {
    const { c, agenda } = abrirApp();
    // 3.3: alta de organización.
    clic(boton(c, "Nueva organización"));
    escribir(c.querySelector<HTMLInputElement>("#nueva-nombre")!, "Colectivo de Prueba Integral");
    const elegir = (id: string, v: string) => {
      const s = c.querySelector<HTMLSelectElement>(id)!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, v);
      act(() => {
        s.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    elegir("#nueva-tipo", "organizacion-social");
    elegir("#nueva-areaTrabajo", "investigacion");
    escribir(c.querySelector<HTMLInputElement>("#nueva-contactoRol")!, "Coordinación");
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    const nueva = estadoDe(agenda).organizaciones.find((o) => o.nombre === "Colectivo de Prueba Integral")!;
    expect(nueva.etapa).toBe("consulta");
    // 3.4: registrar contacto desde «Sin contacto» y cambiar etapa.
    clic(c.querySelector(`[aria-label="Organizaciones sin contacto"] [data-abrir-org="${org(5)}"]`)?.closest("li")?.querySelector('[data-accion="registrar-contacto"]'));
    expect(c.querySelector(`[aria-label="Organizaciones sin contacto"] [data-abrir-org="${org(5)}"]`)).toBeNull();
    abrirFicha(c, nueva.id);
    clic(boton(c, "Cambiar etapa"));
    clic(c.querySelector("#destino-trabajo-en-curso"));
    clic(boton(c, "Guardá la etapa"));
    // 3.5: propuesta sobre la organización nueva; la etapa no cambia.
    crearPropuestaUI(c, "45.000");
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === nueva.id)!.etapa).toBe("trabajo-en-curso");
    // 3.2: salir y entrar con otro perfil conserva todo y no re-siembra.
    const escrituras = setItem.mock.calls.length;
    cerrarSesion(c);
    entrar(c, { perfil: "auditor" });
    expect(setItem.mock.calls.length).toBe(escrituras);
    expect(c.querySelector(`[aria-labelledby="etapa-trabajo-en-curso"] [data-abrir-org="${nueva.id}"]`)).not.toBeNull();
    abrirFicha(c, nueva.id);
    expect(datoDe(c.querySelector("[data-ficha]")!, "Etapa actual")).toBe("Trabajo en curso");
    expect(datoDe(c.querySelector("[data-propuesta]")!, "Importe")).toBe("$U 45.000");
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
  });
});
