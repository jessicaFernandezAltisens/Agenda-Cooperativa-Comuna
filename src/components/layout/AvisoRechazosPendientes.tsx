import { useEffect, useRef, useSyncExternalStore } from "react";
import { useAgenda } from "@/estado/AgendaProvider";

/**
 * Fase 4.2 · R-16-3. Aviso mientras haya rechazos cuyo registro técnico sigue pendiente (solo en la memoria del motor).
 * - La región accesible (`role="status"`) está SIEMPRE montada y vacía si no hay pendientes: los lectores de pantalla
 *   anuncian los cambios de una región que ya existía. Su texto solo cambia cuando cambia la cantidad (sin repeticiones).
 * - Con pendientes, la misma región se ve como una franja fija arriba (`sticky`): visible aunque la página esté
 *   desplazada, sin mover el foco ni desplazar la página. Mientras se ve, `scroll-padding-top` evita que un control
 *   enfocado quede debajo de la franja.
 * - Registra `beforeunload` SOLO mientras haya pendientes; no escribe nada ni bloquea la salida.
 * - Vive fuera de la sesión: cerrar sesión o cambiar de perfil no pierde los pendientes (el motor se reutiliza).
 */
export function AvisoRechazosPendientes() {
  const agenda = useAgenda();
  const pendientes = useSyncExternalStore(agenda.suscribirPendientes, agenda.rechazosPendientes);
  const hay = pendientes > 0;
  const region = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hay) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Algunos navegadores todavía lo necesitan para mostrar su confirmación estándar.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [hay]);

  // Mientras la franja está fija arriba, el desplazamiento por foco deja libre su altura.
  useEffect(() => {
    const el = region.current;
    if (!hay || !el) return;
    const raiz = document.documentElement;
    const ajustar = () => {
      raiz.style.scrollPaddingTop = `${Math.ceil(el.getBoundingClientRect().height) + 8}px`;
    };
    ajustar();
    const observador = typeof ResizeObserver === "function" ? new ResizeObserver(ajustar) : null;
    observador?.observe(el);
    return () => {
      observador?.disconnect();
      raiz.style.scrollPaddingTop = "";
    };
  }, [hay]);

  return (
    <div
      ref={region}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-region-pendientes
      data-rechazos-pendientes={hay ? "" : undefined}
      className={hay ? "sticky top-0 z-30 border-b-2 border-carbon bg-mostaza-claro px-4 py-2 text-sm text-carbon" : undefined}
    >
      {hay && (
        <p className="mx-auto max-w-6xl">
          <strong className="font-semibold">
            {pendientes === 1
              ? "Hay 1 rechazo que todavía no pudimos registrar."
              : `Hay ${pendientes} rechazos que todavía no pudimos registrar.`}
          </strong>{" "}
          Si cerrás o recargás la página ahora, puede perderse. Se va a registrar con la próxima operación que se guarde
          bien, o podés probar de nuevo desde su aviso. Es posible que el navegador te pida confirmar antes de salir, pero
          no siempre lo hace.
        </p>
      )}
    </div>
  );
}
