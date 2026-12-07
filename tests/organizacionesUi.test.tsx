// @vitest-environment jsdom
/**
 * Fase 3.3 · Gestión de organizaciones desde la interfaz, con el motor integrado.
 * App real en StrictMode, semilla real, reloj fijo y el localStorage de jsdom (adaptador controlado con espías).
 * OU1…OU24 corresponden, en orden, a las pruebas 1…24 pedidas en la Fase 3.3.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { historialDeRegistro, propuestasDeOrganizacion, solicitudesDeOrganizacion } from "@/lib/consultas";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { botonPorTexto, entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z"); // hoy en Montevideo: 2026-12-04
const HOY = "2026-12-04";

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

/** Monta la App en StrictMode y entra con el perfil indicado. */
function abrirApp(perfil: PerfilId = "operacion", agenda: Agenda = crearAgenda({ reloj: RELOJ })) {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const raiz = createRoot(c);
  act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => raiz.unmount());
  entrar(c, { perfil });
  const ejecutar = vi.spyOn(agenda, "ejecutar");
  return { c, agenda, ejecutar };
}

const texto = (c: Element) => c.textContent ?? "";
const guardado = (): PersistenciaV2 => JSON.parse(window.localStorage.getItem(CLAVE_PERSISTENCIA)!);
const estadoDe = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error("agenda no lista");
  return f.estado;
};
const clic = (el: Element | null | undefined) => {
  if (!el) throw new Error("elemento inexistente");
  act(() => (el as HTMLElement).click());
};
/** Texto que lee un lector de pantalla (sin lo decorativo marcado con aria-hidden). */
const nombreAccesible = (el: Element) => {
  const copia = el.cloneNode(true) as Element;
  copia.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return copia.textContent?.trim();
};
const boton = (c: HTMLElement, t: string) => botonPorTexto(c, t) ?? [...c.querySelectorAll("button")].find((b) => nombreAccesible(b) === t);
const tarjeta = (c: HTMLElement, id: string) => c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${id}"]`);
const enSinContacto = (c: HTMLElement, id: string) => c.querySelector(`[aria-label="Organizaciones sin contacto"] [data-abrir-org="${id}"]`);
const cantidadEnEtapa = (c: HTMLElement, etapa: string) => c.querySelector(`[aria-labelledby="etapa-${etapa}"] .sr-only`)?.textContent;
const alerta = (c: HTMLElement) => c.querySelector('[role="alert"]')?.textContent ?? null;
// Fase 4.2: se excluye la región permanente de rechazos pendientes (vacía si no hay), que ahora precede a las demás.
const estadoMensaje = (c: HTMLElement) => c.querySelector('[role="status"]:not([data-region-pendientes])')?.textContent ?? null;
const campo = <T extends HTMLElement = HTMLInputElement>(c: HTMLElement, id: string) => c.querySelector<T>(`#${id}`)!;

