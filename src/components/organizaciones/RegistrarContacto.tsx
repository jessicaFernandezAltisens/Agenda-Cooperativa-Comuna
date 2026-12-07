import { useEffect, useRef } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { useAgenda } from "@/estado/AgendaProvider";
import { useHoy } from "@/estado/calendario";
import { useOperacion } from "@/estado/useOperacion";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Fecha } from "@/types/comun";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/**
 * Fase 3.4 · «Registrar contacto» directo: sin formulario y sin pedir fecha.
 * Envía `registrar-contacto` con «hoy» en America/Montevideo según el reloj de la agenda y la versión visible.
 * - Éxito: solo cuando el motor confirma (`onRegistrado`).
 * - Fallo de guardado: «Probá de nuevo» reenvía EXACTAMENTE el mismo comando (mismo id y misma fecha).
 * - Conflicto: no se sobrescribe nada; «Revisá el estado actualizado» descarta la operación y muestra lo vigente.
 */
export function RegistrarContacto({
  organizacion,
  datos,
  onRegistrado,
  etiqueta,
}: {
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  /** Recibe la fecha de contacto confirmada (R-8: la del intento original si se confirmó al día siguiente). */
  onRegistrado: (fecha: Fecha) => void;
  /** Nombre accesible del botón (en listas incluye la organización). */
  etiqueta?: string;
}) {
  const agenda = useAgenda();
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const aviso = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const st = operacion.estado;

  const volverAlBoton = useRef(false);
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
    else if (volverAlBoton.current) {
      volverAlBoton.current = false;
      boton.current?.focus();
    }
  }, [st]);

  const tratar = (r: ReturnType<typeof operacion.enviar>) => {
    if (r?.estado === "aplicado") onRegistrado((r.aplicado.comando.datos as { fecha: Fecha }).fecha);
  };

  // Fase 3.9 (R-20, prevención SOLO de interfaz; el motor no cambia): si el último contacto ya es hoy en Montevideo
  // (calendario compartido), no se ofrece registrar otro; al cambiar el día, `useHoy` vuelve a renderizar y la
  // acción se reactiva sola. Al pulsar se vuelve a mirar el reloj de la agenda: nunca sale un comando redundante.
  const hoy = useHoy();
  const yaHoy = organizacion.archivadaEn === null && organizacion.fechaUltimoContacto === hoy;

  function registrar() {
    if (organizacion.fechaUltimoContacto === agenda.hoy()) return; // nunca un comando redundante
    tratar(
      operacion.enviar(
        "registrar-contacto",
        { entidad: { tipo: "organizacion", id: organizacion.id }, revisionEsperada: organizacion.version },
        { fecha: agenda.hoy() },
      ),
    );
  }

  // Un reintento pendiente (fallo de guardado o registro técnico) NO se bloquea: tiene prioridad sobre «ya hoy».
  const reintento = hayQueReintentar(st);
  const conflicto = esConflicto(st);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <AvisoOperacion
        ref={aviso}
        estado={st}
        datos={datos}
        falloGuardado="No pudimos guardar el contacto. Probá de nuevo."
        conflicto={(esperada, actual) =>
          `La organización cambió desde tu intento (se esperaba la versión ${esperada} y ahora está en la ${actual}). No registramos nada.`
        }
      />
      {conflicto ? (
        <button
          type="button"
          data-accion="revisar-contacto"
          onClick={() => {
            volverAlBoton.current = true;
            operacion.descartar();
          }}
          className="boton-secundario self-start"
        >
          Revisá el estado actualizado
        </button>
      ) : yaHoy && !reintento ? (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-contacto-hoy>
          <button ref={boton} type="button" disabled aria-disabled="true" data-accion="registrar-contacto" className="boton-secundario cursor-not-allowed opacity-70">
            <span aria-hidden="true">✓</span>
            Contacto registrado hoy
          </button>
        </p>
      ) : (
        <button
          ref={boton}
          type="button"
          data-accion="registrar-contacto"
          aria-label={reintento ? undefined : etiqueta}
          onClick={() => (reintento ? tratar(operacion.reintentar()) : registrar())}
          className={`${reintento ? "boton-primario" : "boton-secundario"} self-start`}
        >
          {reintento ? "Probá de nuevo" : "Registrar contacto"}
        </button>
      )}
    </div>
  );
}
