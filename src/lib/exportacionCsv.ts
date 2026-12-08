/**
 * Fase 5.3 · Exportación CSV del filtro vigente (CA-14). Lógica pura: no lee ni escribe almacenamiento ni modifica
 * el estado. La descarga la hace la interfaz con `descargarTexto` (Blob), sin tocar localStorage.
 *
 * Formato: UTF-8 con BOM (para que las hojas de cálculo respeten tildes y «ñ»), separador «;» (habitual en
 * configuraciones regionales en español), fin de línea CRLF y comillas RFC 4180: se encierra entre comillas toda
 * celda con «;», comillas, saltos de línea o espacios en los extremos, y las comillas internas se duplican.
 * Protección contra fórmulas: ver `protegerFormula` (también con espacios iniciales y caracteres de control).
 * Columnas: las del modelo (`ExportacionCsv`): id, nombre, tipo, localidad, rol de contacto, área, etapa y último
 * contacto. No se agregan indicadores.
 *
 * Conciliación (`conciliarCsv`): vuelve a leer el texto exportado y lo compara FILA A FILA, por identificador, con
 * los registros fuente filtrados con un criterio independiente (`coincide` de la conciliación, no
 * `filtrarOrganizaciones`). Detecta encabezados distintos, diferencias de cantidad, filas faltantes, sobrantes o
 * duplicadas, filas con otra cantidad de columnas o comillas sin cerrar (estructura) y celdas con otro contenido.
 */
