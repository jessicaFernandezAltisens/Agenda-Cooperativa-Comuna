import { EstadoDecision } from "@/components/propuestas/EstadoDecision";
import { decisionesHistoricas } from "@/lib/consultas";
import { formatoInstante, nombreActor } from "@/lib/formato";
import { formatoImporte } from "@/lib/importes";
import type { PropuestaComercial } from "@/types/propuesta";

/**
 * Antecedentes de una propuesta: todas sus revisiones, de la 1 a la vigente, con su importe histórico y su
 * decisión tal como se registró (`decisionesHistoricas`). Solo lectura: no hay ningún control de edición.
 */
export function HistorialRevisiones({ propuesta }: { propuesta: PropuestaComercial }) {
  const revisiones = decisionesHistoricas(propuesta);
  const numeroVigente = revisiones[revisiones.length - 1].numero;
  const numeroDe = (id: string | null) => revisiones.find((r) => r.revisionId === id)?.numero;
  return (
    <ol className="flex flex-col gap-3" aria-label={`Revisiones de la propuesta ${propuesta.id}`}>
      {revisiones.map((r) => (
        <li key={r.revisionId} data-revision={r.numero} className="rounded-md border-2 border-carbon/40 bg-papel p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="font-titulo font-bold">Revisión {r.numero}</h5>
            <EstadoDecision estado={r.estado} />
            {r.numero === numeroVigente && (
              <span className="rounded-sm bg-carbon px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-blanco">Vigente</span>
            )}
          </div>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <Fila etiqueta="Identificador" valor={r.revisionId} mono />
            <Fila
              etiqueta="Revisión anterior"
              valor={r.revisionAnteriorId ? `Revisión ${numeroDe(r.revisionAnteriorId)} (${r.revisionAnteriorId})` : "Ninguna (es la primera)"}
            />
            <Fila etiqueta="Importe" valor={formatoImporte(r.importe)} />
            <Fila etiqueta="Creada por" valor={`${nombreActor(r.creadaPor)} · ${formatoInstante(r.creadaEn)}`} />
            <Fila
              etiqueta="Decisión"
              valor={r.registradaEn ? `${nombreActor(r.registradaPor)} · ${formatoInstante(r.registradaEn)}` : "Sin decisión todavía"}
            />
            <Fila etiqueta="Motivo" valor={r.estado === "pendiente" ? "—" : (r.motivo ?? "Sin motivo")} />
          </dl>
        </li>
      ))}
    </ol>
  );
}

function Fila({ etiqueta, valor, mono = false }: { etiqueta: string; valor: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">{etiqueta}</dt>
      <dd className={`break-words ${mono ? "break-all font-mono text-xs" : ""}`}>{valor}</dd>
    </div>
  );
}
