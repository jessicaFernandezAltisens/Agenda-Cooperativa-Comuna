import { useEffect, useRef, useState, type FormEvent } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { ETAPAS, type EtapaId } from "@/config/etapas";
import { useOperacion } from "@/estado/useOperacion";
import { organizacionPorId } from "@/lib/consultas";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/**
 * Destinos que la interfaz ofrece: todas las etapas oficiales salvo Finalizado, que solo se alcanza con una
 * solicitud de cierre aprobada por un Revisor (A-1). Desde Finalizado se puede salir a cualquiera de ellas (A-2).
 * Las reglas siguen en el motor: la estructura de `cambiar-etapa` rechaza Finalizado igualmente.
 */
export const DESTINOS_ETAPA = ETAPAS.filter((e) => e.id !== "finalizado");

const nombre = (id: EtapaId) => ETAPAS.find((e) => e.id === id)!.nombre;

/**
 * Fase 3.4 · Panel «Cambiar etapa». La revisión esperada es la versión visible al abrir el panel.
 * Si la etapa elegida es la actual, no se envía ningún comando.
 */
export function CambiarEtapa({
  organizacion,
  datos,
  onCambiada,
  onCancelar,
  onSolicitarCierre,
}: {
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  onCambiada: (etapa: EtapaId) => void;
  onCancelar: () => void;
  /** Fase 3.6: abre «Solicitar cierre», el único camino hacia Finalizado. */
  onSolicitarCierre?: () => void;
}) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const [base, setBase] = useState(organizacion);
  const [elegida, setElegida] = useState<EtapaId | "">(organizacion.etapa === "finalizado" ? "" : organizacion.etapa);
  const [aviso, setAviso] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const zonaAviso = useRef<HTMLDivElement>(null);
  const st = operacion.estado;

  useEffect(() => titulo.current?.focus(), []);
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") zonaAviso.current?.focus();
  }, [st]);

  function guardar(e?: FormEvent) {
    e?.preventDefault();
    if (hayQueReintentar(st)) {
      const r = operacion.reintentar(); // mismo comando, mismo id
      if (r?.estado === "aplicado") onCambiada((r.aplicado.comando.datos as { etapa: EtapaId }).etapa);
      return;
    }
    if (elegida === "") {
      setAviso("Elegí la nueva etapa.");
      return;
    }
    if (elegida === base.etapa) {
      setAviso(`Ya está en ${nombre(elegida)}: no hay nada que cambiar.`);
      operacion.limpiar();
      return;
    }
    setAviso(null);
    const r = operacion.enviar(
      "cambiar-etapa",
      { entidad: { tipo: "organizacion", id: base.id }, revisionEsperada: base.version },
      { etapa: elegida as Exclude<EtapaId, "finalizado"> },
    );
    if (r?.estado === "aplicado") onCambiada(elegida);
  }

  /** Tras un conflicto: tomar la versión actual como nueva partida (operación nueva al confirmar). */
  function revisarEstado() {
    const actual = organizacionPorId(datos, base.id);
    if (actual) setBase(actual);
    operacion.descartar();
    setAviso(null);
    titulo.current?.focus();
  }

  const actual = organizacionPorId(datos, base.id) ?? base;
  const conflicto = esConflicto(st);
  const reintento = hayQueReintentar(st);

  return (
    <form
      onSubmit={guardar}
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      aria-labelledby="etapa-panel-titulo"
      className="flex flex-col gap-3 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm"
      data-panel="cambiar-etapa"
    >
      <h3 id="etapa-panel-titulo" ref={titulo} tabIndex={-1} className="text-lg font-bold">
        Cambiar etapa
      </h3>
      <p className="text-sm">
        Ahora está en <strong>{nombre(base.etapa)}</strong>. La fecha del último contacto no cambia.
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-titulo font-bold">Nueva etapa</legend>
        {DESTINOS_ETAPA.map((e) => (
          <label
            key={e.id}
            htmlFor={`destino-${e.id}`}
            className={`flex cursor-pointer items-start gap-3 rounded-md border-2 border-carbon px-3 py-2 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon ${
              elegida === e.id ? "bg-oliva-claro" : "bg-blanco hover:bg-papel"
            }`}
          >
            <input
              id={`destino-${e.id}`}
              type="radio"
              name="destino-etapa"
              value={e.id}
              checked={elegida === e.id}
              disabled={reintento}
              onChange={() => {
                setElegida(e.id);
                setAviso(null);
              }}
              className="mt-1 h-5 w-5 shrink-0 accent-oliva"
            />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">
                {e.nombre}
                {e.id === base.etapa && <span className="text-sm font-normal"> (actual)</span>}
              </span>
              <span className="text-xs text-carbon/80">
                {e.limiteDias === null ? "Nunca queda en «Sin contacto»" : `«Sin contacto» con más de ${e.limiteDias} días`}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="rounded-md border-2 border-carbon bg-carbon-claro px-3 py-2 text-sm" data-aviso-cierre>
        Para finalizar esta organización tenés que solicitar un cierre. Un Revisor deberá aprobarlo.
        {base.etapa === "finalizado" && " Si la sacás de Finalizado, volver exige otro cierre aprobado."}
        {onSolicitarCierre && base.etapa !== "finalizado" && (
          <button type="button" onClick={() => operacion.salir(onSolicitarCierre)} className="boton-secundario mt-2 block">
            Solicitar cierre
          </button>
        )}
      </p>
      <div role="status" className="empty:hidden">
        {aviso && <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm font-medium">{aviso}</p>}
      </div>
      <AvisoOperacion
        ref={zonaAviso}
        estado={st}
        datos={datos}
        falloGuardado="No pudimos guardar la etapa. Probá de nuevo."
        conflicto={() =>
          `La organización cambió mientras elegías: ahora está en ${nombre(actual.etapa)} (versión ${actual.version}). No cambiamos nada.`
        }
      />
      <div className="flex flex-col gap-3 sm:flex-row">
        {conflicto ? (
          <button type="button" onClick={revisarEstado} className="boton-primario">
            Revisá el estado actualizado
          </button>
        ) : (
          <button type="submit" className="boton-primario">
            {reintento ? "Probá de nuevo" : "Guardá la etapa"}
          </button>
        )}
        <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
          Cancelar
        </button>
      </div>
    </form>
  );
}
