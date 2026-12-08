import { forwardRef } from "react";
import { mensajeRechazo } from "@/estado/formularioOrganizacion";
import type { EstadoOperacion } from "@/estado/useOperacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/** Fase 4.2 (R-23): mensaje cuando la fecha del dispositivo es anterior a datos ya guardados. */
export const TEXTO_RELOJ_INCOMPATIBLE =
  "La fecha del dispositivo no coincide con los datos guardados. Revisá la fecha y la hora y probá de nuevo. No se modificaron los datos.";

/**
 * Fase 3.4 · Aviso de una operación que no se guardó (fallo, rechazo o conflicto). Nunca muestra éxito:
 * el éxito lo informa quien llama, solo cuando el motor confirma.
 */
export const AvisoOperacion = forwardRef<
  HTMLDivElement,
  { estado: EstadoOperacion; datos: Readonly<PersistenciaV2>; falloGuardado: string; conflicto: (esperada: number, actual: number) => string }
>(function AvisoOperacion({ estado: st, datos, falloGuardado, conflicto }, ref) {
  return (
    <div ref={ref} tabIndex={-1} className="empty:hidden">
      {st.tipo === "fallo-guardado" && (
        <p role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm font-semibold">
          {falloGuardado}
        </p>
      )}
      {st.tipo === "no-disponible" && (
        <p role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm font-semibold">
          La agenda no está disponible: no se guardó nada.
        </p>
      )}
      {st.tipo === "reloj-incompatible" && (
        <p role="alert" data-reloj-incompatible className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm font-semibold">
          {TEXTO_RELOJ_INCOMPATIBLE}
        </p>
      )}
      {st.tipo === "rechazada" && (
        <div role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm">
          <p className="font-semibold">
            {st.rechazo.codigo === "conflicto-version" && st.rechazo.conflicto
              ? conflicto(st.rechazo.conflicto.versionEsperada, st.rechazo.conflicto.versionActual)
              : mensajeRechazo(st.rechazo, datos)}
          </p>
          {st.rechazo.registroPendiente && <p>Tampoco pudimos registrar este rechazo. Probá de nuevo para registrarlo.</p>}
        </div>
      )}
    </div>
  );
});

/** ¿Hay que ofrecer «Probá de nuevo» con el MISMO comando? */
export const hayQueReintentar = (st: EstadoOperacion) =>
  st.tipo === "fallo-guardado" ||
  st.tipo === "reloj-incompatible" ||
  (st.tipo === "rechazada" && !!st.rechazo.registroPendiente);

/** ¿El último intento chocó con una versión más nueva? (sin registro pendiente) */
export const esConflicto = (st: EstadoOperacion) =>
  st.tipo === "rechazada" && st.rechazo.codigo === "conflicto-version" && !st.rechazo.registroPendiente;
