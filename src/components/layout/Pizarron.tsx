import { ETAPAS, type EtapaId } from "@/config/etapas";
import type { ConteoPorEtapa } from "@/types/derivados";
import type { Organizacion } from "@/types/organizacion";
import { EtiquetaEtapa } from "@/components/ui/EtiquetaEtapa";

interface Props {
  /** Organizaciones activas agrupadas por etapa (consulta `organizacionesPorEtapa`). */
  porEtapa: Readonly<Record<EtapaId, readonly Organizacion[]>>;
  /** Cantidad de activas por etapa (consulta `conteoPorEtapa`), derivada de los registros fuente. */
  conteo: ConteoPorEtapa;
  /** Abre la ficha de una organización (Fase 3.3). */
  onAbrir?: (organizacion: Organizacion) => void;
  /**
   * Fase 3.7: el pizarrón muestra solo lo que coincide con la búsqueda y los filtros. Entonces cada columna cuenta
   * RESULTADOS («coinciden»), nunca el total global, que está en «Resumen general».
   */
  filtrado?: boolean;
}

/** Columnas por etapa. En 360 px se apilan; en pantallas anchas, una al lado de la otra. */
export function Pizarron({ porEtapa, conteo, onAbrir, filtrado = false }: Props) {
  return (
    <ul
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5"
      aria-label="Etapas de la relación"
    >
      {ETAPAS.map((etapa) => {
        const cantidad = conteo[etapa.id];
        const idTitulo = `etapa-${etapa.id}`;
        return (
          <li key={etapa.id}>
            <section aria-labelledby={idTitulo} className="hoja flex h-full flex-col">
              <span aria-hidden="true" className="chincheta" />
              <div className={`rounded-t-[4px] border-b-2 border-carbon p-4 pt-5 ${etapa.fondo}`}>
                <div className="flex items-start justify-between gap-2">
                  <h2 id={idTitulo} className="text-lg font-bold leading-tight">
                    <EtiquetaEtapa etapa={etapa} />
                  </h2>
                  <p className="text-right font-titulo text-xl font-bold" data-cantidad-columna>
                    <span aria-hidden="true">{cantidad}</span>
                    {filtrado && (
                      <span aria-hidden="true" className="block text-xs font-medium">
                        {cantidad === 1 ? "coincide" : "coinciden"}
                      </span>
                    )}
                    <span className="sr-only">
                      {cantidad} {cantidad === 1 ? "organización" : "organizaciones"}
                      {filtrado && (cantidad === 1 ? " coincide con los filtros" : " coinciden con los filtros")}
                    </span>
                  </p>
                </div>
                <p className="mt-2 text-sm">{etapa.descripcion}</p>
                <p className="mt-1 text-xs font-medium text-carbon/80">
                  {etapa.limiteDias === null
                    ? "Sin límite de días"
                    : `Límite: ${etapa.limiteDias} días sin contacto`}
                </p>
              </div>
              <div className="flex flex-1 flex-col p-4 text-sm">
                {cantidad === 0 ? (
                  <p className="m-auto text-center text-carbon/70">{filtrado ? "Ninguna coincide en esta etapa." : "Nada por acá todavía."}</p>
                ) : (
                  <ul className="flex flex-col gap-2" aria-label={`Organizaciones en ${etapa.nombre}`}>
                    {porEtapa[etapa.id].map((o) => (
                      <li key={o.id}>
                        <button
                          type="button"
                          data-abrir-org={o.id}
                          onClick={() => onAbrir?.(o)}
                          className="block w-full rounded border border-carbon/30 bg-papel px-2 py-1.5 text-left hover:border-carbon hover:bg-blanco"
                        >
                          <span className="block break-words font-medium leading-snug">{o.nombre}</span>
                          <span className="block text-xs text-carbon/80">{o.localidad ?? "Sin localidad"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </li>
        );
      })}
    </ul>
  );
}
