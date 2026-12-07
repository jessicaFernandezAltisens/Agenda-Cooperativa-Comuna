import { useState } from "react";
import { cambiosDelEvento, efectosDelEvento, motivosDelEvento, registroAfectado } from "@/estado/historialDetalle";
import { formatoInstante, nombreActor } from "@/lib/formato";
import { NOMBRE_ACCION, type Movimiento } from "@/lib/historial";
import { PERFILES } from "@/config/perfiles";
import type { PersistenciaV2 } from "@/types/persistencia";

const nombrePerfil = (id: string) => PERFILES.find((p) => p.id === id)?.nombre ?? id;

/** Un movimiento confirmado, de solo lectura, con su detalle desplegable («Ver detalle»). */
export function TarjetaMovimiento({ movimiento: m, estado }: { movimiento: Movimiento; estado: Readonly<PersistenciaV2> }) {
  const [abierto, setAbierto] = useState(false);
  const { evento } = m;
  const registro = registroAfectado(m, estado);
  const idDetalle = `detalle-${evento.id}`;
  const motivos = motivosDelEvento(m);
  const cambios = cambiosDelEvento(m);
  return (
    <li className="rounded-md border-2 border-carbon bg-blanco p-3 shadow-pizarron-sm sm:p-4" data-movimiento={evento.id} data-accion-historial={m.accion}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-titulo font-bold">{NOMBRE_ACCION[m.accion]}</h3>
        <p className="text-sm">
          <time dateTime={evento.instante}>{formatoInstante(evento.instante)}</time>
        </p>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <Dato etiqueta="Registro afectado" valor={registro.etiqueta} />
        <Dato etiqueta="Actor y perfil" valor={`${nombreActor(evento.actor)} (${evento.actor}) · perfil ${nombrePerfil(evento.perfil)}`} />
        <Dato etiqueta="Versión del registro" valor={`${evento.versionAnterior} → ${evento.versionNueva}`} />
        <Dato etiqueta="Resumen del motor" valor={evento.efecto} />
      </dl>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idDetalle}
        onClick={() => setAbierto((a) => !a)}
        className="boton-secundario mt-3"
      >
        {abierto ? "Ocultar detalle" : "Ver detalle"}
      </button>
      {abierto && (
        <div id={idDetalle} className="mt-3 flex flex-col gap-3 border-t-2 border-carbon/20 pt-3 text-sm" data-detalle>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
            <Dato etiqueta="Identificador del evento" valor={evento.id} mono />
            <Dato etiqueta="Comando de origen" valor={evento.comandoId} mono />
            <Dato etiqueta="Tipo de comando (original)" valor={m.tipoComando ?? "Sin antecedente disponible"} mono />
            <Dato etiqueta="Instante (UTC)" valor={evento.instante} mono />
            <Dato etiqueta="Fecha en Montevideo" valor={formatoInstante(evento.instante)} />
            <Dato etiqueta="Registro afectado (id)" valor={`${evento.entidad.tipo} · ${registro.id}`} mono />
            <Dato etiqueta="Versión del registro" valor={`Anterior ${evento.versionAnterior} · nueva ${evento.versionNueva}`} />
            <Dato etiqueta="Revisión global del estado" valor={String(evento.revisionGlobal)} />
            <Dato etiqueta="Motivo del evento" valor={motivos.evento} />
            <Dato etiqueta="Motivo original de la solicitud" valor={motivos.original} />
            <Dato etiqueta="Motivo de la decisión" valor={motivos.decision} />
            <Dato etiqueta="Solicitud de origen" valor={evento.solicitudId ?? "No corresponde"} mono={!!evento.solicitudId} />
            <Dato
              etiqueta="Otros eventos del mismo comando"
              valor={m.hermanos.length ? m.hermanos.join(", ") : "Ninguno"}
              mono={m.hermanos.length > 0}
            />
          </dl>
          <div>
            <h4 className="font-titulo font-bold">Estado anterior y nuevo</h4>
            {cambios.length === 0 ? (
              <p>Sin cambios en los datos: solo se registró una versión nueva.</p>
            ) : (
              <ul aria-label="Estado anterior y nuevo" className="mt-1 flex flex-col gap-1" data-cambios-evento>
                {cambios.map((c) => (
                  <li key={c.campo} className="min-w-0 rounded border border-carbon/30 bg-papel px-2 py-1.5">
                    <span className="font-semibold">{c.campo}:</span> <span className="break-words">{c.anterior}</span>{" "}
                    <span aria-hidden="true">→</span>
                    <span className="sr-only">pasa a</span> <strong className="break-words">{c.nuevo}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="font-titulo font-bold">Efecto sobre cantidades, importes o estados</h4>
            <ul aria-label="Efecto" className="mt-1 list-disc pl-5" data-efectos>
              {efectosDelEvento(m).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}

export function Dato({ etiqueta, valor, mono = false }: { etiqueta: string; valor: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">{etiqueta}</dt>
      <dd className={`break-words ${mono ? "break-all font-mono text-xs" : ""}`}>{valor}</dd>
    </div>
  );
}
