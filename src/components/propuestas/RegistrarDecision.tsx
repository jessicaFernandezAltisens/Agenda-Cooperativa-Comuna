import { useEffect, useRef, useState } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { cambiosDePropuesta, NOMBRE_ESTADO, vigente } from "@/estado/propuestas";
import { useOperacion } from "@/estado/useOperacion";
import { formatoImporte } from "@/lib/importes";
import { useDevolverFoco } from "@/lib/foco";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";

type Decision = "aceptada" | "rechazada";

/**
 * Fase 3.5 · «Registrar decisión» (Revisor) sobre la revisión vigente pendiente, en dos pasos:
 * 1) elegir Aceptada o Rechazada y, si se quiere, un motivo (opcional según el modelo);
 * 2) «Revisá los datos antes de confirmar»: organización, propuesta, revisión, importe, decisión y motivo.
 * La revisión esperada es la versión de la propuesta visible al abrir el panel. La decisión no toca la etapa.
 */
export function RegistrarDecision({
  propuesta,
  organizacion,
  datos,
  onRegistrada,
  onCancelar,
}: {
  propuesta: PropuestaComercial;
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  onRegistrada: (mensaje: string) => void;
  onCancelar: () => void;
}) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const [base, setBase] = useState(propuesta);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [motivo, setMotivo] = useState("");
  const [paso, setPaso] = useState<"elegir" | "confirmar">("elegir");
  const [error, setError] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const st = operacion.estado;
  const prefijo = `decision-${propuesta.id}`;

  const revision = vigente(base);
  const actual = datos.propuestas.find((p) => p.id === base.id) ?? base;
  const conflicto = esConflicto(st);
  const reintento = hayQueReintentar(st);
  const yaDecidida = vigente(actual).id !== revision.id || vigente(actual).decision.estado !== "pendiente";
  const motivoFinal = motivo.trim() === "" ? null : motivo.trim();

  useEffect(() => titulo.current?.focus(), [paso]);
  useDevolverFoco(`decision-${propuesta.id}`);
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
  }, [st]);

  function continuar() {
    if (!decision) {
      setError("Elegí si la propuesta se acepta o se rechaza.");
      return;
    }
    setError(null);
    setPaso("confirmar");
  }

  function confirmar() {
    const r = reintento
      ? operacion.reintentar() // exactamente el mismo comando
      : operacion.enviar(
          "registrar-decision-comercial",
          { entidad: { tipo: "propuesta", id: base.id }, revisionEsperada: base.version },
          { revisionId: revision.id, estado: decision!, motivo: motivoFinal },
        );
    if (r?.estado === "aplicado") onRegistrada(decision === "aceptada" ? "Propuesta aceptada." : "Propuesta rechazada.");
  }

  function revisarEstado() {
    setBase(actual);
    operacion.descartar();
    setPaso("elegir");
  }

  return (
    <section
      aria-labelledby={`${prefijo}-titulo`}
      data-panel="registrar-decision"
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      className="flex flex-col gap-3 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm"
    >
      <h4 id={`${prefijo}-titulo`} ref={titulo} tabIndex={-1} className="text-lg font-bold">
        {paso === "elegir" ? "Registrar decisión" : "Revisá los datos antes de confirmar"}
      </h4>

      {paso === "elegir" ? (
        <>
          <p className="text-sm">
            Revisión {revision.numero} · {formatoImporte(revision.importe)}. La decisión es definitiva y no cambia la etapa de la
            organización.
          </p>
          <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${prefijo}-error` : undefined}>
            <legend className="mb-1 font-titulo font-bold">Decisión</legend>
            {(["aceptada", "rechazada"] as const).map((d) => (
              <label
                key={d}
                htmlFor={`${prefijo}-${d}`}
                className={`flex cursor-pointer items-center gap-3 rounded-md border-2 border-carbon px-3 py-2 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon ${
                  decision === d ? "bg-oliva-claro" : "bg-blanco hover:bg-papel"
                }`}
              >
                <input
                  id={`${prefijo}-${d}`}
                  type="radio"
                  name={`${prefijo}-estado`}
                  value={d}
                  checked={decision === d}
                  onChange={() => {
                    setDecision(d);
                    setError(null);
                  }}
                  className="h-5 w-5 shrink-0 accent-oliva"
                />
                <span className="font-medium">{d === "aceptada" ? "Aceptar la propuesta" : "Rechazar la propuesta"}</span>
              </label>
            ))}
          </fieldset>
          {error && (
            <p id={`${prefijo}-error`} role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
              {error}
            </p>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${prefijo}-motivo`} className="font-titulo font-bold">
              Motivo (opcional)
            </label>
            <textarea
              id={`${prefijo}-motivo`}
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto shadow-pizarron-sm"
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={continuar} className="boton-primario" disabled={yaDecidida}>
              Continuar
            </button>
            <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
              Cancelar
            </button>
          </div>
          {yaDecidida && (
            <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm">
              Esta revisión ya tiene una decisión: es definitiva y no se puede cambiar.
            </p>
          )}
        </>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2" aria-label="Datos de la decisión">
            <Dato etiqueta="Organización" valor={organizacion.nombre} />
            <Dato etiqueta="Propuesta" valor={base.id} mono />
            <Dato etiqueta="Revisión" valor={`Revisión ${revision.numero}`} />
            <Dato etiqueta="Importe" valor={formatoImporte(revision.importe)} />
            <Dato etiqueta="Decisión" valor={NOMBRE_ESTADO[decision!]} />
            <Dato etiqueta="Motivo" valor={motivoFinal ?? "Sin motivo"} />
          </dl>
          <AvisoOperacion
            ref={aviso}
            estado={st}
            datos={datos}
            falloGuardado="No pudimos guardar la decisión. Probá de nuevo."
            conflicto={() => "La propuesta cambió mientras decidías. No guardamos tu decisión; la tenés acá."}
          />
          {conflicto && (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm" aria-label="Qué cambió">
              {cambiosDePropuesta(base, actual).map((t) => (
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

function Dato({ etiqueta, valor, mono = false }: { etiqueta: string; valor: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">{etiqueta}</dt>
      <dd className={`break-words ${mono ? "break-all font-mono text-xs" : ""}`}>{valor}</dd>
    </div>
  );
}
