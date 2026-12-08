// @vitest-environment jsdom
/**
 * Fase 4.2 · R-23: retroceso del reloj del sistema (opción A + aviso contextual).
 *
 * Detección (motor): la copia resultante no es válida «hoy» y, además, (1) «hoy» es anterior a la última fecha con la
 * que la copia confirmada se validó bien, (2) la copia confirmada deja de ser válida HOY por `fecha-invalida`, (3) es
 * válida con esa referencia y (4) la copia resultante también lo es con ella. Solo entonces: `reloj-incompatible`.
 *
 * Adaptador real de localStorage envuelto en un contador de LLAMADAS a `guardar` y ESCRITURAS COMPLETADAS.
 * RL1…RL21 = pruebas 1…21 de la sección 6 del encargo.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { crearAgenda } from "@/estado/agenda";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { REGLAS } from "@/motor/reglas";
import { relojFijo, type Reloj } from "@/motor/reloj";
import type { ReglaComando, RegistroReglas } from "@/motor/tipos";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2, ResultadoEscritura } from "@/types/persistencia";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const DIA4 = "2026-12-04T15:00:00.000Z";
const DIA5 = "2026-12-05T15:00:00.000Z";
const DIA5_TARDE = "2026-12-05T18:00:00.000Z";
type Copia = Record<string, unknown>;

function relojMovil(inicio = DIA4) {
  let t = new Date(inicio);
  const reloj: Reloj = { ahora: () => new Date(t) };
  return { reloj, mover: (i: string) => (t = new Date(i)) };
}
function instrumentado() {
  const cuenta = { llamadas: 0, completadas: 0 };
  let fallos = 0;
  const adaptador: AdaptadorPersistencia = {
    leer: (hoy) => adaptadorLocalStorage.leer(hoy),
    guardar: (estado, hoy): ResultadoEscritura => {
      cuenta.llamadas++;
      if (fallos > 0) {
        fallos--;
        return { ok: false, motivo: "error-almacenamiento", detalle: "Cuota simulada agotada." } as ResultadoEscritura;
      }
      const r = adaptadorLocalStorage.guardar(estado, hoy);
      if (r.ok) cuenta.completadas++;
      return r;
    },
  };
  return { adaptador, cuenta, fallarProximas: (n: number) => (fallos = n) };
}

let setItem: ReturnType<typeof vi.spyOn>;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = (): PersistenciaV2 => JSON.parse(crudo()!);
let desmontar: () => void = () => {};
beforeEach(() => {
  window.localStorage.clear(); // limpieza de la prueba; la app nunca usa clear()
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(DIA4))));
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const O = (n: number) => ({ tipo: "organizacion", id: idOrganizacionSemilla(n) });
const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: unknown, actor = "act_operacion", instante = DIA4): Copia => ({
  id, tipo, entidad, actor, instante, revisionEsperada: rev, datos,
});
const editar = (id: string, n: number, rev: number, campos: Copia) => cmd(id, "editar-organizacion", O(n), rev, { campos });
const tecnicos = (e: PersistenciaV2) => e.antecedentesRechazados.filter((r) => !r.sintetico);
const orgDe = (m: Motor, n: number) => m.estado()!.organizaciones.find((o) => o.id === idOrganizacionSemilla(n))!;

/**
 * Escenario base: el día 5 se confirma un contacto con fecha 5 (organización 5); después el reloj retrocede al día 4.
 * `valida` es una edición válida de la organización 6 que, con el reloj atrasado, queda en espera.
 */
