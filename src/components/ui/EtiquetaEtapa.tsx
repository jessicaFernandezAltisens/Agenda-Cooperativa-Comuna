import type { Etapa } from "@/config/etapas";

interface Props {
  etapa: Etapa;
}

/** Etiqueta de etapa: color + texto, nunca solo color. */
export function EtiquetaEtapa({ etapa }: Props) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-0.5 text-sm font-medium text-carbon ${etapa.fondo} ${etapa.borde}`}
    >
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${etapa.punto}`} />
      {etapa.nombre}
    </span>
  );
}
