// @vitest-environment jsdom
/**
 * Fase 3.2 · Acceso local y perfiles de demostración.
 * Pantalla real (App) en StrictMode con el localStorage de jsdom, la semilla real y reloj fijo.
 * AC1…AC19 corresponden, en orden, a las pruebas 1…19 pedidas en la Fase 3.2.
 */
import { act, StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App, { Puerta } from "@/App";
import { AVISO_ACCESO_LOCAL, CLAVE_DEMO } from "@/config/acceso";
import { ACTORES_DEMO, type PerfilId } from "@/config/perfiles";
import { AgendaProvider } from "@/estado/AgendaProvider";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { SesionProvider, useSesion, type SesionDemo } from "@/lib/perfilActivo";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { relojFijo } from "@/motor/reloj";
import { ID_SEMILLA, idOrganizacionSemilla as org } from "@/semilla/semilla";
import { botonPorTexto, campoClave, cerrarSesion, entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");
const INSTANTE = "2026-12-04T15:00:00.000Z";

let desmontar: () => void = () => {};
let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la aplicación nunca usa clear()
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function montar(agenda: Agenda, elemento: ReactElement = <App agenda={agenda} />) {
  const contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  const raiz = createRoot(contenedor);
  act(() => raiz.render(<StrictMode>{elemento}</StrictMode>));
  desmontar = () => act(() => raiz.unmount());
  return contenedor;
}

/** Monta la App con una sonda que expone la sesión activa (perfil y actor sintético). */
function montarConSonda(agenda: Agenda) {
  const visto: { sesion: SesionDemo | null } = { sesion: null };
  function Sonda() {
    visto.sesion = useSesion().sesion;
    return null;
  }
  const c = montar(
    agenda,
    <AgendaProvider agenda={agenda}>
      <SesionProvider>
        <Puerta />
        <Sonda />
      </SesionProvider>
    </AgendaProvider>,
  );
  return { c, visto };
}

const texto = (c: HTMLElement) => c.textContent ?? "";
const enAcceso = (c: HTMLElement) => campoClave(c) !== null && botonPorTexto(c, "Ingresar") !== undefined;
const enPizarron = (c: HTMLElement) => c.querySelector('[aria-label="Etapas de la relación"]') !== null;
const perfilEnEncabezado = (c: HTMLElement) => c.querySelector("header [data-perfil-activo]")?.textContent ?? "";
const guardado = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const contacto = (id: string, actor: string) => ({
  id,
  tipo: "registrar-contacto",
  entidad: { tipo: "organizacion", id: org(2) },
  actor,
  instante: INSTANTE,
  revisionEsperada: 1,
  datos: { fecha: "2026-12-04" },
});

describe("Fase 3.2 · Acceso local de demostración", () => {
  it("AC1. la aplicación inicia en la pantalla de acceso", () => {
    const c = montar(crearAgenda({ reloj: RELOJ }));
    expect(enAcceso(c)).toBe(true);
    expect(enPizarron(c)).toBe(false);
    expect(texto(c)).toContain("Cooperativa Comuna");
    expect(c.querySelector('label[for="clave-acceso"]')?.textContent).toBe("Clave de la demo");
    expect(c.querySelector("fieldset legend")?.textContent).toBe("¿Con qué perfil entrás?");
    expect(document.activeElement).toBe(campoClave(c)); // se puede escribir directamente
  });

  it("AC2. una clave incorrecta no permite entrar y se anuncia el error", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    for (const mala of ["", "otra", CLAVE_DEMO.toUpperCase(), ` ${CLAVE_DEMO}`, `${CLAVE_DEMO} `]) {
      entrar(c, { clave: mala });
      expect(enAcceso(c)).toBe(true);
      expect(enPizarron(c)).toBe(false);
      const alerta = c.querySelector('[role="alert"]');
      expect(alerta?.textContent).toBe("La clave no es correcta. Revisala y probá de nuevo.");
      expect(campoClave(c)!.getAttribute("aria-invalid")).toBe("true");
      expect(campoClave(c)!.getAttribute("aria-describedby")).toBe(alerta!.id);
      expect(alerta!.className).not.toMatch(/ladrillo/); // el rojo ladrillo es solo para «Sin contacto»
    }
    expect(agenda.instantanea()).toEqual({ fase: "iniciando" });
    expect(setItem).not.toHaveBeenCalled();
    // Al corregir la clave el error desaparece.
    escribir(campoClave(c)!, "c");
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });

  it("AC3. la clave correcta permite entrar (también con Enter)", () => {
    const c = montar(crearAgenda({ reloj: RELOJ }));
    escribir(campoClave(c)!, CLAVE_DEMO);
    // Enviar el formulario equivale a pulsar Enter en el campo.
    act(() => campoClave(c)!.form!.requestSubmit());
    expect(enAcceso(c)).toBe(false);
    expect(enPizarron(c)).toBe(true);
    expect(texto(c)).toContain("(ejemplo)");
  });

  it("AC4. antes del acceso no se muestran datos de negocio, no se carga la agenda y no se abre por URL", () => {
    window.localStorage.setItem(CLAVE_PERSISTENCIA, "{\"schemaVersion\":2,"); // ni siquiera un aviso de datos
    setItem.mockClear();
    window.history.replaceState(null, "", "/pizarron#pizarron");
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    expect(enAcceso(c)).toBe(true);
    expect(enPizarron(c)).toBe(false);
    expect(c.querySelector("#pizarron")).toBeNull();
    expect(c.querySelector("header")).toBeNull();
    expect(c.querySelector('[aria-label="Organizaciones sin contacto"]')).toBeNull();
    expect(texto(c)).not.toContain("(ejemplo)");
    expect(texto(c)).not.toContain("No pudimos");
    expect(c.querySelector('[role="alert"]')).toBeNull();
    expect(agenda.instantanea()).toEqual({ fase: "iniciando" });
    expect(agenda.suscriptores()).toBe(0);
    expect(agenda.ejecutar(contacto("cmd_ac4", "act_operacion"))).toMatchObject({ estado: "no-disponible" });
    expect(setItem).not.toHaveBeenCalled();
  });

  const elegir = (perfil: PerfilId, nombre: string, n: number) =>
    it(`AC${n}. se puede seleccionar ${nombre}`, () => {
      const { c, visto } = montarConSonda(crearAgenda({ reloj: RELOJ }));
      act(() => c.querySelector<HTMLInputElement>(`#perfil-${perfil}`)!.click());
      expect(c.querySelector<HTMLInputElement>(`#perfil-${perfil}`)!.checked).toBe(true);
      expect(c.querySelectorAll('input[name="perfil"]:checked')).toHaveLength(1);
      expect(visto.sesion).toBeNull(); // elegir no es entrar
      entrar(c, { perfil });
      expect(visto.sesion?.perfil).toBe(perfil);
      expect(enPizarron(c)).toBe(true);
    });
  elegir("operacion", "Operación", 5);
  elegir("revisor", "Revisor", 6);
  elegir("auditor", "Auditor", 7);

  it("AC8. el perfil seleccionado corresponde al actor sintético aprobado", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const { c, visto } = montarConSonda(agenda);
    const esperado = { operacion: "act_operacion", revisor: "act_revisor", auditor: "act_auditor" } as const;
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      entrar(c, { perfil });
      expect(visto.sesion?.actor.id).toBe(esperado[perfil]);
      expect(ACTORES_DEMO).toContainEqual(visto.sesion!.actor);
      expect(visto.sesion!.actor.perfil).toBe(perfil);
      expect(Object.isFrozen(visto.sesion)).toBe(true);
      cerrarSesion(c);
      expect(visto.sesion).toBeNull();
    }
  });

  it("AC9. el encabezado muestra el perfil activo", () => {
    const c = montar(crearAgenda({ reloj: RELOJ }));
    entrar(c, { perfil: "revisor" });
    expect(perfilEnEncabezado(c)).toBe("Entraste como Revisor");
    expect(c.querySelector("header h1")?.textContent).toBe("Agenda Comuna");
    expect(botonPorTexto(c, "Cerrar sesión")?.getAttribute("type")).toBe("button");
    // En el panel no hay ningún selector que permita cambiar de perfil.
    // Fase 3.7: se excluyen los controles del buscador y los filtros (no son selectores de perfil).
    expect([...c.querySelectorAll('input[name="perfil"], select')].filter((x) => !x.closest("[data-filtros]"))).toEqual([]);
  });

  it("AC10. cerrar sesión vuelve a la pantalla de acceso y oculta las pantallas de trabajo", () => {
    const { c, visto } = montarConSonda(crearAgenda({ reloj: RELOJ }));
    entrar(c, { perfil: "auditor" });
    cerrarSesion(c);
    expect(enAcceso(c)).toBe(true);
    expect(enPizarron(c)).toBe(false);
    expect(c.querySelector("header")).toBeNull();
    expect(texto(c)).not.toContain("(ejemplo)");
    expect(visto.sesion).toBeNull();
    // Nuevo formulario: sin clave escrita, con el perfil por defecto y sin error.
    expect(campoClave(c)!.value).toBe("");
    expect(c.querySelector<HTMLInputElement>("#perfil-operacion")!.checked).toBe(true);
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });

  it("AC11. cerrar sesión no modifica el estado persistido ni genera eventos", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    entrar(c);
    act(() => {
      expect(agenda.ejecutar(contacto("cmd_ac11", "act_operacion")).estado).toBe("aplicado");
    });
    const antes = guardado();
    const estadoAntes = agenda.instantanea();
    setItem.mockClear();
    cerrarSesion(c);
    expect(setItem).not.toHaveBeenCalled();
    expect(guardado()).toBe(antes);
    expect(agenda.instantanea()).toBe(estadoAntes);
    expect(JSON.parse(guardado()!).eventos).toHaveLength(JSON.parse(antes!).eventos.length);
  });

  it("AC12. volver a entrar no regenera la semilla", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    entrar(c);
    expect(setItem).toHaveBeenCalledTimes(1); // la siembra inicial
    const sembrado = guardado();
    const fase = agenda.instantanea();
    expect(fase).toMatchObject({ fase: "lista", origen: "sembrado" });
    for (let i = 0; i < 3; i++) {
      cerrarSesion(c);
      entrar(c);
    }
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(guardado()).toBe(sembrado);
    expect(agenda.instantanea()).toBe(fase); // mismo estado confirmado: misma instancia de motor
  });

  it("AC13. cambiar de perfil (salir y entrar con otro) no altera los datos de negocio", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    entrar(c, { perfil: "operacion" });
    const antes = guardado();
    // Fase 3.3: se comparan los datos de negocio en pantalla (pizarrón y «Sin contacto»). El panel completo ya no
    // es idéntico entre perfiles porque «Nueva organización» solo se muestra a Operación.
    // Fase 3.4: «Registrar contacto» (solo Operación) también se excluye: se marcan con `data-accion`.
    const sinAcciones = (el: Element) => {
      const copia = el.cloneNode(true) as Element;
      copia.querySelectorAll("[data-accion]").forEach((n) => n.remove());
      return copia.innerHTML;
    };
    const datosEnPantalla = () =>
      sinAcciones(c.querySelector('[aria-labelledby="titulo-sin-contacto"]')!) + sinAcciones(c.querySelector('[aria-label="Etapas de la relación"]')!);
    const pantalla = datosEnPantalla();
    for (const perfil of ["revisor", "auditor", "operacion"] as const) {
      cerrarSesion(c);
      entrar(c, { perfil });
      expect(perfilEnEncabezado(c)).toContain(perfil === "operacion" ? "Operación" : perfil === "revisor" ? "Revisor" : "Auditor");
      expect(datosEnPantalla()).toBe(pantalla);
    }
    expect(guardado()).toBe(antes);
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("AC14. recargar exige la clave de nuevo (la sesión solo vive en memoria)", () => {
    const c = montar(crearAgenda({ reloj: RELOJ }));
    entrar(c, { perfil: "revisor" });
    const datos = guardado();
    desmontar(); // recarga: se pierde todo lo que vive en memoria
    const otra = montar(crearAgenda({ reloj: RELOJ }));
    expect(enAcceso(otra)).toBe(true);
    expect(enPizarron(otra)).toBe(false);
    expect(guardado()).toBe(datos); // los datos siguen, la sesión no
    entrar(otra, { perfil: "auditor" });
    expect(perfilEnEncabezado(otra)).toBe("Entraste como Auditor");
    expect(setItem).toHaveBeenCalledTimes(1); // ni la recarga ni el reingreso re-siembran
  });

  it("AC15. los estados de error de inicialización siguen funcionando tras el acceso", () => {
    // Fallo del guardado inicial → aviso y reintento.
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    const agenda = crearAgenda({ reloj: RELOJ });
    const c = montar(agenda);
    expect(c.querySelector('[role="alert"]')).toBeNull(); // antes de entrar no se intenta nada
    expect(setItem).not.toHaveBeenCalled();
    entrar(c);
    expect(c.querySelector('[role="alert"]')?.textContent).toContain("No pudimos preparar la agenda");
    expect(perfilEnEncabezado(c)).toBe("Entraste como Operación");
    act(() => botonPorTexto(c, "Probar de nuevo")!.click());
    expect(enPizarron(c)).toBe(true);
    desmontar();

    // Copia no utilizable → mensaje, sin tocar los datos; cerrar sesión tampoco los toca.
    const danada = "{\"schemaVersion\":2,";
    window.localStorage.setItem(CLAVE_PERSISTENCIA, danada);
    setItem.mockClear();
    const c2 = montar(crearAgenda({ reloj: RELOJ }));
    entrar(c2);
    expect(c2.querySelector('[role="alert"]')?.textContent).toContain("están dañados o incompletos");
    cerrarSesion(c2);
    expect(enAcceso(c2)).toBe(true);
    expect(setItem).not.toHaveBeenCalled();
    expect(guardado()).toBe(danada);
  });

  it("AC16. el aviso de acceso local permanece visible en la entrada y después de entrar", () => {
    expect(AVISO_ACCESO_LOCAL).toBe("Acceso local de demostración. No verifica tu identidad ni ofrece seguridad real.");
    const c = montar(crearAgenda({ reloj: RELOJ }));
    const aviso = () => [...c.querySelectorAll('[data-aviso="acceso-local"]')].map((n) => n.textContent);
    expect(aviso()).toEqual([AVISO_ACCESO_LOCAL]);
    entrar(c, { clave: "mal" });
    expect(aviso()).toEqual([AVISO_ACCESO_LOCAL]);
    entrar(c);
    expect(aviso()).toEqual([AVISO_ACCESO_LOCAL]);
    expect(c.querySelector('header [data-aviso="acceso-local"]')).not.toBeNull();
    cerrarSesion(c);
    expect(aviso()).toEqual([AVISO_ACCESO_LOCAL]);
  });

  it("AC17. el motor mantiene las restricciones de los tres perfiles con el actor de la sesión", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const { c, visto } = montarConSonda(agenda);
    const ejecutarComo = (perfil: PerfilId, comando: (actor: string) => object) => {
      entrar(c, { perfil });
      let r: ReturnType<Agenda["ejecutar"]> | undefined;
      act(() => {
        r = agenda.ejecutar(comando(visto.sesion!.actor.id));
      });
      cerrarSesion(c);
      return r!;
    };
    const decidirAjuste = (id: string) => (actor: string) => ({
      id,
      tipo: "decidir-solicitud",
      entidad: { tipo: "solicitud", id: ID_SEMILLA.ajuste7 },
      actor,
      instante: INSTANTE,
      revisionEsperada: 1,
      datos: { decision: "aprobada", motivo: null },
    });
    const crearSolicitud = (id: string) => (actor: string) => ({
      id,
      tipo: "crear-solicitud",
      entidad: { tipo: "solicitud", id: `sol_${id}` },
      actor,
      instante: INSTANTE,
      revisionEsperada: 0,
      datos: {
        partida: { entidad: { tipo: "organizacion", id: org(6) }, versionPartida: 1 },
        cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } },
        motivo: "Rol desactualizado",
      },
    });

    entrar(c);
    const negocio = () => {
      const { eventos, organizaciones, propuestas, solicitudes } = JSON.parse(guardado()!);
      return JSON.stringify({ eventos, organizaciones, propuestas, solicitudes });
    };
    const inicial = negocio();
    cerrarSesion(c);

    // Auditor: no ejecuta nada que modifique el estado.
    expect(ejecutarComo("auditor", (a) => contacto("cmd_ac17_aud1", a))).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    expect(ejecutarComo("auditor", decidirAjuste("cmd_ac17_aud2"))).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    // Revisor: no opera organizaciones ni crea solicitudes (así nunca decide una propia).
    expect(ejecutarComo("revisor", (a) => contacto("cmd_ac17_rev1", a))).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    expect(ejecutarComo("revisor", crearSolicitud("cmd_ac17_rev2"))).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    // Operación: no decide solicitudes (tampoco la que creó).
    expect(ejecutarComo("operacion", decidirAjuste("cmd_ac17_op1"))).toMatchObject({ estado: "rechazado", codigo: "sin-permiso" });
    expect(negocio()).toBe(inicial); // los rechazos solo dejan antecedentes técnicos

    // Lo permitido sí se aplica.
    expect(ejecutarComo("revisor", decidirAjuste("cmd_ac17_rev3"))).toMatchObject({ estado: "aplicado" });
    expect(ejecutarComo("operacion", (a) => contacto("cmd_ac17_op2", a))).toMatchObject({ estado: "aplicado" });
    const eventos = JSON.parse(guardado()!).eventos as { actor: string; perfil: string }[];
    expect(eventos.slice(-3).map((e) => `${e.actor}/${e.perfil}`)).toEqual([
      "act_revisor/revisor",
      "act_revisor/revisor",
      "act_operacion/operacion",
    ]);
  });

  it("AC18. no se crean claves adicionales de almacenamiento", () => {
    window.localStorage.setItem("otra-app:preferencias", "{\"tema\":\"oscuro\"}");
    const c = montar(crearAgenda({ reloj: RELOJ }));
    entrar(c, { clave: "mal" });
    entrar(c, { perfil: "revisor" });
    cerrarSesion(c);
    entrar(c, { perfil: "auditor" });
    cerrarSesion(c);
    expect(Object.keys(window.localStorage).sort()).toEqual([CLAVE_PERSISTENCIA, "otra-app:preferencias"]);
    expect(window.localStorage.getItem("otra-app:preferencias")).toBe("{\"tema\":\"oscuro\"}");
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/");
    const claves = setItem.mock.calls.map(([clave]) => clave);
    expect(new Set(claves)).toEqual(new Set([CLAVE_PERSISTENCIA, "otra-app:preferencias"]));
    // Ni la clave de la demo ni el perfil se guardan en ningún sitio.
    expect(JSON.stringify(setItem.mock.calls)).not.toContain(CLAVE_DEMO);
  });

  it("AC19. funciona en React StrictMode: una sola siembra, un solo arranque y suscripciones liberadas", () => {
    const agenda = crearAgenda({ reloj: RELOJ });
    const iniciar = vi.spyOn(agenda, "iniciar");
    const c = montar(agenda); // montar usa siempre <StrictMode>
    expect(iniciar).not.toHaveBeenCalled();
    entrar(c);
    expect(iniciar.mock.calls.length).toBeGreaterThanOrEqual(1); // StrictMode repite el efecto; iniciar es idempotente
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(agenda.suscriptores()).toBeGreaterThan(0);
    cerrarSesion(c);
    expect(agenda.suscriptores()).toBe(0); // el pizarrón desmontado ya no escucha
    entrar(c);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(enPizarron(c)).toBe(true);
  });
});