function elegir(select: HTMLSelectElement, valor: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  act(() => {
    setter.call(select, valor);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

interface Alta {
  nombre?: string;
  tipo?: string;
  localidad?: string;
  areaTrabajo?: string;
  contactoRol?: string;
  fechaUltimoContacto?: string;
}
const ALTA: Required<Alta> = {
  nombre: "Cooperativa Nueva Sintética",
  tipo: "cooperativa-primer-grado",
  localidad: "Rivera",
  areaTrabajo: "formacion",
  contactoRol: "Secretaría",
  fechaUltimoContacto: "2026-12-01",
};

function completarAlta(c: HTMLElement, datos: Alta = {}) {
  const d = { ...ALTA, ...datos };
  escribir(campo(c, "nueva-nombre"), d.nombre);
  elegir(campo<HTMLSelectElement>(c, "nueva-tipo"), d.tipo);
  escribir(campo(c, "nueva-localidad"), d.localidad);
  elegir(campo<HTMLSelectElement>(c, "nueva-areaTrabajo"), d.areaTrabajo);
  escribir(campo(c, "nueva-contactoRol"), d.contactoRol);
  escribir(campo(c, "nueva-fechaUltimoContacto"), d.fechaUltimoContacto);
}
const enviarFormulario = (c: HTMLElement) => act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
const abrirFicha = (c: HTMLElement, id: string) => clic(tarjeta(c, id));
const abrirEdicion = (c: HTMLElement, id: string) => {
  abrirFicha(c, id);
  clic(boton(c, "Editar datos"));
};
const nuevas = (a: Agenda, nombre: string) => estadoDe(a).organizaciones.filter((o) => o.nombre === nombre);
const escriturasDeNegocio = () => setItem.mock.calls.length;

describe("Fase 3.3 · Ficha de organización", () => {
  it("OU1. se abre la ficha desde una tarjeta del pizarrón, con los campos del modelo", () => {
    const { c } = abrirApp("revisor");
    abrirFicha(c, org(6));
    const ficha = c.querySelector(`[data-ficha="${org(6)}"]`)!;
    expect(ficha.querySelector("h2")?.textContent).toBe("Sindicato de la Salud Privada (ejemplo)");
    expect(document.activeElement).toBe(ficha.querySelector("h2"));
    const filas = Object.fromEntries([...ficha.querySelectorAll("dl > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]));
    expect(filas).toEqual({
      "Tipo de organización": "Sindicato",
      Localidad: "Salto",
      "Área de trabajo": "Formación",
      "Contacto (rol)": expect.any(String),
      "Último contacto": "26/11/2026",
      "Etapa actual": "Consulta",
      "Días sin contacto": "8 días (límite: 30)",
      Estado: "Activa",
    });
    // Sin datos personales ni campos inventados.
    expect(texto(ficha)).not.toMatch(/@|tel[eé]fono|correo|adjunt/i);
    // Volver devuelve el foco a la tarjeta.
    clic(boton(c, "← Volver al pizarrón"));
    expect(document.activeElement).toBe(tarjeta(c, org(6)));
  });

  it("OU2. se abre la ficha desde la lista «Sin contacto»", () => {
    const { c } = abrirApp("auditor");
    clic(enSinContacto(c, org(5)));
    const ficha = c.querySelector(`[data-ficha="${org(5)}"]`)!;
    expect(ficha.querySelector("h2")?.textContent).toBe("Gremial de Pequeños Comercios (ejemplo)");
    expect(texto(ficha)).toContain("35 días (límite: 30)");
  });
});

describe("Fase 3.3 · Crear organización", () => {
  it("OU3. creación válida: un solo comando aplicado y éxito solo tras confirmar", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    expect(document.activeElement?.textContent).toBe("Nueva organización");
    completarAlta(c);
    enviarFormulario(c);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    const comando = ejecutar.mock.calls[0][0] as { id: string; tipo: string; actor: string; entidad: { id: string }; revisionEsperada: number; datos: object };
    expect(comando).toMatchObject({ tipo: "crear-organizacion", actor: "act_operacion", revisionEsperada: 0 });
    expect(comando.id).toMatch(/^cmd_[0-9a-f-]{36}$/);
    expect(comando.entidad.id).toMatch(/^org_[0-9a-f-]{36}$/);
    expect(comando.datos).toEqual({ ...ALTA });
    const [creada] = nuevas(agenda, ALTA.nombre);
    expect(creada).toMatchObject({ id: comando.entidad.id, version: 1, archivadaEn: null });
    expect(guardado().organizaciones.some((o) => o.id === creada.id)).toBe(true);
    expect(estadoMensaje(c)).toBe(`Guardamos «${ALTA.nombre}». Empieza en Consulta.`);
    expect(document.activeElement).toBe(tarjeta(c, creada.id));
  });

  it("OU4. toda organización nueva empieza en Consulta y no se puede elegir otra etapa", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    const form = c.querySelector("form")!;
    expect(form.querySelector('[name="etapa"], [id$="-etapa"]')).toBeNull();
    expect([...form.querySelectorAll("label")].map((l) => l.textContent)).not.toContain("Etapa");
    expect(form.querySelector("[data-etapa-inicial]")?.textContent).toContain("Consulta");
    completarAlta(c);
    enviarFormulario(c);
    expect((ejecutar.mock.calls[0][0] as { datos: object }).datos).not.toHaveProperty("etapa");
    expect(nuevas(agenda, ALTA.nombre)[0].etapa).toBe("consulta");
    expect(c.querySelector(`[aria-labelledby="etapa-consulta"] [data-abrir-org="${nuevas(agenda, ALTA.nombre)[0].id}"]`)).not.toBeNull();
  });

  it("OU5. el contador de la etapa se actualiza al instante", () => {
    const { c } = abrirApp();
    expect(cantidadEnEtapa(c, "consulta")).toBe("2 organizaciones");
    clic(boton(c, "Nueva organización"));
    completarAlta(c);
    enviarFormulario(c);
    expect(cantidadEnEtapa(c, "consulta")).toBe("3 organizaciones");
  });

  it("OU6. rechaza nombres repetidos aunque cambien mayúsculas, tildes y espacios, sin enviar comandos", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    for (const nombre of ["GREMIAL DE PEQUEÑOS COMERCIOS (EJEMPLO)", "  gremial de pequenos   comercios (ejemplo) ", "Sindicato de Trabajadores Graficos (Ejemplo)"]) {
      completarAlta(c, { nombre });
      enviarFormulario(c);
      expect(campo(c, "nueva-nombre").getAttribute("aria-invalid")).toBe("true");
      expect(c.querySelector("#nueva-nombre-error")?.textContent).toMatch(/^Ya hay una organización llamada «.+\(ejemplo\)»\. Usá otro nombre\.$/);
      expect(campo(c, "nueva-nombre").getAttribute("aria-describedby")).toContain("nueva-nombre-error");
      expect(document.activeElement).toBe(campo(c, "nueva-nombre"));
    }
    expect(ejecutar).not.toHaveBeenCalled();
    // El motor sigue rechazándolo si se le envía directamente.
    let r: ReturnType<Agenda["ejecutar"]> | undefined;
    act(() => {
      r = agenda.ejecutar({
        id: "cmd_ou6_directo",
        tipo: "crear-organizacion",
        entidad: { tipo: "organizacion", id: "org_ou6" },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: 0,
        datos: { ...ALTA, nombre: "gremial de pequenos comercios (EJEMPLO)" },
      });
    });
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });

  it("OU7. rechaza una fecha de último contacto futura", () => {
    const { c, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    expect(campo(c, "nueva-fechaUltimoContacto").max).toBe(HOY);
    expect(campo(c, "nueva-fechaUltimoContacto").value).toBe(HOY);
    completarAlta(c, { fechaUltimoContacto: "2026-12-05" });
    enviarFormulario(c);
    expect(c.querySelector("#nueva-fechaUltimoContacto-error")?.textContent).toBe("La fecha no puede ser posterior a hoy.");
    completarAlta(c, { fechaUltimoContacto: "" });
    enviarFormulario(c);
    expect(c.querySelector("#nueva-fechaUltimoContacto-error")?.textContent).toBe("Escribí una fecha válida.");
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it("OU8. valida obligatorios y catálogos con las reglas del motor, señalando cada campo", () => {
    const { c, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    enviarFormulario(c); // todo vacío salvo la fecha (hoy)
    const errores = Object.fromEntries(
      ["nombre", "tipo", "localidad", "areaTrabajo", "contactoRol", "fechaUltimoContacto"].map((k) => [k, c.querySelector(`#nueva-${k}-error`)?.textContent ?? null]),
    );
    expect(errores).toEqual({
      nombre: "Escribí el nombre de la organización.",
      tipo: "Elegí un tipo de la lista.",
      localidad: null, // opcional
      areaTrabajo: "Elegí un área de la lista.",
      contactoRol: "Escribí el rol del contacto (por ejemplo, Secretaría).",
      fechaUltimoContacto: null,
    });
    expect(document.activeElement).toBe(campo(c, "nueva-nombre")); // primer campo con error
    // Solo espacios: sigue vacío.
    completarAlta(c, { nombre: "   ", contactoRol: "  " });
    enviarFormulario(c);
    expect(c.querySelector("#nueva-nombre-error")).not.toBeNull();
    expect(c.querySelector("#nueva-contactoRol-error")).not.toBeNull();
    // Valor fuera de catálogo (inyectado en el DOM): lo detecta la misma validación del motor.
    const tipo = campo<HTMLSelectElement>(c, "nueva-tipo");
    const intrusa = document.createElement("option");
    intrusa.value = "partido-politico";
    tipo.appendChild(intrusa);
    completarAlta(c, { tipo: "partido-politico" });
    enviarFormulario(c);
    expect(c.querySelector("#nueva-tipo-error")?.textContent).toBe("Elegí un tipo de la lista.");
    expect(ejecutar).not.toHaveBeenCalled();
    // Al corregir el campo, su error desaparece.
    elegir(tipo, "gremial");
    expect(c.querySelector("#nueva-tipo-error")).toBeNull();
  });

  it("OU9. la localidad vacía (o solo espacios) se guarda como null y se muestra «Sin localidad» (R-7)", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    completarAlta(c, { localidad: "   ", nombre: "  Colectivo Sin Localidad  ", contactoRol: " Tesorería " });
    enviarFormulario(c);
    expect((ejecutar.mock.calls[0][0] as { datos: object }).datos).toMatchObject({
      localidad: null,
      nombre: "Colectivo Sin Localidad",
      contactoRol: "Tesorería",
    });
    const [creada] = nuevas(agenda, "Colectivo Sin Localidad");
    expect(creada.localidad).toBeNull();
    expect(tarjeta(c, creada.id)?.textContent).toContain("Sin localidad");
  });
});

describe("Fase 3.3 · Editar organización", () => {
  it("OU10. edición válida de una organización activa: solo los campos cambiados y la versión visible", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirEdicion(c, org(6));
    expect(document.activeElement?.textContent).toBe("Editar «Sindicato de la Salud Privada (ejemplo)»");
    escribir(campo(c, "editar-contactoRol"), "Comisión de Formación");
    escribir(campo(c, "editar-localidad"), "");
    enviarFormulario(c);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar.mock.calls[0][0]).toMatchObject({
      tipo: "editar-organizacion",
      entidad: { tipo: "organizacion", id: org(6) },
      revisionEsperada: 1,
      datos: { campos: { contactoRol: "Comisión de Formación", localidad: null } },
    });
    const editada = estadoDe(agenda).organizaciones.find((o) => o.id === org(6))!;
    expect(editada).toMatchObject({ version: 2, contactoRol: "Comisión de Formación", localidad: null, etapa: "consulta" });
    expect(estadoMensaje(c)).toBe("Guardamos los cambios.");
    expect(texto(c.querySelector(`[data-ficha="${org(6)}"]`)!)).toContain("Comisión de Formación");
  });

  it("OU11. sin cambios efectivos no se envía ningún comando (R-6)", () => {
    const { c, ejecutar } = abrirApp();
    abrirEdicion(c, org(6));
    enviarFormulario(c);
    expect(estadoMensaje(c)).toBe("No hay cambios para guardar.");
    // Cambiar y volver al mismo valor, o añadir solo espacios, tampoco son cambios efectivos.
    const nombre = campo(c, "editar-nombre");
    const original = nombre.value;
    escribir(nombre, "Otro nombre");
    escribir(nombre, `  ${original} `);
    enviarFormulario(c);
    expect(estadoMensaje(c)).toBe("No hay cambios para guardar.");
    expect(ejecutar).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalledTimes(1); // solo la siembra inicial
  });

  it("OU12. una organización en Finalizado no se edita directamente: sin acción y el motor la rechaza igual", () => {
    const { c, agenda } = abrirApp();
    abrirFicha(c, org(7));
    expect(boton(c, "Editar datos")).toBeUndefined();
    expect(c.querySelector("[data-aviso-finalizado]")?.textContent).toContain("requiere una solicitud de ajuste que apruebe un Revisor"); // Fase 3.9: texto desambiguado
    // El motor mantiene la restricción aunque se le invoque directamente.
    let r: ReturnType<Agenda["ejecutar"]> | undefined;
    act(() => {
      r = agenda.ejecutar({
        id: "cmd_ou12",
        tipo: "editar-organizacion",
        entidad: { tipo: "organizacion", id: org(7) },
        actor: "act_operacion",
        instante: agenda.instante(),
        revisionEsperada: estadoDe(agenda).organizaciones.find((o) => o.id === org(7))!.version,
        datos: { campos: { contactoRol: "Tesorería" } },
      });
    });
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });

  it("OU13. conflicto de versión: conserva el borrador, explica el cambio y no sobrescribe", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirEdicion(c, org(6));
    escribir(campo(c, "editar-nombre"), "Sindicato de la Salud (borrador)");
    // Mientras tanto, otra operación cambia la organización.
    act(() => {
      expect(
        agenda.ejecutar({
          id: "cmd_ou13_ajeno",
          tipo: "editar-organizacion",
          entidad: { tipo: "organizacion", id: org(6) },
          actor: "act_operacion",
          instante: agenda.instante(),
          revisionEsperada: 1,
          datos: { campos: { localidad: "Paysandú" } },
        }).estado,
      ).toBe("aplicado");
    });
    ejecutar.mockClear();
    enviarFormulario(c);
    const primero = ejecutar.mock.calls[0][0] as { id: string; revisionEsperada: number };
    expect(primero.revisionEsperada).toBe(1); // la versión visible al abrir, no la más reciente
    expect(alerta(c)).toContain("otra persona cambió esta organización");
    expect(c.querySelector('[aria-label="Qué cambió"]')?.textContent).toBe("Localidad: antes «Salto», ahora «Paysandú».");
    expect(campo(c, "editar-nombre").value).toBe("Sindicato de la Salud (borrador)");
    const confirmada = estadoDe(agenda).organizaciones.find((o) => o.id === org(6))!;
    expect(confirmada).toMatchObject({ version: 2, nombre: "Sindicato de la Salud Privada (ejemplo)", localidad: "Paysandú" });
    // Revisar: borrador conservado sobre la versión actual (el campo no tocado toma el valor nuevo).
    clic(boton(c, "Revisá los datos"));
    expect(campo(c, "editar-nombre").value).toBe("Sindicato de la Salud (borrador)");
    expect(campo(c, "editar-localidad").value).toBe("Paysandú");
    enviarFormulario(c);
    const segundo = ejecutar.mock.calls[1][0] as { id: string; revisionEsperada: number; datos: object };
    expect(segundo.id).not.toBe(primero.id); // nueva operación
    expect(segundo).toMatchObject({ revisionEsperada: 2, datos: { campos: { nombre: "Sindicato de la Salud (borrador)" } } });
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(6))).toMatchObject({ version: 3, localidad: "Paysandú" });
  });
});

describe("Fase 3.3 · Archivar organización", () => {
  it("OU14. cancelar la confirmación no ejecuta ningún comando", () => {
    const { c, ejecutar } = abrirApp();
    abrirFicha(c, org(5));
    clic(boton(c, "Archivar organización"));
    const dialogo = c.querySelector('[role="alertdialog"]')!;
    expect(dialogo.querySelector("h3")?.textContent).toBe("¿Querés archivar esta organización?");
    expect(document.activeElement).toBe(dialogo.querySelector("h3"));
    expect(texto(dialogo)).toContain("Deja de aparecer en las listas activas.");
    expect(texto(dialogo)).toContain("Sus antecedentes quedan guardados.");
    expect(texto(dialogo)).toContain("No se borra ningún registro histórico.");
    clic(boton(c, "Cancelar"));
    expect(c.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(boton(c, "Archivar organización"));
    // Escape también cancela.
    clic(boton(c, "Archivar organización"));
    act(() => c.querySelector('[role="alertdialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(c.querySelector('[role="alertdialog"]')).toBeNull();
    expect(ejecutar).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("OU15. confirmar archiva con la versión visible y lo informa tras guardar", () => {
    const { c, agenda, ejecutar } = abrirApp();
    abrirFicha(c, org(5));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar.mock.calls[0][0]).toMatchObject({ tipo: "archivar-organizacion", revisionEsperada: 1, datos: {} });
    const o = estadoDe(agenda).organizaciones.find((x) => x.id === org(5))!;
    expect(o.archivadaEn).toBe("2026-12-04T15:00:00.000Z");
    expect(estadoMensaje(c)).toBe("Archivamos la organización. Sus antecedentes siguen guardados.");
    const ficha = c.querySelector(`[data-ficha="${org(5)}"]`)!;
    expect(ficha.querySelector("[data-archivada]")?.textContent).toBe("Archivada el 04/12/2026");
    expect(boton(c, "Editar datos")).toBeUndefined();
    expect(boton(c, "Archivar organización")).toBeUndefined();
  });

  it("OU16. una archivada sale del pizarrón, de los contadores y de «Sin contacto»", () => {
    const { c } = abrirApp();
    expect(cantidadEnEtapa(c, "consulta")).toBe("2 organizaciones");
    expect(enSinContacto(c, org(5))).not.toBeNull();
    abrirFicha(c, org(5));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    clic(boton(c, "← Volver al pizarrón"));
    expect(tarjeta(c, org(5))).toBeNull();
    expect(enSinContacto(c, org(5))).toBeNull();
    expect(cantidadEnEtapa(c, "consulta")).toBe("1 organización");
    expect(texto(c)).toContain("2 organizaciones sin contacto");
    expect(document.activeElement).toBe(c.querySelector("#pizarron")); // la tarjeta ya no existe
  });

  it("OU17. archivar conserva el registro, sus propuestas, solicitudes e historial", () => {
    const { c, agenda } = abrirApp();
    const antes = estadoDe(agenda);
    const ref = { tipo: "organizacion", id: org(2) } as const;
    const historialAntes = historialDeRegistro(antes, ref);
    const propuestas = propuestasDeOrganizacion(antes, org(2));
    const solicitudes = solicitudesDeOrganizacion(antes, org(2));
    expect(propuestas.length).toBeGreaterThan(0);
    abrirFicha(c, org(2));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    const despues = guardado();
    expect(despues.organizaciones.find((o) => o.id === org(2))).toMatchObject({ archivadaEn: expect.any(String), nombre: "Federación de Cooperativas del Litoral (ejemplo)" });
    expect(propuestasDeOrganizacion(despues, org(2))).toEqual(propuestas);
    expect(solicitudesDeOrganizacion(despues, org(2))).toEqual(solicitudes);
    const historial = historialDeRegistro(despues, ref);
    expect(historial.slice(0, -1)).toEqual(historialAntes);
    expect(historial.at(-1)).toMatchObject({ efecto: "Organización archivada", actor: "act_operacion" });
    expect(despues.eventos.length).toBe(antes.eventos.length + 1);
  });
});

describe("Fase 3.3 · Permisos de los perfiles", () => {
  const sinEscritura = (perfil: PerfilId) => {
    const { c, agenda } = abrirApp(perfil);
    expect(boton(c, "Nueva organización")).toBeUndefined();
    for (const id of [org(6), org(7), org(2)]) {
      abrirFicha(c, id);
      expect(c.querySelector(`[data-ficha="${id}"]`)).not.toBeNull(); // puede consultar
      expect(boton(c, "Editar datos")).toBeUndefined();
      expect(boton(c, "Archivar organización")).toBeUndefined();
      expect(c.querySelector("[data-aviso-finalizado]")).toBeNull();
      expect(c.querySelector("form, input, select")).toBeNull();
      clic(boton(c, "← Volver al pizarrón"));
    }
    // El motor rechaza igual si se le invoca directamente con el actor del perfil.
    const actor = perfil === "revisor" ? "act_revisor" : "act_auditor";
    let r: ReturnType<Agenda["ejecutar"]> | undefined;
    act(() => {
      r = agenda.ejecutar({
        id: `cmd_ou_${perfil}`,
        tipo: "archivar-organizacion",
        entidad: { tipo: "organizacion", id: org(6) },
        actor,
        instante: agenda.instante(),
        revisionEsperada: 1,
        datos: {},
      });
    });
    expect(r).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(6))!.archivadaEn).toBeNull();
  };
  it("OU18. Revisor: consulta sin acciones de creación, edición ni archivo", () => sinEscritura("revisor"));
  it("OU19. Auditor: consulta sin acciones de creación, edición ni archivo", () => sinEscritura("auditor"));
});

describe("Fase 3.3 · Persistencia, fallos y reintentos", () => {
  it("OU20. al recargar se conservan las altas, ediciones y archivos (sin re-sembrar)", () => {
    const { c } = abrirApp();
    clic(boton(c, "Nueva organización"));
    completarAlta(c);
    enviarFormulario(c);
    abrirEdicion(c, org(6));
    escribir(campo(c, "editar-contactoRol"), "Comité de Base");
    enviarFormulario(c);
    clic(boton(c, "← Volver al pizarrón"));
    abrirFicha(c, org(5));
    clic(boton(c, "Archivar organización"));
    clic(boton(c, "Sí, archivar"));
    const datos = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    desmontar();
    setItem.mockClear();
    const { c: c2, agenda: a2 } = abrirApp("auditor"); // recarga
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(datos);
    expect(nuevas(a2, ALTA.nombre)).toHaveLength(1);
    expect(texto(c2)).toContain(ALTA.nombre);
    expect(tarjeta(c2, org(5))).toBeNull();
    abrirFicha(c2, org(6));
    expect(texto(c2)).toContain("Comité de Base");
  });

  it("OU21. si falla el guardado no se muestra éxito ni cambia nada", () => {
    const { c, agenda } = abrirApp();
    clic(boton(c, "Nueva organización"));
    completarAlta(c);
    const antes = window.localStorage.getItem(CLAVE_PERSISTENCIA);
    const estadoAntes = agenda.instantanea();
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    enviarFormulario(c);
    expect(alerta(c)).toContain("No pudimos guardar los cambios. Probá de nuevo.");
    expect(document.activeElement).toBe(c.querySelector('[role="alert"]')!.parentElement);
    expect(estadoMensaje(c)).toBeNull();
    expect(texto(c)).not.toContain("Guardamos");
    expect(agenda.instantanea()).toBe(estadoAntes);
    expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(antes);
    expect(c.querySelector("form")).not.toBeNull();
  });

  it("OU22. ante el fallo se conservan el formulario, los valores y el identificador de la operación", () => {
    const { c, ejecutar } = abrirApp();
    abrirEdicion(c, org(6));
    escribir(campo(c, "editar-contactoRol"), "Consejo Directivo");
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    enviarFormulario(c);
    expect(campo(c, "editar-contactoRol").value).toBe("Consejo Directivo");
    expect(boton(c, "Probá de nuevo")?.getAttribute("type")).toBe("submit");
    const id1 = (ejecutar.mock.calls[0][0] as { id: string }).id;
    // Cambiar los datos tras el fallo genera otra operación; volver a los mismos datos, la misma.
    escribir(campo(c, "editar-contactoRol"), "Consejo Directivo ");
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    enviarFormulario(c);
    expect((ejecutar.mock.calls[1][0] as { id: string }).id).toBe(id1); // tras normalizar, mismos datos
    escribir(campo(c, "editar-contactoRol"), "Consejo Directivo Central");
    enviarFormulario(c);
    const tercero = ejecutar.mock.calls[2][0] as { id: string };
    expect(tercero.id).not.toBe(id1); // datos distintos ⇒ operación nueva, nunca el mismo id
    expect(ejecutar.mock.results[2].value).toMatchObject({ estado: "aplicado" });
  });

  it("OU23. «Probá de nuevo» reenvía exactamente el mismo comando y entonces se guarda", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    completarAlta(c);
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    enviarFormulario(c);
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar).toHaveBeenCalledTimes(2);
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]); // mismo id, entidad, instante y datos
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado", repetido: false });
    expect(nuevas(agenda, ALTA.nombre)).toHaveLength(1);
    expect(estadoMensaje(c)).toBe(`Guardamos «${ALTA.nombre}». Empieza en Consulta.`);
    // Fallo al archivar: el reintento también usa el mismo comando.
    abrirFicha(c, org(6));
    clic(boton(c, "Archivar organización"));
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    clic(boton(c, "Sí, archivar"));
    expect(alerta(c)).toBe("No pudimos guardar los cambios. Probá de nuevo.");
    clic(boton(c, "Probá de nuevo"));
    expect(ejecutar.mock.calls[3][0]).toEqual(ejecutar.mock.calls[2][0]);
    expect(estadoDe(agenda).organizaciones.find((o) => o.id === org(6))!.archivadaEn).not.toBeNull();
  });

  it("OU24. una doble confirmación no duplica efectos", () => {
    const { c, agenda, ejecutar } = abrirApp();
    clic(boton(c, "Nueva organización"));
    completarAlta(c);
    const enviarBtn = boton(c, "Creá la organización")!;
    const eventosAntes = estadoDe(agenda).eventos.length;
    act(() => {
      enviarBtn.click();
      enviarBtn.click();
    });
    expect(nuevas(agenda, ALTA.nombre)).toHaveLength(1);
    expect(estadoDe(agenda).eventos.length).toBe(eventosAntes + 1);
    expect(new Set(ejecutar.mock.calls.map(([cmd]) => (cmd as { id: string }).id)).size).toBe(1);
    expect(escriturasDeNegocio()).toBe(2); // siembra + una sola alta
    // Archivo: doble clic en «Sí, archivar».
    abrirFicha(c, org(6));
    clic(boton(c, "Archivar organización"));
    const si = boton(c, "Sí, archivar")!;
    act(() => {
      si.click();
      si.click();
    });
    const eventos6 = estadoDe(agenda).eventos.filter((e) => e.entidad.id === org(6));
    expect(eventos6.filter((e) => e.efecto === "Organización archivada")).toHaveLength(1);
    expect(estadoDe(agenda).antecedentesRechazados).toHaveLength(1); // solo el de la semilla
  });
});
