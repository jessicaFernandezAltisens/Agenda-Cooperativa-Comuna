/**
 * Capa React de la agenda (Fase 3.1): contexto + hooks. Sin reglas de negocio.
 * - `AgendaProvider` inicia la agenda una vez (idempotente aunque StrictMode repita el efecto).
 * - `useFaseAgenda` lee la instantánea con `useSyncExternalStore`: se vuelve a renderizar SOLO cuando el motor
 *   confirma, y React da de baja la suscripción al desmontar.
 * - Los componentes no mutan entidades: el estado confirmado está congelado y los cambios van por `ejecutar`.
 */
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { agendaDeLaAplicacion, type Agenda, type FaseAgenda } from "@/estado/agenda";

const ContextoAgenda = createContext<Agenda | null>(null);

export function AgendaProvider({ agenda = agendaDeLaAplicacion, children }: { agenda?: Agenda; children: ReactNode }) {
  useEffect(() => {
    agenda.iniciar();
  }, [agenda]);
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
