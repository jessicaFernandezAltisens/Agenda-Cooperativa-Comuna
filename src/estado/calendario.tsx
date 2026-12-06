/**
 * Fase 3.4 · Calendario de referencia compartido (resuelve R-17).
 *
 * Un único `CalendarioProvider` mantiene «hoy» en America/Montevideo (vía `agenda.hoy()`, que usa el reloj
 * inyectable de la agenda y no la zona horaria del navegador) y avisa a toda la interfaz cuando cambia el día:
 * - comprueba cada minuto con un solo `setInterval`;
 * - comprueba también al recuperar el foco de la ventana, al volver a una pestaña oculta o suspendida
 *   (`visibilitychange`) y al restaurarse la página desde la caché del navegador (`pageshow`);
 * - solo vuelve a renderizar si el día cambió; no escribe nada, no envía comandos ni genera eventos;
 * - libera el temporizador y los oyentes al desmontar. En StrictMode el efecto se monta, se limpia y se vuelve
 *   a montar: siempre queda UN temporizador activo.
 * No sincroniza datos entre pestañas.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAgenda } from "@/estado/AgendaProvider";
import type { Fecha } from "@/types/comun";

export const INTERVALO_CALENDARIO_MS = 60_000;

const ContextoHoy = createContext<Fecha | null>(null);

export function CalendarioProvider({ children }: { children: ReactNode }) {
  const agenda = useAgenda();
  const [hoy, setHoy] = useState<Fecha>(() => agenda.hoy());

  useEffect(() => {
    const comprobar = () => {
      const actual = agenda.hoy();
      setHoy((previo) => (previo === actual ? previo : actual));
    };
    const alVolverVisible = () => {
      if (document.visibilityState !== "hidden") comprobar();
    };
    comprobar();
    const temporizador = setInterval(comprobar, INTERVALO_CALENDARIO_MS);
    window.addEventListener("focus", comprobar);
    window.addEventListener("pageshow", comprobar);
    document.addEventListener("visibilitychange", alVolverVisible);
    return () => {
      clearInterval(temporizador);
      window.removeEventListener("focus", comprobar);
      window.removeEventListener("pageshow", comprobar);
      document.removeEventListener("visibilitychange", alVolverVisible);
    };
  }, [agenda]);

  return <ContextoHoy.Provider value={hoy}>{children}</ContextoHoy.Provider>;
}

/** «Hoy» de referencia (AAAA-MM-DD, America/Montevideo). Se actualiza solo al cambiar el día. */
export function useHoy(): Fecha {
  const hoy = useContext(ContextoHoy);
  if (hoy === null) throw new Error("useHoy necesita CalendarioProvider");
  return hoy;
}
