// @vitest-environment jsdom
/**
 * Fase 3.6 · Correcciones, ajustes y cierres desde la interfaz, con el motor integrado.
 * App real en StrictMode, semilla real (sin alterarla), reloj fijo y el localStorage de jsdom.
 * Los casos de aceptación usan organizaciones de la semilla sin modificar su catálogo, u organizaciones
 * sintéticas creadas por el motor dentro de la prueba.
 * SO1…SO34 corresponden a las pruebas 1…34 de la Fase 3.6; SO35A…SO35E, a los casos de aceptación A…E.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { CATALOGO, idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { cerrarSesion, entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z"); // hoy en Montevideo: 2026-12-04
const AHORA = "2026-12-04T15:00:00.000Z";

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
const orgDe = (a: Agenda, id: string) => estadoDe(a).organizaciones.find((o) => o.id === id)!;
const solDe = (a: Agenda, id: string) => estadoDe(a).solicitudes.find((s) => s.id === id)!;
const solicitudesDeOrg = (a: Agenda, id: string) => estadoDe(a).solicitudes.filter((s) => s.partida.entidad.id === id);
const guardado = (): PersistenciaV2 => JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
const seccion = (c: HTMLElement) => c.querySelector("[data-solicitudes]")!;
const porRevisar = (c: HTMLElement) => c.querySelector("[data-por-revisar]");
const tarjetaSol = (c: ParentNode, id: string) => c.querySelector(`[data-solicitud="${id}"]`)!;
const abrirFicha = (c: HTMLElement, id: string) => clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
const volver = (c: HTMLElement) => clic(boton(c, "← Volver al pizarrón"));
const statusSol = (c: HTMLElement) => texto(c.querySelector("[data-aviso-solicitudes]"));
const alerta = (c: ParentNode) => c.querySelector('[role="alert"]')?.textContent ?? null;
const datoDe = (raiz: Element | null, etiqueta: string) =>
  [...(raiz?.querySelectorAll("dl > div") ?? [])].find((d) => d.querySelector("dt")?.textContent === etiqueta)?.querySelector("dd")?.textContent;
/** Texto visible de cada cambio («Campo: «antes» → «propuesto»»), sin el texto solo para lectores de pantalla. */
const cambiosDe = (raiz: Element | null, etiqueta = "Cambios solicitados") =>
  [...(raiz?.querySelectorAll(`[aria-label="${etiqueta}"] li`) ?? [])].map((li) => {
    const copia = li.cloneNode(true) as Element;
    copia.querySelectorAll(".sr-only").forEach((n) => n.remove());
    return copia.textContent?.replace(/\s+/g, " ").trim();
  });
const cantidadEnEtapa = (c: HTMLElement, etapa: string) => c.querySelector(`[aria-labelledby="etapa-${etapa}"] .sr-only`)?.textContent;
const idsSinContacto = (c: HTMLElement) =>
  [...c.querySelectorAll('[aria-label="Organizaciones sin contacto"] [data-abrir-org]')].map((b) => b.getAttribute("data-abrir-org"));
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

