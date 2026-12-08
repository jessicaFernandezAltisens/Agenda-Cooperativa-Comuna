import { useEffect, useRef, useState } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { Dato } from "@/components/solicitudes/Dato";
import { ListaCambios } from "@/components/solicitudes/ListaCambios";
import { aprobacionDisponible, cambiosEntre, cambiosVisibles, organizacionEnVersion, tipoDeSolicitud } from "@/estado/solicitudes";
import { useOperacion } from "@/estado/useOperacion";
import { organizacionPorId } from "@/lib/consultas";
import { formatoInstante, nombreActor } from "@/lib/formato";
import { useDevolverFoco } from "@/lib/foco";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { Solicitud } from "@/types/solicitud";

type Decision = "aprobada" | "rechazada";

/**
 * Fase 3.6 · «Revisar solicitud» (Revisor, nunca sobre una propia), en dos pasos:
 * 1) aprobar o rechazar y, si se quiere, el motivo de la decisión (opcional según el modelo);
 * 2) «Revisá los datos antes de confirmar»: organización, tipo, versión de partida, valores anteriores y propuestos,
 *    motivo original, creador, decisión y motivo de la decisión.
 * La revisión esperada es la versión de la SOLICITUD visible al abrir el panel. Aprobar y aplicar lo hace el motor
 * en una sola operación (con el motivo original en el evento de aplicación, R-2); rechazar no toca la organización.
 */
