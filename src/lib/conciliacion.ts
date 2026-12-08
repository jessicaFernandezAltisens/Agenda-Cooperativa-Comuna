/**
 * Fase 5.1 · MOTOR DE CONCILIACIÓN (CA-14). Lógica pura, independiente de React: no lee ni escribe almacenamiento,
 * no modifica el estado recibido y no guarda contadores (todo se recalcula en cada llamada).
 *
 * 1. RECONSTRUCCIÓN HISTÓRICA de cada registro (organizaciones, propuestas y solicitudes) a partir de sus eventos:
 *    la cadena de versiones y de instantáneas (`estadoAnterior` → `estadoNuevo`) debe ser continua y el último
 *    `estadoNuevo` debe coincidir con el registro guardado. Sin inventar eventos:
 *    - `verificada`: el historial empieza en la creación (versión 0) y llega al registro actual;
 *    - `parcial`: el historial existe pero empieza en una versión posterior (base sintética de la semilla o datos
 *      migrados que se editaron después): solo es verificable desde ese punto;
 *    - `sin-historial`: ningún evento (registros iniciales de la semilla o copias migradas desde v1): el registro se
 *      toma tal cual y se informa como NO reconstruible, nunca como verificado.
 * 2. TOTALES RECONSTRUIDOS de forma independiente sobre los registros reconstruidos, con las reglas vigentes
 *    (archivadas fuera de los contadores activos; «Sin contacto» según `estadoContacto`; filtros con la misma
 *    normalización que `filtrarOrganizaciones`).
 * 3. COMPARACIÓN con las consultas que alimentan los resúmenes y las fichas, y con los valores que se muestren
 *    (`mostrados`, opcional): toda discrepancia se detalla; nada se completa con ceros.
 * 4. INDICADORES con denominador: si no hay casos aplicables el resultado es «Sin datos», nunca 0.
 */
import { ETAPAS, type EtapaId } from "@/config/etapas";
import {
  cantidadSinContacto,
  conteoPorEtapa,
  FILTROS_INICIALES,
  filtrarOrganizaciones,
  organizacionesArchivadas,
  propuestasDeOrganizacion,
  solicitudesDeOrganizacion,
  solicitudesPendientes,
  type FiltrosOrganizaciones,
} from "@/lib/consultas";
import { estadoContacto } from "@/lib/seguimiento";
import { iguales, normalizarNombre } from "@/lib/validacion";
import type { Fecha } from "@/types/comun";
import type { ConteoPorEtapa } from "@/types/derivados";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";
import type { Evento } from "@/types/registro";
import type { Solicitud } from "@/types/solicitud";

export type TipoRegistro = "organizacion" | "propuesta" | "solicitud";
export type Reconstruccion = "verificada" | "parcial" | "sin-historial";

export interface RegistroConciliado {
  readonly tipo: TipoRegistro;
  readonly id: string;
  readonly reconstruccion: Reconstruccion;
  readonly eventos: number;
}

/** Valor de un indicador: un número solo si hay casos aplicables; si no, «Sin datos» con su motivo. */
export type Indicador = { readonly aplicable: true; readonly valor: number } | { readonly aplicable: false; readonly motivo: string };
export const SIN_DATOS = "Sin datos";
export const textoIndicador = (i: Indicador): string => (i.aplicable ? String(i.valor) : SIN_DATOS);

export interface Diferencia {
  readonly ambito: "historial" | "resumen" | "filtro" | "ficha" | "mostrado";
  readonly clave: string;
  readonly esperado: unknown;
  readonly obtenido: unknown;
  readonly detalle: string;
}

export interface TotalesConciliados {
  readonly activas: number;
  readonly archivadas: number;
  readonly porEtapa: ConteoPorEtapa;
  readonly sinContacto: number;
  readonly solicitudesPendientes: number;
  readonly filtradas: {
    readonly activas: number;
    readonly porEtapa: ConteoPorEtapa;
    readonly archivadas: number;
    /** «Sin contacto» por etapa dentro del filtro de activas. */
    readonly sinContactoPorEtapa: Readonly<Record<EtapaId, Indicador>>;
  };
  readonly porOrganizacion: Readonly<Record<string, { readonly propuestas: number; readonly solicitudes: number }>>;
}

