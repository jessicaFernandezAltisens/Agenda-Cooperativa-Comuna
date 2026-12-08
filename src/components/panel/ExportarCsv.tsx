import { useState } from "react";
import { useAgenda } from "@/estado/AgendaProvider";
import type { FiltrosOrganizaciones } from "@/lib/consultas";
import { descargarTexto } from "@/lib/descarga";
import { conciliarCsv, generarCsv, nombreCsv, type AlcanceCsv, type ConciliacionCsv } from "@/lib/exportacionCsv";
import type { PersistenciaV2 } from "@/types/persistencia";

/**
 * Fase 5.3 · Descarga del CSV de lo que muestra la vista con el filtro vigente (los tres perfiles, solo lectura).
 * Concilia el texto descargado con los registros fuente y muestra el resultado; nunca da por buena una diferencia.
 * No escribe en localStorage ni genera eventos.
 */
export function ExportarCsv({ estado, filtros, alcance }: { estado: Readonly<PersistenciaV2>; filtros: FiltrosOrganizaciones; alcance: AlcanceCsv }) {
  const agenda = useAgenda();
  const [hecho, setHecho] = useState<{ nombre: string; filas: number; conciliacion: ConciliacionCsv } | null>(null);

  function exportar() {
    const csv = generarCsv(estado, filtros, alcance);
    const nombre = nombreCsv(alcance, agenda.hoy(), agenda.instante());
    descargarTexto(csv.texto, nombre, "text/csv;charset=utf-8");
    setHecho({ nombre, filas: csv.filas, conciliacion: conciliarCsv(estado, filtros, alcance, csv.texto) });
  }

  const c = hecho?.conciliacion;
  return (
    <div className="mb-6 mt-3" data-exportar-csv={alcance}>
      <button type="button" onClick={exportar} className="boton-secundario" data-descargar-csv>
        Descargar CSV de {alcance === "activas" ? "lo que ves" : "las archivadas que ves"}
      </button>
      <div role="status" className="empty:hidden">
        {hecho && c?.concilia && (
          <p className="mt-2 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm" data-csv-resultado="concilia">
            {hecho.filas === 0 ? (
              <>
                El filtro no tiene resultados: <strong className="break-all font-semibold">{hecho.nombre}</strong> tiene solo los
                encabezados.
              </>
            ) : (
              <>
                Descargamos <strong className="break-all font-semibold">{hecho.nombre}</strong> con {hecho.filas}{" "}
                {hecho.filas === 1 ? "organización" : "organizaciones"}. Las filas y los valores coinciden con los registros.
              </>
            )}
          </p>
        )}
      </div>
      {hecho && c && !c.concilia && (
        <div role="alert" className="mt-2 rounded-md border-4 border-carbon bg-mostaza px-3 py-2 text-sm" data-csv-resultado="diferencias">
          <p className="font-semibold">
            El archivo {hecho.nombre} no coincide con los registros ({c.diferencias.length}{" "}
            {c.diferencias.length === 1 ? "diferencia" : "diferencias"}).
          </p>
          <ul className="mt-1 list-disc pl-5">
            {c.diferencias.map((d, i) => (
              <li key={i} data-diferencia-csv={d.tipo}>
                {d.detalle}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