/** Paso 1 del formulario de corrección/ajuste: marca campos, escribe valores y motivo, y pulsa «Continuar». */
function completarCorreccion(c: HTMLElement, campos: Record<string, string>, motivo: string) {
  for (const [campo, valor] of Object.entries(campos)) {
    if (!c.querySelector<HTMLInputElement>(`#corr-elegir-${campo}`)!.checked) clic(c.querySelector(`#corr-elegir-${campo}`));
    const control = c.querySelector(`#corr-${campo}`)!;
    if (control.tagName === "SELECT") elegir(control as HTMLSelectElement, valor);
    else escribir(control as HTMLInputElement, valor);
  }
  escribirTextarea(c.querySelector("#corr-motivo")!, motivo);
  clic(boton(c, "Continuar"));
}
function solicitarCorreccionUI(c: HTMLElement, orgId: string, campos: Record<string, string>, motivo: string, { abrir = true } = {}) {
  if (abrir) abrirFicha(c, orgId);
  const accion = boton(seccion(c), "Solicitar corrección") ?? boton(seccion(c), "Solicitar ajuste");
  clic(accion);
  completarCorreccion(c, campos, motivo);
  clic(boton(c, "Enviá la solicitud"));
}
function solicitarCierreUI(c: HTMLElement, orgId: string, motivo: string, { abrir = true } = {}) {
  if (abrir) abrirFicha(c, orgId);
  clic(boton(seccion(c), "Solicitar cierre"));
  escribirTextarea(c.querySelector("#cierre-motivo")!, motivo);
  clic(boton(c, "Continuar"));
  clic(boton(c, "Enviá la solicitud"));
}
/** Decide como Revisor desde la ficha (o desde «Solicitudes por revisar» si `enPanel`). */
function decidirUI(c: HTMLElement, solId: string, decision: "aprobada" | "rechazada", motivo = "", { confirmar = true } = {}) {
  clic(boton(tarjetaSol(c, solId), "Revisar solicitud"));
  clic(c.querySelector(`#decidir-${solId}-${decision}`));
  if (motivo) escribirTextarea(c.querySelector(`#decidir-${solId}-motivo`)!, motivo);
  clic(boton(c, "Continuar"));
  if (confirmar) clic(boton(c, "Confirmar decisión"));
}
const ultimaSolicitud = (a: Agenda, orgId: string) => solicitudesDeOrg(a, orgId).at(-1)!;
const cambiarPerfil = (c: HTMLElement, perfil: PerfilId) => {
  cerrarSesion(c);
  entrar(c, { perfil });
};

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Consulta de solicitudes", () => {
  it("SO1. muestra las solicitudes de la semilla con todos sus antecedentes", () => {
    const { c, agenda } = abrirApp("auditor");
    abrirFicha(c, org(7));
    const ajuste = tarjetaSol(seccion(c), "sol_semilla_ajuste_07");
    expect(texto(ajuste.querySelector("[data-tipo-solicitud]"))).toBe("Ajuste");
    expect(ajuste.querySelector("[data-estado-solicitud]")?.getAttribute("data-estado-solicitud")).toBe("pendiente");
    expect(datoDe(ajuste, "Versión de partida")).toBe("2");
    expect(datoDe(ajuste, "Motivo original")).toBe("El rol de contacto cambió después del cierre");
    expect(datoDe(ajuste, "Creada por")).toBe("Operación (demo) · 04/11/2026 12:00");
    expect(cambiosDe(ajuste)).toEqual([`Contacto (rol): «${orgDe(agenda, org(7)).contactoRol}» → «Secretaría de Administración»`]);
    const cierre = tarjetaSol(seccion(c), "sol_semilla_cierre_07");
    expect(texto(cierre.querySelector("[data-tipo-solicitud]"))).toBe("Cierre");
    expect(texto(cierre.querySelector("[data-estado-solicitud]"))).toBe("✓Aprobada");
    expect(datoDe(cierre, "Decidió")).toBe("Revisor (demo) · 27/10/2026 12:00");
    expect(datoDe(cierre, "Motivo de la decisión")).toBe("Sin motivo");
    expect(cambiosDe(cierre)).toEqual(["Etapa: «Trabajo en curso» → «Finalizado»"]);
    volver(c);
    abrirFicha(c, org(4));
    const rechazada = tarjetaSol(seccion(c), "sol_semilla_correccion_04");
    expect(texto(rechazada.querySelector("[data-tipo-solicitud]"))).toBe("Corrección");
    expect(texto(rechazada.querySelector("[data-estado-solicitud]"))).toBe("✕Rechazada");
    expect(datoDe(rechazada, "Motivo de la decisión")).toBe("La coordinación general sigue siendo el contacto vigente");
    volver(c);
    // «Solicitudes por revisar» en el panel: la única pendiente de la semilla, con su organización.
    expect([...porRevisar(c)!.querySelectorAll("[data-solicitud]")].map((x) => x.getAttribute("data-solicitud"))).toEqual(["sol_semilla_ajuste_07"]);
    expect(datoDe(tarjetaSol(porRevisar(c)!, "sol_semilla_ajuste_07"), "Organización")).toBe(CATALOGO[6].nombre);
  });

  it("SO2. estado vacío comprensible", () => {
    const { c } = abrirApp("revisor");
    abrirFicha(c, org(6));
    expect(texto(seccion(c).querySelector("[data-sin-solicitudes]"))).toBe("Todavía no hay solicitudes para esta organización.");
    expect(seccion(c).querySelector("[data-solicitud]")).toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Solicitar corrección", () => {
  it("SO3. corrección válida: resumen antes de confirmar y comando aprobado", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar corrección"));
    expect(document.activeElement?.textContent).toBe("Solicitar corrección");
    completarCorreccion(c, { contactoRol: "Tesorería" }, "El rol cambió en la última asamblea");
    expect(document.activeElement?.textContent).toBe("Revisá los datos antes de confirmar");
    const resumen = c.querySelector('[aria-label="Datos de la solicitud"]')!;
    expect(datoDe(resumen, "Organización")).toBe("Sindicato de la Salud Privada (ejemplo)");
    expect(datoDe(resumen, "Tipo de solicitud")).toBe("Corrección");
    expect(datoDe(resumen, "Versión de partida")).toBe("1");
    expect(cambiosDe(c, "Valores actuales y propuestos")).toEqual([`Contacto (rol): «${orgDe(agenda, org(6)).contactoRol}» → «Tesorería»`]);
    expect(ejecutar).not.toHaveBeenCalled();
    clic(boton(c, "Enviá la solicitud"));
    const cmd = ejecutar.mock.calls[0][0] as { entidad: { id: string } };
    expect(cmd).toMatchObject({
      tipo: "crear-solicitud",
      actor: "act_operacion",
      revisionEsperada: 0,
      entidad: { tipo: "solicitud" },
      datos: {
        partida: { entidad: { tipo: "organizacion", id: org(6) }, versionPartida: 1 },
        cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } },
        motivo: "El rol cambió en la última asamblea",
      },
    });
    expect(cmd.entidad.id).toMatch(/^sol_[0-9a-f-]{36}$/);
    expect(statusSol(c)).toBe("Solicitud de corrección enviada: los datos no cambian hasta que un Revisor la apruebe.");
    expect(tarjetaSol(seccion(c), cmd.entidad.id).querySelector("[data-estado-solicitud]")?.getAttribute("data-estado-solicitud")).toBe("pendiente");
  });

  it("SO4. se registran el motivo y la versión de partida", () => {
    const { c, agenda } = abrirApp();
    const version = orgDe(agenda, org(2)).version;
    solicitarCorreccionUI(c, org(2), { localidad: "Fray Bentos" }, "  Se mudó la sede  ");
    const s = ultimaSolicitud(agenda, org(2));
    expect(s).toMatchObject({ motivo: "Se mudó la sede", partida: { versionPartida: version }, creadaPor: "act_operacion", creadaEn: AHORA });
    expect(datoDe(tarjetaSol(seccion(c), s.id), "Versión de partida")).toBe(String(version));
    expect(datoDe(tarjetaSol(seccion(c), s.id), "Motivo original")).toBe("Se mudó la sede");
  });

  it("SO5. mientras está pendiente, la organización no cambia", () => {
    const { c, agenda } = abrirApp();
    const antes = orgDe(agenda, org(6));
    solicitarCorreccionUI(c, org(6), { nombre: "Sindicato de la Salud (corregido)", contactoRol: "Tesorería" }, "Nombre oficial");
    expect(orgDe(agenda, org(6))).toEqual(antes);
    expect(texto(c.querySelector("[data-ficha] h2"))).toBe(antes.nombre);
    expect(guardado().organizaciones.find((o) => o.id === org(6))).toEqual(antes);
  });

  it("SO6. solo se ofrecen los campos autorizados y el motor rechaza los demás", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar corrección"));
    const ofrecidos = [...c.querySelectorAll<HTMLInputElement>('[data-panel="solicitar-correccion"] input[type="checkbox"]')].map((i) => i.id.replace("corr-elegir-", ""));
    expect(ofrecidos).toEqual(["nombre", "tipo", "localidad", "areaTrabajo", "contactoRol", "fechaUltimoContacto"]);
    for (const [i, campos] of [{ etapa: "finalizado" }, { archivadaEn: AHORA }, { id: "org_otra" }, { version: 9 }, { creadaEn: AHORA }].entries()) {
      const r = directo(agenda, {
        id: `cmd_so6_${i}`,
        tipo: "crear-solicitud",
        entidad: { tipo: "solicitud", id: `sol_so6_${i}` },
        actor: "act_operacion",
        instante: AHORA,
        revisionEsperada: 0,
        datos: { partida: { entidad: { tipo: "organizacion", id: org(6) }, versionPartida: 1 }, cambios: { tipo: "correccion", campos }, motivo: "Prueba" },
      });
      expect(r).toMatchObject({ estado: "rechazado", codigo: "datos-invalidos" });
    }
    expect(solicitudesDeOrg(agenda, org(6))).toHaveLength(0);
  });

  it("SO7. valida duplicados, fechas futuras, valores sin cambio y motivo, sin enviar comandos", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar corrección"));
    clic(boton(c, "Continuar"));
    expect(alerta(c)).toBe("Elegí al menos un dato para corregir.");
    completarCorreccion(c, { nombre: "GREMIAL DE PEQUENOS COMERCIOS (EJEMPLO)", fechaUltimoContacto: "2026-12-05" }, "");
    expect(texto(c.querySelector("#corr-nombre-error"))).toBe("Ya hay una organización llamada «Gremial de Pequeños Comercios (ejemplo)». Usá otro nombre.");
    expect(texto(c.querySelector("#corr-fechaUltimoContacto-error"))).toBe("La fecha no puede ser posterior a hoy.");
    expect(texto(c.querySelector("#corr-motivo-error"))).toBe("Explicá el motivo de la solicitud.");
    expect(c.querySelector("#corr-nombre")!.getAttribute("aria-describedby")).toContain("corr-nombre-error");
    expect(document.activeElement).toBe(c.querySelector("#corr-nombre"));
    // Un valor igual al actual no es un cambio.
    const actual = c.querySelector<HTMLInputElement>("#corr-nombre")!;
    escribir(actual, "Sindicato de la Salud Privada (ejemplo)");
    clic(boton(c, "Continuar"));
    expect(texto(c.querySelector("#corr-nombre-error"))).toBe("Es igual al valor actual: cambialo o desmarcalo.");
    expect(ejecutar).not.toHaveBeenCalled();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Decisiones", () => {
  it("SO8. aprobar una corrección aplica solo los cambios autorizados, con el motivo original (R-2)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    const antes = orgDe(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    ejecutar.mockClear();
    decidirUI(c, s.id, "aprobada", "Confirmado con la organización");
    expect(ejecutar.mock.calls[0][0]).toMatchObject({
      tipo: "decidir-solicitud",
      entidad: { tipo: "solicitud", id: s.id },
      actor: "act_revisor",
      revisionEsperada: 1,
      datos: { decision: "aprobada", motivo: "Confirmado con la organización" },
    });
    expect(orgDe(agenda, org(6))).toEqual({ ...antes, contactoRol: "Tesorería", version: antes.version + 1 });
    expect(statusSol(c)).toBe("Corrección aprobada: se aplicaron los cambios.");
    const aplicacion = estadoDe(agenda).eventos.at(-1)!;
    expect(aplicacion).toMatchObject({ entidad: { id: org(6) }, efecto: "Corrección aplicada: contactoRol", solicitudId: s.id, motivo: "El rol cambió" });
  });

  it("SO9. rechazar una corrección no cambia la organización", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    const antes = orgDe(agenda, org(6));
    const eventos = estadoDe(agenda).eventos.length;
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidirUI(c, s.id, "rechazada", "No corresponde");
    expect(orgDe(agenda, org(6))).toEqual(antes);
    expect(solDe(agenda, s.id).decision).toMatchObject({ estado: "rechazada", decisor: "act_revisor", motivo: "No corresponde" });
    const nuevos = estadoDe(agenda).eventos.slice(eventos);
    expect(nuevos).toHaveLength(1);
    expect(nuevos[0]).toMatchObject({ entidad: { tipo: "solicitud", id: s.id }, efecto: "Corrección rechazada" });
    expect(statusSol(c)).toBe("Solicitud rechazada: la organización no cambió.");
  });

  it("SO10. se conservan por separado el motivo original y el de la decisión", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { localidad: "Paysandú" }, "Cambio de sede");
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidirUI(c, s.id, "aprobada", "Verificado por teléfono");
    const guardada = guardado().solicitudes.find((x) => x.id === s.id)!;
    expect(guardada.motivo).toBe("Cambio de sede");
    expect(guardada.decision.motivo).toBe("Verificado por teléfono");
    const t = tarjetaSol(seccion(c), s.id);
    expect(datoDe(t, "Motivo original")).toBe("Cambio de sede");
    expect(datoDe(t, "Motivo de la decisión")).toBe("Verificado por teléfono");
    const aplicacion = estadoDe(agenda).eventos.find((e) => e.solicitudId === s.id && e.entidad.tipo === "organizacion")!;
    expect(aplicacion.motivo).toBe("Cambio de sede"); // R-2: nunca el de la decisión
  });

  it("SO11. creador y decisor son distintos; el resumen los muestra y el motor lo exige", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { localidad: "Paysandú" }, "Cambio de sede");
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidirUI(c, s.id, "aprobada", "", { confirmar: false });
    const resumen = c.querySelector('[aria-label="Datos de la decisión"]')!;
    expect(datoDe(resumen, "Creada por")).toBe("Operación (demo) · 04/12/2026 12:00");
    expect(datoDe(resumen, "Motivo original")).toBe("Cambio de sede");
    expect(datoDe(resumen, "Decisión")).toBe("Aprobada");
    expect(datoDe(resumen, "Motivo de la decisión")).toBe("Sin motivo");
    expect(datoDe(resumen, "Versión de partida")).toBe("1");
    expect(datoDe(resumen, "Tipo de solicitud")).toBe("Corrección");
    expect(cambiosDe(c, "Valores anteriores y propuestos")).toEqual(["Localidad: «Salto» → «Paysandú»"]);
    clic(boton(c, "Confirmar decisión"));
    expect(solDe(agenda, s.id)).toMatchObject({ creadaPor: "act_operacion", decision: { decisor: "act_revisor" } });
    // El creador no puede decidir: ni siquiera por invocación directa.
    const otra = directo(agenda, {
      id: "cmd_so11_crear",
      tipo: "crear-solicitud",
      entidad: { tipo: "solicitud", id: "sol_so11" },
      actor: "act_operacion",
      instante: AHORA,
      revisionEsperada: 0,
      datos: { partida: { entidad: { tipo: "organizacion", id: org(6) }, versionPartida: 2 }, cambios: { tipo: "correccion", campos: { localidad: "Salto" } }, motivo: "Volver" },
    });
    expect(otra.estado).toBe("aplicado");
    expect(
      directo(agenda, { id: "cmd_so11_dec", tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: "sol_so11" }, actor: "act_operacion", instante: AHORA, revisionEsperada: 1, datos: { decision: "aprobada", motivo: null } }),
    ).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Cierres y ajustes", () => {
  it("SO12. solicitar cierre desde «Cambiar etapa» (la finalización pendiente de la Fase 3.4)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(c, "Cambiar etapa"));
    expect(texto(c.querySelector("[data-aviso-cierre]"))).toContain("Para finalizar esta organización tenés que solicitar un cierre. Un Revisor deberá aprobarlo.");
    clic(boton(c.querySelector("[data-aviso-cierre]")!, "Solicitar cierre"));
    expect(c.querySelector('[data-panel="cambiar-etapa"]')).toBeNull();
    expect(document.activeElement?.textContent).toBe("Solicitar cierre");
    escribirTextarea(c.querySelector("#cierre-motivo")!, "Trabajo entregado");
    clic(boton(c, "Continuar"));
    const resumen = c.querySelector('[aria-label="Datos de la solicitud"]')!;
    expect(datoDe(resumen, "Organización")).toBe("Sindicato de la Salud Privada (ejemplo)");
    expect(datoDe(resumen, "Etapa actual")).toBe("Consulta");
    expect(datoDe(resumen, "Motivo")).toBe("Trabajo entregado");
    expect(datoDe(resumen, "Resultado solicitado")).toContain("Pasa a Finalizado cuando un Revisor lo apruebe");
    clic(boton(c, "Enviá la solicitud"));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({
      tipo: "crear-solicitud",
      datos: { partida: { versionPartida: 1 }, cambios: { tipo: "paso-a-finalizado" }, motivo: "Trabajo entregado" },
    });
    expect(statusSol(c)).toBe("Solicitud de cierre enviada: la etapa no cambia hasta que un Revisor la apruebe.");
    expect(texto(tarjetaSol(seccion(c), ultimaSolicitud(agenda, org(6)).id).querySelector("[data-tipo-solicitud]"))).toBe("Cierre");
  });

  it("SO13. con el cierre pendiente la etapa no cambia", () => {
    const { c, agenda } = abrirApp();
    solicitarCierreUI(c, org(6), "Trabajo entregado");
    expect(orgDe(agenda, org(6)).etapa).toBe("consulta");
    expect(datoDe(c.querySelector("[data-ficha]"), "Etapa actual")).toBe("Consulta");
    volver(c);
    expect(cantidadEnEtapa(c, "consulta")).toBe("2 organizaciones");
    expect(cantidadEnEtapa(c, "finalizado")).toBe("2 organizaciones");
  });

  it("SO14. aprobar el cierre lleva la organización a Finalizado", () => {
    const { c, agenda } = abrirApp();
    solicitarCierreUI(c, org(6), "Trabajo entregado");
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidirUI(c, s.id, "aprobada");
    expect(orgDe(agenda, org(6)).etapa).toBe("finalizado");
    expect(statusSol(c)).toBe("Cierre aprobado: la organización pasó a Finalizado.");
    expect(datoDe(c.querySelector("[data-ficha]"), "Etapa actual")).toBe("Finalizado");
    expect(estadoDe(agenda).eventos.at(-1)).toMatchObject({ efecto: "Cierre aplicado: paso a Finalizado", solicitudId: s.id, motivo: "Trabajo entregado" });
  });

  it("SO15. los contadores se actualizan al instante", () => {
    const { c, agenda } = abrirApp();
    solicitarCierreUI(c, org(6), "Trabajo entregado");
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    // Desde «Solicitudes por revisar», sin abrir la ficha.
    expect(texto(porRevisar(c)!.querySelector("h2"))).toBe("Solicitudes por revisar (2)");
    decidirUI(c, s.id, "aprobada");
    expect(cantidadEnEtapa(c, "consulta")).toBe("1 organización");
    expect(cantidadEnEtapa(c, "finalizado")).toBe("3 organizaciones");
    expect(texto(porRevisar(c)!.querySelector("h2"))).toBe("Solicitudes por revisar (1)");
    expect(texto(c.querySelector("[data-aviso-por-revisar]"))).toBe("Cierre aprobado: la organización pasó a Finalizado.");
  });

  it("SO16. una organización que pasa a Finalizado sale de «Sin contacto»", () => {
    const { c, agenda } = abrirApp();
    expect(idsSinContacto(c)).toContain(org(5));
    solicitarCierreUI(c, org(5), "Proyecto terminado");
    volver(c);
    expect(idsSinContacto(c)).toContain(org(5)); // pendiente: sigue en Consulta
    const s = ultimaSolicitud(agenda, org(5));
    cambiarPerfil(c, "revisor");
    decidirUI(c, s.id, "aprobada");
    expect(idsSinContacto(c)).not.toContain(org(5));
    expect(c.querySelector('[aria-labelledby="titulo-sin-contacto"] .sr-only')?.textContent).toBe("2 organizaciones sin contacto");
  });

  it("SO17. ajuste autorizado de una organización finalizada", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(7));
    clic(boton(c.querySelector("[data-aviso-finalizado]")!, "Solicitar ajuste"));
    expect(document.activeElement?.textContent).toBe("Solicitar ajuste");
    completarCorreccion(c, { localidad: "Pando" }, "Error de carga");
    expect(datoDe(c.querySelector('[aria-label="Datos de la solicitud"]'), "Tipo de solicitud")).toBe("Ajuste");
    clic(boton(c, "Enviá la solicitud"));
    expect(statusSol(c)).toBe("Solicitud de ajuste enviada: los datos no cambian hasta que un Revisor la apruebe.");
    const s = ultimaSolicitud(agenda, org(7));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ datos: { cambios: { tipo: "correccion", campos: { localidad: "Pando" } }, partida: { versionPartida: 2 } } });
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(7));
    decidirUI(c, s.id, "aprobada");
    expect(statusSol(c)).toBe("Ajuste aprobado: se aplicaron los cambios.");
    expect(orgDe(agenda, org(7)).localidad).toBe("Pando");
    expect(estadoDe(agenda).eventos.at(-1)).toMatchObject({ efecto: "Ajuste aplicado: localidad", solicitudId: s.id });
  });

  it("SO18. tras el ajuste la organización sigue en Finalizado y solo cambia el dato pedido", () => {
    const { c, agenda } = abrirApp();
    const antes = orgDe(agenda, org(7));
    solicitarCorreccionUI(c, org(7), { contactoRol: "Mesa Ejecutiva" }, "Nuevo rol");
    const s = ultimaSolicitud(agenda, org(7));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(7));
    decidirUI(c, s.id, "aprobada");
    expect(orgDe(agenda, org(7))).toEqual({ ...antes, contactoRol: "Mesa Ejecutiva", version: antes.version + 1 });
  });

  it("SO19. el historial del cierre queda intacto", () => {
    const { c, agenda } = abrirApp();
    const cierre = solDe(agenda, "sol_semilla_cierre_07");
    const eventosCierre = estadoDe(agenda).eventos.filter((e) => e.solicitudId === "sol_semilla_cierre_07" || e.entidad.id === "sol_semilla_cierre_07");
    solicitarCorreccionUI(c, org(7), { localidad: "Pando" }, "Error de carga");
    const s = ultimaSolicitud(agenda, org(7));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(7));
    decidirUI(c, s.id, "aprobada");
    expect(solDe(agenda, "sol_semilla_cierre_07")).toEqual(cierre);
    expect(estadoDe(agenda).eventos.filter((e) => e.solicitudId === "sol_semilla_cierre_07" || e.entidad.id === "sol_semilla_cierre_07")).toEqual(eventosCierre);
    expect(texto(tarjetaSol(seccion(c), "sol_semilla_cierre_07").querySelector("[data-estado-solicitud]"))).toBe("✓Aprobada");
  });

  it("SO20. Finalizado no se edita directamente: solo «Solicitar ajuste»", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(7));
    expect(boton(c, "Editar datos")).toBeUndefined();
    expect(boton(seccion(c), "Solicitar ajuste")).toBeDefined();
    expect(boton(seccion(c), "Solicitar cierre")).toBeUndefined(); // ya está en Finalizado
    const o = orgDe(agenda, org(7));
    expect(
      directo(agenda, { id: "cmd_so20", tipo: "editar-organizacion", entidad: { tipo: "organizacion", id: org(7) }, actor: "act_operacion", instante: AHORA, revisionEsperada: o.version, datos: { campos: { localidad: "Otra" } } }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Conflictos, archivadas y decisiones definitivas", () => {
  it("SO21. una versión de partida desactualizada se detecta al aprobar y no se aplica nada", () => {
    const { c, agenda, ejecutar } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    // La organización cambia después de crear la solicitud.
    directo(agenda, { id: "cmd_so21_edit", tipo: "editar-organizacion", entidad: { tipo: "organizacion", id: org(6) }, actor: "act_operacion", instante: AHORA, revisionEsperada: 1, datos: { campos: { localidad: "Paysandú" } } });
    const orgAntes = orgDe(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    clic(boton(tarjetaSol(c, s.id), "Revisar solicitud"));
    expect(texto(c.querySelector("[data-aviso-desactualizada]"))).toContain("versión de partida 1; ahora 2");
    clic(c.querySelector(`#decidir-${s.id}-aprobada`));
    clic(boton(c, "Continuar"));
    ejecutar.mockClear();
    clic(boton(c, "Confirmar decisión"));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ revisionEsperada: 1 });
    expect(alerta(seccion(c))).toContain("La organización cambió desde la versión de partida (1; ahora 2). No se aplicó nada.");
    expect(texto(c.querySelector('[aria-label="Qué cambió"]'))).toBe("Localidad: antes «Salto», ahora «Paysandú».");
    expect(orgDe(agenda, org(6))).toEqual(orgAntes);
    expect(solDe(agenda, s.id).decision.estado).toBe("pendiente");
    expect(datoDe(c.querySelector('[aria-label="Datos de la decisión"]'), "Decisión")).toBe("Aprobada"); // borrador
    clic(boton(c, "Revisá el estado actualizado"));
    expect(c.querySelector("[data-aviso-desactualizada]")).not.toBeNull();
    // Pendiente de la Fase 4: un conflicto deja un antecedente técnico (no se declara «cero escrituras»).

    // Al CREAR: la partida es la versión visible al abrir el formulario; si cambió, conflicto y borrador intacto.
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(2));
    clic(boton(seccion(c), "Solicitar corrección"));
    completarCorreccion(c, { localidad: "Fray Bentos" }, "Se mudó la sede");
    const v = orgDe(agenda, org(2)).version;
    directo(agenda, { id: "cmd_so21_otra", tipo: "editar-organizacion", entidad: { tipo: "organizacion", id: org(2) }, actor: "act_operacion", instante: AHORA, revisionEsperada: v, datos: { campos: { contactoRol: "Mesa Directiva" } } });
    ejecutar.mockClear();
    clic(boton(c, "Enviá la solicitud"));
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ datos: { partida: { versionPartida: v } } });
    expect(alerta(seccion(c))).toBe(`La organización cambió desde que abriste el formulario (versión ${v}; ahora ${v + 1}). No enviamos la solicitud; tus datos siguen acá.`);
    expect(solicitudesDeOrg(agenda, org(2))).toHaveLength(0);
    clic(boton(c, "Revisá el estado actualizado"));
    expect(c.querySelector<HTMLInputElement>("#corr-localidad")!.value).toBe("Fray Bentos"); // borrador conservado
    clic(boton(c, "Continuar"));
    clic(boton(c, "Enviá la solicitud"));
    expect(ultimaSolicitud(agenda, org(2)).partida.versionPartida).toBe(v + 1); // nueva partida, operación nueva
  });

  it("SO22. con la organización archivada no se puede aprobar", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    cambiarPerfil(c, "revisor");
    const t = tarjetaSol(porRevisar(c)!, s.id);
    expect(datoDe(t, "Organización")).toBe("Sindicato de la Salud Privada (ejemplo) (archivada)");
    // Fase 3.7 (R-19 resuelto): «Ver ficha» abre también la ficha archivada, de solo consulta (antes no existía).
    expect(boton(t, "Ver ficha")).toBeDefined();
    clic(boton(t, "Revisar solicitud"));
    expect(c.querySelector<HTMLInputElement>(`#decidir-${s.id}-aprobada`)!.disabled).toBe(true);
    expect(texto(c.querySelector("[data-aviso-archivada]"))).toBe("La organización está archivada: esta solicitud solo se puede rechazar.");
    expect(
      directo(agenda, { id: "cmd_so22", tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: s.id }, actor: "act_revisor", instante: AHORA, revisionEsperada: 1, datos: { decision: "aprobada", motivo: null } }),
    ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(orgDe(agenda, org(6)).contactoRol).not.toBe("Tesorería");
  });

  it("SO23. con la organización archivada sí se puede rechazar", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    const archivada = orgDe(agenda, org(6));
    cambiarPerfil(c, "revisor");
    decidirUI(c, s.id, "rechazada", "La organización ya no está activa");
    expect(solDe(agenda, s.id).decision).toMatchObject({ estado: "rechazada", motivo: "La organización ya no está activa" });
    expect(orgDe(agenda, org(6))).toEqual(archivada);
    expect(texto(c.querySelector("[data-aviso-por-revisar]"))).toBe("Solicitud rechazada: la organización no cambió.");
  });

  it("SO24. una decisión definitiva no se puede cambiar", () => {
    const { c, agenda } = abrirApp("revisor");
    abrirFicha(c, org(4));
    expect(boton(tarjetaSol(c, "sol_semilla_correccion_04"), "Revisar solicitud")).toBeUndefined();
    volver(c);
    abrirFicha(c, org(7));
    expect(boton(tarjetaSol(c, "sol_semilla_cierre_07"), "Revisar solicitud")).toBeUndefined();
    decidirUI(c, "sol_semilla_ajuste_07", "rechazada", "Ya no aplica");
    expect(boton(tarjetaSol(c, "sol_semilla_ajuste_07"), "Revisar solicitud")).toBeUndefined();
    for (const [id, version] of [["sol_semilla_correccion_04", 2], ["sol_semilla_ajuste_07", 2]] as const) {
      expect(
        directo(agenda, { id: `cmd_so24_${id}`, tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id }, actor: "act_revisor", instante: AHORA, revisionEsperada: version, datos: { decision: "aprobada", motivo: null } }),
      ).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    }
    expect(solDe(agenda, "sol_semilla_correccion_04").decision.estado).toBe("rechazada");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Permisos", () => {
  it("SO25. Operación consulta y crea, pero no decide", () => {
    const { c } = abrirApp("operacion");
    expect(porRevisar(c)!.querySelector("button[data-ver-ficha]")).not.toBeNull();
    expect(boton(porRevisar(c)!, "Revisar solicitud")).toBeUndefined();
    abrirFicha(c, org(6));
    expect(boton(seccion(c), "Solicitar corrección")).toBeDefined();
    expect(boton(seccion(c), "Solicitar cierre")).toBeDefined();
    volver(c);
    abrirFicha(c, org(7));
    expect(boton(seccion(c), "Solicitar ajuste")).toBeDefined();
    expect(boton(tarjetaSol(c, "sol_semilla_ajuste_07"), "Revisar solicitud")).toBeUndefined();
  });

  it("SO26. Revisor consulta y decide, pero no crea solicitudes", () => {
    const { c } = abrirApp("revisor");
    expect(boton(porRevisar(c)!, "Revisar solicitud")).toBeDefined();
    for (const o of [org(6), org(7)]) {
      abrirFicha(c, o);
      for (const t of ["Solicitar corrección", "Solicitar ajuste", "Solicitar cierre"]) expect(boton(c, t)).toBeUndefined();
      volver(c);
    }
    abrirFicha(c, org(7));
    expect(boton(tarjetaSol(c, "sol_semilla_ajuste_07"), "Revisar solicitud")).toBeDefined();
  });

  it("SO27. Auditor consulta solicitudes, decisiones y antecedentes sin acciones de escritura", () => {
    const { c } = abrirApp("auditor");
    expect(porRevisar(c)!.querySelectorAll("button:not([data-ver-ficha])")).toHaveLength(0);
    for (const o of [org(4), org(6), org(7)]) {
      abrirFicha(c, o);
      expect(seccion(c).querySelectorAll("button, input, select, textarea")).toHaveLength(0);
      volver(c);
    }
    abrirFicha(c, org(4));
    expect(datoDe(tarjetaSol(c, "sol_semilla_correccion_04"), "Motivo de la decisión")).toBe("La coordinación general sigue siendo el contacto vigente");
  });

  it("SO28. el motor mantiene las restricciones por invocación directa", () => {
    const { agenda } = abrirApp("auditor");
    const crear = (actor: string, n: number) =>
      directo(agenda, {
        id: `cmd_so28_c${n}`,
        tipo: "crear-solicitud",
        entidad: { tipo: "solicitud", id: `sol_so28_${n}` },
        actor,
        instante: AHORA,
        revisionEsperada: 0,
        datos: { partida: { entidad: { tipo: "organizacion", id: org(6) }, versionPartida: 1 }, cambios: { tipo: "paso-a-finalizado" }, motivo: "Prueba" },
      });
    const decidir = (actor: string, n: number) =>
      directo(agenda, { id: `cmd_so28_d${n}`, tipo: "decidir-solicitud", entidad: { tipo: "solicitud", id: "sol_semilla_ajuste_07" }, actor, instante: AHORA, revisionEsperada: 1, datos: { decision: "aprobada", motivo: null } });
    expect(crear("act_revisor", 1)).toMatchObject({ codigo: "sin-permiso" });
    expect(crear("act_auditor", 2)).toMatchObject({ codigo: "sin-permiso" });
    expect(decidir("act_operacion", 1)).toMatchObject({ codigo: "sin-permiso" });
    expect(decidir("act_auditor", 2)).toMatchObject({ codigo: "sin-permiso" });
    // Un cambio directo a Finalizado sigue prohibido: solo por cierre aprobado.
    expect(
      directo(agenda, { id: "cmd_so28_etapa", tipo: "cambiar-etapa", entidad: { tipo: "organizacion", id: org(6) }, actor: "act_operacion", instante: AHORA, revisionEsperada: 1, datos: { etapa: "finalizado" } }),
    ).toMatchObject({ estado: "rechazado", codigo: "datos-invalidos" });
    expect(solDe(agenda, "sol_semilla_ajuste_07").decision.estado).toBe("pendiente");
    expect(orgDe(agenda, org(6)).etapa).toBe("consulta");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Errores, reintentos y persistencia", () => {
  it("SO29. un fallo de persistencia no muestra éxito ni cambia nada", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar corrección"));
    completarCorreccion(c, { contactoRol: "Tesorería" }, "El rol cambió");
    const fase = agenda.instantanea();
    fallaUnaEscritura();
    clic(boton(c, "Enviá la solicitud"));
    expect(alerta(seccion(c))).toBe("No pudimos guardar la solicitud. Probá de nuevo.");
    expect(statusSol(c)).toBe("");
    expect(agenda.instantanea()).toBe(fase);
    expect(seccion(c).querySelector("[data-solicitud]")).toBeNull();
  });

  it("SO30. ante el fallo se conservan el resumen, los datos y el identificador", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar cierre"));
    escribirTextarea(c.querySelector("#cierre-motivo")!, "Trabajo entregado");
    clic(boton(c, "Continuar"));
    fallaUnaEscritura();
    clic(boton(c, "Enviá la solicitud"));
    expect(datoDe(c.querySelector('[aria-label="Datos de la solicitud"]'), "Motivo")).toBe("Trabajo entregado");
    fallaUnaEscritura();
    clic(boton(c, "Probá de nuevo"));
    const [a, b] = ejecutar.mock.calls.map(([x]) => x as { id: string; entidad: { id: string }; instante: string; datos: object });
    expect(b).toEqual(a);
    expect(b.id).toMatch(/^cmd_/);
  });

  it("SO31. «Probá de nuevo» reenvía exactamente el mismo comando", () => {
    const { c, agenda, ejecutar } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    ejecutar.mockClear();
    fallaUnaEscritura();
    decidirUI(c, s.id, "aprobada");
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]);
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado", repetido: false });
    expect(orgDe(agenda, org(6)).contactoRol).toBe("Tesorería");
  });

  it("SO32. una doble confirmación no duplica efectos", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(6));
    clic(boton(seccion(c), "Solicitar corrección"));
    completarCorreccion(c, { contactoRol: "Tesorería" }, "El rol cambió");
    const enviar = boton(c, "Enviá la solicitud")!;
    const n0 = estadoDe(agenda).eventos.length;
    act(() => {
      enviar.click();
      enviar.click();
    });
    expect(solicitudesDeOrg(agenda, org(6))).toHaveLength(1);
    expect(estadoDe(agenda).eventos.length).toBe(n0 + 1);
    const s = ultimaSolicitud(agenda, org(6));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(6));
    decidirUI(c, s.id, "aprobada", "", { confirmar: false });
    const confirmar = boton(c, "Confirmar decisión")!;
    act(() => {
      confirmar.click();
      confirmar.click();
    });
    expect(estadoDe(agenda).eventos.length).toBe(n0 + 3); // decisión + aplicación, una sola vez
    expect(orgDe(agenda, org(6)).version).toBe(2);
    expect(estadoDe(agenda).antecedentesRechazados).toHaveLength(1); // solo el de la semilla
  });

  it("SO33. los resultados se conservan al recargar", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(6), { contactoRol: "Tesorería" }, "El rol cambió");
    volver(c);
    solicitarCierreUI(c, org(2), "Propuesta aceptada y trabajo entregado");
    const cierre = ultimaSolicitud(agenda, org(2));
    cambiarPerfil(c, "revisor");
    decidirUI(c, cierre.id, "aprobada");
    const estado = estadoDe(agenda);
    desmontar();
    setItem.mockClear();
    const otra = abrirApp("auditor", crearAgenda({ reloj: RELOJ }));
    expect(setItem).not.toHaveBeenCalled();
    expect(estadoDe(otra.agenda).solicitudes).toEqual(estado.solicitudes);
    expect(orgDe(otra.agenda, org(2)).etapa).toBe("finalizado");
    abrirFicha(otra.c, org(2));
    expect(texto(tarjetaSol(otra.c, cierre.id).querySelector("[data-estado-solicitud]"))).toBe("✓Aprobada");
  });

  it("SO34. los antecedentes se conservan íntegros y son de solo lectura", () => {
    const { c, agenda } = abrirApp();
    const semilla = estadoDe(agenda).solicitudes.filter((s) => s.id.startsWith("sol_semilla_"));
    const eventos = estadoDe(agenda).eventos;
    solicitarCorreccionUI(c, org(4), { contactoRol: "Comisión Directiva" }, "Nuevo intento");
    const s = ultimaSolicitud(agenda, org(4));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(4));
    decidirUI(c, s.id, "aprobada");
    const despues = estadoDe(agenda);
    expect(despues.solicitudes.filter((x) => x.id.startsWith("sol_semilla_"))).toEqual(semilla);
    expect(despues.eventos.slice(0, eventos.length)).toEqual(eventos); // solo se agregan eventos
    for (const id of ["sol_semilla_correccion_04", s.id]) {
      expect(tarjetaSol(seccion(c), id).querySelectorAll("button, input, select, textarea")).toHaveLength(0);
    }
    expect(datoDe(tarjetaSol(seccion(c), "sol_semilla_correccion_04"), "Motivo original")).toBe("Actualizar el rol de contacto de la red");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Fase 3.6 · Casos de aceptación", () => {
  it("SO35A. corrección aprobada: intacta hasta la aprobación, luego aplicada con antecedentes", () => {
    const { c, agenda } = abrirApp();
    const antes = orgDe(agenda, org(10));
    solicitarCorreccionUI(c, org(10), { contactoRol: "Secretaría de Finanzas" }, "Cambio de autoridades");
    const s = ultimaSolicitud(agenda, org(10));
    expect(orgDe(agenda, org(10))).toEqual(antes);
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    decidirUI(c, s.id, "aprobada");
    expect(orgDe(agenda, org(10))).toEqual({ ...antes, contactoRol: "Secretaría de Finanzas", version: antes.version + 1 });
    const t = tarjetaSol(seccion(c), s.id);
    expect(texto(t.querySelector("[data-estado-solicitud]"))).toBe("✓Aprobada");
    expect(cambiosDe(t)).toEqual([`Contacto (rol): «${antes.contactoRol}» → «Secretaría de Finanzas»`]);
    expect(datoDe(t, "Motivo original")).toBe("Cambio de autoridades");
    expect(estadoDe(agenda).eventos.filter((e) => e.solicitudId === s.id || e.entidad.id === s.id).map((e) => e.efecto)).toEqual([
      "Solicitud de corrección: contactoRol pendiente",
      "Corrección aprobada",
      "Corrección aplicada: contactoRol",
    ]);
  });

  it("SO35B. corrección rechazada: datos intactos y decisión histórica", () => {
    const { c, agenda } = abrirApp();
    const antes = orgDe(agenda, org(10));
    solicitarCorreccionUI(c, org(10), { nombre: "Otro nombre de prueba" }, "Pedido de la organización");
    const s = ultimaSolicitud(agenda, org(10));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    decidirUI(c, s.id, "rechazada", "Falta el acta");
    expect(orgDe(agenda, org(10))).toEqual(antes);
    const t = tarjetaSol(seccion(c), s.id);
    expect(texto(t.querySelector("[data-estado-solicitud]"))).toBe("✕Rechazada");
    expect(datoDe(t, "Motivo de la decisión")).toBe("Falta el acta");
    expect(boton(t, "Revisar solicitud")).toBeUndefined();
  });

  it("SO35C. cierre aprobado y ajuste posterior: solo cambia el dato pedido, Finalizado y el historial del cierre se conservan", () => {
    const { c, agenda } = abrirApp();
    solicitarCierreUI(c, org(3), "Acompañamiento completado");
    const cierre = ultimaSolicitud(agenda, org(3));
    expect(orgDe(agenda, org(3)).etapa).toBe("trabajo-en-curso");
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(3));
    decidirUI(c, cierre.id, "aprobada");
    expect(orgDe(agenda, org(3)).etapa).toBe("finalizado");
    const trasCierre = orgDe(agenda, org(3));
    const historialCierre = estadoDe(agenda).eventos.filter((e) => e.solicitudId === cierre.id || e.entidad.id === cierre.id);
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(3));
    expect(boton(c, "Editar datos")).toBeUndefined();
    solicitarCorreccionUI(c, org(3), { contactoRol: "Consejo de Administración" }, "Rol actualizado tras el cierre", { abrir: false });
    const ajuste = ultimaSolicitud(agenda, org(3));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(3));
    expect(texto(tarjetaSol(c, ajuste.id).querySelector("[data-tipo-solicitud]"))).toBe("Ajuste");
    decidirUI(c, ajuste.id, "aprobada");
    expect(orgDe(agenda, org(3))).toEqual({ ...trasCierre, contactoRol: "Consejo de Administración", version: trasCierre.version + 1 });
    expect(solDe(agenda, cierre.id).decision.estado).toBe("aprobada");
    expect(estadoDe(agenda).eventos.filter((e) => e.solicitudId === cierre.id || e.entidad.id === cierre.id)).toEqual(historialCierre);
  });

  it("SO35D. solicitud desactualizada: conflicto al aprobar, rechazo y nueva solicitud con nueva partida (R-11)", () => {
    const { c, agenda } = abrirApp();
    solicitarCorreccionUI(c, org(10), { contactoRol: "Tesorería" }, "Primer pedido");
    const vieja = ultimaSolicitud(agenda, org(10));
    // La organización cambia después (otra persona registra un contacto).
    clic(boton(c, "Registrar contacto"));
    const version = orgDe(agenda, org(10)).version;
    expect(version).toBe(vieja.partida.versionPartida + 1);
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    decidirUI(c, vieja.id, "aprobada");
    expect(alerta(seccion(c))).toContain("No se aplicó nada");
    expect(orgDe(agenda, org(10)).contactoRol).not.toBe("Tesorería");
    clic(boton(c, "Revisá el estado actualizado"));
    clic(c.querySelector(`#decidir-${vieja.id}-rechazada`));
    escribirTextarea(c.querySelector(`#decidir-${vieja.id}-motivo`)!, "Desactualizada: pedir otra");
    clic(boton(c, "Continuar"));
    clic(boton(c, "Confirmar decisión"));
    expect(solDe(agenda, vieja.id).decision).toMatchObject({ estado: "rechazada", motivo: "Desactualizada: pedir otra" });
    cambiarPerfil(c, "operacion");
    abrirFicha(c, org(10));
    solicitarCorreccionUI(c, org(10), { contactoRol: "Tesorería" }, "Segundo pedido", { abrir: false });
    const nueva = ultimaSolicitud(agenda, org(10));
    expect(nueva.id).not.toBe(vieja.id);
    expect(nueva.partida.versionPartida).toBe(version);
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    decidirUI(c, nueva.id, "aprobada");
    expect(orgDe(agenda, org(10)).contactoRol).toBe("Tesorería");
  });

  it("SO35E. fallo de persistencia al aprobar: nada cambia, se reintenta el mismo comando y hay un único efecto", () => {
    const { c, agenda, ejecutar } = abrirApp();
    solicitarCierreUI(c, org(10), "Trabajo entregado");
    const s = ultimaSolicitud(agenda, org(10));
    cambiarPerfil(c, "revisor");
    abrirFicha(c, org(10));
    const confirmado = agenda.instantanea();
    ejecutar.mockClear();
    fallaUnaEscritura();
    decidirUI(c, s.id, "aprobada", "Visto");
    expect(alerta(seccion(c))).toBe("No pudimos guardar la decisión. Probá de nuevo.");
    expect(agenda.instantanea()).toBe(confirmado);
    expect(orgDe(agenda, org(10)).etapa).toBe("propuesta-enviada");
    expect(statusSol(c)).toBe("");
    expect(datoDe(c.querySelector('[aria-label="Datos de la decisión"]'), "Motivo de la decisión")).toBe("Visto");
    const primero = ejecutar.mock.calls[0][0] as { id: string };
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[1][0]).toEqual(primero);
    expect(orgDe(agenda, org(10)).etapa).toBe("finalizado");
    expect(estadoDe(agenda).eventos.filter((e) => e.solicitudId === s.id && e.entidad.tipo === "organizacion")).toHaveLength(1);
    expect(statusSol(c)).toBe("Cierre aprobado: la organización pasó a Finalizado.");
  });
});
