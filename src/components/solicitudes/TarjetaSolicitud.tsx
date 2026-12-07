import type { ReactNode } from "react";
import { Dato } from "@/components/solicitudes/Dato";
import { EstadoRevision } from "@/components/solicitudes/EstadoRevision";
import { ListaCambios } from "@/components/solicitudes/ListaCambios";
import { cambiosVisibles, organizacionEnVersion, tipoDeSolicitud } from "@/estado/solicitudes";
import { organizacionPorId } from "@/lib/consultas";
import { formatoInstante, nombreActor } from "@/lib/formato";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { Solicitud } from "@/types/solicitud";

/**
 * Fase 3.6 · Una solicitud con todos sus antecedentes, de solo lectura: id, tipo, organización, versión de partida,
 * cambios (valor en la partida → propuesto), motivo original, creador y fecha, estado y, si existe, decisor,
 * fecha y motivo de la decisión (guardado aparte del motivo original).
 */
export function TarjetaSolicitud({
  solicitud: s,
  datos,
  acciones,
  mostrarOrganizacion = true,
  nivel = 4,
}: {
  solicitud: Solicitud;
  datos: Readonly<PersistenciaV2>;
  acciones?: ReactNode;
  mostrarOrganizacion?: boolean;
  /** Fase 3.9: nivel del título según la sección que la contiene (jerarquía de encabezados). */
  nivel?: 3 | 4;
}) {
  const Titulo = nivel === 3 ? "h3" : "h4";
  const org = organizacionPorId(datos, s.partida.entidad.id) ?? organizacionEnVersion(datos, s.partida.entidad.id, s.partida.versionPartida);
  const tipo = tipoDeSolicitud(s, datos);
  return (
    <li tabIndex={-1} className="rounded-md border-2 border-carbon bg-blanco p-3 shadow-pizarron-sm sm:p-4" data-solicitud={s.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Titulo className="min-w-0 font-titulo font-bold">
          <span data-tipo-solicitud>{tipo}</span> <span className="break-all font-mono text-sm font-normal">{s.id}</span>
        </Titulo>
        <EstadoRevision estado={s.decision.estado} />
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        {mostrarOrganizacion && (
          <Dato etiqueta="Organización" valor={`${org?.nombre ?? s.partida.entidad.id}${org?.archivadaEn ? " (archivada)" : ""}`} />
        )}
        <Dato etiqueta="Versión de partida" valor={String(s.partida.versionPartida)} />
        <Dato etiqueta="Motivo original" valor={s.motivo} />
        <Dato etiqueta="Creada por" valor={`${nombreActor(s.creadaPor)} · ${formatoInstante(s.creadaEn)}`} />
        {s.decision.decididaEn && (
          <>
            <Dato etiqueta="Decidió" valor={`${nombreActor(s.decision.decisor)} · ${formatoInstante(s.decision.decididaEn)}`} />
            <Dato etiqueta="Motivo de la decisión" valor={s.decision.motivo ?? "Sin motivo"} />
          </>
        )}
      </dl>
      <div className="mt-2">
        <ListaCambios cambios={cambiosVisibles(s, datos)} />
      </div>
      {acciones && <div className="mt-3 flex flex-col gap-3">{acciones}</div>}
    </li>
  );
}
