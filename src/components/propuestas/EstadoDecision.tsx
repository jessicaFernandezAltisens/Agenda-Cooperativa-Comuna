import { NOMBRE_ESTADO } from "@/estado/propuestas";
import type { EstadoDecisionComercial } from "@/types/propuesta";

/** Estado con texto, símbolo y borde distinto: nunca solo color. Rechazada NO usa el rojo ladrillo. */
const ESTILO: Record<EstadoDecisionComercial, { clase: string; simbolo: string }> = {
  pendiente: { clase: "border-dashed border-carbon bg-mostaza-claro", simbolo: "…" },
  aceptada: { clase: "border-solid border-oliva bg-oliva-claro", simbolo: "✓" },
  rechazada: { clase: "border-double border-carbon bg-carbon-claro", simbolo: "✕" },
};

export function EstadoDecision({ estado }: { estado: EstadoDecisionComercial }) {
  const e = ESTILO[estado];
  return (
    <span
      data-estado-decision={estado}
      className={`inline-flex items-center gap-1.5 rounded-full border-[3px] px-2.5 py-0.5 text-sm font-semibold text-carbon ${e.clase}`}
    >
      <span aria-hidden="true">{e.simbolo}</span>
      {NOMBRE_ESTADO[estado]}
    </span>
  );
}
