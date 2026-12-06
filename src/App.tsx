import { Inicio } from "@/pages/Inicio";
import { AgendaProvider } from "@/estado/AgendaProvider";
import type { Agenda } from "@/estado/agenda";
import { PerfilActivoProvider } from "@/lib/perfilActivo";

/** `agenda` solo se indica en pruebas; la aplicación usa la instancia única `agendaDeLaAplicacion`. */
export default function App({ agenda }: { agenda?: Agenda } = {}) {
  return (
    <AgendaProvider agenda={agenda}>
      <PerfilActivoProvider>
        <Inicio />
      </PerfilActivoProvider>
    </AgendaProvider>
  );
}
