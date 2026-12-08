import { useEffect, useRef, useState } from "react";
import { EstadoDecision } from "@/components/propuestas/EstadoDecision";
import { FormularioImporte } from "@/components/propuestas/FormularioImporte";
import { HistorialRevisiones } from "@/components/propuestas/HistorialRevisiones";
import { RegistrarDecision } from "@/components/propuestas/RegistrarDecision";
import { mostrarDecision, mostrarNuevaPropuesta, mostrarNuevaRevision, vigente } from "@/estado/propuestas";
import { AmbitoOperaciones, useProteccionSalida } from "@/estado/ProteccionSalida";
import { estadoPropuesta, propuestasDeOrganizacion } from "@/lib/consultas";
import { formatoInstante, nombreActor } from "@/lib/formato";
import { formatoImporte } from "@/lib/importes";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial, PropuestaId } from "@/types/propuesta";

type Abierto =
  | { readonly tipo: "nueva-propuesta" }
  | { readonly tipo: "nueva-revision"; readonly id: PropuestaId }
  | { readonly tipo: "decision"; readonly id: PropuestaId }
  | null;

/**
 * Fase 3.5 · Sección «Propuestas comerciales» de la ficha. Las propuestas comerciales (respuesta de la organización)
 * no son solicitudes de corrección, ajuste o cierre (revisión interna, Fase 3.6). Lee el estado confirmado con
 * `propuestasDeOrganizacion`, `estadoPropuesta`, `decisionesHistoricas` y `revisionesDePropuesta`.
 */
export function PropuestasOrganizacion({ organizacion, datos }: { organizacion: Organizacion; datos: Readonly<PersistenciaV2> }) {
  const { perfil, actor } = usePerfilActivo();
  const propuestas = propuestasDeOrganizacion(datos, organizacion.id);
  const [abierto, fijarAbierto] = useState<Abierto>(null);
  // Fase 4.4 (O-1): abrir otro panel de la sección desmonta el actual; si su guardado falló, se confirma antes.
  const { proteger } = useProteccionSalida();
  const setAbierto = (a: Abierto) => (a === null ? fijarAbierto(null) : proteger(() => fijarAbierto(a), { ambitos: ["propuestas"] }));
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const [historial, setHistorial] = useState<ReadonlySet<PropuestaId>>(new Set());
  const zonaAviso = useRef<HTMLDivElement>(null);
  const botonNueva = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (aviso) zonaAviso.current?.focus();
  }, [aviso]);
  // Al cancelar «Nueva propuesta», el foco vuelve a su botón.
  const [volverANueva, setVolverANueva] = useState(0);
  useEffect(() => {
    if (volverANueva) botonNueva.current?.focus();
  }, [volverANueva]);

  const exito = (texto: string) => {
    setAbierto(null);
    setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 }));
  };
  const cancelar = () => setAbierto(null);
  const alternarHistorial = (id: PropuestaId) =>
    setHistorial((h) => {
      const n = new Set(h);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <AmbitoOperaciones nombre="propuestas">
      <section aria-labelledby="propuestas-titulo" className="mt-6 border-t-2 border-carbon/20 pt-5" data-propuestas>
        <h3 id="propuestas-titulo" className="text-xl font-bold">
          Propuestas comerciales
        </h3>
        <p className="mt-1 text-sm">Lo que le ofrecemos a la organización y su respuesta. No son las solicitudes de corrección o cierre.</p>

        <div ref={zonaAviso} tabIndex={-1} role="status" className="mt-3 empty:hidden" data-aviso-propuestas>
          {aviso && <p className="rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm font-medium">{aviso.texto}</p>}
        </div>

        {mostrarNuevaPropuesta(perfil, organizacion) &&
          (abierto?.tipo === "nueva-propuesta" ? (
            <div className="mt-3">
              <FormularioImporte
                modo={{ tipo: "propuesta", organizacion }}
                datos={datos}
                onGuardada={exito}
                onCancelar={() => {
                  cancelar();
                  setVolverANueva((n) => n + 1);
                }}
              />
            </div>
          ) : (
            <button
              ref={botonNueva}
              type="button"
              data-retorno="nueva-propuesta"
              onClick={() => {
                setAbierto({ tipo: "nueva-propuesta" });
                setAviso(null);
              }}
              className="boton-primario mt-3"
            >
              <span aria-hidden="true">+</span>
              Nueva propuesta
            </button>
          ))}

        {propuestas.length === 0 ? (
          <p className="mt-3 rounded-md border-2 border-dashed border-carbon/50 bg-papel px-3 py-3 text-sm" data-sin-propuestas>
            Todavía no hay propuestas para esta organización.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-4" aria-label="Propuestas de la organización">
            {[...propuestas].reverse().map((p) => (
              <Propuesta
                key={p.id}
                propuesta={p}
                organizacion={organizacion}
                datos={datos}
                abierto={abierto}
                setAbierto={(a) =>
                  proteger(
                    () => {
                      fijarAbierto(a);
                      setAviso(null);
                    },
                    { ambitos: ["propuestas"] },
                  )
                }
                exito={exito}
                cancelar={cancelar}
                historialAbierto={historial.has(p.id)}
                alternarHistorial={() => alternarHistorial(p.id)}
                acciones={{
                  decision: mostrarDecision(perfil, actor.id, p, organizacion),
                  revision: mostrarNuevaRevision(perfil, p, organizacion),
                }}
              />
            ))}
          </ul>
        )}
      </section>
    </AmbitoOperaciones>
  );
}