function retroceso(reglas?: RegistroReglas) {
  const inst = instrumentado();
  const tiempo = relojMovil(DIA5);
  const abrir = (): Motor => crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj, ...(reglas ? { reglas } : {}) });
  // La preparación usa siempre las reglas reales; el motor bajo prueba se abre después, todavía el día 5.
  const preparacion = crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj });
  expect(preparacion.ejecutar(cmd("cmd_rl_hoy", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
  const m = abrir();
  tiempo.mover(DIA4);
  const valida = editar("cmd_rl_op", 6, 1, { localidad: "Florida" });
  return { ...inst, ...tiempo, abrir, m, valida };
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-23: detección y resultado no definitivo", () => {
  it("RL1. antes del retroceso la operación es válida y se aplica", () => {
    const inst = instrumentado();
    const m = crearMotor({ adaptador: inst.adaptador, reloj: relojFijo(DIA5) });
    expect(m.ejecutar(cmd("cmd_rl1_c", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
    expect(m.ejecutar(editar("cmd_rl1", 6, 1, { localidad: "Florida" }))).toMatchObject({ estado: "aplicado" });
  });

  it("RL2. se detecta la incompatibilidad temporal (fecha del dispositivo y de referencia)", () => {
    const { m, valida } = retroceso();
    expect(m.ejecutar(valida)).toEqual({
      estado: "reloj-incompatible",
      comandoId: "cmd_rl_op",
      detalle: "La fecha del dispositivo (2026-12-04) es anterior a datos ya confirmados (válidos el 2026-12-05). No se modificó nada.",
      fechaDispositivo: "2026-12-04",
      fechaReferencia: "2026-12-05",
    });
  });

  it("RL2b. la referencia se actualiza con cada guardado (motor abierto ANTES de que la fecha avanzara)", () => {
    const inst = instrumentado();
    const { reloj, mover } = relojMovil(DIA4);
    const m = crearMotor({ adaptador: inst.adaptador, reloj }); // carga el día 4
    mover(DIA5);
    expect(m.ejecutar(cmd("cmd_rl2b_c", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
    mover(DIA4);
    expect(m.ejecutar(editar("cmd_rl2b", 6, 1, { localidad: "Florida" }))).toMatchObject({ estado: "reloj-incompatible", fechaReferencia: "2026-12-05" });
  });

  it("RL3. el resultado no es definitivo: no es un rechazo ni queda como resultado del id", () => {
    const { m, valida, mover } = retroceso();
    const r = m.ejecutar(valida);
    expect(r.estado).not.toBe("rechazado");
    expect("codigo" in r).toBe(false);
    expect(m.rechazosPendientes()).toBe(0);
    mover(DIA5_TARDE);
    expect(m.ejecutar(valida)).toMatchObject({ estado: "aplicado", repetido: false }); // no había resultado guardado
  });

  it("RL4. cero llamadas a guardar (también al repetirlo durante el retroceso)", () => {
    const { m, valida, cuenta } = retroceso();
    const antes = { ...cuenta };
    m.ejecutar(valida);
    m.ejecutar(valida);
    expect(cuenta).toEqual(antes);
    expect(setItem.mock.calls.length).toBe(antes.completadas);
  });

  it("RL5. el estado confirmado queda intacto (copia guardada y objeto en memoria)", () => {
    const { m, valida } = retroceso();
    const copia = crudo();
    const confirmado = m.estado();
    m.ejecutar(valida);
    expect(crudo()).toBe(copia);
    expect(m.estado()).toBe(confirmado);
    expect(orgDe(m, 6).localidad).not.toBe("Florida");
  });

  it("RL6. ningún antecedente rechazado nuevo, ni durante ni después de corregir el reloj", () => {
    const { m, valida, mover } = retroceso();
    m.ejecutar(valida);
    expect(tecnicos(guardado())).toEqual([]);
    mover(DIA5_TARDE);
    m.ejecutar(editar("cmd_rl6_otra", 5, 2, { localidad: "Durazno" }));
    expect(tecnicos(guardado())).toEqual([]);
  });

  it("RL7. ningún evento nuevo", () => {
    const { m, valida } = retroceso();
    const eventos = guardado().eventos.length;
    m.ejecutar(valida);
    expect(guardado().eventos).toHaveLength(eventos);
    expect(m.estado()!.eventos).toHaveLength(eventos);
  });

  it("RL8. ningún incremento de la revisión global", () => {
    const { m, valida } = retroceso();
    const revision = guardado().revision;
    m.ejecutar(valida);
    expect(guardado().revision).toBe(revision);
    expect(m.estado()!.revision).toBe(revision);
  });

  it("RL9. se conservan el identificador y el comando ORIGINAL (aunque el reenvío traiga otro instante)", () => {
    const { m, valida, mover } = retroceso();
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    const r = m.ejecutar({ ...valida, instante: DIA5_TARDE });
    expect(r).toMatchObject({ estado: "aplicado", aplicado: { comando: { id: "cmd_rl_op" } } });
    expect((r as { aplicado: { comando: unknown } }).aplicado.comando).toEqual(valida);
  });

  it("RL10. el mismo identificador con datos diferentes se rechaza sin escrituras", () => {
    const { m, valida, mover, cuenta } = retroceso();
    m.ejecutar(valida);
    const antes = cuenta.llamadas;
    expect(m.ejecutar({ ...valida, datos: { campos: { localidad: "Otra" } } })).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    mover(DIA5_TARDE);
    expect(m.ejecutar({ ...valida, revisionEsperada: 2 })).toMatchObject({ codigo: "id-reutilizado" });
    expect(cuenta.llamadas).toBe(antes);
    expect(m.ejecutar(valida)).toMatchObject({ estado: "aplicado" }); // el original sigue disponible
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-23: recuperación", () => {
  it("RL11. al corregirse el reloj, el reintento se revalida y se aplica", () => {
    const { m, valida, mover } = retroceso();
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    expect(m.ejecutar(valida)).toMatchObject({ estado: "aplicado", repetido: false, aplicado: { comando: { id: "cmd_rl_op" } } });
    expect(orgDe(m, 6).localidad).toBe("Florida");
  });

  it("RL12. un único efecto confirmado", () => {
    const { m, valida, mover, cuenta } = retroceso();
    const antes = { ...cuenta };
    m.ejecutar(valida);
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    m.ejecutar(valida);
    m.ejecutar(valida);
    expect(guardado().eventos.filter((e) => e.comandoId === "cmd_rl_op")).toHaveLength(1);
    expect(cuenta).toEqual({ llamadas: antes.llamadas + 1, completadas: antes.completadas + 1 });
  });

  it("RL13. repetir después de aplicarse no escribe", () => {
    const { m, valida, mover, cuenta } = retroceso();
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    m.ejecutar(valida);
    const antes = cuenta.llamadas;
    expect(m.ejecutar(valida)).toMatchObject({ estado: "aplicado", repetido: true });
    expect(cuenta.llamadas).toBe(antes);
  });

  it("RL14. tras recargar se conserva el resultado aplicado", () => {
    const { m, valida, mover, cuenta, abrir } = retroceso();
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    const r1 = m.ejecutar(valida);
    const antes = cuenta.llamadas;
    expect(abrir().ejecutar(valida)).toMatchObject({ estado: "aplicado", repetido: true, aplicado: (r1 as { aplicado: unknown }).aplicado });
    expect(cuenta.llamadas).toBe(antes);
  });

  it("RL15. los antecedentes pendientes se conservan durante la incidencia y se incorporan después", () => {
    const { m, valida, mover, fallarProximas } = retroceso();
    mover(DIA5); // antes del retroceso, un rechazo cuyo registro falla
    fallarProximas(1);
    m.ejecutar(cmd("cmd_rl15", "cambiar-etapa", O(6), 1, { etapa: "consulta" }));
    expect(m.rechazosPendientes()).toBe(1);
    mover(DIA4);
    expect(m.ejecutar(valida).estado).toBe("reloj-incompatible");
    expect(m.rechazosPendientes()).toBe(1);
    expect(tecnicos(guardado())).toEqual([]);
    mover(DIA5_TARDE);
    expect(m.ejecutar(valida).estado).toBe("aplicado");
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rl15"]);
    expect(m.rechazosPendientes()).toBe(0);
  });

  it("RL16. compatibilidad con R-8 (contacto tras medianoche) y R-16 (incorporación) después de la incidencia", () => {
    const { m, valida, mover, fallarProximas } = retroceso();
    m.ejecutar(valida); // en espera
    // R-8: 23:59 del día 5 → fallo → 00:01 del día 6 → reintento con la fecha original.
    mover("2026-12-06T02:59:00.000Z");
    const contacto = cmd("cmd_rl16_c", "registrar-contacto", O(3), 1, { fecha: "2026-12-05" }, "act_operacion", "2026-12-06T02:59:00.000Z");
    fallarProximas(1);
    expect(m.ejecutar(contacto).estado).toBe("fallo-persistencia");
    mover("2026-12-06T03:01:00.000Z");
    expect(m.ejecutar(contacto)).toMatchObject({ estado: "aplicado" });
    expect(orgDe(m, 3).fechaUltimoContacto).toBe("2026-12-05");
    // R-16: un rechazo pendiente viaja en la siguiente escritura (la operación que estaba en espera).
    fallarProximas(1);
    m.ejecutar(cmd("cmd_rl16_r", "cambiar-etapa", O(4), 1, { etapa: "en-pausa" }, "act_auditor"));
    expect(m.ejecutar(valida)).toMatchObject({ estado: "aplicado" });
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rl16_r"]);
  });

  it("RL17. conflicto de versión durante la recuperación: cero escrituras", () => {
    const { m, valida, mover, cuenta } = retroceso();
    m.ejecutar(valida);
    mover(DIA5_TARDE);
    expect(m.ejecutar(editar("cmd_rl17_otra", 6, 1, { contactoRol: "Tesorería" })).estado).toBe("aplicado");
    const antes = cuenta.llamadas;
    const copia = crudo();
    const r = m.ejecutar(valida);
    expect(r).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 1, versionActual: 2 } });
    expect(m.ejecutar(valida)).toBe(r);
    expect(cuenta.llamadas).toBe(antes);
    expect(crudo()).toBe(copia);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-23: no oculta errores reales", () => {
  /** Regla de PRUEBA (aislada, pasada por la opción `reglas` del motor): produce una etapa inexistente. */
  const contactoRoto: ReglaComando = (ctx) => {
    const r = (REGLAS["registrar-contacto"] as ReglaComando)(ctx);
    if (!r.ok) return r;
    return { ok: true, efectos: r.efectos.map((e) => ({ ...e, estadoNuevo: { ...e.estadoNuevo, etapa: "inventada" } as unknown as typeof e.estadoNuevo })) };
  };

  it("RL18. un error real de integridad NO se confunde con el reloj: sigue siendo rechazo definitivo", () => {
    const { m, mover } = retroceso({ ...REGLAS, "registrar-contacto": contactoRoto });
    const c = cmd("cmd_rl18", "registrar-contacto", O(6), 1, { fecha: "2026-12-04" });
    const r = m.ejecutar(c);
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(r.estado).not.toBe("reloj-incompatible");
    // Con el reloj correcto, el mismo error también es definitivo.
    mover(DIA5_TARDE);
    expect(m.ejecutar(cmd("cmd_rl18b", "registrar-contacto", O(6), 1, { fecha: "2026-12-05" }))).toMatchObject({ codigo: "regla-incumplida" });
  });

  it("RL19. una regla comercial incumplida durante el retroceso sigue siendo un rechazo de regla", () => {
    const { m } = retroceso();
    const r = m.ejecutar(cmd("cmd_rl19", "cambiar-etapa", O(6), 1, { etapa: "consulta" }));
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida", detalle: "La organización ya está en Consulta." });
    // Sin reloj incompatible, una validación que falla por fecha propia de la operación tampoco es «recuperable».
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(DIA4))));
    const p = instrumentado();
    const n = crearMotor({ adaptador: p.adaptador, reloj: relojFijo(DIA4) });
    expect(n.ejecutar(cmd("cmd_rl19b", "registrar-contacto", O(6), 1, { fecha: "2026-12-05" }))).toMatchObject({ estado: "rechazado" });
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.2 · R-23: interfaz y arranque", () => {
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

  it("RL20. la interfaz conserva el borrador, muestra el mensaje y solo reintenta a pedido, con el mismo comando", () => {
    const { reloj, mover } = relojMovil(DIA5);
    const agenda = crearAgenda({ reloj });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    act(() => {
      expect(agenda.ejecutar(cmd("cmd_rl20_c", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
    });
    // Un rechazo pendiente, para comprobar que convive con el aviso de pendientes.
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => {
      agenda.ejecutar(cmd("cmd_rl20_r", "cambiar-etapa", O(6), 1, { etapa: "consulta" }, "act_operacion", DIA5));
    });
    mover(DIA4); // el reloj del dispositivo retrocede
    const ejecutar = vi.spyOn(agenda, "ejecutar");
    clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${idOrganizacionSemilla(6)}"]`));
    clic(boton(c, "Editar datos"));
    escribir(c.querySelector<HTMLInputElement>("#editar-localidad")!, "Florida");
    const escrituras = setItem.mock.calls.length;
    act(() => c.querySelector<HTMLFormElement>("form")!.requestSubmit());
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar.mock.results[0].value).toMatchObject({ estado: "reloj-incompatible" });
    const aviso = c.querySelector("[data-reloj-incompatible]")!;
    expect(aviso.getAttribute("role")).toBe("alert");
    expect(aviso.textContent).toContain(
      "La fecha del dispositivo no coincide con los datos guardados. Revisá la fecha y la hora y probá de nuevo. No se modificaron los datos.",
    );
    expect(aviso.textContent).toContain("Lo que escribiste sigue acá.");
    expect(c.querySelector<HTMLInputElement>("#editar-localidad")!.value).toBe("Florida");
    expect(c.textContent).not.toContain("Guardamos los cambios");
    expect(setItem.mock.calls.length).toBe(escrituras);
    expect(c.querySelector("[data-rechazos-pendientes]")).not.toBeNull(); // convive con el aviso de pendientes
    const reintentar = boton(c, "Probá de nuevo")!;
    expect(reintentar.tabIndex).toBe(0); // alcanzable con el teclado
    // Sin reintentos automáticos: pasa el tiempo y no se envía nada hasta que la persona lo pide.
    mover(DIA5_TARDE);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    clic(reintentar);
    expect(ejecutar).toHaveBeenCalledTimes(2);
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]); // mismo id, instante y datos
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "aplicado" });
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))!.localidad).toBe("Florida");
    expect(c.querySelector("[data-rechazos-pendientes]")).toBeNull(); // el pendiente viajó en esa escritura
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
  });

  it("RL20b. «Registrar contacto» en la ficha: mismo mensaje y «Probá de nuevo» explícito con el mismo comando", () => {
    const { reloj, mover } = relojMovil(DIA5);
    const agenda = crearAgenda({ reloj });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    act(() => {
      agenda.ejecutar(cmd("cmd_rl20b_c", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5));
    });
    mover(DIA4);
    const ejecutar = vi.spyOn(agenda, "ejecutar");
    clic(c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${idOrganizacionSemilla(6)}"]`));
    const ficha = () => c.querySelector("[data-ficha]")!;
    clic(ficha().querySelector('[data-accion="registrar-contacto"]'));
    expect(ejecutar.mock.results[0].value).toMatchObject({ estado: "reloj-incompatible" });
    expect(ficha().querySelector("[data-reloj-incompatible]")?.textContent).toContain("Revisá la fecha y la hora y probá de nuevo.");
    expect(ficha().textContent).not.toContain("Contacto registrado");
    const reintentar = [...ficha().querySelectorAll("button")].find((b) => b.textContent === "Probá de nuevo");
    expect(reintentar).toBeDefined();
    // El contacto lleva la fecha del dispositivo (día 4); con el reloj corregido el motor lo revalida por completo.
    mover(DIA5_TARDE);
    clic(reintentar);
    expect(ejecutar.mock.calls[1][0]).toEqual(ejecutar.mock.calls[0][0]);
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
  });

  it("RL21. con una copia incompatible con el reloj al arrancar: ni se sobrescribe ni se vuelve a sembrar", () => {
    // Copia válida del día 5 (contacto con fecha 5) …
    const m = crearMotor({ adaptador: adaptadorLocalStorage, reloj: relojFijo(DIA5) });
    expect(m.ejecutar(cmd("cmd_rl21", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
    const copia = crudo();
    setItem.mockClear();
    // … y la aplicación arranca con el reloj en el día 4.
    const agenda = crearAgenda({ reloj: relojFijo(DIA4) });
    act(() => agenda.iniciar());
    expect(agenda.instantanea()).toEqual({ fase: "no-utilizable", motivo: "invalida" });
    expect(setItem).not.toHaveBeenCalled();
    expect(crudo()).toBe(copia);
    expect(Object.keys(window.localStorage)).toEqual([CLAVE_PERSISTENCIA]);
    expect(agenda.ejecutar(editar("cmd_rl21b", 6, 1, { localidad: "X" }))).toMatchObject({ estado: "no-disponible" });
    expect(setItem).not.toHaveBeenCalled();
    // Corregido el reloj, una nueva carga usa la misma copia, intacta.
    const recuperada = crearAgenda({ reloj: relojFijo(DIA5_TARDE) });
    act(() => recuperada.iniciar());
    expect(recuperada.instantanea().fase).toBe("lista");
    expect(crudo()).toBe(copia);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
// Fase 4.2 · Compatibilidad R-8 + R-23: el reintento de un contacto cuyo guardado falló no se pierde si el reloj
// retrocede por debajo del día del intento original. RR1…RR16 = pruebas 1…16 de la sección 6 del encargo.
describe("Fase 4.2 · R-8 + R-23: reintento de contacto con el reloj atrasado", () => {
  const D5_2359 = "2026-12-06T02:59:00.000Z"; // 23:59 del 5/12 en Montevideo
  const D4 = DIA4;
  const D6 = "2026-12-06T15:00:00.000Z";

  /** Contacto válido el día 5 (organización 6) cuyo guardado falla; después el reloj retrocede al día 4. */
  function contactoFallidoYRetroceso() {
    const inst = instrumentado();
    const tiempo = relojMovil(D5_2359);
    const abrir = (): Motor => crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj });
    const m = abrir();
    const c = cmd("cmd_rr", "registrar-contacto", O(6), 1, { fecha: "2026-12-05" }, "act_operacion", D5_2359);
    inst.fallarProximas(1);
    const r0 = m.ejecutar(c);
    tiempo.mover(D4);
    return { ...inst, ...tiempo, abrir, m, c, r0 };
  }

  it("RR1. el contacto válido falla al guardar (primer intento)", () => {
    const { r0, cuenta, m } = contactoFallidoYRetroceso();
    expect(r0).toEqual({ estado: "fallo-persistencia", comandoId: "cmd_rr", detalle: "Cuota simulada agotada." });
    expect(cuenta).toEqual({ llamadas: 1, completadas: 0 });
    expect(orgDe(m, 6).version).toBe(1);
  });

  it("RR2. después el reloj retrocede por debajo del día del intento", () => {
    const { m } = contactoFallidoYRetroceso();
    expect(m.estado()).not.toBeNull();
    expect(new Date(D4) < new Date(D5_2359)).toBe(true);
  });

  it("RR3. el reintento durante el retroceso da un resultado recuperable", () => {
    const { m, c } = contactoFallidoYRetroceso();
    expect(m.ejecutar(c)).toEqual({
      estado: "reloj-incompatible",
      comandoId: "cmd_rr",
      detalle: "La fecha del dispositivo (2026-12-04) es anterior a la del intento original (2026-12-05). No se modificó nada.",
      fechaDispositivo: "2026-12-04",
      fechaReferencia: "2026-12-05",
    });
  });

  it("RR4. se conservan el comando y el identificador (memoria de R-8 intacta)", () => {
    const { m, c, mover } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    m.ejecutar({ ...c, instante: D4 }); // mismos datos, otro instante
    mover(D6);
    const r = m.ejecutar(c);
    expect((r as { aplicado: { comando: unknown } }).aplicado.comando).toEqual(c);
  });

  it("RR5. cero escrituras durante la incompatibilidad", () => {
    const { m, c, cuenta } = contactoFallidoYRetroceso();
    const copia = crudo();
    m.ejecutar(c);
    m.ejecutar(c);
    expect(cuenta).toEqual({ llamadas: 1, completadas: 0 });
    expect(crudo()).toBe(copia);
  });

  it("RR6. ningún rechazo definitivo por la incompatibilidad temporal", () => {
    const { m, c } = contactoFallidoYRetroceso();
    const r = m.ejecutar(c);
    expect(r.estado).not.toBe("rechazado");
    expect(m.rechazosPendientes()).toBe(0);
    expect(tecnicos(guardado())).toEqual([]);
  });

  it("RR7. el reloj se corrige (mismo día o día siguiente)", () => {
    const a = contactoFallidoYRetroceso();
    a.m.ejecutar(a.c);
    a.mover("2026-12-06T02:59:30.000Z"); // de vuelta al 5/12
    expect(a.m.ejecutar(a.c)).toMatchObject({ estado: "aplicado" });
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(DIA4))));
    const b = contactoFallidoYRetroceso();
    b.m.ejecutar(b.c);
    b.mover(D6); // ya es el 6/12: rige R-8 (día de referencia del intento)
    expect(b.m.ejecutar(b.c)).toMatchObject({ estado: "aplicado" });
  });

  it("RR8. el reintento se aplica con los datos originales (fecha del intento)", () => {
    const { m, c, mover } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    mover(D6);
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: false });
    expect(orgDe(m, 6).fechaUltimoContacto).toBe("2026-12-05");
    expect(guardado().eventos.at(-1)).toMatchObject({ comandoId: "cmd_rr", instante: D6 });
  });

  it("RR9. un único evento confirmado", () => {
    const { m, c, mover, cuenta } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    m.ejecutar(c);
    mover(D6);
    m.ejecutar(c);
    m.ejecutar(c);
    expect(guardado().eventos.filter((e) => e.comandoId === "cmd_rr")).toHaveLength(1);
    expect(cuenta).toEqual({ llamadas: 2, completadas: 1 });
  });

  it("RR10. repetir después de aplicarse no escribe", () => {
    const { m, c, mover, cuenta } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    mover(D6);
    m.ejecutar(c);
    const antes = cuenta.llamadas;
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: true });
    expect(cuenta.llamadas).toBe(antes);
  });

  it("RR11. tras recargar, el resultado aplicado es idempotente", () => {
    const { m, c, mover, cuenta, abrir } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    mover(D6);
    const r1 = m.ejecutar(c);
    const antes = cuenta.llamadas;
    expect(abrir().ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: true, aplicado: (r1 as { aplicado: unknown }).aplicado });
    expect(cuenta.llamadas).toBe(antes);
  });

  it("RR12. los comandos NUEVOS con fechas inválidas se siguen rechazando (no heredan la excepción)", () => {
    const { m, c } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    // Con el reloj en el día 4: un contacto NUEVO con fecha 5 es futuro → datos inválidos (definitivo).
    expect(m.ejecutar({ ...c, id: "cmd_rr12_nuevo" })).toMatchObject({ estado: "rechazado", codigo: "datos-invalidos" });
    // Y un contacto nuevo con fecha anterior a hoy, también.
    expect(m.ejecutar(cmd("cmd_rr12_ayer", "registrar-contacto", O(6), 1, { fecha: "2026-12-03" }))).toMatchObject({ codigo: "regla-incumplida" });
    expect(orgDe(m, 6).version).toBe(1);
  });

  it("RR13. reutilizar el identificador con otros datos se rechaza sin escrituras", () => {
    const { m, c, cuenta, mover } = contactoFallidoYRetroceso();
    m.ejecutar(c);
    const antes = cuenta.llamadas;
    expect(m.ejecutar({ ...c, datos: { fecha: "2026-12-04" } })).toMatchObject({ codigo: "id-reutilizado" });
    mover(D6);
    expect(m.ejecutar({ ...c, revisionEsperada: 2 })).toMatchObject({ codigo: "id-reutilizado" });
    expect(cuenta.llamadas).toBe(antes);
    expect(m.ejecutar(c)).toMatchObject({ estado: "aplicado" });
  });

  it("RR14. conflicto de versión durante la recuperación: cero escrituras (la revisión esperada se sigue comprobando)", () => {
    const { m, c, mover, cuenta } = contactoFallidoYRetroceso();
    // Con el reloj atrasado, un cambio ajeno sobre la misma organización (la copia confirmada sigue siendo válida el día 4).
    expect(m.ejecutar(editar("cmd_rr14_ajeno", 6, 1, { localidad: "Paysandú" })).estado).toBe("aplicado");
    const antes = cuenta.llamadas;
    const r = m.ejecutar(c);
    expect(r).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 1, versionActual: 2 } });
    mover(D6);
    expect(m.ejecutar(c)).toBe(r);
    expect(cuenta.llamadas).toBe(antes);
  });

  it("RR16. compatibilidad con los antecedentes pendientes de R-16", () => {
    const { m, c, mover, fallarProximas } = contactoFallidoYRetroceso();
    fallarProximas(1);
    m.ejecutar(cmd("cmd_rr16", "cambiar-etapa", O(4), 1, { etapa: "en-pausa" }, "act_auditor"));
    expect(m.rechazosPendientes()).toBe(1);
    expect(m.ejecutar(c).estado).toBe("reloj-incompatible");
    expect(m.rechazosPendientes()).toBe(1);
    mover(D6);
    expect(m.ejecutar(c).estado).toBe("aplicado");
    expect(tecnicos(guardado()).map((a) => a.comando.id)).toEqual(["cmd_rr16"]);
    expect(m.rechazosPendientes()).toBe(0);
  });

  it("RR17. no oculta errores reales: integridad defectuosa en el reintento y organización archivada entretanto", () => {
    // a) Regla de PRUEBA aislada: válida en el primer intento; en el reintento produce una etapa inexistente.
    let llamadas = 0;
    const regla: ReglaComando = (ctx) => {
      const r = (REGLAS["registrar-contacto"] as ReglaComando)(ctx);
      if (!r.ok || ++llamadas === 1) return r;
      return { ok: true, efectos: r.efectos.map((e) => ({ ...e, estadoNuevo: { ...e.estadoNuevo, etapa: "inventada" } as unknown as typeof e.estadoNuevo })) };
    };
    const inst = instrumentado();
    const tiempo = relojMovil(D5_2359);
    const m = crearMotor({ adaptador: inst.adaptador, reloj: tiempo.reloj, reglas: { ...REGLAS, "registrar-contacto": regla } });
    const c = cmd("cmd_rr17", "registrar-contacto", O(6), 1, { fecha: "2026-12-05" }, "act_operacion", D5_2359);
    inst.fallarProximas(1);
    expect(m.ejecutar(c).estado).toBe("fallo-persistencia");
    tiempo.mover(D4);
    expect(m.ejecutar(c)).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    // b) Referencias y estado vigente: la organización se archiva mientras el reloj está atrasado.
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(relojFijo(DIA4))));
    const b2 = contactoFallidoYRetroceso();
    expect(b2.m.ejecutar(cmd("cmd_rr17_arch", "archivar-organizacion", O(6), 1, {})).estado).toBe("aplicado");
    expect(b2.m.ejecutar({ ...b2.c, revisionEsperada: 1 })).toMatchObject({ estado: "rechazado" });
    expect(b2.m.ejecutar(b2.c).estado).toBe("rechazado");
  });

  it("RR15. interfaz: borrador conservado, aviso del reloj y recuperación con el mismo comando", () => {
    const { reloj, mover } = relojMovil(D5_2359);
    const agenda = crearAgenda({ reloj });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const raiz = createRoot(c);
    act(() => raiz.render(<StrictMode><App agenda={agenda} /></StrictMode>));
    desmontar = () => act(() => raiz.unmount());
    entrar(c, { perfil: "operacion" });
    const ejecutar = vi.spyOn(agenda, "ejecutar");
    const nombreAcc = (el: Element) => el.textContent?.trim();
    act(() => (c.querySelector(`[aria-label="Etapas de la relación"] [data-abrir-org="${idOrganizacionSemilla(6)}"]`) as HTMLElement).click());
    const ficha = () => c.querySelector("[data-ficha]")!;
    setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    act(() => (ficha().querySelector('[data-accion="registrar-contacto"]') as HTMLElement).click());
    expect(ficha().querySelector('[role="alert"]')?.textContent).toBe("No pudimos guardar el contacto. Probá de nuevo.");
    mover(D4); // el reloj retrocede
    const escrituras = setItem.mock.calls.length;
    const probar = () => [...ficha().querySelectorAll("button")].find((b) => nombreAcc(b) === "Probá de nuevo")!;
    act(() => probar().click());
    expect(ejecutar.mock.results[1].value).toMatchObject({ estado: "reloj-incompatible" });
    expect(ficha().querySelector("[data-reloj-incompatible]")?.textContent).toContain("Revisá la fecha y la hora y probá de nuevo.");
    expect(ficha().textContent).not.toContain("Contacto registrado");
    expect(setItem.mock.calls.length).toBe(escrituras);
    expect(probar()).toBeDefined(); // el reintento sigue disponible (sin reintentos automáticos)
    mover(D6); // el reloj se corrige
    expect(ejecutar).toHaveBeenCalledTimes(2);
    act(() => probar().click());
    expect(ejecutar.mock.calls[2][0]).toEqual(ejecutar.mock.calls[0][0]); // mismo id, instante y fecha
    expect(ejecutar.mock.results[2].value).toMatchObject({ estado: "aplicado" });
    expect(c.textContent).toContain("Contacto registrado con la fecha en que lo intentaste: 05/12/2026.");
    expect(guardado().organizaciones.find((o) => o.id === idOrganizacionSemilla(6))!.fechaUltimoContacto).toBe("2026-12-05");
  });
});
