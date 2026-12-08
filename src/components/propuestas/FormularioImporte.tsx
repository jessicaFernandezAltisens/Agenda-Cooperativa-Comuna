import { useEffect, useRef, useState, type FormEvent } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { cambiosDePropuesta, vigente } from "@/estado/propuestas";
import { useOperacion } from "@/estado/useOperacion";
import { formatoImporte, leerImporte } from "@/lib/importes";
import { useDevolverFoco } from "@/lib/foco";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";

type Modo =
  | { readonly tipo: "propuesta"; readonly organizacion: Organizacion }
  | { readonly tipo: "revision"; readonly propuesta: PropuestaComercial };

/**
 * Fase 3.5 · Formulario de importe para «Nueva propuesta» (`crear-propuesta`) y «Nueva revisión»
 * (`crear-revision-propuesta`). La nueva revisión usa como revisión esperada la versión de la propuesta visible
 * al abrir el formulario. No decide reglas: el motor crea la revisión 1 o la siguiente, la vincula y la deja pendiente.
 */
export function FormularioImporte({
  modo,
  datos,
  onGuardada,
  onCancelar,
}: {
  modo: Modo;
  datos: Readonly<PersistenciaV2>;
  onGuardada: (mensaje: string) => void;
  onCancelar: () => void;
}) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [base, setBase] = useState<PropuestaComercial | null>(modo.tipo === "revision" ? modo.propuesta : null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const st = operacion.estado;
  const idPrefijo = modo.tipo === "propuesta" ? "nueva-propuesta" : `nueva-revision-${modo.propuesta.id}`;

  useEffect(() => titulo.current?.focus(), []);
  useDevolverFoco(modo.tipo === "propuesta" ? "nueva-propuesta" : `revision-${modo.propuesta.id}`);
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
  }, [st]);

  const actual = base ? datos.propuestas.find((p) => p.id === base.id) ?? base : null;
  const conflicto = esConflicto(st);
  const reintento = hayQueReintentar(st);
  const anterior = base ? vigente(base) : null;
  const bloqueada = !!actual && vigente(actual).decision.estado !== "rechazada";

  function guardar(e?: FormEvent) {
    e?.preventDefault();
    if (reintento) {
      const r = operacion.reintentar(); // exactamente el mismo comando
      if (r?.estado === "aplicado") exito();
      return;
    }
    const lectura = leerImporte(texto);
    if (!lectura.ok) {
      setError(lectura.error);
      operacion.limpiar();
      campo.current?.focus();
      return;
    }
    setError(null);
    const r =
      modo.tipo === "propuesta"
        ? operacion.enviar("crear-propuesta", "nuevo", { organizacionId: modo.organizacion.id, importe: lectura.importe })
        : operacion.enviar(
            "crear-revision-propuesta",
            { entidad: { tipo: "propuesta", id: base!.id }, revisionEsperada: base!.version },
            { importe: lectura.importe },
          );
    if (r?.estado === "aplicado") exito();
  }

  function exito() {
    onGuardada(
      modo.tipo === "propuesta"
        ? "Propuesta creada: revisión 1, pendiente de decisión."
        : `Revisión ${anterior!.numero + 1} creada: pendiente de decisión.`,
    );
  }

  function revisarEstado() {
    if (actual) setBase(actual);
    operacion.descartar();
    titulo.current?.focus();
  }

  return (
    <form
      onSubmit={guardar}
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      noValidate
      aria-labelledby={`${idPrefijo}-titulo`}
      data-panel={modo.tipo === "propuesta" ? "nueva-propuesta" : "nueva-revision"}
      className="flex flex-col gap-3 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm"
    >
      <h4 id={`${idPrefijo}-titulo`} ref={titulo} tabIndex={-1} className="text-lg font-bold">
        {modo.tipo === "propuesta" ? "Nueva propuesta" : `Nueva revisión de ${modo.propuesta.id}`}
      </h4>
      {modo.tipo === "propuesta" ? (
        <p className="text-sm">
          Para <strong>{modo.organizacion.nombre}</strong>. Se crea con la revisión 1, pendiente de decisión del Revisor. La etapa
          no cambia.
        </p>
      ) : (
        <p className="text-sm">
          La revisión {anterior!.numero} ({formatoImporte(anterior!.importe)}) quedó rechazada y se conserva tal cual. La nueva será
          la revisión {anterior!.numero + 1}, vinculada a la anterior y pendiente de decisión.
        </p>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${idPrefijo}-importe`} className="font-titulo font-bold">
          Importe en pesos uruguayos ($U) (opcional)
        </label>
        <p id={`${idPrefijo}-ayuda`} className="text-sm text-carbon/80">
          Por ejemplo: 120.000 o 98.000,50. Si lo dejás vacío, queda «Sin importe»; 0 es un importe de $U 0.
        </p>
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="font-titulo font-bold">
            $U
          </span>
          <input
            ref={campo}
            id={`${idPrefijo}-importe`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={texto}
            disabled={reintento}
            onChange={(e) => {
              setTexto(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${idPrefijo}-ayuda${error ? ` ${idPrefijo}-importe-error` : ""}`}
            className="min-h-11 w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto shadow-pizarron-sm"
          />
        </div>
        {error && (
          <p id={`${idPrefijo}-importe-error`} className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
            {error}
          </p>
        )}
      </div>
      <AvisoOperacion
        ref={aviso}
        estado={st}
        datos={datos}
        falloGuardado="No pudimos guardar la propuesta. Probá de nuevo."
        conflicto={() => "La propuesta cambió mientras escribías. No guardamos nada; lo que escribiste sigue acá."}
      />
      {conflicto && base && actual && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm" aria-label="Qué cambió">
          {cambiosDePropuesta(base, actual).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {!conflicto && bloqueada && (
        <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm">
          Ya no se puede crear una revisión: la revisión vigente no está rechazada.
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        {conflicto ? (
          <button type="button" onClick={revisarEstado} className="boton-primario">
            Revisá el estado actualizado
          </button>
        ) : (
          !bloqueada && (
            <button type="submit" className="boton-primario">
              {reintento ? "Probá de nuevo" : modo.tipo === "propuesta" ? "Creá la propuesta" : "Creá la revisión"}
            </button>
          )
        )}
        <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
          Cancelar
        </button>
      </div>
    </form>
  );
}
