import { useEffect, useMemo, useRef } from "react";
import { ETAPAS } from "@/config/etapas";
import { conciliar, SIN_DATOS, type Diferencia, type Indicador, type RegistroConciliado } from "@/lib/conciliacion";
import { hayFiltros, type FiltrosOrganizaciones } from "@/lib/consultas";
import { aMostrados, valoresDeLasVistas } from "@/lib/valoresVistas";
import type { Fecha } from "@/types/comun";
import { TIPOS_ORGANIZACION } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/**
 * Fase 5.2 · Panel de conciliación (solo consulta, los tres perfiles). Compara la reconstrucción independiente del
 * motor (`conciliar`) con los valores que muestran las vistas (`valoresDeLasVistas`). No escribe ni genera eventos:
 * se recalcula al cambiar los datos confirmados, los filtros o la fecha de referencia.
 */
export function PanelConciliacion({
  estado,
  hoy,
  filtrosActivas,
  filtrosArchivadas,
  onVolver,
}: {
  estado: Readonly<PersistenciaV2>;
  hoy: Fecha;
  filtrosActivas: FiltrosOrganizaciones;
  filtrosArchivadas: FiltrosOrganizaciones;
  onVolver?: () => void;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const vistas = useMemo(() => valoresDeLasVistas(estado, hoy, filtrosActivas, filtrosArchivadas), [estado, hoy, filtrosActivas, filtrosArchivadas]);
  const r = useMemo(
    () => conciliar(estado, { hoy, filtros: filtrosActivas, filtrosArchivadas, mostrados: aMostrados(vistas, estado.organizaciones.map((o) => o.id)) }),
    [estado, hoy, filtrosActivas, filtrosArchivadas, vistas],
  );
  const t = r.totales;
  const nombres = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of estado.organizaciones) m.set(o.id, o.nombre);
    for (const p of estado.propuestas) m.set(p.id, `Propuesta de ${m.get(p.organizacionId) ?? p.organizacionId}`);
    for (const s of estado.solicitudes) m.set(s.id, `Solicitud sobre ${m.get(s.partida.entidad.id) ?? s.partida.entidad.id}`);
    return m;
  }, [estado]);
  const resultado = !r.concilia ? "diferencias" : r.verificable === "completa" ? "completa" : "parcial";
  const noReconstruibles = r.registros.filter((x) => x.reconstruccion !== "verificada");

  return (
    <section aria-labelledby="conciliacion-titulo" data-vista="conciliacion">
      {onVolver && (
        <button type="button" onClick={onVolver} className="boton-secundario mb-4">
          ← Volver al pizarrón
        </button>
      )}
      <h2 id="conciliacion-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-bold">
        Conciliación
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm">
        Recalculamos los totales desde los registros y su historial, y los comparamos con lo que muestran el resumen, el
        pizarrón, las archivadas y las fichas. Es solo de consulta: no cambia ningún dato.
      </p>
      <p className="mb-4 text-sm" data-referencia-conciliacion>
        Fecha de referencia: <strong>{hoy}</strong> · Revisión <strong>{r.revision}</strong> · Pizarrón:{" "}
        <strong>{describirFiltros(filtrosActivas)}</strong> · Archivadas: <strong>{describirFiltros(filtrosArchivadas)}</strong>
      </p>

      <Resultado resultado={resultado} diferencias={r.diferencias.length} parciales={noReconstruibles.length} />

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Tabla titulo="Totales generales" id="totales-generales" filas={[
          { etiqueta: "Organizaciones activas", reconstruido: t.activas, vista: vistas.totalActivas },
          ...ETAPAS.map((e) => ({ etiqueta: `Activas en ${e.nombre}`, reconstruido: t.porEtapa[e.id], vista: vistas.porEtapa[e.id] })),
          { etiqueta: "Archivadas", reconstruido: t.archivadas, vista: vistas.archivadas },
          { etiqueta: "Sin contacto", reconstruido: t.sinContacto, vista: vistas.sinContacto },
          { etiqueta: "Solicitudes por revisar", reconstruido: t.solicitudesPendientes, vista: vistas.solicitudesPorRevisar },
        ]} />
        <div className="flex flex-col gap-6">
          <Tabla titulo="Con los filtros vigentes" id="totales-filtrados" filas={[
            { etiqueta: "Activas que coinciden", reconstruido: t.filtradas.activas, vista: vistas.resultadosActivas },
            ...ETAPAS.map((e) => ({ etiqueta: `Coinciden en ${e.nombre}`, reconstruido: t.filtradas.porEtapa[e.id], vista: vistas.resultadosActivasPorEtapa[e.id] })),
            { etiqueta: "Archivadas que coinciden", reconstruido: t.filtradas.archivadas, vista: vistas.resultadosArchivadas },
          ]} />
          <section aria-labelledby="sin-contacto-etapa-titulo" className="hoja p-4 pt-5" data-sin-contacto-por-etapa>
            <span aria-hidden="true" className="chincheta" />
            <h3 id="sin-contacto-etapa-titulo" className="text-lg font-bold">Sin contacto por etapa (con el filtro)</h3>
            <dl className="mt-2 flex flex-col gap-2 text-sm">
              {ETAPAS.map((e) => (
                <ValorIndicador key={e.id} etapa={e.id} nombre={e.nombre} indicador={t.filtradas.sinContactoPorEtapa[e.id]} />
              ))}
            </dl>
          </section>
        </div>
      </div>

      <section aria-labelledby="diferencias-titulo" className="hoja mt-6 p-4 pt-5" data-diferencias>
        <span aria-hidden="true" className="chincheta" />
        <h3 id="diferencias-titulo" className="text-lg font-bold">Diferencias ({r.diferencias.length})</h3>
        {r.diferencias.length === 0 ? (
          <p className="mt-2 text-sm">No se detectaron diferencias.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {r.diferencias.map((d, i) => (
              <ItemDiferencia key={`${d.ambito}:${d.clave}:${i}`} d={d} nombres={nombres} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="cobertura-titulo" className="hoja mt-6 p-4 pt-5" data-cobertura>
        <span aria-hidden="true" className="chincheta" />
        <h3 id="cobertura-titulo" className="text-lg font-bold">Cobertura histórica por registro</h3>
        <p className="mt-2 text-sm" data-cobertura-resumen>
          {contar(r.registros, "verificada")} con historial completo · {contar(r.registros, "parcial")} con historial parcial ·{" "}
          {contar(r.registros, "sin-historial")} sin historial
        </p>
        {noReconstruibles.length > 0 && (
          <>
            <p className="mt-2 text-sm">
              Estos registros no se pueden reconstruir enteros: sus datos iniciales vienen de la base sintética o de una copia
              migrada, sin eventos que los respalden. No inventamos historial.
            </p>
            <ul className="mt-2 flex flex-col gap-1 text-sm" data-no-reconstruibles>
              {noReconstruibles.map((x) => (
                <li key={`${x.tipo}:${x.id}`} data-registro={x.id} data-reconstruccion={x.reconstruccion} className="break-words">
                  <strong className="font-semibold">{nombres.get(x.id) ?? x.id}</strong> —{" "}
                  {x.reconstruccion === "parcial" ? `historial parcial (${x.eventos} ${x.eventos === 1 ? "movimiento" : "movimientos"})` : "sin historial"}
                </li>
              ))}
            </ul>
          </>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-titulo font-bold">Ver los {r.registros.length} registros</summary>
          <ul className="mt-2 flex flex-col gap-1" data-todos-los-registros>
            {r.registros.map((x) => (
              <li key={`${x.tipo}:${x.id}`} className="break-words">
                {nombres.get(x.id) ?? x.id}: {TEXTO_RECONSTRUCCION[x.reconstruccion]}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </section>
  );
}

const TEXTO_RECONSTRUCCION = { verificada: "historial completo", parcial: "historial parcial", "sin-historial": "sin historial" } as const;
const contar = (rs: readonly RegistroConciliado[], tipo: RegistroConciliado["reconstruccion"]) => rs.filter((x) => x.reconstruccion === tipo).length;
const AMBITO: Readonly<Record<Diferencia["ambito"], string>> = {
  historial: "Historial", resumen: "Resumen", filtro: "Filtro", ficha: "Ficha", mostrado: "Valor mostrado",
};

function describirFiltros(f: FiltrosOrganizaciones): string {
  if (!hayFiltros(f)) return "sin filtros";
  const partes = [
    f.texto.trim() && `«${f.texto.trim()}»`,
    f.etapa !== "todas" && ETAPAS.find((e) => e.id === f.etapa)?.nombre,
    f.tipo !== "todos" && TIPOS_ORGANIZACION[f.tipo],
  ].filter(Boolean);
  return partes.join(", ");
}

function Resultado({ resultado, diferencias, parciales }: { resultado: "diferencias" | "completa" | "parcial"; diferencias: number; parciales: number }) {
  if (resultado === "diferencias") {
    return (
      <div role="alert" className="rounded-md border-4 border-carbon bg-mostaza px-4 py-3 text-carbon" data-resultado-conciliacion="diferencias">
        <p className="font-semibold">
          {diferencias === 1 ? "Se detectó 1 diferencia." : `Se detectaron ${diferencias} diferencias.`} Los totales no concilian.
        </p>
        <p className="mt-1 text-sm">Revisá el detalle más abajo: cada diferencia indica qué se esperaba y qué se encontró.</p>
      </div>
    );
  }
  return (
    <div
      role="status"
      className={`rounded-md border-2 border-carbon px-4 py-3 ${resultado === "completa" ? "bg-oliva-claro" : "bg-cielo-claro"}`}
      data-resultado-conciliacion={resultado}
    >
      <p className="font-semibold">
        {resultado === "completa"
          ? "Sin diferencias detectadas. Cobertura histórica completa."
          : "Sin diferencias detectadas. Cobertura histórica parcial."}
      </p>
      {resultado === "parcial" && (
        <p className="mt-1 text-sm">
          {parciales === 1 ? "1 registro no se puede" : `${parciales} registros no se pueden`} reconstruir entero desde su
          historial: la comparación es válida, pero no cubre su origen.
        </p>
      )}
    </div>
  );
}

function Tabla({ titulo, id, filas }: { titulo: string; id: string; filas: { etiqueta: string; reconstruido: number; vista: number }[] }) {
  return (
    <section aria-labelledby={`${id}-titulo`} className="hoja p-4 pt-5" data-tabla={id}>
      <span aria-hidden="true" className="chincheta" />
      <h3 id={`${id}-titulo`} className="text-lg font-bold">{titulo}</h3>
      <table className="mt-2 w-full table-fixed text-sm">
        <colgroup>
          <col className="w-[46%]" />
          <col className="w-[22%]" />
          <col className="w-[18%]" />
          <col className="w-[14%]" />
        </colgroup>
        <thead>
          <tr className="border-b-2 border-carbon text-left align-bottom text-xs leading-tight">
            <th scope="col" className="py-1 pr-2 font-titulo">Indicador</th>
            <th scope="col" className="break-words py-1 pr-1 text-right font-titulo">Cálculo</th>
            <th scope="col" className="break-words py-1 pr-1 text-right font-titulo">Pantalla</th>
            <th scope="col" className="py-1 text-right font-titulo"><span className="sr-only">Resultado</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const ok = f.reconstruido === f.vista;
            return (
              <tr key={f.etiqueta} className="border-b border-carbon/20" data-fila={f.etiqueta} data-coincide={ok}>
                <th scope="row" className="break-words py-1 pr-2 text-left font-normal">{f.etiqueta}</th>
                <td className="py-1 pr-2 text-right font-titulo font-bold">{f.reconstruido}</td>
                <td className="py-1 pr-2 text-right font-titulo font-bold">{f.vista}</td>
                <td className="py-1 text-right">{ok ? <span aria-label="Coincide">✓</span> : <strong className="rounded bg-mostaza px-1 text-xs">✗ Difiere</strong>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function ValorIndicador({ etapa, nombre, indicador }: { etapa: string; nombre: string; indicador: Indicador }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3" data-indicador={etapa} data-aplicable={indicador.aplicable}>
      <dt>{nombre}</dt>
      <dd className="text-right">
        {indicador.aplicable ? (
          <strong className="font-titulo">{indicador.valor}</strong>
        ) : (
          <>
            <strong className="font-titulo">{SIN_DATOS}</strong> <span className="block text-xs">{indicador.motivo}</span>
          </>
        )}
      </dd>
    </div>
  );
}

function ItemDiferencia({ d, nombres }: { d: Diferencia; nombres: ReadonlyMap<string, string> }) {
  const id = d.clave.split(":").find((p) => nombres.has(p));
  const mostrar = (v: unknown) => (v === null || v === undefined ? "sin valor" : Array.isArray(v) ? v.join(", ") : String(v));
  return (
    <li className="rounded-md border-2 border-carbon bg-blanco p-3 text-sm" data-diferencia={d.ambito}>
      <p className="font-semibold">
        {AMBITO[d.ambito]} · <span className="break-all">{id ? nombres.get(id) : d.clave}</span>
      </p>
      <p className="mt-1">{d.detalle}</p>
      <p className="mt-1 text-xs">
        Esperado: <strong>{mostrar(d.esperado)}</strong> · Obtenido: <strong>{mostrar(d.obtenido)}</strong>
      </p>
    </li>
  );
}
