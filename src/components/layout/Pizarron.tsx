import { ETAPAS } from "@/config/etapas";
import type { Organizacion } from "@/types/organizacion";
import { EtiquetaEtapa } from "@/components/ui/EtiquetaEtapa";

interface Props {
  organizaciones: readonly Organizacion[];
}

/** Columnas por etapa. En 360 px se apilan; en pantallas anchas, una al lado de la otra. */
export function Pizarron({ organizaciones }: Props) {
  return (
    <ul
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5"
      aria-label="Etapas de la relación"
    >
      {ETAPAS.map((etapa) => {
        const cantidad = organizaciones.filter((c) => c.etapa === etapa.id).length;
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
                  <p className="font-titulo text-xl font-bold">
                    <span aria-hidden="true">{cantidad}</span>
                    <span className="sr-only">{cantidad} organizaciones</span>
                  </p>
                </div>
                <p className="mt-2 text-sm">{etapa.descripcion}</p>
                <p className="mt-1 text-xs font-medium text-carbon/80">
                  {etapa.limiteDias === null
                    ? "Sin límite de días"
                    : `Límite: ${etapa.limiteDias} días sin contacto`}
                </p>
              </div>
              <div className="flex flex-1 items-center justify-center p-4 text-center text-sm text-carbon/70">
                {cantidad === 0 && <p>Nada por acá todavía.</p>}
              </div>
            </section>
          </li>
        );
      })}
    </ul>
  );
}
