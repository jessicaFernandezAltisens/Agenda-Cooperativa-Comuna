// @vitest-environment jsdom
/**
 * Fase 4.4 · Copias de seguridad JSON: generación, validación previa y restauración.
 *
 * Fixtures sintéticas aisladas (sin modificar el catálogo de la semilla):
 * - `copiaRica()`: la semilla (eventos, comandos y un antecedente sintético) más operaciones reales del motor sobre un
 *   adaptador en memoria: una edición, un cambio de nombre, un archivo y un rechazo registrado (antecedente técnico).
 * - `copiaV1()`: formato v1 con una organización archivada y una propuesta con decisión.
 * - `estadoVacio()`: copia válida vacía.
 * Almacenamiento: localStorage de jsdom con espía sobre `setItem` y una clave ajena («otra-app:datos») que no se toca.
 * RS1…RS45 = pruebas 1…45 de la sección 11 del encargo.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { CLAVE_DEMO } from "@/config/acceso";
import type { PerfilId } from "@/config/perfiles";
import { crearAgenda, type Agenda, type RestauracionPreparada } from "@/estado/agenda";
import { analizarCopia, generarCopia, nombreDeCopia } from "@/lib/copias";
import { migrarV1aV2 } from "@/lib/migracion";
import { CLAVE_PERSISTENCIA, estadoVacio, guardarRestauracion } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import { crearMotor } from "@/motor/motor";
import { relojFijo, type Reloj } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria } from "./apoyoMotor";
import { cerrarSesion, entrar } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Envoltorio transparente: registra los motores que crea la agenda para comprobar que el anterior queda desconectado.
const motoresCreados = vi.hoisted(() => [] as { ejecutar(c: unknown): { estado: string } }[]);
vi.mock("@/motor/motor", async (original) => {
  const m = await original<typeof import("@/motor/motor")>();
  return {
    ...m,
    crearMotor: (o: Parameters<typeof m.crearMotor>[0]) => {
      const motor = m.crearMotor(o);
      motoresCreados.push(motor);
      return motor;
    },
  };
});
const DIA4 = "2026-12-04T15:00:00.000Z"; // 12:00 del 4/12 en Montevideo
const DIA5 = "2026-12-05T15:00:00.000Z";
const HOY = "2026-12-04";
const RELOJ = relojFijo(DIA4);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;

function relojMovil(inicio = DIA4) {
  let t = new Date(inicio);
  const reloj: Reloj = { ahora: () => new Date(t) };
  return { reloj, mover: (i: string) => (t = new Date(i)) };
}
const O = (n: number) => ({ tipo: "organizacion", id: idOrganizacionSemilla(n) });
const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: unknown, actor = "act_operacion", instante = DIA4): Copia => ({
  id, tipo, entidad, actor, instante, revisionEsperada: rev, datos,
});
const editar = (id: string, n: number, rev: number, campos: Copia) => cmd(id, "editar-organizacion", O(n), rev, { campos });
const NOMBRE_RESTAURADO = "Sindicato Restaurado (ejemplo)";

/** La semilla + operaciones reales del motor (en memoria): historial, comandos, archivo y rechazo registrado. */
function copiaRica(): PersistenciaV2 {
  const { adaptador } = adaptadorEnMemoria(generarSemilla(RELOJ));
  let n = 0;
  const m = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento: () => `evt_rs_${++n}` as never });
  expect(m.ejecutar(editar("cmd_rs_editar", 6, 1, { localidad: "Florida" })).estado).toBe("aplicado");
  expect(m.ejecutar(editar("cmd_rs_nombre", 1, 1, { nombre: NOMBRE_RESTAURADO })).estado).toBe("aplicado");
  expect(m.ejecutar(cmd("cmd_rs_archivar", "archivar-organizacion", O(9), 1, {})).estado).toBe("aplicado");
  expect(m.ejecutar(cmd("cmd_rs_rechazo", "cambiar-etapa", O(5), 1, { etapa: "consulta" })).estado).toBe("rechazado");
  return JSON.parse(adaptador.crudo()!);
}

function copiaV1(): Copia {
  return {
    schemaVersion: 1,
    organizaciones: [
      { id: "org_rs_a", version: 2, nombre: "Cooperativa Respaldada (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Durazno", contactoRol: "Presidencia",
        areaTrabajo: "formacion", etapa: "propuesta-enviada", fechaUltimoContacto: "2026-11-20", creadaEn: "2026-09-01T12:00:00.000Z", archivadaEn: null },
      { id: "org_rs_b", version: 3, nombre: "Gremial Archivada (ejemplo)", tipo: "gremial", localidad: null, contactoRol: "Tesorería",
        areaTrabajo: "investigacion", etapa: "en-pausa", fechaUltimoContacto: "2026-10-05", creadaEn: "2026-08-15T12:00:00.000Z", archivadaEn: "2026-11-15T12:00:00.000Z" },
    ],
    propuestas: [
      { id: "prp_rs_a", version: 2, organizacionId: "org_rs_a", creadaPor: "act_operacion", creadaEn: "2026-10-01T12:00:00.000Z",
        revisiones: [
          { id: "rpc_rs_1", numero: 1, revisionAnteriorId: null, importe: { moneda: "UYU", centesimos: 1234567 }, creadaPor: "act_operacion",
            creadaEn: "2026-10-01T12:00:00.000Z", decision: { estado: "rechazada", registradaPor: "act_revisor", registradaEn: "2026-10-10T12:00:00.000Z", motivo: "Fuera de presupuesto" } },
        ] },
    ],
    solicitudes: [],
  };
}

