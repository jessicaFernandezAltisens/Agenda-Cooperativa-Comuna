// @vitest-environment jsdom
/**
 * Fase 5.3 · Exportación CSV del filtro vigente y su conciliación; observación de la Fase 5.2
 * (`resultadosActivasPorEtapa`). Datos sintéticos: la semilla y estados del motor en memoria. EX1…EX7.
 */
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { ETAPAS } from "@/config/etapas";
import { crearAgenda } from "@/estado/agenda";
import { conciliar } from "@/lib/conciliacion";
import { FILTROS_INICIALES, filtrarOrganizaciones, type FiltrosOrganizaciones } from "@/lib/consultas";
import { BOM, COLUMNAS_CSV, conciliarCsv, FIN_DE_LINEA, generarCsv, leerCsv, nombreCsv } from "@/lib/exportacionCsv";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { aMostrados, valoresDeLasVistas } from "@/lib/valoresVistas";
import { crearMotor } from "@/motor/motor";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria } from "./apoyoMotor";
import { entrar, escribir } from "./apoyoReact";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Copia = any;
const INSTANTE = "2026-12-04T15:00:00.000Z";
const HOY = "2026-12-04";
const RELOJ = relojFijo(INSTANTE);
const O = (n: number) => idOrganizacionSemilla(n);
const F = (f: Partial<FiltrosOrganizaciones> = {}): FiltrosOrganizaciones => ({ ...FILTROS_INICIALES, ...f });

/** Semilla con dos organizaciones archivadas (motor real). */
function conArchivadas(): PersistenciaV2 {
  const { adaptador } = adaptadorEnMemoria(generarSemilla(RELOJ));
  const m = crearMotor({ adaptador, reloj: RELOJ });
  for (const n of [9, 4]) {
    expect(m.ejecutar({ id: `cmd_ex_arch_${n}`, tipo: "archivar-organizacion", entidad: { tipo: "organizacion", id: O(n) }, actor: "act_operacion", instante: INSTANTE, revisionEsperada: 1, datos: {} }).estado).toBe("aplicado");
  }
  return JSON.parse(adaptador.crudo()!);
}
const lineas = (texto: string) => texto.slice(BOM.length).split(FIN_DE_LINEA);

let setItem: ReturnType<typeof vi.spyOn>;
let desmontar = () => {};
const descargas: { nombre: string; blob: Blob }[] = [];
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(conArchivadas()));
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
const leerBlob = (b: Blob) =>
  new Promise<string>((ok) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as string);
    l.readAsText(b);
  });
function montar(perfil: "operacion" | "revisor" | "auditor") {
  const agenda = crearAgenda({ reloj: RELOJ });
  const c = document.createElement("div");
  document.body.appendChild(c);
  const root = createRoot(c);
  act(() => root.render(<StrictMode><App agenda={agenda} /></StrictMode>));
  desmontar = () => act(() => root.unmount());
  entrar(c, { perfil });
  setItem.mockClear();
  return { c, agenda };
}
const pulsar = (el: Element | null | undefined) => {
  if (!el) throw new Error("Falta el control");
  act(() => (el as HTMLElement).click());
};

