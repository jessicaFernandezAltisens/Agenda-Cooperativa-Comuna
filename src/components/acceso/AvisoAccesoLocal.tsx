import { AVISO_ACCESO_LOCAL } from "@/config/acceso";

/** Aviso obligatorio de la Fase 3.2. Mismo texto en la entrada y en el encabezado. */
export function AvisoAccesoLocal({ className = "" }: { className?: string }) {
  return (
    <p data-aviso="acceso-local" className={className}>
      {AVISO_ACCESO_LOCAL}
    </p>
  );
}
