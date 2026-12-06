import { diasSinContacto, limiteDeEtapa } from "@/lib/seguimiento";
import type { Fecha } from "@/types/comun";
import type { Organizacion } from "@/types/organizacion";

interface Props {
  /** Organizaciones activas que superan el límite de su etapa (consulta `organizacionesSinContacto`). */
  organizaciones: readonly Organizacion[];
  /** «Hoy» en America/Montevideo, para calcular los días. */
  hoy: Fecha;
  /** Abre la ficha de una organización (Fase 3.3). */
  onAbrir?: (organizacion: Organizacion) => void;
}

/**
 * Lista «Sin contacto»: único lugar donde se usa el rojo ladrillo.
 * Muestra la marca calculada por el dominio; no guarda días ni contadores.
 */
export function ListaSinContacto({ organizaciones, hoy, onAbrir }: Props) {
  const cantidad = organizaciones.length;
  return (
    <section
      aria-labelledby="titulo-sin-contacto"
      className="hoja mb-8 border-ladrillo bg-ladrillo-claro"
    >
      <span aria-hidden="true" className="chincheta" />
      <div className="flex flex-col gap-1 p-4 pt-5">
        <div className="flex items-start justify-between gap-2">
          <h2 id="titulo-sin-contacto" className="flex items-center gap-2 text-xl font-bold text-ladrillo">
            <span aria-hidden="true" className="h-3 w-3 rounded-full bg-ladrillo" />
            Sin contacto
          </h2>
          <p className="font-titulo text-xl font-bold text-ladrillo">
            <span aria-hidden="true">{cantidad}</span>
            <span className="sr-only">{cantidad} {cantidad === 1 ? "organización" : "organizaciones"} sin contacto</span>
          </p>
        </div>
        <p className="text-sm">A quién hay que volver a escribir.</p>
        {cantidad === 0 ? (
          <p className="mt-2 text-sm text-carbon/70">Nadie superó el límite de días de su etapa. ¡Bien ahí!</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2" aria-label="Organizaciones sin contacto">
            {organizaciones.map((o) => (
              <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded border-2 border-ladrillo bg-blanco px-3 py-2">
                <button
                  type="button"
                  data-abrir-org={o.id}
                  onClick={() => onAbrir?.(o)}
                  className="min-h-11 break-words text-left font-medium underline decoration-ladrillo decoration-2 underline-offset-4 hover:decoration-4"
                >
                  {o.nombre}
                </button>
                <span className="text-sm">
                  <strong>{diasSinContacto(o, hoy)} días</strong> sin contacto (límite: {limiteDeEtapa(o.etapa)})
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