// ── Almacenamiento y montaje ─────────────────────────────────────────────────────────────────────────────────
let setItem: ReturnType<typeof vi.spyOn>;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = (): PersistenciaV2 => JSON.parse(crudo()!);
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
const todasLasEscrituras = () => setItem.mock.calls.length;
let desmontar: () => void = () => {};
const descargas: { nombre: string; blob: Blob }[] = [];

function guardar(texto: string) {
  window.localStorage.setItem(CLAVE_PERSISTENCIA, texto);
  setItem.mockClear();
}
beforeEach(() => {
  motoresCreados.length = 0;
  window.localStorage.clear(); // limpieza de la prueba; la app nunca usa clear()
  window.localStorage.setItem("otra-app:datos", "intacto");
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(RELOJ)));
  setItem = vi.spyOn(Storage.prototype, "setItem");
  descargas.length = 0;
  let ultimo: Blob | null = null;
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((b: Blob) => ((ultimo = b), "blob:prueba")) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    descargas.push({ nombre: this.download, blob: ultimo! });
  });
});
afterEach(() => {
  desmontar();
  desmontar = () => {};
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});
const fallarUnaVez = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });

function agendaIniciada(reloj: Reloj = RELOJ): Agenda {
  const a = crearAgenda({ reloj });
  a.iniciar();
  setItem.mockClear();
  return a;
}
function preparada(a: Agenda, texto: string, actor = "act_operacion"): RestauracionPreparada {
  const r = a.prepararRestauracion(texto, actor);
  if (r.estado !== "preparada") throw new Error(`No preparada: ${JSON.stringify(r)}`);
  return r.preparada;
}
const SI = { confirmada: true } as const;
const lista = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error(`Fase ${f.fase}`);
  return f;
};

function montar(agenda: Agenda, perfil: PerfilId = "operacion") {
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  act(() =>
    root.render(
      <StrictMode>
        <App agenda={agenda} />
      </StrictMode>,
    ),
  );
  desmontar = () => act(() => root.unmount());
  entrar(c, { clave: CLAVE_DEMO, perfil });
  return c;
}
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("No está el control");
  act(() => (el as HTMLElement).click());
};
const boton = (c: HTMLElement, texto: string) => [...c.querySelectorAll("button")].find((b) => b.textContent?.trim() === texto);
const irACopias = (c: HTMLElement) => pulsar(c.querySelector("[data-ir-copias]"));

