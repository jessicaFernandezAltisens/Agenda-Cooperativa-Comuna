import { createContext, useContext, useState, type ReactNode } from "react";
import { ACTORES_DEMO, type ActorDemo, type PerfilId } from "@/config/perfiles";

/**
 * Perfil elegido en la entrada. Solo vive en memoria (no se guarda en localStorage):
 * es una ayuda de demostración, no seguridad real.
 */
interface ContextoPerfil {
  perfil: PerfilId;
  actor: ActorDemo;
  elegirPerfil: (perfil: PerfilId) => void;
}

const Contexto = createContext<ContextoPerfil | null>(null);

export function PerfilActivoProvider({ children }: { children: ReactNode }) {
  const [perfil, elegirPerfil] = useState<PerfilId>("operacion");
  const actor = ACTORES_DEMO.find((a) => a.perfil === perfil) ?? ACTORES_DEMO[0];
  return (
    <Contexto.Provider value={{ perfil, actor, elegirPerfil }}>{children}</Contexto.Provider>
  );
}

export function usePerfilActivo(): ContextoPerfil {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("usePerfilActivo necesita PerfilActivoProvider");
  return valor;
}
