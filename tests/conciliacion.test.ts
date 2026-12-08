// @vitest-environment jsdom
/**
 * Fase 5.1 · Motor de conciliación (CA-14). Fixtures sintéticas: la semilla (base histórica sintética), estados
 * producidos por el motor real sobre un adaptador en memoria, una copia migrada desde v1 (sin historial) y la copia
 * vacía. CN1…CN12.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ETAPAS } from "@/config/etapas";
import { conciliar, SIN_DATOS, textoIndicador } from "@/lib/conciliacion";
import { filtrarOrganizaciones } from "@/lib/consultas";
import { migrarV1aV2 } from "@/lib/migracion";
import { estadoVacio } from "@/lib/storage";
import { crearMotor } from "@/motor/motor";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria } from "./apoyoMotor";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;
const INSTANTE = "2026-12-04T15:00:00.000Z";
const HOY = "2026-12-04";
const RELOJ = relojFijo(INSTANTE);
const O = (n: number) => idOrganizacionSemilla(n);
const semilla = () => generarSemilla(RELOJ);
const cmd = (id: string, tipo: string, entidad: string, rev: number, datos: unknown) => ({
  id, tipo, entidad: { tipo: "organizacion", id: entidad }, actor: "act_operacion", instante: INSTANTE, revisionEsperada: rev, datos,
});

/** Semilla + operaciones reales: un alta (historial completo), dos ediciones y un archivo. */
function conOperaciones(): PersistenciaV2 {
  const { adaptador } = adaptadorEnMemoria(semilla());
  let n = 0;
  const m = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento: () => `evt_cn_${++n}` as never });
  const alta = { nombre: "Gremial Conciliada (ejemplo)", tipo: "gremial", localidad: "Florida", contactoRol: "Secretaría", areaTrabajo: "analisis-economico", fechaUltimoContacto: "2026-10-01" };
  expect(m.ejecutar(cmd("cmd_cn_alta", "crear-organizacion", "org_cn_nueva", 0, alta)).estado).toBe("aplicado");
  expect(m.ejecutar(cmd("cmd_cn_e1", "editar-organizacion", "org_cn_nueva", 1, { campos: { localidad: "Rocha" } })).estado).toBe("aplicado");
  expect(m.ejecutar(cmd("cmd_cn_e2", "editar-organizacion", "org_cn_nueva", 2, { campos: { contactoRol: "Tesorería" } })).estado).toBe("aplicado");
  expect(m.ejecutar(cmd("cmd_cn_arch", "archivar-organizacion", O(9), 1, {})).estado).toBe("aplicado");
  const propuesta = { ...cmd("cmd_cn_prp", "crear-propuesta", "prp_cn_1", 0, { organizacionId: "org_cn_nueva", importe: { moneda: "UYU", centesimos: 9000000 } }), entidad: { tipo: "propuesta", id: "prp_cn_1" } };
  expect(m.ejecutar(propuesta).estado).toBe("aplicado");
  return JSON.parse(adaptador.crudo()!);
}
const V1 = {
  schemaVersion: 1,
  organizaciones: [
    { id: "org_cn_v1", version: 3, nombre: "Cooperativa Migrada (ejemplo)", tipo: "cooperativa-primer-grado", localidad: null, contactoRol: "Presidencia",
      areaTrabajo: "formacion", etapa: "consulta", fechaUltimoContacto: "2026-10-01", creadaEn: "2026-09-01T12:00:00.000Z", archivadaEn: null },
  ],
  propuestas: [],
  solicitudes: [],
};

let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear();
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => vi.restoreAllMocks());

function congelar<T>(v: T): T {
  if (typeof v === "object" && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) congelar(x);
  }
  return v;
}

