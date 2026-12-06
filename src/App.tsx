import { AgendaProvider } from "@/estado/AgendaProvider";
import type { Agenda } from "@/estado/agenda";
import { SesionProvider, useSesion } from "@/lib/perfilActivo";
import { Acceso } from "@/pages/Acceso";
import { Inicio } from "@/pages/Inicio";

/** `agenda` solo se indica en pruebas; la aplicación usa la instancia única `agendaDeLaAplicacion`. */
export default function App({ agenda }: { agenda?: Agenda } = {}) {
  return (
    <AgendaProvider agenda={agenda}>
      <SesionProvider>
        <Puerta />
      </SesionProvider>
    </AgendaProvider>
  );
}

/**
 * Única vía hacia las pantallas de trabajo: sin sesión se muestra SIEMPRE la entrada.
 * No hay rutas ni enlaces directos: la URL (ruta o #ancla) no abre el pizarrón.
 */
export function Puerta() {
  const { sesion } = useSesion();
  return sesion ? <Inicio /> : <Acceso />;
}
