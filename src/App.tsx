import { Inicio } from "@/pages/Inicio";
import { PerfilActivoProvider } from "@/lib/perfilActivo";

export default function App() {
  return (
    <PerfilActivoProvider>
      <Inicio />
    </PerfilActivoProvider>
  );
}
