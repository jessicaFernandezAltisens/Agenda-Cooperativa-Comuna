import { AmbitoOperaciones, useProteccionSalida } from "@/estado/ProteccionSalida";
import { TEXTO_RELOJ_INCOMPATIBLE } from "@/components/organizaciones/AvisoOperacion";
import { useEffect, useRef, useState } from "react";
import { ETAPAS } from "@/config/etapas";
import { EtiquetaEtapa } from "@/components/ui/EtiquetaEtapa";
import { CambiarEtapa } from "@/components/organizaciones/CambiarEtapa";
import { RegistrarContacto } from "@/components/organizaciones/RegistrarContacto";
import { PropuestasOrganizacion } from "@/components/propuestas/PropuestasOrganizacion";
import { SolicitudesOrganizacion, type PanelSolicitud } from "@/components/solicitudes/SolicitudesOrganizacion";
import { formatoFecha, mensajeRechazo, puedeEjecutar, textoDeValor } from "@/estado/formularioOrganizacion";
import { useAgenda } from "@/estado/AgendaProvider";
import { useOperacion } from "@/estado/useOperacion";
import { hoyEnReferencia } from "@/lib/validacion";
import { estadoContacto } from "@/lib/seguimiento";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { CampoEditableOrganizacion, Organizacion } from "@/types/organizacion";

interface Props {
  organizacion: Organizacion;
  estado: Readonly<PersistenciaV2>;
  hoy: string;
  /** Mensaje de confirmación tras guardar (solo después de que el motor confirma). */
  aviso: string | null;
  onVolver: () => void;
  onEditar: () => void;
  onArchivada: () => void;
  /** Fase 3.7: texto del botón de vuelta (p. ej. «← Volver a archivadas»). */
  textoVolver?: string;
  /** Fase 3.8: abre el historial de movimientos de esta organización (solo lectura, también si está archivada). */
  onHistorial?: () => void;
}

const FILAS: readonly CampoEditableOrganizacion[] = ["tipo", "localidad", "areaTrabajo", "contactoRol", "fechaUltimoContacto"];
const ETIQUETA_FILA: Record<string, string> = {
  tipo: "Tipo de organización",
  localidad: "Localidad",
  areaTrabajo: "Área de trabajo",
  contactoRol: "Contacto (rol)",
  fechaUltimoContacto: "Último contacto",
};

