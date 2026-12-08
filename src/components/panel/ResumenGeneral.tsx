import { ETAPAS } from "@/config/etapas";
import type { ConteoPorEtapa } from "@/types/derivados";

/**
 * Fase 3.7 · Contadores GLOBALES de organizaciones activas (todas, sin búsqueda ni filtros). Se calculan con
 * `conteoPorEtapa` en cada lectura; no se guardan. Se muestran aparte de los resultados filtrados para no confundirlos.
 */
export function ResumenGeneral({
  conteo,
  archivadas,
  onArchivadas,
  onHistorial,
  onCopias,
  onConciliacion,
}: {
  conteo: ConteoPorEtapa;
  archivadas: number;
  onArchivadas: () => void;
  /** Fase 3.8. */
  onHistorial: () => void;
  /** Fase 4.4: copias de seguridad JSON. */
  onCopias?: () => void;
  /** Fase 5.2: panel de conciliación (solo consulta). */
  onConciliacion?: () => void;
}) {
  const total = ETAPAS.reduce((n, e) => n + conteo[e.id], 0);
  return (
    <section aria-labelledby="resumen-titulo" className="mb-6 rounded-md border-2 border-carbon bg-papel p-4" data-resumen-general>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="resumen-titulo" className="text-lg font-bold">
          Resumen general
        </h2>
        <p className="text-sm">Todas las organizaciones activas, sin filtros.</p>
      </div>
      <p className="mt-1 font-titulo text-2xl font-bold" data-total-activas>
        {total} {total === 1 ? "organización activa" : "organizaciones activas"}
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Organizaciones activas por etapa (total)">
        {ETAPAS.map((e) => (
          <li key={e.id} data-global-etapa={e.id}>
            {e.nombre}: <strong>{conteo[e.id]}</strong>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button type="button" onClick={onArchivadas} className="boton-secundario" data-ir-archivadas>
          Organizaciones archivadas ({archivadas})
        </button>
        <button type="button" onClick={onHistorial} className="boton-secundario" data-ir-historial>
          Historial de movimientos
        </button>
        {onCopias && (
          <button type="button" onClick={onCopias} className="boton-secundario" data-ir-copias>
            Copias de seguridad
          </button>
        )}
        {onConciliacion && (
          <button type="button" onClick={onConciliacion} className="boton-secundario" data-ir-conciliacion>
            Conciliación
          </button>
        )}
      </div>
    </section>
  );
}