function Propuesta({
  propuesta: p,
  organizacion,
  datos,
  abierto,
  setAbierto,
  exito,
  cancelar,
  historialAbierto,
  alternarHistorial,
  acciones,
}: {
  propuesta: PropuestaComercial;
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  abierto: Abierto;
  setAbierto: (a: Abierto) => void;
  exito: (texto: string) => void;
  cancelar: () => void;
  historialAbierto: boolean;
  alternarHistorial: () => void;
  acciones: { decision: boolean; revision: boolean };
}) {
  const estado = estadoPropuesta(p);
  const v = vigente(p);
  const idHistorial = `historial-${p.id}`;
  return (
    <li className="rounded-md border-2 border-carbon bg-blanco p-3 shadow-pizarron-sm sm:p-4" data-propuesta={p.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 font-titulo font-bold">
          Propuesta <span className="break-all font-mono text-sm font-normal">{p.id}</span>
        </h4>
        <EstadoDecision estado={estado.estado} />
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <Dato etiqueta="Revisión vigente" valor={`Revisión ${estado.numeroVigente}`} />
        <Dato etiqueta="Importe" valor={formatoImporte(v.importe)} />
        <Dato etiqueta="Creada" valor={`${formatoInstante(p.creadaEn)} · ${nombreActor(p.creadaPor)}`} />
        {v.decision.registradaEn && (
          <>
            <Dato etiqueta="Decidió" valor={`${nombreActor(v.decision.registradaPor)} · ${formatoInstante(v.decision.registradaEn)}`} />
            <Dato etiqueta="Motivo" valor={v.decision.motivo ?? "Sin motivo"} />
          </>
        )}
      </dl>

      <div className="mt-3 flex flex-col gap-3">
        {/* Un panel abierto sigue a la vista aunque la propuesta cambie entretanto: así se puede explicar el conflicto
            sin perder el borrador. Los botones para abrirlos solo se muestran cuando la acción corresponde. */}
        {abierto?.tipo === "decision" && abierto.id === p.id ? (
          <RegistrarDecision propuesta={p} organizacion={organizacion} datos={datos} onRegistrada={exito} onCancelar={cancelar} />
        ) : (
          acciones.decision && (
            <button type="button" data-retorno={`decision-${p.id}`} onClick={() => setAbierto({ tipo: "decision", id: p.id })} className="boton-primario self-start">
              Registrar decisión
            </button>
          )
        )}
        {abierto?.tipo === "nueva-revision" && abierto.id === p.id ? (
          <FormularioImporte modo={{ tipo: "revision", propuesta: p }} datos={datos} onGuardada={exito} onCancelar={cancelar} />
        ) : (
          acciones.revision && (
            <button type="button" data-retorno={`revision-${p.id}`} onClick={() => setAbierto({ tipo: "nueva-revision", id: p.id })} className="boton-primario self-start">
              Nueva revisión
            </button>
          )
        )}
        <button
          type="button"
          aria-expanded={historialAbierto}
          aria-controls={idHistorial}
          onClick={alternarHistorial}
          className="boton-secundario self-start"
        >
          {historialAbierto ? "Ocultar revisiones" : `Ver revisiones (${p.revisiones.length})`}
        </button>
        {historialAbierto && (
          <div id={idHistorial}>
            <HistorialRevisiones propuesta={p} />
          </div>
        )}
      </div>
    </li>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">{etiqueta}</dt>
      <dd className="break-words">{valor}</dd>
    </div>
  );
}
