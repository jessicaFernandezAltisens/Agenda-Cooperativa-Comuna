import { useEffect, useRef, useState } from "react";
import { AvisoOperacion, esConflicto, hayQueReintentar } from "@/components/organizaciones/AvisoOperacion";
import { CampoLista, CampoTexto } from "@/components/organizaciones/Campo";
import { Dato } from "@/components/solicitudes/Dato";
import { ListaCambios } from "@/components/solicitudes/ListaCambios";
import { AREAS_TRABAJO } from "@/config/areas";
import { ETAPAS } from "@/config/etapas";
import { useHoy } from "@/estado/calendario";
import {
  cambiosEfectivos,
  CAMPOS_FORMULARIO,
  datosDe,
  erroresDe,
  ETIQUETAS,
  rebasarBorrador,
  textoDeValor,
  valoresDe,
  type ErroresFormulario,
  type ValoresFormulario,
} from "@/estado/formularioOrganizacion";
import { cambiosEntre, solicitudPendienteEquivalente } from "@/estado/solicitudes";
import { useOperacion } from "@/estado/useOperacion";
import { organizacionPorId } from "@/lib/consultas";
import { useDevolverFoco } from "@/lib/foco";
import { usePerfilActivo } from "@/lib/perfilActivo";
import { TIPOS_ORGANIZACION, type CampoEditableOrganizacion, type Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

const OPCIONES_TIPO = Object.entries(TIPOS_ORGANIZACION).map(([id, nombre]) => ({ id, nombre }));
const nombreEtapa = (id: string) => ETAPAS.find((e) => e.id === id)?.nombre ?? id;

type Modo = "correccion" | "cierre";

/**
 * Fase 3.6 · «Solicitar corrección» / «Solicitar ajuste» (organización en Finalizado, A-4) y «Solicitar cierre».
 * Envía `crear-solicitud` con la versión de partida visible al abrir el formulario. Crear la solicitud no cambia
 * la organización: solo la aprobación de un Revisor aplica los cambios (o el paso a Finalizado).
 * Paso 1: elegir campos y valores (o el motivo del cierre). Paso 2: «Revisá los datos antes de confirmar».
 */
export function SolicitarCambio({
  modo,
  organizacion,
  datos,
  onEnviada,
  onCancelar,
  onVerSolicitud,
}: {
  modo: Modo;
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  onEnviada: (mensaje: string) => void;
  onCancelar: () => void;
  /** Fase 3.9 (R-22): muestra la solicitud pendiente equivalente en la sección. */
  onVerSolicitud?: (id: string) => void;
}) {
  const hoy = useHoy();
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  // Versión de partida: la visible al abrir. Solo cambia si la persona revisa el estado tras un conflicto.
  const [base, setBase] = useState(organizacion);
  const [elegidos, setElegidos] = useState<readonly CampoEditableOrganizacion[]>([]);
  const [valores, setValores] = useState<ValoresFormulario>(() => valoresDe(organizacion));
  const [motivo, setMotivo] = useState("");
  const [errores, setErrores] = useState<ErroresFormulario & { motivo?: string; general?: string }>({});
  const [paso, setPaso] = useState<"elegir" | "confirmar">("elegir");
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const st = operacion.estado;
  const prefijo = modo === "cierre" ? "cierre" : "corr";
  const esAjuste = base.etapa === "finalizado";
  const nombre = modo === "cierre" ? "cierre" : esAjuste ? "ajuste" : "corrección";
  const actual = organizacionPorId(datos, base.id) ?? base;
  const conflicto = esConflicto(st);
  const reintento = hayQueReintentar(st);
  const bloqueada = actual.archivadaEn !== null || (modo === "cierre" && actual.etapa === "finalizado");

  const [foco, setFoco] = useState<{ a: string; n: number }>({ a: "titulo", n: 0 });
  useEffect(() => {
    const el = foco.a === "titulo" ? titulo.current : document.getElementById(foco.a);
    el?.focus();
  }, [foco]);
  const mover = (a: string) => setFoco((f) => ({ a, n: f.n + 1 }));
  useDevolverFoco(modo === "cierre" ? "solicitar-cierre" : "solicitar-correccion");
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
  }, [st]);

  const datosForm = datosDe(valores);
  const cambios = (() => {
    const todos = cambiosEfectivos(base, datosForm) as Record<string, unknown>;
    return Object.fromEntries(elegidos.filter((c) => c in todos).map((c) => [c, todos[c]]));
  })();
  const motivoFinal = motivo.trim();
  const cambiosComando = (modo === "cierre" ? { tipo: "paso-a-finalizado" } : { tipo: "correccion", campos: cambios }) as Parameters<
    typeof solicitudPendienteEquivalente
  >[3];
  // R-22: ¿ya hay una pendiente con el mismo efecto (sin contar la redacción del motivo)? Solo se avisa; no se envía nada.
  const [duplicada, setDuplicada] = useState<string | null>(null);
  const equivalente = () => solicitudPendienteEquivalente(datos, base.id, base.version, cambiosComando);

  function alternar(c: CampoEditableOrganizacion) {
    setElegidos((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : CAMPOS_FORMULARIO.filter((x) => x === c || prev.includes(x))));
    setErrores((e) => ({ ...e, [c]: undefined, general: undefined }));
  }

  function continuar() {
    const errs: typeof errores = {};
    if (modo === "correccion") {
      if (elegidos.length === 0) errs.general = "Elegí al menos un dato para corregir.";
      // Las mismas comprobaciones del motor: obligatorios, catálogos, fechas y nombre único.
      Object.assign(errs, erroresDe(datosForm, elegidos, datos, hoy, base.id));
      for (const c of elegidos) if (!(c in cambios) && !errs[c]) errs[c] = "Es igual al valor actual: cambialo o desmarcalo.";
    }
    if (motivoFinal === "") errs.motivo = "Explicá el motivo de la solicitud.";
    setErrores(errs);
    const primero =
      (errs.general && `${prefijo}-campos`) ||
      CAMPOS_FORMULARIO.map((c) => (errs[c] ? `${prefijo}-${c}` : null)).find(Boolean) ||
      (errs.motivo && `${prefijo}-motivo`);
    if (primero) {
      mover(primero);
      return;
    }
    const igual = equivalente();
    if (igual) {
      setDuplicada(igual.id);
      mover(`${prefijo}-duplicada`);
      return; // borrador intacto, sin comando
    }
    setDuplicada(null);
    setPaso("confirmar");
    mover("titulo");
  }

  function confirmar() {
    // Un reintento del MISMO comando (fallo de guardado) nunca se bloquea; una nueva confirmación sí se revisa.
    const igual = reintento ? undefined : equivalente();
    if (igual) {
      setDuplicada(igual.id);
      setPaso("elegir");
      mover(`${prefijo}-duplicada`);
      return;
    }
    const r = reintento
      ? operacion.reintentar() // exactamente el mismo comando
      : operacion.enviar("crear-solicitud", "nuevo", {
          partida: { entidad: { tipo: "organizacion", id: base.id }, versionPartida: base.version },
          cambios: modo === "cierre" ? { tipo: "paso-a-finalizado" } : { tipo: "correccion", campos: cambios },
          motivo: motivoFinal,
        });
    if (r?.estado === "aplicado") {
      onEnviada(
        modo === "cierre"
          ? "Solicitud de cierre enviada: la etapa no cambia hasta que un Revisor la apruebe."
          : `Solicitud de ${nombre} enviada: los datos no cambian hasta que un Revisor la apruebe.`,
      );
    }
  }

  function revisarEstado() {
    setValores(rebasarBorrador(valores, base, actual));
    setBase(actual);
    operacion.descartar();
    setPaso("elegir");
    mover("titulo");
  }

  const tituloTexto = paso === "confirmar" ? "Revisá los datos antes de confirmar" : modo === "cierre" ? "Solicitar cierre" : `Solicitar ${nombre}`;
  const resumenCambios =
    modo === "cierre"
      ? [{ campo: "Etapa", anterior: nombreEtapa(base.etapa), propuesto: "Finalizado" }]
      : elegidos
          .filter((c) => c in cambios)
          .map((c) => ({
            campo: ETIQUETAS[c],
            anterior: textoDeValor(c, base),
            propuesto: textoDeValor(c, { ...base, [c]: cambios[c] } as Organizacion),
          }));

  return (
    <section
      aria-labelledby={`${prefijo}-titulo`}
      data-panel={modo === "cierre" ? "solicitar-cierre" : "solicitar-correccion"}
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      className="flex flex-col gap-3 rounded-md border-2 border-carbon bg-blanco p-4 shadow-pizarron-sm"
    >
      <h4 id={`${prefijo}-titulo`} ref={titulo} tabIndex={-1} className="text-lg font-bold">
        {tituloTexto}
      </h4>

      {paso === "elegir" ? (
        <>
          <p className="text-sm">
            {modo === "cierre"
              ? `Pedís que ${base.nombre} pase a Finalizado. Hasta que un Revisor lo apruebe, la etapa sigue siendo ${nombreEtapa(base.etapa)}.`
              : `Los datos de ${base.nombre} no cambian hasta que un Revisor apruebe la solicitud. No se puede pedir cambiar la etapa, el archivo ni los antecedentes.`}{" "}
            Versión de partida: {base.version}.
          </p>
          {modo === "correccion" && (
            <fieldset id={`${prefijo}-campos`} tabIndex={-1} className="flex flex-col gap-2" aria-describedby={errores.general ? `${prefijo}-campos-error` : undefined}>
              <legend className="mb-1 font-titulo font-bold">¿Qué datos hay que corregir?</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CAMPOS_FORMULARIO.map((c) => (
                  <label key={c} htmlFor={`${prefijo}-elegir-${c}`} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 border-carbon/40 px-3 py-2 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon">
                    <input
                      id={`${prefijo}-elegir-${c}`}
                      type="checkbox"
                      checked={elegidos.includes(c)}
                      disabled={reintento}
                      onChange={() => alternar(c)}
                      className="h-5 w-5 shrink-0 accent-oliva"
                    />
                    <span>{ETIQUETAS[c]}</span>
                  </label>
                ))}
              </div>
              {errores.general && (
                <p id={`${prefijo}-campos-error`} role="alert" className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
                  {errores.general}
                </p>
              )}
            </fieldset>
          )}
          {modo === "correccion" &&
            elegidos.map((c) =>
              c === "tipo" || c === "areaTrabajo" ? (
                <CampoLista
                  key={c}
                  id={`${prefijo}-${c}`}
                  etiqueta={`${ETIQUETAS[c]} (nuevo valor)`}
                  valor={valores[c]}
                  onCambio={(v) => {
                    setValores((p) => ({ ...p, [c]: v }));
                    setErrores((e) => ({ ...e, [c]: undefined }));
                  }}
                  opciones={c === "tipo" ? OPCIONES_TIPO : AREAS_TRABAJO}
                  vacia={c === "tipo" ? "Elegí un tipo" : "Elegí un área"}
                  ayuda={`Ahora: ${textoDeValor(c, base)}.`}
                  error={errores[c]}
                />
              ) : (
                <CampoTexto
                  key={c}
                  id={`${prefijo}-${c}`}
                  etiqueta={`${ETIQUETAS[c]} (nuevo valor)`}
                  tipo={c === "fechaUltimoContacto" ? "date" : "text"}
                  max={c === "fechaUltimoContacto" ? hoy : undefined}
                  valor={valores[c]}
                  onCambio={(v) => {
                    setValores((p) => ({ ...p, [c]: v }));
                    setErrores((e) => ({ ...e, [c]: undefined }));
                  }}
                  ayuda={`Ahora: ${textoDeValor(c, base)}.${c === "localidad" ? " Si la dejás vacía, queda «Sin localidad»." : ""}${c === "contactoRol" ? " Un rol, nunca el nombre de una persona." : ""}`}
                  error={errores[c]}
                />
              ),
            )}
          {duplicada && (
            <div id={`${prefijo}-duplicada`} tabIndex={-1} role="alert" className="flex flex-col gap-2 rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm" data-solicitud-duplicada>
              <p className="font-semibold">
                Ya hay una solicitud pendiente con este mismo pedido ({duplicada}). No enviamos otra; tu borrador sigue acá.
              </p>
              {onVerSolicitud && (
                <button type="button" onClick={() => onVerSolicitud(duplicada)} className="boton-secundario self-start">
                  Ver la solicitud pendiente
                </button>
              )}
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${prefijo}-motivo`} className="font-titulo font-bold">
              Motivo de la solicitud
            </label>
            <textarea
              id={`${prefijo}-motivo`}
              rows={3}
              value={motivo}
              disabled={reintento}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErrores((x) => ({ ...x, motivo: undefined }));
              }}
              aria-invalid={errores.motivo ? true : undefined}
              aria-describedby={errores.motivo ? `${prefijo}-motivo-error` : undefined}
              className="w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto shadow-pizarron-sm"
            />
            {errores.motivo && (
              <p id={`${prefijo}-motivo-error`} className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
                {errores.motivo}
              </p>
            )}
          </div>
          {bloqueada && (
            <p className="rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm">
              {actual.archivadaEn !== null ? "La organización está archivada: ya no se pueden pedir cambios." : "La organización ya está en Finalizado."}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={continuar} className="boton-primario" disabled={bloqueada}>
              Continuar
            </button>
            <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2" aria-label="Datos de la solicitud">
            <Dato etiqueta="Organización" valor={base.nombre} />
            <Dato etiqueta="Tipo de solicitud" valor={modo === "cierre" ? "Cierre (paso a Finalizado)" : esAjuste ? "Ajuste" : "Corrección"} />
            <Dato etiqueta="Etapa actual" valor={nombreEtapa(base.etapa)} />
            <Dato etiqueta="Versión de partida" valor={String(base.version)} />
            <Dato etiqueta="Motivo" valor={motivoFinal} />
            <Dato
              etiqueta="Resultado solicitado"
              valor={
                modo === "cierre"
                  ? "Pasa a Finalizado cuando un Revisor lo apruebe. Hasta entonces, nada cambia."
                  : "Se aplican estos cambios cuando un Revisor los apruebe. Hasta entonces, nada cambia."
              }
            />
          </dl>
          <ListaCambios cambios={resumenCambios} etiqueta="Valores actuales y propuestos" />
          <AvisoOperacion
            ref={aviso}
            estado={st}
            datos={datos}
            falloGuardado="No pudimos guardar la solicitud. Probá de nuevo."
            conflicto={() =>
              `La organización cambió desde que abriste el formulario (versión ${base.version}; ahora ${actual.version}). No enviamos la solicitud; tus datos siguen acá.`
            }
          />
          {conflicto && (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm" aria-label="Qué cambió">
              {cambiosEntre(base, actual).map((t) => (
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
                {reintento ? "Probá de nuevo" : "Enviá la solicitud"}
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
