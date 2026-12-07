import { useEffect, useSyncExternalStore } from "react";
import { useAgenda } from "@/estado/AgendaProvider";

/**
 * Fase 4.2 · R-16-3. Aviso mientras haya rechazos cuyo registro técnico sigue pendiente (solo en la memoria del motor).
 * - Se muestra y registra `beforeunload` SOLO mientras haya pendientes; al guardarse todos, desaparece y se retira.
 * - No escribe nada ni bloquea la salida: el navegador decide si muestra su confirmación (no siempre lo hace).
 * - Vive fuera de la sesión: cerrar sesión o cambiar de perfil no pierde los pendientes (el motor se reutiliza).
 */
export function AvisoRechazosPendientes() {
  const agenda = useAgenda();
  const pendientes = useSyncExternalStore(agenda.suscribirPendientes, agenda.rechazosPendientes);
  const hay = pendientes > 0;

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

  if (!hay) return null;
  return (
    <div role="status" data-rechazos-pendientes className="border-b-2 border-carbon bg-mostaza-claro px-4 py-2 text-sm text-carbon">
      <p className="mx-auto max-w-6xl">
        <strong className="font-semibold">
          {pendientes === 1
            ? "Hay 1 rechazo que todavía no pudimos registrar."
            : `Hay ${pendientes} rechazos que todavía no pudimos registrar.`}
        </strong>{" "}
        Si cerrás o recargás la página ahora, puede perderse. Se va a registrar con la próxima operación que se guarde
        bien, o podés probar de nuevo desde su aviso. Es posible que el navegador te pida confirmar antes de salir, pero no
        siempre lo hace.
      </p>
    </div>
  );
}