/** Lo que una pantalla o exportación muestra, para comprobar que coincide (todo opcional). */
export interface ValoresMostrados {
  readonly totalActivas?: number | null;
  readonly archivadas?: number | null;
  readonly porEtapa?: Partial<Record<EtapaId, number | null>>;
  readonly sinContacto?: number | null;
  readonly solicitudesPorRevisar?: number | null;
  readonly resultadosActivas?: number | null;
  /** Fase 5.3 (observación de la 5.2): columnas del pizarrón con el filtro vigente. */
  readonly resultadosActivasPorEtapa?: Partial<Record<EtapaId, number | null>>;
  readonly resultadosArchivadas?: number | null;
  readonly sinContactoPorEtapa?: Partial<Record<EtapaId, number | string | null>>;
  readonly fichas?: Readonly<Record<string, { readonly propuestas?: number | null; readonly solicitudes?: number | null }>>;
}

export interface OpcionesConciliacion {
  readonly hoy: Fecha;
  readonly filtros?: FiltrosOrganizaciones;
  readonly filtrosArchivadas?: FiltrosOrganizaciones;
  readonly mostrados?: ValoresMostrados;
}

export interface ResultadoConciliacion {
  readonly revision: number;
  readonly hoy: Fecha;
  /** true solo si no hay ninguna diferencia. */
  readonly concilia: boolean;
  /** `completa` si todos los registros se reconstruyen desde su creación; si no, `parcial`. */
  readonly verificable: "completa" | "parcial";
  readonly registros: readonly RegistroConciliado[];
  /** Registros sin historial o con historial parcial (no reconstruibles íntegramente). */
  readonly noReconstruibles: readonly string[];
  readonly totales: TotalesConciliados;
  readonly diferencias: readonly Diferencia[];
}

const conteoVacio = (): Record<EtapaId, number> => Object.fromEntries(ETAPAS.map((e) => [e.id, 0])) as Record<EtapaId, number>;

/** Campos de primer nivel en los que difieren dos registros (para detallar la diferencia). */
function camposDistintos(a: object, b: object): string[] {
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...claves].filter((k) => !iguales((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])).sort();
}

/** Reconstruye un registro desde sus eventos (ordenados por versión) y detalla las incoherencias. */
function reconstruir<T extends { readonly id: string; readonly version: number }>(
  tipo: TipoRegistro,
  registro: T,
  eventos: readonly Evento[],
  diferencias: Diferencia[],
): { readonly reconstruido: T; readonly conciliado: RegistroConciliado } {
  const propios = eventos.filter((e) => e.entidad.tipo === tipo && e.entidad.id === registro.id).sort((a, b) => a.versionNueva - b.versionNueva);
  if (propios.length === 0) {
    return { reconstruido: registro, conciliado: { tipo, id: registro.id, reconstruccion: "sin-historial", eventos: 0 } };
  }
  for (let i = 1; i < propios.length; i++) {
    const [prev, ev] = [propios[i - 1], propios[i]];
    if (ev.versionAnterior !== prev.versionNueva || !iguales(ev.estadoAnterior, prev.estadoNuevo)) {
      diferencias.push({
        ambito: "historial", clave: `${tipo}:${registro.id}:v${ev.versionNueva}`, esperado: prev.versionNueva, obtenido: ev.versionAnterior,
        detalle: `El historial de ${registro.id} se corta: el evento ${ev.id} no continúa al anterior.`,
      });
    }
  }
  const ultimo = propios[propios.length - 1];
  const reconstruido = ultimo.estadoNuevo as unknown as T;
  if (!iguales(reconstruido, registro)) {
    diferencias.push({
      ambito: "historial", clave: `${tipo}:${registro.id}`, esperado: camposDistintos(reconstruido, registro), obtenido: registro.version,
      detalle: `${registro.id} no coincide con su último evento (${ultimo.id}) en: ${camposDistintos(reconstruido, registro).join(", ")}.`,
    });
  }
  const desdeCreacion = propios[0].versionAnterior === 0 && propios[0].estadoAnterior === null;
  return { reconstruido, conciliado: { tipo, id: registro.id, reconstruccion: desdeCreacion ? "verificada" : "parcial", eventos: propios.length } };
}

/** Criterio del filtro (texto, etapa y tipo), independiente de `filtrarOrganizaciones`. También lo usa la conciliación del CSV. */
export function coincide(o: Organizacion, f: FiltrosOrganizaciones): boolean {
  const texto = normalizarNombre(f.texto);
  return (texto === "" || normalizarNombre(o.nombre).includes(texto)) && (f.etapa === "todas" || o.etapa === f.etapa) && (f.tipo === "todos" || o.tipo === f.tipo);
}

