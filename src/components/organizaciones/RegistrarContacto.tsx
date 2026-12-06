import { useEffect, useRef } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { useAgenda } from "@/estado/AgendaProvider";
import { useOperacion } from "@/estado/useOperacion";
import { usePerfilActivo } from "@/lib/perfilActivo";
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
  onRegistrado: () => void;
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
    if (r?.estado === "aplicado") onRegistrado();
  };

  function registrar() {
    tratar(
      operacion.enviar(
        "registrar-contacto",
        { entidad: { tipo: "organizacion", id: organizacion.id }, revisionEsperada: organizacion.version },
        { fecha: agenda.hoy() },
      ),
    );
  }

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
