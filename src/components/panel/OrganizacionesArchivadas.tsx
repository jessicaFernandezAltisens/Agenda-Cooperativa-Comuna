import { useEffect, useRef } from "react";
import { BarraFiltros } from "@/components/panel/BarraFiltros";
import { ExportarCsv } from "@/components/panel/ExportarCsv";
import { EtiquetaEtapa } from "@/components/ui/EtiquetaEtapa";
import { ETAPAS } from "@/config/etapas";
import { formatoFecha } from "@/estado/formularioOrganizacion";
import { FILTROS_INICIALES, filtrarOrganizaciones, organizacionesArchivadas, type FiltrosOrganizaciones } from "@/lib/consultas";
import { hoyEnReferencia } from "@/lib/validacion";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import { TIPOS_ORGANIZACION } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/**
 * Fase 3.7 · Vista «Organizaciones archivadas» (resuelve R-19). Solo consulta, para los tres perfiles:
 * buscar, filtrar por etapa y tipo, y abrir la ficha (propuestas, solicitudes y antecedentes). Las archivadas no
 * entran en el pizarrón, los contadores activos ni «Sin contacto». No hay desarchivado ni borrado.
 */
export function OrganizacionesArchivadas({
  estado,
  filtros,
  onFiltros,
  onAbrir,
  onVolver,
  enfocar,
}: {
  estado: Readonly<PersistenciaV2>;
  filtros: FiltrosOrganizaciones;
  onFiltros: (f: FiltrosOrganizaciones) => void;
  onAbrir: (o: Organizacion) => void;
  onVolver: () => void;
  /** Organización cuya ficha se acaba de cerrar: recibe el foco al volver. */
  enfocar?: OrganizacionId;
}) {
  const todas = organizacionesArchivadas(estado);
  const resultados = filtrarOrganizaciones(estado, filtros, "archivadas");
  const titulo = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const item = enfocar ? lista.current?.querySelector<HTMLButtonElement>(`[data-abrir-archivada="${enfocar}"]`) : null;
    (item ?? titulo.current)?.focus();
  }, [enfocar]);

  return (
    <section aria-labelledby="archivadas-titulo" data-vista="archivadas">
      <button type="button" onClick={onVolver} className="boton-secundario mb-4">
        ← Volver al pizarrón
      </button>
      <h2 id="archivadas-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-bold">
        Organizaciones archivadas
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm">
        Solo para consultar: no se editan, no se desarchivan y no reciben contactos, etapas, propuestas ni solicitudes. Sus
        antecedentes se conservan completos.
      </p>
      {todas.length === 0 ? (
        <p className="rounded-md border-2 border-dashed border-carbon/50 bg-papel px-3 py-3" data-sin-archivadas>
          Todavía no hay organizaciones archivadas.
        </p>
      ) : (
        <>
          <BarraFiltros id="filtro-archivadas" filtros={filtros} onCambio={onFiltros} resultados={resultados.length} total={todas.length} alcance="archivadas" />
          <ExportarCsv estado={estado} filtros={filtros} alcance="archivadas" />
          {resultados.length === 0 ? (
            <SinResultados onLimpiar={() => onFiltros(FILTROS_INICIALES)} />
          ) : (
            <ul ref={lista} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Organizaciones archivadas">
              {resultados.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    data-abrir-archivada={o.id}
                    onClick={() => onAbrir(o)}
                    className="flex h-full w-full flex-col gap-1 rounded-md border-2 border-carbon bg-blanco p-3 text-left shadow-pizarron-sm hover:bg-papel"
                  >
                    <span className="break-words font-titulo font-bold">{o.nombre}</span>
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <EtiquetaEtapa etapa={ETAPAS.find((e) => e.id === o.etapa)!} />
                      <span>{TIPOS_ORGANIZACION[o.tipo]}</span>
                    </span>
                    <span className="text-sm" data-fecha-archivo>
                      Archivada el {formatoFecha(hoyEnReferencia(new Date(o.archivadaEn!)))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Estado vacío de una búsqueda sin coincidencias. «Limpiar filtros» no modifica datos ni envía comandos. */
export function SinResultados({ onLimpiar }: { onLimpiar: () => void }) {
  return (
    <div className="mb-6 flex flex-col items-start gap-3 rounded-md border-2 border-dashed border-carbon/60 bg-papel px-4 py-4" data-sin-resultados>
      <p className="font-medium">No encontramos organizaciones con estos filtros.</p>
      <button type="button" onClick={onLimpiar} className="boton-secundario">
        Limpiar filtros
      </button>
    </div>
  );
}