/** Ficha de consulta con los campos del modelo aprobado. Las acciones se muestran solo a quien puede ejecutarlas. */
export function FichaOrganizacion({ organizacion: o, estado, hoy, aviso, onVolver, onEditar, onArchivada, textoVolver = "← Volver al pizarrón", onHistorial }: Props) {
  const { perfil } = usePerfilActivo();
  const agenda = useAgenda();
  const titulo = useRef<HTMLHeadingElement>(null);
  const botonArchivar = useRef<HTMLButtonElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  const etapa = ETAPAS.find((e) => e.id === o.etapa)!;
  const contacto = estadoContacto(o, hoy);
  const archivada = o.archivadaEn !== null;
  const puedeEditar = puedeEjecutar(perfil, "editar-organizacion");
  const puedeArchivar = puedeEjecutar(perfil, "archivar-organizacion");
  const puedeCambiarEtapa = puedeEjecutar(perfil, "cambiar-etapa");
  const puedeRegistrarContacto = puedeEjecutar(perfil, "registrar-contacto");
  const botonEtapa = useRef<HTMLButtonElement>(null);
  const [cambiandoEtapa, setCambiandoEtapa] = useState(false);
  // Fase 3.6: panel de solicitudes abierto (corrección/ajuste, cierre o decisión).
  const [panelSolicitud, setPanelSolicitud] = useState<PanelSolicitud>(null);
  // Fase 4.4 (O-1): abrir un panel de solicitudes desde la ficha sustituye al que hubiera abierto en esa sección.
  const { proteger } = useProteccionSalida();
  const abrirSolicitud = (p: Exclude<PanelSolicitud, null>, antes?: () => void) =>
    proteger(
      () => {
        antes?.();
        setPanelSolicitud(p);
      },
      { ambitos: ["solicitudes"] },
    );
  // Confirmaciones de las acciones de la ficha (solo tras confirmar el motor).
  const [avisoLocal, setAvisoLocal] = useState<string | null>(null);
  const avisoVisible = avisoLocal ?? aviso;

  // Foco: título al abrir y tras archivar; botón «Archivar organización» al cancelar la confirmación.
  const [foco, setFoco] = useState<{ a: "titulo" | "archivar" | "etapa"; n: number }>({ a: "titulo", n: 0 });
  useEffect(() => ({ titulo, archivar: botonArchivar, etapa: botonEtapa })[foco.a].current?.focus(), [foco]);

  return (
    <article aria-labelledby="ficha-titulo" className="hoja mx-auto max-w-2xl px-4 pb-6 pt-7 sm:px-6" data-ficha={o.id}>
      <span aria-hidden="true" className="chincheta" />
      <button type="button" onClick={onVolver} className="boton-secundario mb-4">
        {textoVolver}
      </button>
      {onHistorial && (
        <button type="button" onClick={onHistorial} className="boton-secundario mb-4 ml-0 sm:ml-3" data-historial-ficha>
          Historial de movimientos
        </button>
      )}
      <div role="status" className="empty:hidden">
        {avisoVisible && (
          <p className="mb-4 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 font-medium">{avisoVisible}</p>
        )}
      </div>
      <h2 id="ficha-titulo" ref={titulo} tabIndex={-1} className="break-words text-2xl font-bold">
        {o.nombre}
      </h2>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <EtiquetaEtapa etapa={etapa} />
        {archivada && (
          <span className="rounded-full border-2 border-carbon bg-carbon-claro px-2.5 py-0.5 text-sm font-medium" data-archivada>
            Archivada el {formatoFecha(hoyEnReferencia(new Date(o.archivadaEn!)))}
          </span>
        )}
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {FILAS.map((c) => (
          <div key={c} className="min-w-0">
            <dt className="font-titulo text-sm font-bold">{ETIQUETA_FILA[c]}</dt>
            <dd className="break-words">{textoDeValor(c, o)}</dd>
          </div>
        ))}
        <div>
          <dt className="font-titulo text-sm font-bold">Etapa actual</dt>
          <dd>{etapa.nombre}</dd>
        </div>
        <div>
          <dt className="font-titulo text-sm font-bold">Días sin contacto</dt>
          <dd>
            {contacto.diasSinContacto} {contacto.diasSinContacto === 1 ? "día" : "días"}
            {contacto.limiteDias === null ? " (sin límite en esta etapa)" : ` (límite: ${contacto.limiteDias})`}
          </dd>
        </div>
        <div>
          <dt className="font-titulo text-sm font-bold">Estado</dt>
          <dd>{archivada ? "Archivada" : "Activa"}</dd>
        </div>
      </dl>

      {archivada && (
        <p className="mt-5 rounded-md border-2 border-carbon bg-papel px-3 py-2 text-sm">
          Ya no aparece en las listas activas. Sus antecedentes y su historial siguen guardados.
        </p>
      )}

      {!archivada && (puedeEditar || puedeArchivar || puedeCambiarEtapa || puedeRegistrarContacto) && (
        <div className="mt-6 flex flex-col gap-3 border-t-2 border-carbon/20 pt-5">
          {puedeRegistrarContacto && (
            <RegistrarContacto
              organizacion={o}
              datos={estado}
              onRegistrado={(fecha) =>
                // R-8: si se confirmó al día siguiente, se informa la fecha real del contacto (no se fuerza «hoy»).
                setAvisoLocal(
                  fecha === agenda.hoy()
                    ? "Contacto registrado. Último contacto: hoy."
                    : `Contacto registrado con la fecha en que lo intentaste: ${formatoFecha(fecha)}.`,
                )
              }
            />
          )}
          {puedeCambiarEtapa && !cambiandoEtapa && (
            <button
              ref={botonEtapa}
              type="button"
              onClick={() => {
                setCambiandoEtapa(true);
                setAvisoLocal(null);
              }}
              className="boton-secundario self-start"
            >
              Cambiar etapa
            </button>
          )}
          {puedeCambiarEtapa && cambiandoEtapa && (
            <AmbitoOperaciones nombre="etapa">
              <CambiarEtapa
                organizacion={o}
                datos={estado}
                onSolicitarCierre={
                  puedeEjecutar(perfil, "crear-solicitud")
                    ? () => abrirSolicitud("cierre", () => setCambiandoEtapa(false))
                    : undefined
                }
                onCancelar={() => {
                  setCambiandoEtapa(false);
                  setFoco((f) => ({ a: "etapa", n: f.n + 1 }));
                }}
                onCambiada={(etapa) => {
                  setCambiandoEtapa(false);
                  setAvisoLocal(`Etapa cambiada a ${ETAPAS.find((e) => e.id === etapa)!.nombre}.`);
                  setFoco((f) => ({ a: "etapa", n: f.n + 1 }));
                }}
              />
            </AmbitoOperaciones>
          )}
          {puedeEditar &&
            (o.etapa === "finalizado" ? (
              <div className="flex flex-col gap-2 rounded-md border-2 border-carbon bg-carbon-claro px-3 py-2 text-sm" data-aviso-finalizado>
                <p>Está en Finalizado: corregir sus datos requiere una solicitud de ajuste que apruebe un Revisor, así que no se edita directamente.</p>
                {puedeEjecutar(perfil, "crear-solicitud") && (
                  <button type="button" onClick={() => abrirSolicitud("correccion")} className="boton-secundario self-start">
                    Solicitar ajuste
                  </button>
                )}
              </div>
            ) : (
              <button type="button" onClick={onEditar} className="boton-primario self-start">
                Editar datos
              </button>
            ))}
          {puedeArchivar && !confirmando && (
            <button ref={botonArchivar} type="button" onClick={() => setConfirmando(true)} className="boton-secundario self-start">
              Archivar organización
            </button>
          )}
          {puedeArchivar && confirmando && (
            <ConfirmarArchivo
              organizacion={o}
              estado={estado}
              onCancelar={() => {
                setConfirmando(false);
                setFoco((f) => ({ a: "archivar", n: f.n + 1 }));
              }}
              onArchivada={() => {
                setConfirmando(false);
                onArchivada();
                setFoco((f) => ({ a: "titulo", n: f.n + 1 }));
              }}
            />
          )}
        </div>
      )}
      <SolicitudesOrganizacion organizacion={o} datos={estado} panel={panelSolicitud} setPanel={setPanelSolicitud} />
      <PropuestasOrganizacion organizacion={o} datos={estado} />
    </article>
  );
}

