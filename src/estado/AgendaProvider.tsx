/**
 * Capa React de la agenda (Fase 3.1): contexto + hooks. Sin reglas de negocio.
 * - `AgendaProvider` solo PUBLICA la agenda; no la inicia. Desde la Fase 3.2 la inicia `useIniciarAgenda`,
 *   que se llama en las pantallas de trabajo, es decir, recién después de un acceso correcto.
 *   `iniciar` es idempotente: StrictMode, cerrar sesión y volver a entrar reutilizan el mismo motor sin re-sembrar.
 * - `useFaseAgenda` lee la instantánea con `useSyncExternalStore`: se vuelve a renderizar SOLO cuando el motor
 *   confirma, y React da de baja la suscripción al desmontar.
 * - Los componentes no mutan entidades: el estado confirmado está congelado y los cambios van por `ejecutar`.
 */
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { agendaDeLaAplicacion, type Agenda, type FaseAgenda } from "@/estado/agenda";

const ContextoAgenda = createContext<Agenda | null>(null);

export function AgendaProvider({ agenda = agendaDeLaAplicacion, children }: { agenda?: Agenda; children: ReactNode }) {
  return <ContextoAgenda.Provider value={agenda}>{children}</ContextoAgenda.Provider>;
}

export function useAgenda(): Agenda {
  const agenda = useContext(ContextoAgenda);
  if (!agenda) throw new Error("useAgenda necesita AgendaProvider");
  return agenda;
}

export function useFaseAgenda(): FaseAgenda {
  const agenda = useAgenda();
  return useSyncExternalStore(agenda.suscribir, agenda.instantanea, agenda.instantanea);
}

/** Inicia la agenda (una sola vez por sesión de página; las llamadas siguientes no hacen nada). */
export function useIniciarAgenda(): void {
  const agenda = useAgenda();
  useEffect(() => {
    agenda.iniciar();
  }, [agenda]);
}
