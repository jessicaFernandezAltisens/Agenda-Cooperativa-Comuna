import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { claveDemoCorrecta } from "@/config/acceso";
import { ACTORES_DEMO, PERFILES, type ActorDemo, type Perfil, type PerfilId } from "@/config/perfiles";

/**
 * Sesión local de DEMOSTRACIÓN (Fase 3.2). Vive SOLO en memoria de React:
 * - no se guarda en localStorage, sessionStorage, cookies ni en la URL;
 * - al recargar la página se pierde y hay que volver a escribir la clave (decisión técnica);
 * - no es seguridad real: los permisos de dominio los sigue aplicando el motor según el actor sintético.
 *
 * El perfil solo se elige al entrar: para cambiarlo hay que cerrar sesión y volver a entrar.
 */
export interface SesionDemo {
  readonly perfil: PerfilId;
  readonly datosPerfil: Perfil;
  readonly actor: ActorDemo;
}

interface ContextoSesion {
  sesion: SesionDemo | null;
  /** Devuelve `true` si la clave es correcta y abre la sesión con ese perfil. No escribe nada en almacenamiento. */
  ingresar: (clave: string, perfil: PerfilId) => boolean;
  /** Olvida la sesión y el perfil. No toca los datos guardados ni genera eventos de negocio. */
  cerrarSesion: () => void;
}

const Contexto = createContext<ContextoSesion | null>(null);

/** Actor sintético aprobado para cada perfil (uno por perfil). */
export function actorDePerfil(perfil: PerfilId): ActorDemo {
  const actor = ACTORES_DEMO.find((a) => a.perfil === perfil);
  if (!actor) throw new Error(`Perfil sin actor sintético: ${perfil}`);
  return actor;
}

function crearSesion(perfil: PerfilId): SesionDemo {
  const datosPerfil = PERFILES.find((p) => p.id === perfil);
  if (!datosPerfil) throw new Error(`Perfil desconocido: ${perfil}`);
  return Object.freeze({ perfil, datosPerfil, actor: actorDePerfil(perfil) });
}

export function SesionProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<SesionDemo | null>(null);

  const ingresar = useCallback((clave: string, perfil: PerfilId) => {
    if (!claveDemoCorrecta(clave)) return false;
    setSesion(crearSesion(perfil));
    return true;
  }, []);
  const cerrarSesion = useCallback(() => setSesion(null), []);

  const valor = useMemo(() => ({ sesion, ingresar, cerrarSesion }), [sesion, ingresar, cerrarSesion]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion(): ContextoSesion {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useSesion necesita SesionProvider");
  return valor;
}

/** Para pantallas de trabajo: solo se usan con sesión abierta. */
export function usePerfilActivo(): SesionDemo & { cerrarSesion: () => void } {
  const { sesion, cerrarSesion } = useSesion();
  if (!sesion) throw new Error("usePerfilActivo necesita una sesión abierta");
  return { ...sesion, cerrarSesion };
}
