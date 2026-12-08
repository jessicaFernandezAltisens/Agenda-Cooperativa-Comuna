// @vitest-environment jsdom
/**
 * Fase 4.4 · O-1: operaciones de la interfaz cuyo guardado FALLÓ y que todavía se pueden reintentar.
 *
 * Cinco escenarios (alta, edición, cambio de etapa, creación de propuesta y decisión sobre una solicitud en el pizarrón
 * del Revisor), cada uno con: fallo controlado, borrador e id conservados, pendiente contabilizado, restauración directa
 * bloqueada (OS·a); confirmación antes de abandonar y «Seguir editando» sin pérdida, con reintento de un único efecto
 * (OS·b); descarte confirmado sin escrituras y liberación del registro (OS·c). Después, OS1…OS10: cerrar sesión, Copias
 * desde el pizarrón del Revisor, Historial y Archivadas, otras salidas, secciones independientes, doble contabilización,
 * R-8/R-16/R-23, registros huérfanos (sin bloqueos permanentes) y permisos. Datos sintéticos de la semilla.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { generarCopia } from "@/lib/copias";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const DIA4 = "2026-12-04T15:00:00.000Z";
const DIA5 = "2026-12-05T15:00:00.000Z";
const RELOJ = relojFijo(DIA4);
const O = (n: number) => idOrganizacionSemilla(n);
const SOL = "sol_semilla_ajuste_07";

let setItem: ReturnType<typeof vi.spyOn>;
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = () => JSON.parse(crudo()!) as PersistenciaV2;
const fallar = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });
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

function montar(perfil: "operacion" | "revisor" | "auditor" = "operacion", reloj: Reloj = RELOJ) {
  const agenda = crearAgenda({ reloj });
  const ejecutar = vi.spyOn(agenda, "ejecutar");
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  act(() => root.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => root.unmount());
  entrar(c, { perfil });
  return { c, agenda, ejecutar };
}
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("Falta el control");
  act(() => (el as HTMLElement).click());
};
const boton = (c: ParentNode, t: string) => [...c.querySelectorAll("button")].find((b) => b.textContent?.replace("+", "").trim() === t);
const campo = (c: ParentNode, id: string) => c.querySelector<HTMLInputElement>(`#${id}`)!;
const abrirFicha = (c: HTMLElement, id: string) => pulsar(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`));
const dialogo = () => document.querySelector("[data-dialogo-salida]");
const seguirEditando = () => pulsar(document.querySelector("[data-seguir-editando]"));
const salirSinGuardar = () => pulsar(document.querySelector("[data-salir-sin-guardar]"));
const ultimoId = (e: ReturnType<typeof montar>["ejecutar"]) => (e.mock.calls.at(-1)![0] as { id: string }).id;
function elegir(s: HTMLSelectElement, v: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, v);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function escribirTextarea(t: HTMLTextAreaElement, v: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, v);
    t.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** Restauración directa en la agenda (sin pasar por la interfaz). */
function restaurarDirecto(a: Agenda) {
  const p = a.prepararRestauracion(generarCopia(generarSemilla(RELOJ)), "act_operacion");
  if (p.estado !== "preparada") throw new Error(p.estado);
  let r: ReturnType<Agenda["restaurar"]> | undefined;
  act(() => {
    r = a.restaurar(p.preparada, "act_operacion", { confirmada: true });
  });
  return r!;
}

