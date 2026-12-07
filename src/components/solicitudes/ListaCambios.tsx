import type { CambioVisible } from "@/estado/solicitudes";

/** Cambios de una solicitud: valor en la versión de partida y valor propuesto. Solo lectura. */
export function ListaCambios({ cambios, etiqueta = "Cambios solicitados" }: { cambios: readonly CambioVisible[]; etiqueta?: string }) {
  return (
    <ul aria-label={etiqueta} className="flex flex-col gap-1.5" data-cambios>
      {cambios.map((c) => (
        <li key={c.campo} className="min-w-0 rounded border border-carbon/30 bg-blanco px-2 py-1.5 text-sm">
          <span className="font-semibold">{c.campo}:</span> <span className="break-words">«{c.anterior}»</span>{" "}
          <span aria-hidden="true">→</span>
          <span className="sr-only">pasa a</span> <strong className="break-words">«{c.propuesto}»</strong>
        </li>
      ))}
    </ul>
  );
}