describe("Fase 5.3 · Exportación CSV", () => {
  it("EX1. exporta exactamente lo que muestra la vista con el filtro vigente (activas y archivadas) y concilia", () => {
    const e = conArchivadas();
    const casos: [FiltrosOrganizaciones, "activas" | "archivadas"][] = [
      [F(), "activas"],
      [F({ texto: "  COOPERATIVA ", etapa: "propuesta-enviada" }), "activas"],
      [F({ tipo: "cooperativa-primer-grado", texto: "vivienda" }), "activas"],
      [F(), "archivadas"],
      [F({ texto: "huertas" }), "archivadas"],
    ];
    for (const [filtros, alcance] of casos) {
      const csv = generarCsv(e, filtros, alcance);
      const ids = filtrarOrganizaciones(e, filtros, alcance).map((o) => o.id);
      expect(csv.exportacion.organizacionIds).toEqual(ids);
      expect(leerCsv(csv.texto).slice(1).map((f) => f[0])).toEqual(ids);
      expect(conciliarCsv(e, filtros, alcance, csv.texto)).toMatchObject({ concilia: true, filasEsperadas: ids.length, filasExportadas: ids.length, diferencias: [] });
    }
    const archivadas = leerCsv(generarCsv(e, F(), "archivadas").texto).slice(1).map((f) => f[0]);
    expect(archivadas.sort()).toEqual([O(4), O(9)].sort());
    expect(leerCsv(generarCsv(e, F(), "activas").texto).slice(1).map((f) => f[0])).not.toContain(O(9));
    // Formato: BOM, encabezados en español, «;», CRLF y valores legibles.
    const t = generarCsv(e, F(), "activas").texto;
    expect(t.startsWith(BOM)).toBe(true);
    expect(lineas(t)[0]).toBe("Identificador;Nombre;Tipo de organización;Localidad;Rol de contacto;Área de trabajo;Etapa;Último contacto");
    expect(t.endsWith(FIN_DE_LINEA)).toBe(true);
    expect(leerCsv(t)[1].slice(6)).toEqual([expect.stringMatching(/^(Consulta|Propuesta enviada|Trabajo en curso|Finalizado|En pausa)$/), expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/)]);
    expect(nombreCsv("archivadas", HOY, INSTANTE)).toBe("agenda-comuna-archivadas-2026-12-04-150000.csv");
  });

  it("EX2. detecta diferencias de cantidad, identidad y contenido, y no las oculta", () => {
    const e = conArchivadas();
    const t = generarCsv(e, F(), "activas").texto;
    const ls = lineas(t);
    const con = (nuevas: string[]) => BOM + nuevas.join(FIN_DE_LINEA);
    const tipos = (texto: string) => conciliarCsv(e, F(), "activas", texto).diferencias.map((d) => [d.tipo, d.id, d.columna]);
    // Falta una fila.
    expect(tipos(con([ls[0], ...ls.slice(2)]))).toEqual([["cantidad", null, null], ["faltante", leerCsv(t)[1][0], null]]);
    // Fila duplicada.
    expect(tipos(con([...ls.slice(0, 2), ls[1], ...ls.slice(2)]))).toEqual([["cantidad", null, null], ["duplicada", leerCsv(t)[1][0], null]]);
    // Identidad: misma cantidad, pero una fila es de una archivada (no del filtro).
    const ajena = generarCsv(e, F(), "archivadas").texto;
    const identidad = conciliarCsv(e, F(), "activas", con([ls[0], lineas(ajena)[1], ...ls.slice(2)]));
    expect(identidad.filasExportadas).toBe(identidad.filasEsperadas);
    expect(identidad.diferencias.map((d) => d.tipo)).toEqual(["sobrante", "faltante"]);
    // Contenido: una celda cambiada se informa con su columna y ambos valores.
    const cambiada = leerCsv(t);
    cambiada[2][6] = "Finalizado";
    const contenido = conciliarCsv(e, F(), "activas", BOM + cambiada.map((f) => f.join(";")).join(FIN_DE_LINEA));
    expect(contenido.concilia).toBe(false);
    expect(contenido.diferencias).toEqual([expect.objectContaining({ tipo: "contenido", id: cambiada[2][0], columna: "Etapa", obtenido: "Finalizado" })]);
    // Encabezados.
    expect(tipos(con(["Id;Nombre", ...ls.slice(1)]))[0]).toEqual(["encabezados", null, null]);
  });

  it("EX3. conserva tildes, comillas y separadores, y neutraliza fórmulas", () => {
    const e = conArchivadas() as Copia;
    const o = e.organizaciones.find((x: Copia) => x.id === O(1));
    Object.assign(o, { nombre: '=HYPERLINK("http://ejemplo.invalid";"clic")', localidad: 'Paysandú; "Centro"', contactoRol: "+Presidencia ñandú" });
    e.organizaciones.find((x: Copia) => x.id === O(2)).contactoRol = "@Secretaría";
    e.organizaciones.find((x: Copia) => x.id === O(3)).contactoRol = "-Tesorería";
    const csv = generarCsv(e, F(), "activas");
    expect(csv.texto).toContain(`"'=HYPERLINK(""http://ejemplo.invalid"";""clic"")"`);
    expect(csv.texto).toContain(`"Paysandú; ""Centro"""`);
    const fila = leerCsv(csv.texto).find((f) => f[0] === O(1))!;
    expect(fila.slice(1, 5)).toEqual([`'=HYPERLINK("http://ejemplo.invalid";"clic")`, expect.any(String), 'Paysandú; "Centro"', "'+Presidencia ñandú"]);
    expect(leerCsv(csv.texto).find((f) => f[0] === O(2))![4]).toBe("'@Secretaría");
    expect(leerCsv(csv.texto).find((f) => f[0] === O(3))![4]).toBe("'-Tesorería");
    expect(leerCsv(csv.texto).every((f) => f.length === COLUMNAS_CSV.length)).toBe(true);
    expect(conciliarCsv(e, F(), "activas", csv.texto).concilia).toBe(true);
  });

  it("EX4. un filtro sin resultados exporta solo los encabezados y concilia con 0 filas", () => {
    const e = conArchivadas();
    const csv = generarCsv(e, F({ texto: "zzz" }), "activas");
    expect(csv.filas).toBe(0);
    expect(csv.texto).toBe(BOM + COLUMNAS_CSV.map((c) => c.titulo).join(";") + FIN_DE_LINEA);
    expect(conciliarCsv(e, F({ texto: "zzz" }), "activas", csv.texto)).toEqual({ concilia: true, filasEsperadas: 0, filasExportadas: 0, diferencias: [] });
  });

  it("EX5. los tres perfiles descargan el CSV de la vista (activas y archivadas) sin escrituras ni eventos", async () => {
    for (const perfil of ["operacion", "revisor", "auditor"] as const) {
      descargas.length = 0;
      const { c, agenda } = montar(perfil);
      const antes = window.localStorage.getItem(CLAVE_PERSISTENCIA);
      escribir(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!, "cooperativa");
      pulsar(c.querySelector('[data-exportar-csv="activas"] [data-descargar-csv]'));
      const estado = (agenda.instantanea() as Copia).estado as PersistenciaV2;
      expect(descargas).toHaveLength(1);
      expect(descargas[0].nombre).toBe("agenda-comuna-activas-2026-12-04-150000.csv");
      expect(await leerBlob(descargas[0].blob)).toBe(generarCsv(estado, F({ texto: "cooperativa" }), "activas").texto.slice(BOM.length));
      expect(c.querySelector('[data-csv-resultado="concilia"]')?.textContent).toContain("Las filas y los valores coinciden con los registros.");
      pulsar(c.querySelector("[data-ir-archivadas]"));
      pulsar(c.querySelector('[data-exportar-csv="archivadas"] [data-descargar-csv]'));
      expect(descargas[1].nombre).toBe("agenda-comuna-archivadas-2026-12-04-150000.csv");
      expect(c.querySelector('[data-exportar-csv="archivadas"] [data-csv-resultado="concilia"]')?.textContent).toContain("2 organizaciones");
      expect(setItem).not.toHaveBeenCalled();
      expect(window.localStorage.getItem(CLAVE_PERSISTENCIA)).toBe(antes);
      expect(estado.eventos).toHaveLength(conArchivadas().eventos.length);
      desmontar();
    }
  });

  it("EX6. en la interfaz, un filtro sin resultados se informa como tal", () => {
    const { c } = montar("auditor");
    escribir(c.querySelector<HTMLInputElement>("#filtro-activas-texto")!, "zzz");
    pulsar(c.querySelector("[data-descargar-csv]"));
    expect(c.querySelector('[data-csv-resultado="concilia"]')?.textContent).toContain("El filtro no tiene resultados");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("EX7. observación 5.2: los resultados del filtro por etapa se comparan y no se pueden omitir", () => {
    const e = conArchivadas();
    const ids = e.organizaciones.map((o) => o.id);
    const v = valoresDeLasVistas(e, HOY, F({ texto: "cooperativa" }), F());
    expect(conciliar(e, { hoy: HOY, filtros: F({ texto: "cooperativa" }), mostrados: aMostrados(v, ids) }).concilia).toBe(true);
    // Ausente: llega como null y es diferencia en cada etapa.
    const { resultadosActivasPorEtapa: _x, ...sinCampo } = v;
    void _x;
    const ausente = conciliar(e, { hoy: HOY, filtros: F({ texto: "cooperativa" }), mostrados: aMostrados(sinCampo, ids) });
    expect(ausente.diferencias.map((d) => d.clave)).toEqual(ETAPAS.map((x) => `resultados-etapa:${x.id}`));
    expect(ausente.diferencias.every((d) => d.obtenido === null)).toBe(true);
    // Distinto: se informa con el valor esperado y el mostrado.
    const distinto = conciliar(e, { hoy: HOY, filtros: F({ texto: "cooperativa" }), mostrados: aMostrados({ ...v, resultadosActivasPorEtapa: { ...v.resultadosActivasPorEtapa, consulta: 99 } }, ids) });
    expect(distinto.diferencias).toEqual([expect.objectContaining({ ambito: "mostrado", clave: "resultados-etapa:consulta", obtenido: 99 })]);
  });
});
