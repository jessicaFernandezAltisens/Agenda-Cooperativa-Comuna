import { AmbitoOperaciones, useProteccionSalida } from "@/estado/ProteccionSalida";
import { useEffect, useRef, useState } from "react";
import { DecidirSolicitud } from "@/components/solicitudes/DecidirSolicitud";
import { TarjetaSolicitud } from "@/components/solicitudes/TarjetaSolicitud";
import { mostrarDecidirSolicitud } from "@/estado/solicitudes";
import { organizacionPorId, solicitudesPendientes } from "@/lib/consultas";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { SolicitudId } from "@/types/solicitud";

/**
 * Fase 3.6 · «Solicitudes por revisar» en el panel: todas las pendientes (también las de organizaciones archivadas,
 * que solo se pueden rechazar). Desde aquí se abre la ficha de cualquier organización, también archivada (Fase 3.7).
 */
export function SolicitudesPorRevisar({ datos, onAbrir }: { datos: Readonly<PersistenciaV2>; onAbrir: (o: Organizacion) => void }) {
  const { perfil, actor } = usePerfilActivo();
  const pendientes = solicitudesPendientes(datos);
  const [abierta, setAbierta] = useState<SolicitudId | null>(null);
  // Fase 4.4 (O-1): abrir otra solicitud desmonta la decisión en curso; si su guardado falló, se confirma antes.
  const { proteger } = useProteccionSalida();
  // El panel abierto sigue a la vista aunque la solicitud se decida en otra sesión (para explicar el conflicto).
  const abiertaDecidida = datos.solicitudes.find((s) => s.id === abierta && s.decision.estado !== "pendiente");
  const lista = abiertaDecidida ? [...pendientes, abiertaDecidida] : pendientes;
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const zona = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aviso) zona.current?.focus();
  }, [aviso]);

  if (pendientes.length === 0 && !aviso) return null;
  return (
    <AmbitoOperaciones nombre="por-revisar">
      <section aria-labelledby="por-revisar-titulo" className="hoja mb-8 p-4 pt-5" data-por-revisar>
        <span aria-hidden="true" className="chincheta" />
        <h2 id="por-revisar-titulo" className="text-xl font-bold">
          Solicitudes por revisar <span className="font-titulo">({pendientes.length})</span>
        </h2>
        <p className="text-sm">Correcciones, ajustes y cierres pendientes de un Revisor.</p>
        <div ref={zona} tabIndex={-1} role="status" className="empty:hidden" data-aviso-por-revisar>
          {aviso && <p className="mt-2 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm font-medium">{aviso.texto}</p>}
        </div>
        <ul className="mt-3 flex flex-col gap-3" aria-label="Solicitudes pendientes">
          {lista.map((s) => {
            const org = organizacionPorId(datos, s.partida.entidad.id);
            return (
              <TarjetaSolicitud
                key={s.id}
                solicitud={s}
                datos={datos}
                nivel={3}
                acciones={
                  <>
                    {abierta === s.id ? (
                      <DecidirSolicitud
                        solicitud={s}
                        datos={datos}
                        onCancelar={() => setAbierta(null)}
                        onDecidida={(texto) => {
                          setAbierta(null);
                          setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 }));
                        }}
                      />
                    ) : (
                      mostrarDecidirSolicitud(perfil, actor.id, s) && (
                        <button type="button" data-retorno={`decidir-${s.id}`} onClick={() => proteger(() => setAbierta(s.id), { ambitos: ["por-revisar"] })} className="boton-primario self-start">
                          Revisar solicitud
                        </button>
                      )
                    )}
                    {/* Fase 3.7 (R-19 resuelto): también abre la ficha de una organización archivada, de solo consulta. */}
                    {org && abierta !== s.id && (
                      <button type="button" onClick={() => onAbrir(org)} className="boton-secundario self-start" data-ver-ficha={org.id}>
                        Ver ficha
                      </button>
                    )}
                  </>
                }
              />
            );
          })}
        </ul>
      </section>
    </AmbitoOperaciones>
  );
}