interface Escenario {
  readonly nombre: string;
  readonly perfil: "operacion" | "revisor";
  readonly ambito: string | null;
  abrir(c: HTMLElement): void;
  completar(c: HTMLElement): void;
  enviar(c: HTMLElement): void;
  /** Valor visible del borrador (o `null` si el formulario no está). */
  borrador(c: HTMLElement): string | null;
  readonly valorBorrador: string;
  /** «Cancelar» del formulario. */
  salir(c: HTMLElement): void;
  /** Efecto confirmado de la operación (cuántas veces se aplicó). */
  efecto(e: PersistenciaV2): number;
}
const ESCENARIOS: Escenario[] = [
  {
    nombre: "Alta de organización",
    perfil: "operacion",
    ambito: null,
    abrir: (c) => pulsar(c.querySelector("[data-nueva-organizacion]")),
    completar: (c) => {
      escribir(campo(c, "nueva-nombre"), "Cooperativa Pendiente (ejemplo)");
      elegir(c.querySelector("#nueva-tipo")!, "cooperativa-primer-grado");
      escribir(campo(c, "nueva-localidad"), "Rivera");
      elegir(c.querySelector("#nueva-areaTrabajo")!, "formacion");
      escribir(campo(c, "nueva-contactoRol"), "Secretaría");
      escribir(campo(c, "nueva-fechaUltimoContacto"), "2026-12-01");
    },
    enviar: (c) => act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit()),
    borrador: (c) => c.querySelector<HTMLInputElement>("#nueva-nombre")?.value ?? null,
    valorBorrador: "Cooperativa Pendiente (ejemplo)",
    salir: (c) => pulsar(boton(c, "Cancelar")),
    efecto: (e) => e.organizaciones.filter((o) => o.nombre === "Cooperativa Pendiente (ejemplo)").length,
  },
  {
    nombre: "Edición de organización",
    perfil: "operacion",
    ambito: null,
    abrir: (c) => {
      abrirFicha(c, O(6));
      pulsar(boton(c, "Editar datos"));
    },
    completar: (c) => escribir(campo(c, "editar-contactoRol"), "Consejo Directivo"),
    enviar: (c) => act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit()),
    borrador: (c) => c.querySelector<HTMLInputElement>("#editar-contactoRol")?.value ?? null,
    valorBorrador: "Consejo Directivo",
    salir: (c) => pulsar(boton(c, "Cancelar")),
    efecto: (e) => e.comandosAplicados.filter((x) => x.comando.tipo === "editar-organizacion" && x.comando.entidad.id === O(6)).length,
  },
  {
    nombre: "Cambio de etapa",
    perfil: "operacion",
    ambito: "etapa",
    abrir: (c) => {
      abrirFicha(c, O(6));
      pulsar(boton(c, "Cambiar etapa"));
    },
    completar: (c) => pulsar(c.querySelector("#destino-en-pausa")),
    enviar: (c) => pulsar(boton(c, "Guardá la etapa")),
    borrador: (c) => (c.querySelector<HTMLInputElement>("#destino-en-pausa")?.checked ? "en-pausa" : null),
    valorBorrador: "en-pausa",
    salir: (c) => pulsar(boton(c, "Cancelar")),
    efecto: (e) => e.comandosAplicados.filter((x) => x.comando.tipo === "cambiar-etapa" && x.comando.entidad.id === O(6)).length,
  },
  {
    nombre: "Creación de propuesta",
    perfil: "operacion",
    ambito: "propuestas",
    abrir: (c) => {
      abrirFicha(c, O(6));
      pulsar(boton(c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
    },
    completar: (c) => escribir(c.querySelector<HTMLInputElement>('[data-panel] input[inputmode="decimal"]')!, "98.000,50"),
    enviar: (c) => act(() => c.querySelector<HTMLFormElement>("form[data-panel]")!.requestSubmit()),
    borrador: (c) => c.querySelector<HTMLInputElement>('[data-panel] input[inputmode="decimal"]')?.value ?? null,
    valorBorrador: "98.000,50",
    salir: (c) => pulsar(boton(c.querySelector("[data-propuestas]")!, "Cancelar")),
    efecto: (e) => e.propuestas.filter((p) => p.organizacionId === O(6)).length,
  },
  {
    nombre: "Decisión sobre una solicitud (pizarrón del Revisor)",
    perfil: "revisor",
    ambito: "por-revisar",
    abrir: (c) => pulsar(boton(c.querySelector(`[data-solicitud="${SOL}"]`)!, "Revisar solicitud")),
    completar: (c) => {
      pulsar(c.querySelector(`#decidir-${SOL}-rechazada`));
      escribirTextarea(c.querySelector(`#decidir-${SOL}-motivo`)!, "Falta documentación");
      pulsar(boton(c, "Continuar"));
    },
    enviar: (c) => pulsar(boton(c, "Confirmar decisión")),
    borrador: (c) => (c.querySelector(`[data-solicitud="${SOL}"]`)?.textContent?.includes("Falta documentación") ? "Falta documentación" : null),
    valorBorrador: "Falta documentación",
    salir: (c) => pulsar(boton(c.querySelector(`[data-solicitud="${SOL}"]`)!, "Cancelar")),
    efecto: (e) => e.solicitudes.filter((s) => s.id === SOL && s.decision.estado === "rechazada").length,
  },
];

/** Monta, abre el formulario, lo completa y provoca UN fallo de guardado. */
function conFallo(e: Escenario) {
  const m = montar(e.perfil);
  e.abrir(m.c);
  e.completar(m.c);
  fallar();
  e.enviar(m.c);
  const id = ultimoId(m.ejecutar);
  setItem.mockClear();
  return { ...m, id };
}

for (const e of ESCENARIOS) {
  describe(`Fase 4.4 · O-1 · ${e.nombre}`, () => {
    it("OS·a. fallo controlado: borrador e id conservados, pendiente contabilizado y restauración directa bloqueada", () => {
      const { c, agenda, ejecutar, id } = conFallo(e);
      expect(ejecutar.mock.results.at(-1)!.value).toMatchObject({ estado: "fallo-persistencia", comandoId: id });
      expect(id).toMatch(/^cmd_/);
      expect(c.textContent).toContain("Probá de nuevo");
      expect(e.borrador(c)).toBe(e.valorBorrador);
      expect(agenda.operacionesSinGuardar()).toEqual([{ id, ambito: e.ambito, enPantalla: true }]);
      expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
      expect(restaurarDirecto(agenda)).toEqual({ estado: "bloqueada", rechazos: 0, operaciones: 1 });
      expect(escrituras()).toBe(0);
      expect(e.borrador(c)).toBe(e.valorBorrador);
    });

    it("OS·b. salir pide confirmación; «Seguir editando» no pierde nada y el reintento tiene un único efecto", () => {
      const { c, agenda, ejecutar, id } = conFallo(e);
      const antes = crudo();
      e.salir(c);
      const d = dialogo();
      expect(d?.querySelector('[role="alertdialog"]')?.getAttribute("aria-modal")).toBe("true");
      expect(d?.textContent).toContain("Hay cambios que no pudimos guardar");
      expect(d?.textContent).toContain("Si salís ahora, vas a perderlos. ¿Querés salir sin guardar?");
      expect(document.activeElement?.hasAttribute("data-seguir-editando")).toBe(true);
      seguirEditando();
      expect(dialogo()).toBeNull();
      expect(e.borrador(c)).toBe(e.valorBorrador);
      expect(agenda.operacionesSinGuardar()).toEqual([{ id, ambito: e.ambito, enPantalla: true }]);
      expect(escrituras()).toBe(0);
      expect(crudo()).toBe(antes);
      // Reintento: el MISMO comando (mismo id) y un solo efecto.
      const efectoAntes = e.efecto(guardado());
      pulsar(boton(c, "Probá de nuevo"));
      expect(ultimoId(ejecutar)).toBe(id);
      expect(ejecutar.mock.results.at(-1)!.value).toMatchObject({ estado: "aplicado" });
      expect(escrituras()).toBe(1);
      expect(e.efecto(guardado())).toBe(efectoAntes + 1);
      expect(guardado().comandosAplicados.filter((x) => x.comando.id === id)).toHaveLength(1);
      expect(agenda.operacionesSinGuardar()).toEqual([]);
      expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
    });

    it("OS·c. «Salir sin guardar» descarta solo esa operación, sin escrituras, y libera el registro", () => {
      const { c, agenda } = conFallo(e);
      const antes = crudo();
      e.salir(c);
      salirSinGuardar();
      expect(dialogo()).toBeNull();
      expect(e.borrador(c)).toBeNull(); // la salida continuó
      expect(escrituras()).toBe(0);
      expect(crudo()).toBe(antes); // sin eventos ni antecedentes ficticios
      expect(agenda.operacionesSinGuardar()).toEqual([]);
      expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
      // Sin bloqueo permanente: ya se puede restaurar.
      expect(restaurarDirecto(agenda).estado).toBe("restaurada");
    });
  });
}

describe("Fase 4.4 · O-1 · otras salidas, compatibilidad y permisos", () => {
  it("OS1. cerrar sesión (o cambiar de perfil) pide confirmación y respeta la respuesta", () => {
    const { c, agenda, id } = conFallo(ESCENARIOS[1]);
    pulsar(c.querySelector("[data-cerrar-sesion]"));
    expect(dialogo()).not.toBeNull();
    seguirEditando();
    expect(c.querySelector("#clave-acceso")).toBeNull();
    expect(ESCENARIOS[1].borrador(c)).toBe("Consejo Directivo");
    expect(agenda.operacionesSinGuardar().map((o) => o.id)).toEqual([id]);
    pulsar(c.querySelector("[data-cerrar-sesion]"));
    salirSinGuardar();
    expect(c.querySelector("#clave-acceso")).not.toBeNull();
    expect(agenda.operacionesSinGuardar()).toEqual([]);
    expect(escrituras()).toBe(0);
    entrar(c, { perfil: "revisor" }); // cambiar de perfil: no queda nada pendiente de la sesión anterior
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
  });

  it("OS2. Copias de seguridad desde el pizarrón del Revisor protege su decisión sin guardar", () => {
    const { c, agenda } = conFallo(ESCENARIOS[4]);
    pulsar(c.querySelector("[data-ir-copias]"));
    expect(dialogo()).not.toBeNull();
    seguirEditando();
    expect(c.querySelector('[data-vista="copias"]')).toBeNull();
    expect(ESCENARIOS[4].borrador(c)).toBe("Falta documentación");
    pulsar(c.querySelector("[data-ir-copias]"));
    salirSinGuardar();
    expect(c.querySelector('[data-vista="copias"]')).not.toBeNull();
    expect(c.querySelector("#archivo-copia")).toBeNull(); // el Revisor sigue sin poder restaurar
    expect(agenda.prepararRestauracion(generarCopia(generarSemilla(RELOJ)), "act_revisor")).toEqual({ estado: "sin-permiso" });
    expect(agenda.operacionesSinGuardar()).toEqual([]);
    expect(escrituras()).toBe(0);
  });

  it("OS3. Historial y Archivadas protegen un contacto sin guardar (R-8) y descartarlo olvida su reintento", () => {
    const { c, agenda } = montar();
    fallar();
    pulsar(c.querySelector('[aria-label="Organizaciones sin contacto"] [data-accion="registrar-contacto"]'));
    setItem.mockClear();
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
    pulsar(c.querySelector("[data-ir-historial]"));
    expect(dialogo()).not.toBeNull();
    seguirEditando();
    expect(c.querySelector("[data-ir-historial]")).not.toBeNull();
    pulsar(c.querySelector("[data-ir-archivadas]"));
    expect(dialogo()).not.toBeNull();
    salirSinGuardar();
    expect(c.querySelector("[data-ir-archivadas]")).toBeNull(); // se abrió Archivadas
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 }); // también sin la memoria R-8
    expect(escrituras()).toBe(0);
  });

  it("OS4. también protegen «Volver al pizarrón», «Editar datos», el historial de la ficha y Escape", () => {
    const { c, agenda } = conFallo(ESCENARIOS[2]);
    for (const salir of [
      () => pulsar(boton(c, "← Volver al pizarrón")),
      () => pulsar(boton(c, "Editar datos")),
      () => pulsar(c.querySelector("[data-historial-ficha]")),
      () => act(() => c.querySelector("#destino-en-pausa")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))),
    ]) {
      salir();
      expect(dialogo()).not.toBeNull();
      seguirEditando();
      expect(ESCENARIOS[2].borrador(c)).toBe("en-pausa");
    }
    expect(agenda.operacionesSinGuardar()).toHaveLength(1);
    expect(escrituras()).toBe(0);
  });

  it("OS5. una sección no pregunta por otra; sustituir el panel de la misma sección sí pregunta", () => {
    const m = montar();
    abrirFicha(m.c, O(6));
    pulsar(boton(m.c.querySelector("[data-solicitudes]")!, "Solicitar corrección"));
    pulsar(m.c.querySelector('[data-solicitudes] input[type="checkbox"]'));
    escribir(m.c.querySelector<HTMLInputElement>('[data-solicitudes] input[type="text"]')!, "Tesorería");
    escribirTextarea(m.c.querySelector("#corr-motivo")!, "El rol cambió");
    pulsar(boton(m.c, "Continuar"));
    fallar();
    pulsar(boton(m.c, "Enviá la solicitud"));
    expect(m.agenda.operacionesSinGuardar()).toEqual([expect.objectContaining({ ambito: "solicitudes", enPantalla: true })]);
    // Otra sección (propuestas) con apertura protegida por ámbito: no pregunta por la solicitud.
    pulsar(boton(m.c.querySelector("[data-propuestas]")!, "Nueva propuesta"));
    expect(dialogo()).toBeNull();
    pulsar(boton(m.c.querySelector("[data-propuestas]")!, "Cancelar"));
    expect(dialogo()).toBeNull();
    // Otra sección (etapa): abrir y cancelar no pregunta.
    pulsar(boton(m.c, "Cambiar etapa"));
    expect(dialogo()).toBeNull();
    pulsar(boton(m.c.querySelector('[data-panel="cambiar-etapa"]')!, "Cancelar"));
    expect(dialogo()).toBeNull();
    expect(m.c.querySelector('[data-panel="cambiar-etapa"]')).toBeNull();
    // Desde «Cambiar etapa», «Solicitar cierre» sustituye el panel de solicitudes: pregunta.
    pulsar(boton(m.c, "Cambiar etapa"));
    pulsar(boton(m.c.querySelector('[data-panel="cambiar-etapa"]')!, "Solicitar cierre"));
    expect(dialogo()).not.toBeNull();
    seguirEditando();
    expect(m.agenda.operacionesSinGuardar()).toHaveLength(1);
  });

  it("OS6. una misma operación no se cuenta dos veces y cambiar los datos la sustituye", () => {
    // R-8: el contacto está en la memoria del motor Y en el registro de la interfaz.
    const a = montar();
    fallar();
    pulsar(a.c.querySelector('[aria-label="Organizaciones sin contacto"] [data-accion="registrar-contacto"]'));
    expect(a.agenda.operacionesSinGuardar()).toHaveLength(1);
    expect(a.agenda.pendientesDeRestauracion().operaciones).toBe(1);
    desmontar();
    // Datos distintos tras el fallo ⇒ operación nueva; la anterior deja de contarse.
    const { c, agenda, ejecutar, id } = conFallo(ESCENARIOS[1]);
    escribir(campo(c, "editar-contactoRol"), "Consejo Directivo Central");
    fallar();
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    const id2 = ultimoId(ejecutar);
    expect(id2).not.toBe(id);
    expect(agenda.operacionesSinGuardar().map((o) => o.id)).toEqual([id2]);
    expect(agenda.pendientesDeRestauracion().operaciones).toBe(1);
  });

  it("OS7. R-23: una operación en espera por el reloj se protege, se cuenta una vez y su descarte la olvida", () => {
    let t = new Date(DIA5);
    const reloj: Reloj = { ahora: () => new Date(t) };
    const { c, agenda } = montar("operacion", reloj);
    expect(
      agenda.ejecutar({ id: "cmd_os7_hoy", tipo: "registrar-contacto", entidad: { tipo: "organizacion", id: O(5) }, actor: "act_operacion", instante: DIA5, revisionEsperada: 1, datos: { fecha: "2026-12-05" } }).estado,
    ).toBe("aplicado");
    t = new Date(DIA4);
    ESCENARIOS[1].abrir(c);
    ESCENARIOS[1].completar(c);
    ESCENARIOS[1].enviar(c);
    expect(c.querySelector("[data-reloj-incompatible]")).not.toBeNull();
    expect(agenda.operacionesSinGuardar()).toHaveLength(1);
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 }); // motor (R-23) + interfaz = 1
    setItem.mockClear();
    pulsar(boton(c, "Cancelar"));
    salirSinGuardar();
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
    expect(escrituras()).toBe(0);
  });

  it("OS8. R-16: descartar un formulario no elimina los rechazos pendientes de registro, que siguen bloqueando", () => {
    const { c, agenda } = conFallo(ESCENARIOS[1]);
    fallar();
    const r = agenda.ejecutar({ id: "cmd_os8", tipo: "cambiar-etapa", entidad: { tipo: "organizacion", id: O(5) }, actor: "act_operacion", instante: DIA4, revisionEsperada: 1, datos: { etapa: "consulta" } });
    expect(r).toHaveProperty("registroPendiente");
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 1, operaciones: 1 });
    pulsar(boton(c, "Cancelar"));
    salirSinGuardar();
    expect(agenda.pendientesDeRestauracion()).toEqual({ rechazos: 1, operaciones: 0 });
    expect(restaurarDirecto(agenda)).toEqual({ estado: "bloqueada", rechazos: 1, operaciones: 0 });
    // Un rechazo pendiente no es una operación «sin guardar» de la interfaz: navegar no pregunta.
    pulsar(boton(c, "← Volver al pizarrón"));
    expect(dialogo()).toBeNull();
  });

  it("OS9. sin bloqueos permanentes: lo que queda fuera de pantalla se descarta expresamente desde Copias", () => {
    const { c, agenda } = conFallo(ESCENARIOS[2]);
    // Archivar la organización hace desaparecer el panel de etapa (salida que no pasa por «Cancelar»).
    pulsar(boton(c, "Archivar organización"));
    pulsar(boton(c, "Sí, archivar"));
    expect(ESCENARIOS[2].borrador(c)).toBeNull();
    expect(agenda.operacionesSinGuardar()).toEqual([expect.objectContaining({ ambito: "etapa", enPantalla: false })]);
    pulsar(boton(c, "← Volver al pizarrón"));
    expect(dialogo()).toBeNull(); // ya no hay nada en pantalla que perder
    pulsar(c.querySelector("[data-ir-copias]"));
    expect(c.querySelector("[data-restauracion-bloqueada]")).not.toBeNull();
    setItem.mockClear();
    pulsar(c.querySelector("[data-descartar-huerfanas]"));
    expect(dialogo()?.textContent).toContain("Ya no están en pantalla, así que no se pueden volver a intentar.");
    seguirEditando();
    expect(agenda.operacionesSinGuardar()).toHaveLength(1);
    pulsar(c.querySelector("[data-descartar-huerfanas]"));
    pulsar(boton(document.body, "Descartarlos"));
    expect(agenda.operacionesSinGuardar()).toEqual([]);
    expect(c.querySelector("[data-restauracion-bloqueada]")).toBeNull();
    expect(escrituras()).toBe(0);
    expect(restaurarDirecto(agenda).estado).toBe("restaurada");
  });

  it("OS10. la protección no cambia permisos: el Auditor no tiene formularios ni diálogo y nadie más gana permisos", () => {
    const { c, agenda } = montar("auditor");
    expect(c.querySelector("[data-nueva-organizacion], [data-accion='registrar-contacto']")).toBeNull();
    pulsar(c.querySelector("[data-ir-copias]"));
    expect(dialogo()).toBeNull();
    expect(c.querySelector("#archivo-copia")).toBeNull();
    expect(agenda.prepararRestauracion(generarCopia(generarSemilla(RELOJ)), "act_auditor")).toEqual({ estado: "sin-permiso" });
    expect(agenda.operacionesSinGuardar()).toEqual([]);
  });
});