async function esperar(condicion: () => boolean) {
  for (let i = 0; i < 50 && !condicion(); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2));
    });
  }
  expect(condicion()).toBe(true);
}
async function elegirArchivo(c: HTMLElement, texto: string, nombre = "copia.json") {
  const entrada = c.querySelector<HTMLInputElement>("#archivo-copia");
  if (!entrada) throw new Error("No está la selección de archivo");
  Object.defineProperty(entrada, "files", { configurable: true, value: [new File([texto], nombre, { type: "application/json" })] });
  await act(async () => {
    entrada.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar(() => !!c.querySelector("[data-resumen-copia], [data-copia-invalida], [data-aviso-restauracion]"));
}
function confirmarYRestaurar(c: HTMLElement) {
  pulsar(c.querySelector("#confirmar-restauracion"));
  pulsar(c.querySelector("[data-confirmar-restauracion]"));
}
const leerBlob = (b: Blob) =>
  new Promise<string>((ok) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.readAsText(b);
  });

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Generación de la copia JSON", () => {
  it("RS1. genera una copia JSON válida del formato vigente, con nombre identificable por la fecha", () => {
    const texto = generarCopia(copiaRica());
    const datos = JSON.parse(texto);
    expect(datos.schemaVersion).toBe(2);
    expect(validarV2(datos, HOY)).toEqual({ ok: true });
    expect(analizarCopia(texto, HOY)).toMatchObject({ ok: true, resumen: { versionOrigen: 2 } });
    expect(nombreDeCopia("2026-12-04", "2026-12-04T15:07:09.123Z")).toBe("agenda-comuna-copia-2026-12-04-150709.json");
  });

  it("RS2. conserva exactamente el estado confirmado (campos, orden, ids, versiones, importes y fechas)", () => {
    const e = copiaRica();
    const copia = JSON.parse(generarCopia(e));
    expect(copia).toEqual(e);
    expect(Object.keys(copia)).toEqual(["schemaVersion", "revision", "organizaciones", "propuestas", "solicitudes", "eventos", "comandosAplicados", "antecedentesRechazados"]);
    expect(copia.revision).toBe(e.revision);
    expect(copia.propuestas.flatMap((p: Copia) => p.revisiones.map((r: Copia) => r.importe))).toEqual(e.propuestas.flatMap((p) => p.revisiones.map((r) => r.importe)));
  });

  it("RS3. obtener la copia desde la interfaz no escribe nada ni cambia el estado", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    const antes = a.instantanea();
    const texto = crudo();
    setItem.mockClear();
    irACopias(c);
    pulsar(c.querySelector("[data-descargar-copia]"));
    expect(descargas).toHaveLength(1);
    expect(descargas[0].nombre).toBe("agenda-comuna-copia-2026-12-04-150000.json");
    expect(JSON.parse(await leerBlob(descargas[0].blob))).toEqual(lista(a).estado);
    expect(todasLasEscrituras()).toBe(0);
    expect(a.instantanea()).toBe(antes);
    expect(crudo()).toBe(texto);
    expect(c.querySelector("[data-copia-descargada]")?.textContent).toContain("agenda-comuna-copia-2026-12-04-150000.json");
  });

  it("RS4. incluye las organizaciones archivadas", () => {
    const copia = JSON.parse(generarCopia(copiaRica()));
    const archivada = copia.organizaciones.find((o: Copia) => o.id === idOrganizacionSemilla(9));
    expect(archivada.archivadaEn).toBe(DIA4);
    expect(copia.organizaciones).toHaveLength(10);
  });

  it("RS5. conserva las decisiones históricas de propuestas y solicitudes", () => {
    const e = copiaRica();
    const copia = JSON.parse(generarCopia(e));
    expect(copia.propuestas).toEqual(e.propuestas);
    expect(copia.solicitudes).toEqual(e.solicitudes);
    expect(copia.propuestas.flatMap((p: Copia) => p.revisiones.map((r: Copia) => r.decision.estado))).toEqual(
      e.propuestas.flatMap((p) => p.revisiones.map((r) => r.decision.estado)),
    );
    expect(copia.solicitudes.map((s: Copia) => s.decision.estado)).toEqual(e.solicitudes.map((s) => s.decision.estado));
  });

  it("RS6. conserva los eventos y los comandos aplicados", () => {
    const e = copiaRica();
    const copia = JSON.parse(generarCopia(e));
    expect(copia.eventos).toEqual(e.eventos);
    expect(copia.comandosAplicados).toEqual(e.comandosAplicados);
    expect(copia.comandosAplicados.map((x: Copia) => x.comando.id)).toEqual(expect.arrayContaining(["cmd_rs_editar", "cmd_rs_nombre", "cmd_rs_archivar"]));
  });

  it("RS7. conserva los antecedentes rechazados (sintético de la semilla y técnico registrado)", () => {
    const e = copiaRica();
    const copia = JSON.parse(generarCopia(e));
    expect(copia.antecedentesRechazados).toEqual(e.antecedentesRechazados);
    expect(copia.antecedentesRechazados.map((r: Copia) => r.sintetico).sort()).toEqual([false, true]);
    expect(copia.antecedentesRechazados.find((r: Copia) => !r.sintetico).comando.id).toBe("cmd_rs_rechazo");
  });

  it("RS8. no incluye contraseñas, perfiles de sesión, borradores, memorias ni contadores derivados", () => {
    const e = copiaRica();
    const conExtras = { ...e, clave: CLAVE_DEMO, sesion: { perfil: "operacion" }, borradores: [{ nombre: "x" }], sinContacto: 3 } as Copia;
    const texto = generarCopia(conExtras);
    expect(texto).not.toContain(CLAVE_DEMO);
    for (const prohibido of ["sesion", "borrador", "sinContacto", "diasSinContacto", "pendiente\":true"]) expect(texto).not.toContain(prohibido);
    expect(Object.keys(JSON.parse(texto))).toHaveLength(8);
    expect(JSON.parse(texto)).toEqual(e);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Validación previa", () => {
  const rechazada = (texto: string, motivo?: string) => {
    const a = agendaIniciada();
    const antes = crudo();
    const r = a.prepararRestauracion(texto, "act_operacion");
    expect(r.estado).toBe("copia-invalida");
    if (motivo) expect(r).toMatchObject({ motivo });
    expect(escrituras()).toBe(0);
    expect(crudo()).toBe(antes);
    return r;
  };

  it("RS9. una copia v2 válida se restaura", () => {
    const a = agendaIniciada();
    const copia = copiaRica();
    const p = preparada(a, generarCopia(copia));
    expect(p.resumen).toEqual({
      versionOrigen: 2, versionDestino: 2, organizaciones: 10, archivadas: 1, propuestas: copia.propuestas.length, solicitudes: copia.solicitudes.length,
      eventos: copia.eventos.length, comandosAplicados: copia.comandosAplicados.length, antecedentesRechazados: 2, revision: copia.revision,
    });
    expect(a.restaurar(p, "act_operacion", SI)).toEqual({ estado: "restaurada", resumen: p.resumen });
    expect(guardado()).toEqual(copia);
    expect(lista(a)).toMatchObject({ origen: "restaurado", estado: copia });
  });

  it("RS10. una copia v1 válida se restaura mediante la migración existente (validada entera)", () => {
    const a = agendaIniciada();
    const v1 = copiaV1();
    const p = preparada(a, JSON.stringify(v1));
    expect(p.resumen).toMatchObject({ versionOrigen: 1, versionDestino: 2, organizaciones: 2, archivadas: 1, eventos: 0, comandosAplicados: 0, revision: 1 });
    expect(p.candidata).toEqual(migrarV1aV2(v1));
    expect(a.restaurar(p, "act_operacion", SI).estado).toBe("restaurada");
    expect(guardado()).toEqual(migrarV1aV2(v1));
    expect(validarV2(guardado(), HOY)).toEqual({ ok: true });
    expect(v1).toEqual(copiaV1()); // el original no se modificó
  });

  it("RS11. rechaza un JSON truncado", () => {
    const texto = generarCopia(copiaRica());
    rechazada(texto.slice(0, Math.floor(texto.length / 2)), "json-invalido");
  });

  it("RS12. rechaza una versión desconocida", () => {
    rechazada(JSON.stringify({ ...copiaRica(), schemaVersion: 3 }), "formato-desconocido");
    rechazada(JSON.stringify({ organizaciones: [] }), "formato-desconocido");
  });

  it("RS13. rechaza identificadores duplicados (sin descartar el registro repetido)", () => {
    const e = copiaRica() as Copia;
    e.organizaciones.push({ ...e.organizaciones[2], nombre: "Otro nombre (ejemplo)" });
    rechazada(JSON.stringify(e), "ids-duplicados");
  });

  it("RS14. rechaza referencias inexistentes", () => {
    const e = copiaRica() as Copia;
    e.propuestas[0].organizacionId = "org_no_existe";
    rechazada(JSON.stringify(e), "referencia-inexistente");
  });

  it("RS15. rechaza eventos inconsistentes", () => {
    const e = copiaRica() as Copia;
    const i = e.eventos.findIndex((x: Copia) => x.comandoId === "cmd_rs_editar");
    e.eventos[i] = { ...e.eventos[i], versionNueva: 7 };
    rechazada(JSON.stringify(e));
    const sinEvento = copiaRica() as Copia;
    sinEvento.eventos = sinEvento.eventos.filter((x: Copia) => x.comandoId !== "cmd_rs_nombre");
    rechazada(JSON.stringify(sinEvento));
  });

  it("RS16. rechaza comandos inconsistentes", () => {
    const e = copiaRica() as Copia;
    const i = e.comandosAplicados.findIndex((x: Copia) => x.comando.id === "cmd_rs_editar");
    e.comandosAplicados[i].comando.datos.campos.localidad = "Rocha"; // ya no coincide con su evento
    rechazada(JSON.stringify(e));
    const repetido = copiaRica() as Copia;
    repetido.comandosAplicados.push(repetido.comandosAplicados[0]);
    rechazada(JSON.stringify(repetido));
  });

  it("RS17. rechaza fechas inválidas", () => {
    const e = copiaRica() as Copia;
    e.organizaciones[3].fechaUltimoContacto = "2026-02-30";
    rechazada(JSON.stringify(e), "fecha-invalida");
    const futura = copiaRica() as Copia;
    futura.organizaciones[3].fechaUltimoContacto = "2026-12-20";
    rechazada(JSON.stringify(futura), "fecha-invalida");
  });

  it("RS18. rechaza campos obligatorios incorrectos", () => {
    const sinNombre = copiaRica() as Copia;
    delete sinNombre.organizaciones[0].nombre;
    rechazada(JSON.stringify(sinNombre), "estructura-incompleta");
    const tipo = copiaRica() as Copia;
    tipo.revision = "7";
    rechazada(JSON.stringify(tipo));
    const sinEventos = copiaRica() as Copia;
    delete sinEventos.eventos;
    rechazada(JSON.stringify(sinEventos), "estructura-incompleta");
  });

  it("RS19. la validación previa (válida o no, v1 o v2) hace cero escrituras", () => {
    const a = agendaIniciada();
    const antes = crudo();
    const textos = [generarCopia(copiaRica()), JSON.stringify(copiaV1()), "{trunc", JSON.stringify({ schemaVersion: 9 }), generarCopia(estadoVacio())];
    for (const t of textos) a.prepararRestauracion(t, "act_operacion");
    expect(todasLasEscrituras()).toBe(0);
    expect(crudo()).toBe(antes);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Confirmación y escritura atómica", () => {
  it("RS20. cancelar no cambia nada", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    irACopias(c);
    const antes = a.instantanea();
    const texto = crudo();
    setItem.mockClear();
    await elegirArchivo(c, generarCopia(copiaRica()));
    expect(c.querySelector("[data-resumen-copia]")).not.toBeNull();
    pulsar(c.querySelector("[data-cancelar-restauracion]"));
    expect(c.querySelector("[data-resumen-copia]")).toBeNull();
    expect(document.activeElement?.id).toBe("archivo-copia");
    expect(todasLasEscrituras()).toBe(0);
    expect(crudo()).toBe(texto);
    expect(a.instantanea()).toBe(antes);
  });

  it("RS21. la confirmación explícita es obligatoria (en la agenda y en la interfaz)", async () => {
    const a = agendaIniciada();
    const p = preparada(a, generarCopia(copiaRica()));
    expect(a.restaurar(p, "act_operacion", { confirmada: false })).toEqual({ estado: "sin-confirmacion" });
    expect(a.restaurar(p, "act_operacion", undefined as never)).toEqual({ estado: "sin-confirmacion" });
    expect(escrituras()).toBe(0);
    const b = crearAgenda({ reloj: RELOJ });
    const c = montar(b);
    irACopias(c);
    setItem.mockClear();
    await elegirArchivo(c, generarCopia(copiaRica()));
    pulsar(c.querySelector("[data-confirmar-restauracion]")); // sin marcar la casilla
    expect(c.querySelector("#confirmar-restauracion-error")?.textContent).toContain("marcá que entendés");
    expect(document.activeElement?.id).toBe("confirmar-restauracion");
    expect(escrituras()).toBe(0);
    expect(lista(b).origen).toBe("existente");
  });

  it("RS22. una restauración correcta hace UNA única escritura efectiva", () => {
    const a = agendaIniciada();
    const p = preparada(a, generarCopia(copiaRica()));
    expect(a.restaurar(p, "act_operacion", SI).estado).toBe("restaurada");
    expect(escrituras()).toBe(1);
    expect(todasLasEscrituras()).toBe(1);
  });

  it("RS23. si el adaptador falla, la copia anterior y el motor anterior quedan intactos (sin éxito)", () => {
    const a = agendaIniciada();
    const antes = a.instantanea();
    const texto = crudo();
    const p = preparada(a, generarCopia(copiaRica()));
    fallarUnaVez();
    expect(a.restaurar(p, "act_operacion", SI)).toEqual({ estado: "fallo-guardado", detalle: "El navegador no permitió guardar." });
    expect(crudo()).toBe(texto);
    expect(a.instantanea()).toBe(antes);
    // El motor anterior sigue operando sobre la copia anterior.
    expect(a.ejecutar(editar("cmd_rs23", 6, 1, { localidad: "Treinta y Tres" })).estado).toBe("aplicado");
    expect(lista(a).generacion).toBe((antes as Copia).generacion);
  });

  it("RS24. tras el fallo se conserva la candidata validada (también en la interfaz)", async () => {
    const a = agendaIniciada();
    const p = preparada(a, generarCopia(copiaRica()));
    const copia = structuredClone(p.candidata);
    fallarUnaVez();
    a.restaurar(p, "act_operacion", SI);
    expect(p.candidata).toEqual(copia);
    expect(Object.isFrozen(p.candidata)).toBe(true);
    const b = crearAgenda({ reloj: RELOJ });
    const c = montar(b);
    irACopias(c);
    await elegirArchivo(c, generarCopia(copiaRica()));
    fallarUnaVez();
    confirmarYRestaurar(c);
    expect(c.querySelector("[data-fallo-restauracion]")?.textContent).toContain("Los datos anteriores siguen como estaban");
    expect(c.querySelector("[data-copia-restaurada]")).toBeNull();
    expect(c.querySelector("[data-resumen-copia]")).not.toBeNull();
    expect(boton(c, "Probar de nuevo")).toBeDefined();
  });

  it("RS25. el reintento explícito se completa (una escritura fallida y una correcta)", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    irACopias(c);
    await elegirArchivo(c, generarCopia(copiaRica()));
    setItem.mockClear();
    fallarUnaVez();
    confirmarYRestaurar(c);
    expect(lista(a).origen).toBe("existente");
    pulsar(boton(c, "Probar de nuevo"));
    expect(escrituras()).toBe(2);
    expect(guardado()).toEqual(copiaRica());
    expect(lista(a).origen).toBe("restaurado");
    expect(c.querySelector("[data-copia-restaurada]")?.textContent).toContain("Restauramos la copia de seguridad");
  });

  it("RS26. antes de escribir se vuelven a comprobar las condiciones y se vuelve a validar la candidata", () => {
    // (a) La copia guardada cambió después de la revisión (otra pestaña): no se escribe.
    const a = agendaIniciada();
    const p = preparada(a, generarCopia(copiaRica()));
    guardar(JSON.stringify({ ...generarSemilla(RELOJ) }, null, 1));
    expect(a.restaurar(p, "act_operacion", SI)).toEqual({ estado: "datos-cambiaron" });
    expect(escrituras()).toBe(0);
    // (b) Revalidación con la fecha de AHORA: una candidata válida el día 5 deja de serlo si el reloj vuelve al 4.
    const t = relojMovil(DIA5);
    window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(generarSemilla(RELOJ)));
    const b = agendaIniciada(t.reloj);
    const delDia5 = copiaRica() as Copia;
    delDia5.organizaciones[3].fechaUltimoContacto = "2026-12-05";
    const q = preparada(b, JSON.stringify(delDia5));
    t.mover(DIA4);
    expect(b.restaurar(q, "act_operacion", SI)).toMatchObject({ estado: "copia-invalida", motivo: "fecha-invalida" });
    expect(escrituras()).toBe(0);
    // (c) Escritura protegida: sin el texto esperado, la ruta de restauración no escribe.
    expect(guardarRestauracion(copiaRica(), "otro texto", HOY)).toMatchObject({ ok: false, motivo: "copia-protegida" });
    expect(escrituras()).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Recuperación, motor y estado", () => {
  it("RS27. se puede restaurar desde una copia local dañada (sin crear motor sobre ella)", async () => {
    guardar("{corrupta");
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    expect(a.instantanea()).toEqual({ fase: "no-utilizable", motivo: "invalida" });
    expect(a.ejecutar(editar("cmd_rs27", 6, 1, { localidad: "X" })).estado).toBe("no-disponible");
    expect(c.querySelector("[data-recuperar-con-copia] #archivo-copia")).not.toBeNull();
    await elegirArchivo(c, generarCopia(copiaRica()));
    expect(crudo()).toBe("{corrupta"); // no se borra antes de guardar la válida
    expect(c.querySelector("[data-advertencia-sustitucion]")?.textContent).toContain("solo si la copia se guarda bien");
    confirmarYRestaurar(c);
    expect(guardado()).toEqual(copiaRica());
    expect(lista(a).origen).toBe("restaurado");
    expect(c.querySelector("[data-copia-restaurada]")).not.toBeNull();
    expect(c.querySelector(`[data-abrir-org="${idOrganizacionSemilla(1)}"]`)?.textContent).toContain(NOMBRE_RESTAURADO);
  });

  it("RS28. nunca vuelve a cargar la semilla (ni al restaurar ni al rechazar)", () => {
    guardar('{"schemaVersion":7}');
    const a = agendaIniciada();
    expect(a.prepararRestauracion("{mal", "act_operacion").estado).toBe("copia-invalida");
    expect(crudo()).toBe('{"schemaVersion":7}');
    expect(escrituras()).toBe(0);
    expect(a.restaurar(preparada(a, generarCopia(estadoVacio())), "act_operacion", SI).estado).toBe("restaurada");
    expect(guardado()).toEqual(estadoVacio());
    expect(lista(a).estado.organizaciones).toHaveLength(0);
    expect(escrituras()).toBe(1);
  });

  it("RS29. conserva las otras claves del navegador y no crea claves nuevas", () => {
    const a = agendaIniciada();
    a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI);
    expect(window.localStorage.getItem("otra-app:datos")).toBe("intacto");
    expect(window.localStorage.length).toBe(2);
    expect(new Set(setItem.mock.calls.map(([k]) => k))).toEqual(new Set([CLAVE_PERSISTENCIA]));
  });

  it("RS30. el estado React se actualiza con los datos restaurados (pizarrón, contadores y aviso)", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    expect(c.querySelector("[data-total-activas]")?.textContent).toContain("10 organizaciones activas");
    irACopias(c);
    await elegirArchivo(c, generarCopia(copiaRica()));
    confirmarYRestaurar(c);
    expect(c.querySelector('[data-vista="copias"]')).toBeNull(); // el panel se volvió a montar en el pizarrón
    expect(c.querySelector("[data-total-activas]")?.textContent).toContain("9 organizaciones activas");
    expect(c.querySelector("[data-ir-archivadas]")?.textContent).toContain("(1)");
    expect(c.querySelector(`[data-abrir-org="${idOrganizacionSemilla(1)}"]`)?.textContent).toContain(NOMBRE_RESTAURADO);
    expect(document.activeElement?.hasAttribute("data-copia-restaurada")).toBe(true);
  });

  it("RS31. el motor se sustituye de forma segura: el anterior ya no confirma nada y el nuevo opera sobre la copia", () => {
    const a = agendaIniciada();
    const g = lista(a).generacion;
    const anterior = motoresCreados.at(-1)!; // el motor operativo de la agenda antes de restaurar
    const notificaciones: number[] = [];
    a.suscribir(() => notificaciones.push(1));
    a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI);
    const f = lista(a);
    expect(f.generacion).toBe(g + 1);
    expect(notificaciones).toHaveLength(1);
    expect(f.estado).toEqual(copiaRica());
    expect(Object.isFrozen(f.estado)).toBe(true);
    // Un comando pensado para la copia anterior (org 6 en versión 1) es un conflicto en la restaurada (versión 2).
    expect(a.ejecutar(editar("cmd_rs31", 6, 1, { localidad: "Rocha" }))).toMatchObject({ estado: "rechazado", codigo: "conflicto-version" });
    expect(guardado()).toEqual(copiaRica());
    // El motor anterior quedó desconectado e INHABILITADO (O-2): aunque alguien conservara una referencia, no escribe
    // ni cambia lo que se ve. (Hasta la corrección de O-2 esta prueba solo exigía que no cambiara la vista.)
    const vista = a.instantanea();
    setItem.mockClear();
    expect(anterior.ejecutar(editar("cmd_rs31_viejo", 3, 1, { localidad: "Artigas" })).estado).toBe("no-disponible");
    expect(escrituras()).toBe(0);
    expect(guardado()).toEqual(copiaRica());
    expect(a.instantanea()).toBe(vista);
    expect(notificaciones).toHaveLength(1);
  });

  it("RS32. no quedan memorias de idempotencia del motor anterior", () => {
    const a = agendaIniciada();
    // En la copia anterior (semilla) la organización 6 está en la versión 1: este comando es un conflicto recordado en la sesión.
    const c = editar("cmd_rs32", 6, 2, { contactoRol: "Secretaría Gremial" });
    expect(a.ejecutar(c)).toMatchObject({ codigo: "conflicto-version" });
    expect(a.ejecutar(c)).toMatchObject({ codigo: "conflicto-version" });
    a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI);
    // En la restaurada la organización 6 está en la versión 2: el MISMO id se evalúa de nuevo y se aplica.
    expect(a.ejecutar(c)).toMatchObject({ estado: "aplicado", repetido: false });
  });

  it("RS33. los comandos aplicados de la copia restaurada siguen siendo idempotentes", () => {
    const a = agendaIniciada();
    a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI);
    setItem.mockClear();
    expect(a.ejecutar(editar("cmd_rs_editar", 6, 1, { localidad: "Florida" }))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(a.ejecutar(cmd("cmd_rs_rechazo", "cambiar-etapa", O(5), 1, { etapa: "consulta" }))).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(a.ejecutar(editar("cmd_rs_editar", 6, 1, { localidad: "Otra" }))).toMatchObject({ codigo: "id-reutilizado" });
    expect(escrituras()).toBe(0);
  });

  it("RS34. las operaciones posteriores funcionan sobre la copia restaurada", () => {
    const a = agendaIniciada();
    const copia = copiaRica();
    a.restaurar(preparada(a, generarCopia(copia)), "act_operacion", SI);
    expect(a.ejecutar(editar("cmd_rs34", 6, 2, { localidad: "Lavalleja" }))).toMatchObject({ estado: "aplicado", repetido: false });
    const e = guardado();
    expect(e.revision).toBe(copia.revision + 1);
    expect(e.organizaciones.find((o) => o.id === idOrganizacionSemilla(6))).toMatchObject({ version: 3, localidad: "Lavalleja" });
    expect(e.eventos.slice(0, copia.eventos.length)).toEqual(copia.eventos);
    expect(validarV2(e, HOY)).toEqual({ ok: true });
  });

  it("RS35. al recargar se usan los datos restaurados, sin escrituras", () => {
    const a = agendaIniciada();
    a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI);
    setItem.mockClear();
    const recargada = crearAgenda({ reloj: RELOJ });
    recargada.iniciar();
    expect(recargada.instantanea()).toMatchObject({ fase: "lista", origen: "existente", estado: copiaRica() });
    expect(todasLasEscrituras()).toBe(0);
  });

  it("RS36. una copia válida vacía se restaura y se conserva vacía al recargar", () => {
    const a = agendaIniciada();
    const p = preparada(a, generarCopia(estadoVacio()));
    expect(p.resumen).toMatchObject({ organizaciones: 0, propuestas: 0, solicitudes: 0, eventos: 0, comandosAplicados: 0, revision: 0 });
    expect(a.restaurar(p, "act_operacion", SI).estado).toBe("restaurada");
    const recargada = crearAgenda({ reloj: RELOJ });
    recargada.iniciar();
    expect(recargada.instantanea()).toMatchObject({ fase: "lista", origen: "existente", estado: estadoVacio() });
    expect(escrituras()).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Permisos locales de demostración", () => {
  it("RS37. el Auditor obtiene la copia sin escribir y no ve la restauración", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a, "auditor");
    setItem.mockClear();
    irACopias(c);
    pulsar(c.querySelector("[data-descargar-copia]"));
    expect(JSON.parse(await leerBlob(descargas[0].blob))).toEqual(lista(a).estado);
    expect(todasLasEscrituras()).toBe(0);
    expect(c.querySelector("#archivo-copia")).toBeNull();
    expect(c.querySelector("[data-restaurar-no-permitido]")?.textContent).toContain("reservado al perfil Operación");
  });

  it("RS38. el Auditor no puede restaurar, aunque invoque directamente la ejecución", () => {
    const a = agendaIniciada();
    const texto = generarCopia(copiaRica());
    expect(a.prepararRestauracion(texto, "act_auditor")).toEqual({ estado: "sin-permiso" });
    const p = preparada(a, texto); // preparada por Operación
    expect(a.restaurar(p, "act_auditor", SI)).toEqual({ estado: "sin-permiso" });
    expect(a.restaurar(p, "act_inexistente", SI)).toEqual({ estado: "sin-permiso" });
    expect(escrituras()).toBe(0);
    expect(lista(a).origen).toBe("existente");
  });

  it("RS39. el Revisor no puede restaurar (en la interfaz ni en la ejecución)", () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a, "revisor");
    irACopias(c);
    expect(c.querySelector("#archivo-copia")).toBeNull();
    expect(c.querySelector("[data-descargar-copia]")).not.toBeNull();
    setItem.mockClear();
    const texto = generarCopia(copiaRica());
    expect(a.prepararRestauracion(texto, "act_revisor")).toEqual({ estado: "sin-permiso" });
    expect(a.restaurar(preparada(a, texto), "act_revisor", SI)).toEqual({ estado: "sin-permiso" });
    expect(escrituras()).toBe(0);
  });

  it("RS40. Operación restaura después de confirmar", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    irACopias(c);
    setItem.mockClear();
    await elegirArchivo(c, JSON.stringify(copiaV1()), "respaldo-v1.json");
    const resumen = c.querySelector("[data-resumen-copia]")!;
    expect(resumen.textContent).toContain("«respaldo-v1.json» es válida");
    expect(resumen.querySelector('[data-resumen="organizaciones"]')?.textContent).toContain("2 (1 archivada)");
    expect(resumen.textContent).toContain("1 (formato anterior)");
    expect(c.querySelector("[data-datos-actuales]")?.textContent).toContain("Ahora hay 10 organizaciones");
    expect(escrituras()).toBe(0);
    confirmarYRestaurar(c);
    expect(escrituras()).toBe(1);
    expect(guardado()).toEqual(migrarV1aV2(copiaV1()));
    expect(c.querySelector("[data-copia-restaurada]")?.textContent).toContain("2 organizaciones, 1 propuesta y 0 solicitudes (revisión 1)");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 4.4 · Información pendiente y compatibilidad", () => {
  it("RS41. no descarta borradores ni operaciones pendientes", async () => {
    // Borradores: la vista de copias solo se abre desde el pizarrón; con un formulario abierto no está el acceso.
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    pulsar(c.querySelector("[data-nueva-organizacion]"));
    expect(c.querySelector("[data-ir-copias]")).toBeNull();
    pulsar(boton(c, "Cancelar"));
    pulsar(c.querySelector(`[data-abrir-org="${idOrganizacionSemilla(6)}"]`));
    expect(c.querySelector("[data-ir-copias]")).toBeNull();
    desmontar();
    // Operación pendiente de reintento (R-8): bloquea la restauración y lo explica.
    const b = crearAgenda({ reloj: RELOJ });
    const d = montar(b);
    fallarUnaVez();
    pulsar(d.querySelector(`[aria-label="Registrar contacto con ${"Gremial de Pequeños Comercios (ejemplo)"}"]`));
    expect(b.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
    const antes = crudo();
    setItem.mockClear();
    expect(b.restaurar(preparada(b, generarCopia(copiaRica())), "act_operacion", SI)).toEqual({ estado: "bloqueada", rechazos: 0, operaciones: 1 });
    // Fase 4.4 (O-1): desde la interfaz ya no se llega a «Copias» sin confirmar el descarte de ese contacto.
    irACopias(d);
    expect(document.querySelector("[data-dialogo-salida]")).not.toBeNull();
    pulsar(document.querySelector("[data-seguir-editando]"));
    expect(b.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
    desmontar();
    // Una operación en espera que no viene de la interfaz (aquí, del motor directamente) sigue bloqueando y se explica.
    const g = crearAgenda({ reloj: RELOJ });
    const h = montar(g);
    fallarUnaVez();
    expect(g.ejecutar(cmd("cmd_rs41_c", "registrar-contacto", O(2), 1, { fecha: HOY })).estado).toBe("fallo-persistencia");
    setItem.mockClear();
    irACopias(h);
    expect(h.querySelector("[data-restauracion-bloqueada]")?.textContent).toContain("1 operación que espera que la vuelvas a intentar");
    await elegirArchivo(h, generarCopia(copiaRica()));
    expect(h.querySelector("[data-confirmar-restauracion]")).toBeNull();
    expect(h.querySelector("[data-copia-solo-confirmados]")).not.toBeNull();
    expect(escrituras()).toBe(0);
    expect(crudo()).toBe(antes);
  });

  it("RS42. no descarta antecedentes rechazados pendientes de registro (R-16)", () => {
    const a = agendaIniciada();
    fallarUnaVez();
    expect(a.ejecutar(cmd("cmd_rs42", "cambiar-etapa", O(5), 1, { etapa: "consulta" }))).toHaveProperty("registroPendiente");
    expect(a.rechazosPendientes()).toBe(1);
    const p = preparada(a, generarCopia(copiaRica()));
    setItem.mockClear();
    expect(a.restaurar(p, "act_operacion", SI)).toEqual({ estado: "bloqueada", rechazos: 1, operaciones: 0 });
    expect(escrituras()).toBe(0);
    // Al registrarse con la siguiente operación que se guarda, ya se puede restaurar.
    expect(a.ejecutar(editar("cmd_rs42_b", 6, 1, { localidad: "Flores" })).estado).toBe("aplicado");
    expect(a.rechazosPendientes()).toBe(0);
    expect(a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI).estado).toBe("restaurada");
  });

  it("RS43. sin acceso local no hay restauración ni escrituras", () => {
    guardar("{corrupta");
    const a = crearAgenda({ reloj: RELOJ });
    const c = document.createElement("div");
    document.body.appendChild(c);
    const root = createRoot(c);
    act(() => root.render(<App agenda={a} />));
    desmontar = () => act(() => root.unmount());
    expect(c.querySelector("#archivo-copia, [data-ir-copias]")).toBeNull();
    expect(a.instantanea()).toEqual({ fase: "iniciando" });
    expect(a.prepararRestauracion(generarCopia(copiaRica()), "act_operacion")).toMatchObject({ estado: "no-disponible" });
    expect(todasLasEscrituras()).toBe(0);
    expect(crudo()).toBe("{corrupta");
    // Cerrar sesión desde la recuperación vuelve a la entrada sin escribir.
    entrar(c);
    expect(c.querySelector("#archivo-copia")).not.toBeNull();
    cerrarSesion(c);
    expect(c.querySelector("#archivo-copia")).toBeNull();
    expect(todasLasEscrituras()).toBe(0);
  });

  it("RS44. es compatible con R-8, R-16 y R-23", () => {
    // R-23: una operación en espera por el reloj bloquea; al resolverla (reloj corregido), se puede restaurar.
    const t = relojMovil(DIA5);
    const a = agendaIniciada(t.reloj);
    expect(a.ejecutar(cmd("cmd_rs44_hoy", "registrar-contacto", O(5), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5)).estado).toBe("aplicado");
    t.mover(DIA4);
    const op = editar("cmd_rs44_op", 6, 1, { localidad: "Florida" });
    expect(a.ejecutar(op).estado).toBe("reloj-incompatible");
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
    t.mover(DIA5);
    const p = preparada(a, generarCopia(copiaRica()));
    expect(a.restaurar(p, "act_operacion", SI)).toMatchObject({ estado: "bloqueada", operaciones: 1 });
    expect(a.ejecutar(op).estado).toBe("aplicado");
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
    expect(a.restaurar(preparada(a, generarCopia(copiaRica())), "act_operacion", SI).estado).toBe("restaurada");
    // R-8 y R-16 con el motor nuevo: un contacto que falla se reintenta con el mismo id; un rechazo pendiente se registra.
    setItem.mockClear();
    fallarUnaVez();
    const contacto = cmd("cmd_rs44_c", "registrar-contacto", O(3), 1, { fecha: "2026-12-05" }, "act_operacion", DIA5);
    expect(a.ejecutar(contacto).estado).toBe("fallo-persistencia");
    expect(a.ejecutar(contacto)).toMatchObject({ estado: "aplicado", repetido: false });
    fallarUnaVez();
    expect(a.ejecutar(cmd("cmd_rs44_r", "cambiar-etapa", O(5), 1, { etapa: "consulta" }))).toHaveProperty("registroPendiente");
    expect(a.ejecutar(editar("cmd_rs44_e", 4, 1, { localidad: "Florida" })).estado).toBe("aplicado");
    expect(guardado().antecedentesRechazados.map((r) => r.comando.id)).toContain("cmd_rs44_r");
  });

  it("RS45. una restauración inválida conserva íntegramente el estado", async () => {
    const a = crearAgenda({ reloj: RELOJ });
    const c = montar(a);
    const antes = a.instantanea();
    const texto = crudo();
    irACopias(c);
    setItem.mockClear();
    const dup = copiaRica() as Copia;
    dup.solicitudes.push(dup.solicitudes[0]);
    await elegirArchivo(c, JSON.stringify(dup), "dañada.json");
    const aviso = c.querySelector("[data-copia-invalida]")!;
    expect(aviso.getAttribute("data-copia-invalida")).toBe("ids-duplicados");
    expect(aviso.textContent).toContain("No podemos usar «dañada.json»");
    expect(aviso.textContent).toContain("No restauramos nada");
    expect(c.querySelector("[data-confirmar-restauracion]")).toBeNull();
    expect(todasLasEscrituras()).toBe(0);
    expect(crudo()).toBe(texto);
    expect(a.instantanea()).toBe(antes);
    pulsar(boton(c, "← Volver al pizarrón"));
    expect(c.querySelector("[data-total-activas]")?.textContent).toContain("10 organizaciones activas");
    expect(document.activeElement?.hasAttribute("data-ir-copias")).toBe(true);
  });
});