describe("Fase 5.1 · Conciliación", () => {
  it("CN1. la semilla concilia con resúmenes y fichas; su base sintética se informa como no reconstruible íntegramente", () => {
    const e = semilla();
    const r = conciliar(e, { hoy: HOY });
    expect(r.concilia).toBe(true);
    expect(r.diferencias).toEqual([]);
    expect(r.verificable).toBe("parcial");
    expect(r.totales).toMatchObject({ activas: 10, archivadas: 0, solicitudesPendientes: e.solicitudes.filter((s) => s.decision.estado === "pendiente").length });
    // Registros iniciales (revisión 0) sin evento de creación: «sin-historial» o «parcial», nunca «verificada».
    for (const x of r.registros) {
      const evs = e.eventos.filter((v) => v.entidad.id === x.id).sort((a, b) => a.versionNueva - b.versionNueva);
      expect(x.reconstruccion).toBe(evs.length === 0 ? "sin-historial" : evs[0].versionAnterior === 0 ? "verificada" : "parcial");
    }
    expect(r.registros.filter((x) => x.tipo === "organizacion").every((x) => x.reconstruccion !== "verificada")).toBe(true);
    expect(r.noReconstruibles.length).toBeGreaterThan(0);
  });

  it("CN2. un registro creado con el motor se reconstruye entero desde su creación (verificada)", () => {
    const r = conciliar(conOperaciones(), { hoy: HOY });
    expect(r.concilia).toBe(true);
    expect(r.registros.find((x) => x.id === "org_cn_nueva")).toEqual({ tipo: "organizacion", id: "org_cn_nueva", reconstruccion: "verificada", eventos: 3 });
    expect(r.registros.find((x) => x.id === "prp_cn_1")).toEqual({ tipo: "propuesta", id: "prp_cn_1", reconstruccion: "verificada", eventos: 1 });
    expect(r.noReconstruibles).not.toContain("organizacion:org_cn_nueva");
  });

  it("CN3. detecta y detalla un registro que no coincide con su historial (sin ocultarlo con ceros)", () => {
    const e = conOperaciones() as Copia;
    e.organizaciones.find((o: Copia) => o.id === "org_cn_nueva").etapa = "trabajo-en-curso"; // cambio sin evento
    const r = conciliar(e, { hoy: HOY });
    expect(r.concilia).toBe(false);
    const d = r.diferencias.find((x) => x.clave === "organizacion:org_cn_nueva")!;
    expect(d).toMatchObject({ ambito: "historial", esperado: ["etapa"] });
    expect(d.detalle).toContain("no coincide con su último evento");
    // Los contadores reconstruidos (según el historial) difieren de los que muestran las consultas: se informa.
    expect(r.diferencias).toEqual(expect.arrayContaining([
      expect.objectContaining({ ambito: "resumen", clave: "etapa:consulta", esperado: r.totales.porEtapa.consulta, obtenido: r.totales.porEtapa.consulta - 1 }),
      expect.objectContaining({ ambito: "resumen", clave: "etapa:trabajo-en-curso" }),
    ]));
  });

  it("CN4. detecta un historial cortado y eventos que apuntan a registros inexistentes", () => {
    const e = conOperaciones() as Copia;
    e.eventos.find((v: Copia) => v.comandoId === "cmd_cn_e2").versionAnterior = 1;
    e.eventos.push({ ...e.eventos[0], id: "evt_cn_huerfano", entidad: { tipo: "organizacion", id: "org_no_existe" } });
    const r = conciliar(e, { hoy: HOY });
    expect(r.diferencias.map((x) => x.clave)).toEqual(expect.arrayContaining(["organizacion:org_cn_nueva:v3", "evento:evt_cn_huerfano"]));
    expect(r.concilia).toBe(false);
  });

  it("CN5. respeta los filtros combinados (texto, etapa y tipo) de activas y de archivadas", () => {
    const e = conOperaciones();
    const filtros = { texto: "  COOPERATIVA ", etapa: "consulta", tipo: "cooperativa-primer-grado" } as const;
    const r = conciliar(e, { hoy: HOY, filtros: filtros as Copia, filtrosArchivadas: { texto: "", etapa: "todas", tipo: "todos" } });
    const esperado = filtrarOrganizaciones(e, filtros as Copia, "activas");
    expect(r.concilia).toBe(true);
    expect(r.totales.filtradas.activas).toBe(esperado.length);
    expect(r.totales.filtradas.porEtapa.consulta).toBe(esperado.length);
    expect(ETAPAS.filter((x) => x.id !== "consulta").every((x) => r.totales.filtradas.porEtapa[x.id] === 0)).toBe(true);
    expect(r.totales.filtradas.archivadas).toBe(1);
    const ninguno = conciliar(e, { hoy: HOY, filtros: { texto: "zzz", etapa: "todas", tipo: "todos" } });
    expect(ninguno.totales.filtradas.activas).toBe(0);
    expect(ninguno.concilia).toBe(true);
  });

  it("CN6. las archivadas quedan fuera de los contadores activos, pero sus fichas siguen conciliando", () => {
    const e = conOperaciones();
    const r = conciliar(e, { hoy: HOY });
    expect(r.totales.activas).toBe(10); // 10 de la semilla + 1 alta − 1 archivada
    expect(r.totales.archivadas).toBe(1);
    expect(Object.values(r.totales.porEtapa).reduce((a, b) => a + b, 0)).toBe(10);
    expect(r.totales.porOrganizacion[O(9)]).toEqual({ propuestas: e.propuestas.filter((p) => p.organizacionId === O(9)).length, solicitudes: e.solicitudes.filter((s) => s.partida.entidad.id === O(9)).length });
    expect(r.concilia).toBe(true);
  });

  it("CN7. «Sin contacto»: respeta límites por etapa; sin casos aplicables es «Sin datos», nunca 0", () => {
    const r = conciliar(semilla(), { hoy: HOY });
    for (const et of ETAPAS) {
      const ind = r.totales.filtradas.sinContactoPorEtapa[et.id];
      if (et.limiteDias === null) expect(ind).toEqual({ aplicable: false, motivo: "La etapa no tiene límite de días sin contacto." });
      else if (r.totales.filtradas.porEtapa[et.id] > 0) expect(ind.aplicable).toBe(true);
    }
    expect(Object.values(r.totales.filtradas.sinContactoPorEtapa).filter((i) => i.aplicable).reduce((n, i) => n + (i.aplicable ? i.valor : 0), 0)).toBe(r.totales.sinContacto);
    const vacio = conciliar(semilla(), { hoy: HOY, filtros: { texto: "zzz", etapa: "todas", tipo: "todos" } });
    expect(Object.values(vacio.totales.filtradas.sinContactoPorEtapa).map(textoIndicador)).toEqual(ETAPAS.map(() => SIN_DATOS));
    expect(textoIndicador({ aplicable: true, valor: 0 })).toBe("0"); // un 0 aplicable sí es 0
  });

  it("CN8. la copia vacía concilia: contadores en 0 e indicadores «Sin datos»", () => {
    const r = conciliar(estadoVacio(), { hoy: HOY });
    expect(r).toMatchObject({ concilia: true, verificable: "completa", registros: [], noReconstruibles: [] });
    expect(r.totales).toMatchObject({ activas: 0, archivadas: 0, sinContacto: 0, solicitudesPendientes: 0 });
    expect(Object.values(r.totales.filtradas.sinContactoPorEtapa).every((i) => !i.aplicable)).toBe(true);
  });

  it("CN9. una copia migrada desde v1 concilia y todos sus registros figuran sin historial (no se inventan eventos)", () => {
    const e = migrarV1aV2(V1 as Copia);
    const r = conciliar(e, { hoy: HOY });
    expect(r).toMatchObject({ concilia: true, verificable: "parcial", noReconstruibles: ["organizacion:org_cn_v1"] });
    expect(r.registros).toEqual([{ tipo: "organizacion", id: "org_cn_v1", reconstruccion: "sin-historial", eventos: 0 }]);
    expect(e.eventos).toEqual([]);
  });

  it("CN10. compara los valores mostrados: coincidencias, diferencias, valores ausentes y 0 en lugar de «Sin datos»", () => {
    const e = conOperaciones();
    const base = conciliar(e, { hoy: HOY });
    const bien = conciliar(e, {
      hoy: HOY,
      mostrados: {
        totalActivas: 10, archivadas: 1, sinContacto: base.totales.sinContacto, porEtapa: { ...base.totales.porEtapa },
        sinContactoPorEtapa: { finalizado: SIN_DATOS, "en-pausa": SIN_DATOS }, fichas: { [O(1)]: { ...base.totales.porOrganizacion[O(1)] } },
      },
    });
    expect(bien.concilia).toBe(true);
    const mal = conciliar(e, {
      hoy: HOY,
      mostrados: { totalActivas: 11, archivadas: null, sinContactoPorEtapa: { finalizado: 0 }, fichas: { org_fantasma: { propuestas: 0 } } },
    });
    expect(mal.concilia).toBe(false);
    expect(mal.diferencias.filter((d) => d.ambito === "mostrado").map((d) => [d.clave, d.esperado, d.obtenido])).toEqual([
      ["total-activas", 10, 11],
      ["archivadas", 1, null],
      ["org_fantasma", "organización existente", "org_fantasma"],
      ["sin-contacto:finalizado", SIN_DATOS, 0],
    ]);
  });

  it("CN11. compara con las consultas de fichas y resúmenes (detecta referencias de solicitudes y propuestas)", () => {
    const e = conOperaciones() as Copia;
    // Una propuesta cuyo registro apunta a otra organización que su historial: la ficha y la reconstrucción difieren.
    const p = e.propuestas.find((x: Copia) => x.id === "prp_cn_1");
    expect(p).toBeDefined();
    {
      const otra = e.organizaciones.find((o: Copia) => o.id !== p.organizacionId).id;
      p.organizacionId = otra;
      const r = conciliar(e, { hoy: HOY });
      expect(r.diferencias.some((d) => d.ambito === "ficha" && d.clave.endsWith(":propuestas"))).toBe(true);
      expect(r.diferencias.some((d) => d.ambito === "historial" && d.clave === `propuesta:${p.id}`)).toBe(true);
    }
  });

  it("CN12. la conciliación no escribe ni modifica el estado recibido", () => {
    const e = congelar(conOperaciones());
    const antes = JSON.stringify(e);
    setItem.mockClear();
    conciliar(e, { hoy: HOY, mostrados: { totalActivas: 99 } });
    conciliar(e, { hoy: HOY, filtros: { texto: "a", etapa: "consulta", tipo: "gremial" } });
    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.stringify(e)).toBe(antes);
    expect(window.localStorage.length).toBe(0);
  });
});
