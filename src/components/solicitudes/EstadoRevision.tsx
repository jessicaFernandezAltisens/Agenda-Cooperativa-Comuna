import { NOMBRE_ESTADO_REVISION } from "@/estado/solicitudes";
import type { EstadoDecisionRevision } from "@/types/solicitud";

/** Estado de una solicitud con texto, símbolo y borde distinto (nunca solo color; sin rojo ladrillo). */
const ESTILO: Record<EstadoDecisionRevision, { clase: string; simbolo: string }> = {
  pendiente: { clase: "border-dashed border-carbon bg-mostaza-claro", simbolo: "…" },
  aprobada: { clase: "border-solid border-oliva bg-oliva-claro", simbolo: "✓" },
  rechazada: { clase: "border-double border-carbon bg-carbon-claro", simbolo: "✕" },
};

export function EstadoRevision({ estado }: { estado: EstadoDecisionRevision }) {
  const e = ESTILO[estado];
  return (
    <span
      data-estado-solicitud={estado}
      className={`inline-flex items-center gap-1.5 rounded-full border-[3px] px-2.5 py-0.5 text-sm font-semibold text-carbon ${e.clase}`}
    >
      <span aria-hidden="true">{e.simbolo}</span>
      {NOMBRE_ESTADO_REVISION[estado]}
    </span>
  );
}
