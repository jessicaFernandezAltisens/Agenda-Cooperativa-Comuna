import { AmbitoOperaciones, useProteccionSalida } from "@/estado/ProteccionSalida";
import { useEffect, useRef, useState } from "react";
import { DecidirSolicitud } from "@/components/solicitudes/DecidirSolicitud";
import { SolicitarCambio } from "@/components/solicitudes/SolicitarCambio";
import { TarjetaSolicitud } from "@/components/solicitudes/TarjetaSolicitud";
import { mostrarDecidirSolicitud, mostrarSolicitarCierre, mostrarSolicitarCorreccion } from "@/estado/solicitudes";
import { solicitudesDeOrganizacion } from "@/lib/consultas";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { SolicitudId } from "@/types/solicitud";

export type PanelSolicitud = "correccion" | "cierre" | { readonly decidir: SolicitudId } | null;

/**
 * Fase 3.6 · Sección «Correcciones, ajustes y cierres» de la ficha. Son cambios internos que autoriza un Revisor;
 * no son propuestas comerciales. El panel abierto lo controla la ficha para que «Cambiar etapa» pueda abrir
 * «Solicitar cierre» (la finalización pendiente desde la Fase 3.4).
 */
export function SolicitudesOrganizacion({
  organizacion,
  datos,
  panel,
  setPanel,
}: {
  organizacion: Organizacion;
  datos: Readonly<PersistenciaV2>;
  panel: PanelSolicitud;
  setPanel: (p: PanelSolicitud) => void;
}) {
  const { perfil, actor } = usePerfilActivo();
  const solicitudes = solicitudesDeOrganizacion(datos, organizacion.id);
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const zonaAviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aviso) zonaAviso.current?.focus();
  }, [aviso]);

  const exito = (texto: string) => {
    setPanel(null);
    setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 }));
  };
  // Fase 4.4 (O-1): abrir otro panel de solicitudes desmonta el actual; si su guardado falló, se confirma antes.
  const { proteger } = useProteccionSalida();
  const abrir = (p: PanelSolicitud) =>
    proteger(
      () => {
        setPanel(p);
        setAviso(null);
      },
      { ambitos: ["solicitudes"] },
    );
  const ajuste = organizacion.etapa === "finalizado";

  return (
    <AmbitoOperaciones nombre="solicitudes">
      <section aria-labelledby="solicitudes-titulo" className="mt-6 border-t-2 border-carbon/20 pt-5" data-solicitudes>
        <h3 id="solicitudes-titulo" className="text-xl font-bold">
          Correcciones, ajustes y cierres
        </h3>
        <p className="mt-1 text-sm">Cambios internos que tiene que aprobar un Revisor. No son propuestas comerciales.</p>

        <div ref={zonaAviso} tabIndex={-1} role="status" className="mt-3 empty:hidden" data-aviso-solicitudes>
          {aviso && <p className="rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm font-medium">{aviso.texto}</p>}
        </div>

        {(panel === "correccion" || panel === "cierre") && (
          <div className="mt-3">
            <SolicitarCambio
              key={panel}
              modo={panel}
              organizacion={organizacion}
              datos={datos}
              onEnviada={exito}
              onCancelar={() => setPanel(null)}
              onVerSolicitud={(id) => {
                const tarjeta = document.querySelector<HTMLElement>(`[data-solicitud="${id}"]`);
                tarjeta?.scrollIntoView?.({ block: "center" });
                tarjeta?.focus();
              }}
            />
          </div>
        )}
        {panel === null && (mostrarSolicitarCorreccion(perfil, organizacion) || mostrarSolicitarCierre(perfil, organizacion)) && (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            {mostrarSolicitarCorreccion(perfil, organizacion) && (
              <button type="button" data-retorno="solicitar-correccion" onClick={() => abrir("correccion")} className="boton-secundario">
                {ajuste ? "Solicitar ajuste" : "Solicitar corrección"}
              </button>
            )}
            {mostrarSolicitarCierre(perfil, organizacion) && (
              <button type="button" data-retorno="solicitar-cierre" onClick={() => abrir("cierre")} className="boton-secundario">
                Solicitar cierre
              </button>
            )}
          </div>
        )}

        {solicitudes.length === 0 ? (
          <p className="mt-3 rounded-md border-2 border-dashed border-carbon/50 bg-papel px-3 py-3 text-sm" data-sin-solicitudes>
            Todavía no hay solicitudes para esta organización.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-4" aria-label="Solicitudes de la organización">
            {[...solicitudes].reverse().map((s) => {
              const abierta = typeof panel === "object" && panel !== null && panel.decidir === s.id;
              return (
                <TarjetaSolicitud
                  key={s.id}
                  solicitud={s}
                  datos={datos}
                  mostrarOrganizacion={false}
                  acciones={
                    abierta ? (
                      <DecidirSolicitud solicitud={s} datos={datos} onDecidida={exito} onCancelar={() => setPanel(null)} />
                    ) : mostrarDecidirSolicitud(perfil, actor.id, s) ? (
                      <button type="button" data-retorno={`decidir-${s.id}`} onClick={() => abrir({ decidir: s.id })} className="boton-primario self-start">
                        Revisar solicitud
                      </button>
                    ) : undefined
                  }
                />
              );
            })}
          </ul>
        )}
      </section>
    </AmbitoOperaciones>
  );
}
