import { ETAPAS } from "@/config/etapas";
import { FILTROS_INICIALES, hayFiltros, type FiltrosOrganizaciones } from "@/lib/consultas";
import { TIPOS_ORGANIZACION, type TipoOrganizacion } from "@/types/organizacion";
import type { EtapaId } from "@/config/etapas";

const control = "min-h-11 w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm";

/**
 * Fase 3.7 · Buscador y filtros (etapa y tipo, combinados con AND). Solo cambian lo que se MUESTRA:
 * no escriben nada ni envían comandos. Anuncia la cantidad de resultados y muestra qué filtros están activos.
 */
export function BarraFiltros({
  id,
  filtros,
  onCambio,
  resultados,
  total,
  alcance,
}: {
  /** Prefijo de ids (hay una barra para activas y otra para archivadas). */
  id: string;
  filtros: FiltrosOrganizaciones;
  onCambio: (f: FiltrosOrganizaciones) => void;
  /** Cantidad de organizaciones que coinciden. */
  resultados: number;
  /** Total del alcance (activas o archivadas), para dar contexto. */
  total: number;
  alcance: "activas" | "archivadas";
}) {
  const activos = hayFiltros(filtros);
  const nombreAlcance = alcance === "activas" ? "activas" : "archivadas";
  const etiquetas = [
    filtros.texto.trim() !== "" ? `Nombre contiene «${filtros.texto.trim().replace(/\s+/g, " ")}»` : null,
    filtros.etapa !== "todas" ? `Etapa: ${ETAPAS.find((e) => e.id === filtros.etapa)!.nombre}` : null,
    filtros.tipo !== "todos" ? `Tipo: ${TIPOS_ORGANIZACION[filtros.tipo]}` : null,
  ].filter(Boolean) as string[];

  return (
    <div role="search" className="mb-6 block rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm" aria-label={`Buscar y filtrar organizaciones ${nombreAlcance}`} data-filtros={alcance}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-texto`} className="font-titulo font-bold">
            Buscar organización
          </label>
          <div className="flex min-w-0 gap-2">
            <input
              id={`${id}-texto`}
              type="search"
              autoComplete="off"
              value={filtros.texto}
              onChange={(e) => onCambio({ ...filtros, texto: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape" && filtros.texto !== "") {
                  e.preventDefault();
                  onCambio({ ...filtros, texto: "" });
                }
              }}
              placeholder="Parte del nombre"
              className={control}
            />
            {filtros.texto !== "" && (
              <button
                type="button"
                onClick={() => {
                  onCambio({ ...filtros, texto: "" });
                  document.getElementById(`${id}-texto`)?.focus();
                }}
                className="boton-secundario shrink-0 px-3"
                aria-label="Borrar la búsqueda"
              >
                <span aria-hidden="true">✕</span>
              </button>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-etapa`} className="font-titulo font-bold">
            Etapa
          </label>
          <select id={`${id}-etapa`} value={filtros.etapa} onChange={(e) => onCambio({ ...filtros, etapa: e.target.value as EtapaId | "todas" })} className={control}>
            <option value="todas">Todas las etapas</option>
            {ETAPAS.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={`${id}-tipo`} className="font-titulo font-bold">
            Tipo de organización
          </label>
          <select id={`${id}-tipo`} value={filtros.tipo} onChange={(e) => onCambio({ ...filtros, tipo: e.target.value as TipoOrganizacion | "todos" })} className={control}>
            <option value="todos">Todos los tipos</option>
            {Object.entries(TIPOS_ORGANIZACION).map(([valor, nombre]) => (
              <option key={valor} value={valor}>
                {nombre}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <p aria-live="polite" aria-atomic="true" data-resultados className="font-semibold">
          {activos
            ? `${resultados} de ${total} ${total === 1 ? "organización" : "organizaciones"} ${nombreAlcance} ${resultados === 1 ? "coincide" : "coinciden"} con la búsqueda.`
            : `Mostrando las ${total} ${total === 1 ? "organización" : "organizaciones"} ${nombreAlcance}.`}
        </p>
        {activos && (
          <>
            <ul aria-label="Filtros activos" className="flex flex-wrap gap-2" data-filtros-activos>
              {etiquetas.map((t) => (
                <li key={t} className="rounded-full border-2 border-carbon bg-mostaza-claro px-2.5 py-0.5 font-medium">
                  {t}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => onCambio(FILTROS_INICIALES)} className="boton-secundario">
              Limpiar filtros
            </button>
          </>
        )}
      </div>
    </div>
  );
}