/**
 * Confirmación explícita del archivo. Usa la versión visible al abrir la confirmación como revisión esperada.
 * Cancelar no envía ningún comando.
 */
function ConfirmarArchivo({
  organizacion,
  estado,
  onCancelar,
  onArchivada,
}: {
  organizacion: Organizacion;
  estado: Readonly<PersistenciaV2>;
  onCancelar: () => void;
  onArchivada: () => void;
}) {
  const { actor } = usePerfilActivo();
  const operacion = useOperacion(actor.id);
  const [version] = useState(organizacion.version);
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const st = operacion.estado;
  const conflicto = st.tipo === "rechazada" && st.rechazo.codigo === "conflicto-version";
  useEffect(() => {
    if (st.tipo !== "inactiva" && st.tipo !== "aplicada") aviso.current?.focus();
  }, [st]);

  function confirmar() {
    const r = operacion.enviar("archivar-organizacion", { entidad: { tipo: "organizacion", id: organizacion.id }, revisionEsperada: version }, {});
    if (r?.estado === "aplicado") onArchivada();
  }

  return (
    <section
      role="alertdialog"
      aria-modal="false"
      aria-labelledby="archivar-titulo"
      aria-describedby="archivar-explicacion"
      onKeyDown={(e) => {
        if (e.key === "Escape") operacion.salir(onCancelar); // O-1: confirma si el guardado falló
      }}
      className="rounded-md border-2 border-carbon bg-mostaza-claro p-4 shadow-pizarron-sm"
    >
      <h3 id="archivar-titulo" ref={titulo} tabIndex={-1} className="text-lg font-bold">
        ¿Querés archivar esta organización?
      </h3>
      <ul id="archivar-explicacion" className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
        <li>Deja de aparecer en las listas activas.</li>
        <li>Sus antecedentes quedan guardados.</li>
        <li>No se borra ningún registro histórico.</li>
      </ul>
      <div ref={aviso} tabIndex={-1} className="mt-3 empty:hidden">
        {st.tipo === "fallo-guardado" && (
          <p role="alert" className="rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-semibold">
            No pudimos guardar los cambios. Probá de nuevo.
          </p>
        )}
        {st.tipo === "no-disponible" && (
          <p role="alert" className="rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-semibold">
            La agenda no está disponible: no se guardó nada.
          </p>
        )}
        {st.tipo === "reloj-incompatible" && (
          <p role="alert" data-reloj-incompatible className="rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-semibold">
            {TEXTO_RELOJ_INCOMPATIBLE}
          </p>
        )}
        {st.tipo === "rechazada" && (
          <div role="alert" className="rounded-md border-2 border-carbon bg-blanco px-3 py-2">
            <p className="font-semibold">
              {conflicto
                ? "La organización cambió mientras confirmabas. No la archivamos: revisá la ficha y, si sigue haciendo falta, volvé a archivarla."
                : mensajeRechazo(st.rechazo, estado)}
            </p>
            {st.rechazo.registroPendiente && (
              <p className="text-sm">Tampoco pudimos registrar este rechazo. Probá de nuevo para registrarlo.</p>
            )}
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {!(conflicto && !st.rechazo.registroPendiente) && (
          <button type="button" onClick={confirmar} className="boton-primario">
            {st.tipo === "fallo-guardado" || st.tipo === "reloj-incompatible" || (st.tipo === "rechazada" && st.rechazo.registroPendiente)
              ? "Probá de nuevo"
              : "Sí, archivar"}
          </button>
        )}
        <button type="button" onClick={() => operacion.salir(onCancelar)} className="boton-secundario">
          {conflicto ? "Volver a la ficha" : "Cancelar"}
        </button>
      </div>
    </section>
  );
}