import { AREAS_TRABAJO } from "@/config/areas";
import { ETAPAS } from "@/config/etapas";
import { formatoFecha } from "@/estado/formularioOrganizacion";
import { coincide } from "@/lib/conciliacion";
import { filtrarOrganizaciones, type FiltrosOrganizaciones } from "@/lib/consultas";
import type { Fecha, Instante } from "@/types/comun";
import type { ExportacionCsv } from "@/types/derivados";
import { TIPOS_ORGANIZACION, type Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

export type AlcanceCsv = "activas" | "archivadas";
export const SEPARADOR = ";";
export const FIN_DE_LINEA = "\r\n";
export const BOM = "﻿";

export const COLUMNAS_CSV = [
  { clave: "id", titulo: "Identificador" },
  { clave: "nombre", titulo: "Nombre" },
  { clave: "tipo", titulo: "Tipo de organización" },
  { clave: "localidad", titulo: "Localidad" },
  { clave: "contactoRol", titulo: "Rol de contacto" },
  { clave: "areaTrabajo", titulo: "Área de trabajo" },
  { clave: "etapa", titulo: "Etapa" },
  { clave: "fechaUltimoContacto", titulo: "Último contacto" },
] as const satisfies readonly { clave: ExportacionCsv["columnas"][number]; titulo: string }[];

/** Valor legible de una columna (catálogos en español; localidad vacía si no hay; fecha DD/MM/AAAA). */
export function valorColumna(o: Organizacion, clave: (typeof COLUMNAS_CSV)[number]["clave"]): string {
  switch (clave) {
    case "id": return o.id;
    case "nombre": return o.nombre;
    case "tipo": return TIPOS_ORGANIZACION[o.tipo];
    case "localidad": return o.localidad ?? "";
    case "contactoRol": return o.contactoRol;
    case "areaTrabajo": return AREAS_TRABAJO.find((a) => a.id === o.areaTrabajo)?.nombre ?? o.areaTrabajo;
    case "etapa": return ETAPAS.find((e) => e.id === o.etapa)?.nombre ?? o.etapa;
    case "fechaUltimoContacto": return formatoFecha(o.fechaUltimoContacto);
  }
}

/**
 * Neutraliza fórmulas (Fase 5.4, reforzada): se antepone un apóstrofo si el texto empieza con un carácter de control
 * (tabulador, salto de línea, retorno u otro) o si su primer carácter visible, tras espacios o controles, es
 * «=», «+», «-», «@» o sus variantes de ancho completo, porque algunas hojas de cálculo descartan esos prefijos.
 */
export const protegerFormula = (t: string): string =>
  /^[\u0000-\u001f\u007f]/.test(t) || /^[\s\u0000-\u001f\u007f]*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(t) ? `'${t}` : t;

/** Codificación RFC 4180 de una celda con separador «;». */
export function celdaCsv(t: string): string {
  return /[;"\r\n]|^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const filaCsv = (celdas: readonly string[]) => celdas.map(celdaCsv).join(SEPARADOR);
const celdasDe = (o: Organizacion) => COLUMNAS_CSV.map((c) => protegerFormula(valorColumna(o, c.clave)));

export interface CsvGenerado {
  readonly texto: string;
  readonly filas: number;
  readonly exportacion: ExportacionCsv;
}

/** CSV de las organizaciones que muestra la vista (`filtrarOrganizaciones`, en su mismo orden). */
export function generarCsv(estado: Readonly<PersistenciaV2>, filtros: FiltrosOrganizaciones, alcance: AlcanceCsv): CsvGenerado {
  const orgs = filtrarOrganizaciones(estado, filtros, alcance);
  const lineas = [filaCsv(COLUMNAS_CSV.map((c) => c.titulo)), ...orgs.map((o) => filaCsv(celdasDe(o)))];
  return {
    texto: BOM + lineas.join(FIN_DE_LINEA) + FIN_DE_LINEA,
    filas: orgs.length,
    exportacion: {
      revision: estado.revision,
      filtro: { alcance, texto: filtros.texto, etapa: filtros.etapa, tipo: filtros.tipo },
      columnas: COLUMNAS_CSV.map((c) => c.clave),
      organizacionIds: orgs.map((o) => o.id),
    },
  };
}

/** `agenda-comuna-activas-AAAA-MM-DD-HHMMSS.csv` (fecha de Montevideo y hora UTC del instante). */
export function nombreCsv(alcance: AlcanceCsv, hoy: Fecha, instante: Instante): string {
  return `agenda-comuna-${alcance}-${hoy}-${instante.slice(11, 19).split(":").join("")}.csv`;
}

/** Lectura RFC 4180 (separador «;», comillas dobles, BOM opcional). Devuelve las filas con sus celdas. */
export function leerCsv(texto: string): string[][] {
  const t = texto.startsWith(BOM) ? texto.slice(1) : texto;
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let entreComillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreComillas) {
      if (c === '"' && t[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') entreComillas = false;
      else celda += c;
    } else if (c === '"' && celda === "") entreComillas = true;
    else if (c === SEPARADOR) { fila.push(celda); celda = ""; }
    else if (c === "\r" && t[i + 1] === "\n") { fila.push(celda); filas.push(fila); fila = []; celda = ""; i++; }
    else if (c === "\n") { fila.push(celda); filas.push(fila); fila = []; celda = ""; }
    else celda += c;
  }
  if (celda !== "" || fila.length > 0) { fila.push(celda); filas.push(fila); }
  return filas;
}

export interface DiferenciaCsv {
  readonly tipo: "encabezados" | "estructura" | "cantidad" | "faltante" | "sobrante" | "duplicada" | "contenido";
  readonly id: string | null;
  readonly columna: string | null;
  readonly esperado: string | number | null;
  readonly obtenido: string | number | null;
  readonly detalle: string;
}

export interface ConciliacionCsv {
  readonly concilia: boolean;
  readonly filasEsperadas: number;
  readonly filasExportadas: number;
  readonly diferencias: readonly DiferenciaCsv[];
}

/** Compara el CSV con los registros fuente filtrados de forma independiente. No escribe nada. */
export function conciliarCsv(estado: Readonly<PersistenciaV2>, filtros: FiltrosOrganizaciones, alcance: AlcanceCsv, texto: string): ConciliacionCsv {
  const esperadas = estado.organizaciones.filter((o) => (alcance === "activas" ? o.archivadaEn === null : o.archivadaEn !== null) && coincide(o, filtros));
  const [encabezado = [], ...filas] = leerCsv(texto);
  const diferencias: DiferenciaCsv[] = [];
  const titulos = COLUMNAS_CSV.map((c) => c.titulo);
  if (encabezado.join("\u0000") !== titulos.join("\u0000")) {
    diferencias.push({ tipo: "encabezados", id: null, columna: null, esperado: titulos.join(SEPARADOR), obtenido: encabezado.join(SEPARADOR), detalle: "Los encabezados no son los esperados." });
  }
  if (filas.length !== esperadas.length) {
    diferencias.push({ tipo: "cantidad", id: null, columna: null, esperado: esperadas.length, obtenido: filas.length, detalle: `Se esperaban ${esperadas.length} filas y el archivo tiene ${filas.length}.` });
  }
  // Fase 5.4: estructura. Toda fila debe tener exactamente las columnas del encabezado; una comilla sin cerrar
  // deja la última fila con otra forma y también se informa.
  if (/"/.test(texto) && (texto.match(/"/g) ?? []).length % 2 === 1) {
    diferencias.push({ tipo: "estructura", id: null, columna: null, esperado: "comillas cerradas", obtenido: "comilla sin cerrar", detalle: "El archivo tiene una comilla sin cerrar." });
  }
  filas.forEach((f, i) => {
    if (f.length !== COLUMNAS_CSV.length) {
      diferencias.push({
        tipo: "estructura", id: f[0] ?? null, columna: null, esperado: COLUMNAS_CSV.length, obtenido: f.length,
        detalle: `La fila ${i + 2} tiene ${f.length} ${f.length === 1 ? "columna" : "columnas"} y se esperaban ${COLUMNAS_CSV.length}.`,
      });
    }
  });
  const porId = new Map<string, Organizacion>(esperadas.map((o) => [o.id, o]));
  const vistas = new Set<string>();
  for (const f of filas) {
    const id = f[0] ?? "";
    const o = porId.get(id);
    if (vistas.has(id)) {
      diferencias.push({ tipo: "duplicada", id, columna: null, esperado: 1, obtenido: 2, detalle: `La organización ${id} aparece más de una vez.` });
      continue;
    }
    vistas.add(id);
    if (!o) {
      diferencias.push({ tipo: "sobrante", id, columna: null, esperado: null, obtenido: id, detalle: `La fila ${id} no corresponde a ninguna organización del filtro vigente.` });
      continue;
    }
    const esperado = celdasDe(o);
    COLUMNAS_CSV.forEach((c, i) => {
      if ((f[i] ?? null) !== esperado[i]) {
        diferencias.push({ tipo: "contenido", id, columna: c.titulo, esperado: esperado[i], obtenido: f[i] ?? null, detalle: `${c.titulo} de ${o.nombre}: se esperaba «${esperado[i]}» y figura «${f[i] ?? "sin valor"}».` });
      }
    });
  }
  for (const o of esperadas) {
    if (!vistas.has(o.id)) diferencias.push({ tipo: "faltante", id: o.id, columna: null, esperado: o.id, obtenido: null, detalle: `Falta ${o.nombre} (${o.id}).` });
  }
  return { concilia: diferencias.length === 0, filasEsperadas: esperadas.length, filasExportadas: filas.length, diferencias };
}
