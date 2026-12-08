/**
 * Fase 3.3 · Una OPERACIÓN de la interfaz = un comando con su identificador, conservado durante el intento.
 *
 * - Mismo contenido (tipo, objetivo, actor y datos) ⇒ MISMO comando y mismo id: un reintento tras un fallo de
 *   guardado o un doble clic reenvían exactamente el mismo comando (el motor lo trata con idempotencia).
 * - Contenido distinto (la persona cambió los datos, p. ej. tras un rechazo definitivo) ⇒ operación NUEVA con
 *   id nuevo: nunca se reutiliza un id con datos distintos.
 * - Tras «aplicado» se recuerda el comando: una segunda confirmación igual devuelve `repetido` sin duplicar nada.
 * - El éxito solo se informa cuando el motor confirma que guardó.
 */
import { useCallback, useRef, useState } from "react";
import { nuevoIdComando, nuevoIdOrganizacion, nuevoIdPropuesta, nuevoIdSolicitud } from "@/estado/ids";
import { useAgenda } from "@/estado/AgendaProvider";
import type { Rechazo, ResultadoEjecucion } from "@/motor/tipos";
import type { ActorId } from "@/config/perfiles";
import type { Comando, ComandoId, DatosPorComando, RefEntidad } from "@/types/registro";

export type TipoOperacionOrganizacion =
  | "crear-organizacion"
  | "editar-organizacion"
  | "archivar-organizacion"
  | "cambiar-etapa" // Fase 3.4
  | "registrar-contacto" // Fase 3.4
  | "crear-propuesta" // Fase 3.5
  | "crear-revision-propuesta"
  | "registrar-decision-comercial"
  | "crear-solicitud" // Fase 3.6
  | "decidir-solicitud";

/** Registro existente (con la versión visible al abrir) o registro nuevo (el id se genera con la operación). */
export type Objetivo = { readonly entidad: RefEntidad; readonly revisionEsperada: number } | "nuevo";

export type EstadoOperacion =
  | { readonly tipo: "inactiva" }
  | { readonly tipo: "aplicada" }
  | { readonly tipo: "fallo-guardado"; readonly detalle: string }
  | { readonly tipo: "rechazada"; readonly rechazo: Rechazo }
  | { readonly tipo: "no-disponible"; readonly detalle: string }
  /** Fase 4.2 (R-23): la fecha del dispositivo es anterior a datos ya guardados. No definitivo: mismo comando. */
  | { readonly tipo: "reloj-incompatible"; readonly detalle: string };

interface Pendiente {
  readonly firma: string;
  readonly comando: Comando;
}

export interface Operacion {
  readonly estado: EstadoOperacion;
  /** Id del comando en curso (el mismo mientras no cambie el contenido). */
  readonly comandoId: ComandoId | null;
  enviar<T extends TipoOperacionOrganizacion>(
    tipo: T,
    objetivo: Objetivo,
    datos: DatosPorComando[T],
  ): ResultadoEjecucion | null;
  /**
   * Reenvía EXACTAMENTE el comando pendiente (mismo id, instante y datos), sin recalcular nada.
   * Fase 3.4: es lo que hace «Probá de nuevo»; así un reintento nunca cambia la fecha ni el id (R-8 queda para la Fase 4).
   */
  reintentar(): ResultadoEjecucion | null;
  /** Olvida el estado mostrado (no el comando: un reenvío igual sigue usando el mismo id). */
  limpiar(): void;
  /**
   * Abandona el comando pendiente (p. ej. tras un conflicto, para revisar el estado actualizado).
   * La siguiente confirmación será una operación nueva con id nuevo.
   */
  descartar(): void;
}

export function useOperacion(actor: ActorId): Operacion {
  const agenda = useAgenda();
  const pendiente = useRef<Pendiente | null>(null);
  const enCurso = useRef(false);
  const [estado, setEstado] = useState<EstadoOperacion>({ tipo: "inactiva" });
  const [comandoId, setComandoId] = useState<ComandoId | null>(null);

  const enviar = useCallback(
    <T extends TipoOperacionOrganizacion>(tipo: T, objetivo: Objetivo, datos: DatosPorComando[T]) => {
      if (enCurso.current) return null; // reentrada durante el mismo intento
      enCurso.current = true;
      try {
        const firma = JSON.stringify({ tipo, objetivo, actor, datos });
        if (pendiente.current?.firma !== firma) {
          const entidad: RefEntidad = objetivo === "nuevo" ? registroNuevo(tipo) : objetivo.entidad;
          const comando = {
            id: nuevoIdComando(),
            tipo,
            entidad,
            actor,
            instante: agenda.instante(),
            revisionEsperada: objetivo === "nuevo" ? 0 : objetivo.revisionEsperada,
            datos,
          } as unknown as Comando;
          pendiente.current = { firma, comando };
        }
        return ejecutarPendiente();
      } finally {
        enCurso.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agenda, actor],
  );

  function ejecutarPendiente(): ResultadoEjecucion {
    const comando = pendiente.current!.comando;
    setComandoId(comando.id);
    const r = agenda.ejecutar(comando);
    if (r.estado === "aplicado") setEstado({ tipo: "aplicada" });
    else if (r.estado === "fallo-persistencia") setEstado({ tipo: "fallo-guardado", detalle: r.detalle });
    else if (r.estado === "no-disponible") setEstado({ tipo: "no-disponible", detalle: r.detalle });
    else if (r.estado === "reloj-incompatible") setEstado({ tipo: "reloj-incompatible", detalle: r.detalle });
    else setEstado({ tipo: "rechazada", rechazo: r });
    return r;
  }

  const reintentar = useCallback(() => {
    if (enCurso.current || !pendiente.current) return null;
    enCurso.current = true;
    try {
      return ejecutarPendiente();
    } finally {
      enCurso.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agenda]);

  const limpiar = useCallback(() => setEstado({ tipo: "inactiva" }), []);
  const descartar = useCallback(() => {
    pendiente.current = null;
    setComandoId(null);
    setEstado({ tipo: "inactiva" });
  }, []);
  return { estado, comandoId, enviar, reintentar, limpiar, descartar };
}

/** Registro que crea un comando de creación: el id se genera una sola vez por operación. */
function registroNuevo(tipo: TipoOperacionOrganizacion): RefEntidad {
  if (tipo === "crear-organizacion") return { tipo: "organizacion", id: nuevoIdOrganizacion() };
  if (tipo === "crear-propuesta") return { tipo: "propuesta", id: nuevoIdPropuesta() };
  if (tipo === "crear-solicitud") return { tipo: "solicitud", id: nuevoIdSolicitud() };
  throw new Error(`${tipo} no crea registros nuevos`);
}
