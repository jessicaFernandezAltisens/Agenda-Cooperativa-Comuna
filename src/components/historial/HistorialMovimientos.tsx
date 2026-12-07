import { useEffect, useRef } from "react";
import { Dato, TarjetaMovimiento } from "@/components/historial/TarjetaMovimiento";
import { formatoInstante, nombreActor } from "@/lib/formato";
import {
  consultarHistorial,
  FILTROS_HISTORIAL_INICIALES,
  tieneEventoDeCreacion,
  type FiltrosHistorial,
  type TipoRegistroHistorial,
} from "@/lib/historial";
import type { OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

const control = "min-h-11 w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm";

/**
 * Fase 3.8 · «Historial de movimientos» (R-15). Solo lectura para los tres perfiles. Lee los eventos confirmados con
 * la consulta central `consultarHistorial`; los comandos rechazados van aparte y no cuentan como movimientos.
 * Los filtros viven en memoria: consultar no escribe ni genera eventos.
 */
export function HistorialMovimientos({
  estado,
  filtros,
  onFiltros,
  onVolver,
  textoVolver,
}: {
  estado: Readonly<PersistenciaV2>;
  filtros: FiltrosHistorial;
  onFiltros: (f: FiltrosHistorial) => void;
  onVolver: () => void;
  textoVolver: string;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const resultado = consultarHistorial(estado, filtros);
  const hayFiltros = filtros.organizacionId !== "todas" || filtros.registro !== "todos" || filtros.desde !== "" || filtros.hasta !== "";
  const activas = estado.organizaciones.filter((o) => o.archivadaEn === null);
  const archivadas = estado.organizaciones.filter((o) => o.archivadaEn !== null);
  const orgElegida = filtros.organizacionId !== "todas" ? estado.organizaciones.find((o) => o.id === filtros.organizacionId) : undefined;
  const cambiar = (p: Partial<FiltrosHistorial>) => onFiltros({ ...filtros, ...p });

  return (
    <section aria-labelledby="historial-titulo" data-vista="historial">
      <button type="button" onClick={onVolver} className="boton-secundario mb-4">
        {textoVolver}
      </button>
      <h2 id="historial-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-bold">
        Historial de movimientos
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm">
        Todo lo que se confirmó, del más reciente al más antiguo. Es de solo lectura: nada de lo que hagas acá cambia los datos.
      </p>

      <div role="search" aria-label="Filtrar movimientos" className="mb-6 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm" data-filtros-historial>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="historial-organizacion" className="font-titulo font-bold">
              Organización
            </label>
            <select id="historial-organizacion" value={filtros.organizacionId} onChange={(e) => cambiar({ organizacionId: e.target.value as OrganizacionId | "todas" })} className={control}>
              <option value="todas">Todas las organizaciones</option>
              <optgroup label="Activas">
                {activas.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </optgroup>
              {archivadas.length > 0 && (
                <optgroup label="Archivadas">
                  {archivadas.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nombre} (archivada)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="historial-registro" className="font-titulo font-bold">
              Registro
            </label>
            <select id="historial-registro" value={filtros.registro} onChange={(e) => cambiar({ registro: e.target.value as TipoRegistroHistorial | "todos" })} className={control}>
              <option value="todos">Todos los registros</option>
              <option value="organizacion">Organizaciones</option>
              <option value="propuesta">Propuestas comerciales</option>
              <option value="solicitud">Correcciones, ajustes y cierres</option>
            </select>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="historial-desde" className="font-titulo font-bold">
              Desde
            </label>
            <input id="historial-desde" type="date" value={filtros.desde} onChange={(e) => cambiar({ desde: e.target.value })} aria-describedby="historial-zona" aria-invalid={!resultado.ok || undefined} className={control} />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="historial-hasta" className="font-titulo font-bold">
              Hasta
            </label>
            <input id="historial-hasta" type="date" value={filtros.hasta} onChange={(e) => cambiar({ hasta: e.target.value })} aria-describedby="historial-zona" aria-invalid={!resultado.ok || undefined} className={control} />
          </div>
        </div>
        <p id="historial-zona" className="mt-2 text-xs">
          Días de calendario en Montevideo; las dos fechas se incluyen.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {resultado.ok ? (
            <p aria-live="polite" aria-atomic="true" className="font-semibold" data-cantidad-movimientos>
              {resultado.movimientos.length} {resultado.movimientos.length === 1 ? "movimiento coincide" : "movimientos coinciden"}
              {hayFiltros ? " con los filtros." : " (todo el historial)."}
            </p>
          ) : (
            <p role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 font-semibold" data-error-periodo>
              {resultado.error}
            </p>
          )}
          {hayFiltros && (
            <button type="button" onClick={() => onFiltros(FILTROS_HISTORIAL_INICIALES)} className="boton-secundario">
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {orgElegida && !tieneEventoDeCreacion(estado, orgElegida.id) && (
        <p className="mb-4 rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm" data-sin-creacion>
          Sin antecedente disponible del alta de {orgElegida.nombre}: forma parte de los datos iniciales, que no tienen evento de creación
          ni fecha de corte.
        </p>
      )}

      {resultado.ok &&
        (resultado.movimientos.length === 0 ? (
          <div className="mb-6 flex flex-col items-start gap-3 rounded-md border-2 border-dashed border-carbon/60 bg-papel px-4 py-4" data-sin-movimientos>
            <p className="font-medium">{hayFiltros ? "No encontramos movimientos para este período." : "Todavía no hay movimientos confirmados."}</p>
            {hayFiltros && (
              <button type="button" onClick={() => onFiltros(FILTROS_HISTORIAL_INICIALES)} className="boton-secundario">
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <ol className="flex flex-col gap-3" aria-label="Movimientos confirmados">
            {resultado.movimientos.map((m) => (
              <TarjetaMovimiento key={m.evento.id} movimiento={m} estado={estado} />
            ))}
          </ol>
        ))}

      {resultado.ok && resultado.rechazados.length > 0 && (
        <section aria-labelledby="rechazados-titulo" className="mt-8 rounded-md border-2 border-dashed border-carbon bg-papel p-4" data-rechazados>
          <h3 id="rechazados-titulo" className="text-lg font-bold">
            Comandos rechazados (registro técnico)
          </h3>
          <p className="mt-1 text-sm">
            No son movimientos: no cambiaron ningún dato, no tienen versiones ni revisión global y no se cuentan arriba.
          </p>
          <ul className="mt-3 flex flex-col gap-3" aria-label="Comandos rechazados">
            {resultado.rechazados.map((r) => (
              <li key={r.comando.id} className="rounded-md border-2 border-carbon/50 bg-blanco p-3 text-sm" data-rechazado={r.comando.id}>
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                  <Dato etiqueta="Comando" valor={r.comando.id} mono />
                  <Dato etiqueta="Tipo de comando (original)" valor={String(r.comando.tipo)} mono />
                  <Dato etiqueta="Registro" valor={`${r.comando.entidad.tipo} · ${r.comando.entidad.id}`} mono />
                  <Dato etiqueta="Actor" valor={`${nombreActor(r.comando.actor)} (${r.comando.actor})`} />
                  <Dato etiqueta="Intentado" valor={formatoInstante(r.comando.instante)} />
                  <Dato etiqueta="Registrado" valor={r.registradoEn ? formatoInstante(r.registradoEn) : r.sintetico ? "Antecedente de la semilla" : "Sin antecedente disponible"} />
                  <Dato etiqueta="Motivo del rechazo" valor={`${r.codigo}: ${r.detalle}`} />
                  <Dato etiqueta="Efecto" valor="Ninguno: no se aplicó" />
                </dl>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