export function DecidirSolicitud({
  solicitud,
  datos,
  onDecidida,
  onCancelar,
}: {
  solicitud: Solicitud;
  datos: Readonly<PersistenciaV2>;
  onDecidida: (mensaje: string) => void;
  onCancelar: () => void;
}) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const [base, setBase] = useState(solicitud);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [motivo, setMotivo] = useState("");
  const [paso, setPaso] = useState<"elegir" | "confirmar">("elegir");
  const [error, setError] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const st = operacion.estado;
  const prefijo = `decidir-${solicitud.id}`;

  const actualSol = datos.solicitudes.find((s) => s.id === base.id) ?? base;
  const org = organizacionPorId(datos, base.partida.entidad.id);
  const partida = organizacionEnVersion(datos, base.partida.entidad.id, base.partida.versionPartida);
  const tipo = tipoDeSolicitud(base, datos);
  const puedeAprobar = aprobacionDisponible(base, datos);
  const desactualizada = !!org && org.version !== base.partida.versionPartida;
  const yaDecidida = actualSol.decision.estado !== "pendiente";
  const conflicto = esConflicto(st);
  const reintento = hayQueReintentar(st);
  const motivoFinal = motivo.trim() === "" ? null : motivo.trim();

  useEffect(() => titulo.current?.focus(), [paso]);
  useDevolverFoco(`decidir-${solicitud.id}`);
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
  }, [st]);

  function continuar() {
    if (!decision) {
      setError("Elegí si aprobás o rechazás la solicitud.");
      return;
    }
    setError(null);
    setPaso("confirmar");
  }

  function confirmar() {
    const r = reintento
      ? operacion.reintentar() // exactamente el mismo comando
      : operacion.enviar(
          "decidir-solicitud",
          { entidad: { tipo: "solicitud", id: base.id }, revisionEsperada: base.version },
          { decision: decision!, motivo: motivoFinal },
        );
    if (r?.estado !== "aplicado") return;
    const aplicado = r.aplicado.comando.datos as { decision: Decision };
    onDecidida(
      aplicado.decision === "rechazada"
        ? "Solicitud rechazada: la organización no cambió."
        : tipo === "Cierre"
          ? "Cierre aprobado: la organización pasó a Finalizado."
          : `${tipo === "Corrección" ? "Corrección aprobada" : "Ajuste aprobado"}: se aplicaron los cambios.`,
    );
  }

  function revisarEstado() {
    setBase(actualSol);
    operacion.descartar();
    setPaso("elegir");
  }

  /** Qué falló en el conflicto: la propia solicitud (decidida en otra sesión) o la organización (R-11). */
  const explicacion = () =>
    actualSol.version !== base.version
      ? "La solicitud cambió mientras la revisabas (ya tiene otra decisión). No guardamos nada."
      : `La organización cambió desde la versión de partida (${base.partida.versionPartida}; ahora ${org?.version}). No se aplicó nada. Podés rechazar esta solicitud y pedir otra sobre la versión actual.`;

  return (
    <section
      aria-labelledby={`${prefijo}-titulo`}
      data-panel="decidir-solicitud"
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      className="flex flex-col gap-3 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm"
    >
      <h4 id={`${prefijo}-titulo`} ref={titulo} tabIndex={-1} className="text-lg font-bold">
        {paso === "elegir" ? "Revisar solicitud" : "Revisá los datos antes de confirmar"}
      </h4>
      {paso === "elegir" ? (
        <>
          {desactualizada && (
            <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm" data-aviso-desactualizada>
              La organización cambió después de esta solicitud (versión de partida {base.partida.versionPartida}; ahora {org?.version}). Si
              la aprobás, no se va a aplicar. Podés rechazarla y pedir otra.
            </p>
          )}
          <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${prefijo}-error` : undefined}>
            <legend className="mb-1 font-titulo font-bold">Decisión</legend>
            {(["aprobada", "rechazada"] as const).map((d) => {
              const deshabilitada = d === "aprobada" && !puedeAprobar;
              return (
                <label
                  key={d}
                  htmlFor={`${prefijo}-${d}`}
                  className={`flex items-center gap-3 rounded-md border-2 border-carbon px-3 py-2 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon ${
                    deshabilitada ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                  } ${decision === d ? "bg-oliva-claro" : "bg-blanco"}`}
                >
                  <input
                    id={`${prefijo}-${d}`}
                    type="radio"
                    name={`${prefijo}-decision`}
                    value={d}
                    checked={decision === d}
                    disabled={deshabilitada || yaDecidida}
                    onChange={() => {
                      setDecision(d);
                      setError(null);
                    }}
                    className="h-5 w-5 shrink-0 accent-oliva"
                  />
                  <span className="font-medium">{d === "aprobada" ? "Aprobar y aplicar" : "Rechazar (no cambia nada)"}</span>
                </label>
              );
            })}
          </fieldset>
          {!puedeAprobar && (
            <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm" data-aviso-archivada>
              La organización está archivada: esta solicitud solo se puede rechazar.
            </p>
          )}
          {error && (
            <p id={`${prefijo}-error`} role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
              {error}
            </p>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${prefijo}-motivo`} className="font-titulo font-bold">
              Motivo de la decisión (opcional)
            </label>
            <textarea
              id={`${prefijo}-motivo`}
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto shadow-pizarron-sm"
            />
          </div>
          {yaDecidida && (
            <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm">
              Esta solicitud ya tiene una decisión: es definitiva y no se puede cambiar.
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={continuar} className="boton-primario" disabled={yaDecidida}>
              Continuar
            </button>
            <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2" aria-label="Datos de la decisión">
            <Dato etiqueta="Organización" valor={org?.nombre ?? partida?.nombre ?? base.partida.entidad.id} />
            <Dato etiqueta="Tipo de solicitud" valor={tipo} />
            <Dato etiqueta="Versión de partida" valor={String(base.partida.versionPartida)} />
            <Dato etiqueta="Motivo original" valor={base.motivo} />
            <Dato etiqueta="Creada por" valor={`${nombreActor(base.creadaPor)} · ${formatoInstante(base.creadaEn)}`} />
            <Dato etiqueta="Decisión" valor={decision === "aprobada" ? "Aprobada" : "Rechazada"} />
            <Dato etiqueta="Motivo de la decisión" valor={motivoFinal ?? "Sin motivo"} />
          </dl>
          <ListaCambios cambios={cambiosVisibles(base, datos)} etiqueta="Valores anteriores y propuestos" />
          <AvisoOperacion ref={aviso} estado={st} datos={datos} falloGuardado="No pudimos guardar la decisión. Probá de nuevo." conflicto={explicacion} />
          {conflicto && actualSol.version === base.version && (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm" aria-label="Qué cambió">
              {cambiosEntre(partida, org).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            {conflicto ? (
              <button type="button" onClick={revisarEstado} className="boton-primario">
                Revisá el estado actualizado
              </button>
            ) : (
              <button type="button" onClick={confirmar} className="boton-primario">
                {reintento ? "Probá de nuevo" : "Confirmar decisión"}
              </button>
            )}
            {!reintento && !conflicto && (
              <button type="button" onClick={() => setPaso("elegir")} className="boton-secundario">
                Volver a editar
              </button>
            )}
            <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
              Cancelar
            </button>
          </div>
        </>
      )}
    </section>
  );
}