export function conciliar(estado: Readonly<PersistenciaV2>, opciones: OpcionesConciliacion): ResultadoConciliacion {
  const { hoy, filtros = FILTROS_INICIALES, filtrosArchivadas = FILTROS_INICIALES, mostrados } = opciones;
  const diferencias: Diferencia[] = [];
  const registros: RegistroConciliado[] = [];

  // 1. Reconstrucción histórica.
  const recon = <T extends { readonly id: string; readonly version: number }>(tipo: TipoRegistro, lista: readonly T[]) =>
    lista.map((r) => {
      const x = reconstruir(tipo, r, estado.eventos, diferencias);
      registros.push(x.conciliado);
      return x.reconstruido;
    });
  const orgs = recon<Organizacion>("organizacion", estado.organizaciones);
  const propuestas = recon<PropuestaComercial>("propuesta", estado.propuestas);
  const solicitudes = recon<Solicitud>("solicitud", estado.solicitudes);
  const existentes = new Set(registros.map((r) => `${r.tipo}:${r.id}`));
  for (const e of estado.eventos) {
    if (!existentes.has(`${e.entidad.tipo}:${e.entidad.id}`)) {
      diferencias.push({ ambito: "historial", clave: `evento:${e.id}`, esperado: "registro existente", obtenido: e.entidad.id, detalle: `El evento ${e.id} apunta a un registro que no existe (${e.entidad.id}).` });
    }
  }

  // 2. Totales reconstruidos (independientes de las consultas).
  const activas = orgs.filter((o) => o.archivadaEn === null);
  const porEtapa = conteoVacio();
  for (const o of activas) porEtapa[o.etapa]++;
  const filtradasActivas = activas.filter((o) => coincide(o, filtros));
  const filtradasPorEtapa = conteoVacio();
  const sinContactoFiltrado = conteoVacio();
  for (const o of filtradasActivas) {
    filtradasPorEtapa[o.etapa]++;
    if (estadoContacto(o, hoy).sinContacto) sinContactoFiltrado[o.etapa]++;
  }
  const sinContactoPorEtapa = Object.fromEntries(
    ETAPAS.map((e): [EtapaId, Indicador] => [
      e.id,
      e.limiteDias === null
        ? { aplicable: false, motivo: "La etapa no tiene límite de días sin contacto." }
        : filtradasPorEtapa[e.id] === 0
          ? { aplicable: false, motivo: "No hay organizaciones activas en esta etapa con el filtro vigente." }
          : { aplicable: true, valor: sinContactoFiltrado[e.id] },
    ]),
  ) as Record<EtapaId, Indicador>;
  const porOrganizacion = Object.fromEntries(
    orgs.map((o) => [o.id, { propuestas: propuestas.filter((p) => p.organizacionId === o.id).length, solicitudes: solicitudes.filter((s) => s.partida.entidad.id === o.id).length }]),
  );
  const totales: TotalesConciliados = {
    activas: activas.length,
    archivadas: orgs.length - activas.length,
    porEtapa,
    sinContacto: activas.filter((o) => estadoContacto(o, hoy).sinContacto).length,
    solicitudesPendientes: solicitudes.filter((s) => s.decision.estado === "pendiente").length,
    filtradas: {
      activas: filtradasActivas.length,
      porEtapa: filtradasPorEtapa,
      archivadas: orgs.filter((o) => o.archivadaEn !== null && coincide(o, filtrosArchivadas)).length,
      sinContactoPorEtapa,
    },
    porOrganizacion,
  };

  // 3. Comparación con las consultas que alimentan resúmenes, filtros y fichas.
  const comparar = (ambito: Diferencia["ambito"], clave: string, esperado: number, obtenido: unknown, que: string) => {
    if (obtenido !== esperado) {
      diferencias.push({ ambito, clave, esperado, obtenido: obtenido ?? null, detalle: `${que}: se reconstruyen ${esperado} y figura ${obtenido ?? "sin valor"}.` });
    }
  };
  const conteo = conteoPorEtapa(estado);
  comparar("resumen", "activas", totales.activas, ETAPAS.reduce((n, e) => n + conteo[e.id], 0), "Organizaciones activas");
  for (const e of ETAPAS) comparar("resumen", `etapa:${e.id}`, porEtapa[e.id], conteo[e.id], `Activas en ${e.nombre}`);
  comparar("resumen", "archivadas", totales.archivadas, organizacionesArchivadas(estado).length, "Organizaciones archivadas");
  comparar("resumen", "sin-contacto", totales.sinContacto, cantidadSinContacto(estado, hoy), "Sin contacto");
  comparar("resumen", "solicitudes-pendientes", totales.solicitudesPendientes, solicitudesPendientes(estado).length, "Solicitudes por revisar");
  const filtradas = filtrarOrganizaciones(estado, filtros, "activas");
  comparar("filtro", "activas", totales.filtradas.activas, filtradas.length, "Activas con el filtro vigente");
  for (const e of ETAPAS) comparar("filtro", `etapa:${e.id}`, filtradasPorEtapa[e.id], filtradas.filter((o) => o.etapa === e.id).length, `Filtradas en ${e.nombre}`);
  comparar("filtro", "archivadas", totales.filtradas.archivadas, filtrarOrganizaciones(estado, filtrosArchivadas, "archivadas").length, "Archivadas con el filtro vigente");
  for (const o of estado.organizaciones) {
    comparar("ficha", `${o.id}:propuestas`, porOrganizacion[o.id].propuestas, propuestasDeOrganizacion(estado, o.id).length, `Propuestas de ${o.id}`);
    comparar("ficha", `${o.id}:solicitudes`, porOrganizacion[o.id].solicitudes, solicitudesDeOrganizacion(estado, o.id).length, `Solicitudes de ${o.id}`);
  }

  // 4. Valores mostrados (si se informan): un valor ausente no se da por 0, y un 0 donde corresponde «Sin datos» es diferencia.
  if (mostrados) {
    const ver = (clave: string, esperado: number, valor: number | null | undefined, que: string) => {
      if (valor !== undefined) comparar("mostrado", clave, esperado, valor, que);
    };
    ver("total-activas", totales.activas, mostrados.totalActivas, "Total de activas mostrado");
    ver("archivadas", totales.archivadas, mostrados.archivadas, "Archivadas mostradas");
    ver("sin-contacto", totales.sinContacto, mostrados.sinContacto, "Sin contacto mostrado");
    ver("solicitudes-por-revisar", totales.solicitudesPendientes, mostrados.solicitudesPorRevisar, "Solicitudes por revisar mostradas");
    ver("resultados-activas", totales.filtradas.activas, mostrados.resultadosActivas, "Resultados del filtro de activas mostrados");
    ver("resultados-archivadas", totales.filtradas.archivadas, mostrados.resultadosArchivadas, "Resultados del filtro de archivadas mostrados");
    for (const e of ETAPAS) ver(`etapa:${e.id}`, porEtapa[e.id], mostrados.porEtapa?.[e.id], `Activas en ${e.nombre} mostradas`);
    for (const e of ETAPAS) {
      ver(`resultados-etapa:${e.id}`, filtradasPorEtapa[e.id], mostrados.resultadosActivasPorEtapa?.[e.id], `Resultados del filtro en ${e.nombre} mostrados`);
    }
    for (const [id, f] of Object.entries(mostrados.fichas ?? {})) {
      const real = porOrganizacion[id];
      if (!real) {
        diferencias.push({ ambito: "mostrado", clave: `${id}`, esperado: "organización existente", obtenido: id, detalle: `Se muestra una ficha de ${id}, que no existe.` });
        continue;
      }
      ver(`${id}:propuestas`, real.propuestas, f.propuestas, `Propuestas mostradas en la ficha de ${id}`);
      ver(`${id}:solicitudes`, real.solicitudes, f.solicitudes, `Solicitudes mostradas en la ficha de ${id}`);
    }
    for (const e of ETAPAS) {
      const valor = mostrados.sinContactoPorEtapa?.[e.id];
      if (valor === undefined) continue;
      const ind = sinContactoPorEtapa[e.id];
      const esperado = textoIndicador(ind);
      if (String(valor ?? "") !== esperado) {
        diferencias.push({
          ambito: "mostrado", clave: `sin-contacto:${e.id}`, esperado, obtenido: valor,
          detalle: ind.aplicable ? `Sin contacto en ${e.nombre}: corresponde ${esperado} y se muestra ${valor ?? "sin valor"}.` : `Sin contacto en ${e.nombre}: corresponde «${SIN_DATOS}» (${ind.motivo}) y se muestra ${valor ?? "sin valor"}.`,
        });
      }
    }
  }

  const noReconstruibles = registros.filter((r) => r.reconstruccion !== "verificada").map((r) => `${r.tipo}:${r.id}`);
  return {
    revision: estado.revision,
    hoy,
    concilia: diferencias.length === 0,
    verificable: noReconstruibles.length === 0 ? "completa" : "parcial",
    registros,
    noReconstruibles,
    totales,
    diferencias,
  };
}
