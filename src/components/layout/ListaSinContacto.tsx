import { useEffect, useRef, useState } from "react";
import { RegistrarContacto } from "@/components/organizaciones/RegistrarContacto";
import { diasSinContacto, limiteDeEtapa } from "@/lib/seguimiento";
import type { Fecha } from "@/types/comun";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

interface Props {
  /** Organizaciones activas que superan el límite de su etapa (consulta `organizacionesSinContacto`). */
  organizaciones: readonly Organizacion[];
  /** «Hoy» en America/Montevideo, para calcular los días. */
  hoy: Fecha;
  /** Abre la ficha de una organización (Fase 3.3). */
  onAbrir?: (organizacion: Organizacion) => void;
  /** Fase 3.4: con estado confirmado y permiso, cada fila ofrece «Registrar contacto». */
  registrar?: { readonly datos: Readonly<PersistenciaV2> };
}

/**
 * Lista «Sin contacto»: único lugar donde se usa el rojo ladrillo.
 * Muestra la marca calculada por el dominio; no guarda días ni contadores.
 * Fase 3.4: «Registrar contacto» directo en cada fila (solo Operación). Cuando una organización sale de la lista,
 * el foco pasa a la acción de la fila siguiente, o al título si la lista queda vacía.
 */
export function ListaSinContacto({ organizaciones, hoy, onAbrir, registrar }: Props) {
  const cantidad = organizaciones.length;
  const titulo = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [foco, setFoco] = useState<{ indice: number; n: number } | null>(null);

  useEffect(() => {
    if (!foco) return;
    const botones = lista.current?.querySelectorAll<HTMLButtonElement>('[data-accion="registrar-contacto"]') ?? [];
    const destino = botones.length ? botones[Math.min(foco.indice, botones.length - 1)] : titulo.current;
    destino?.focus();
  }, [foco]);

  return (
    <section
      aria-labelledby="titulo-sin-contacto"
      className="hoja mb-8 border-ladrillo bg-ladrillo-claro"
    >
      <span aria-hidden="true" className="chincheta" />
      <div className="flex flex-col gap-1 p-4 pt-5">
        <div className="flex items-start justify-between gap-2">
          <h2 id="titulo-sin-contacto" ref={titulo} tabIndex={-1} className="flex items-center gap-2 text-xl font-bold text-ladrillo">
            <span aria-hidden="true" className="h-3 w-3 rounded-full bg-ladrillo" />
            Sin contacto
          </h2>
          <p className="font-titulo text-xl font-bold text-ladrillo">
            <span aria-hidden="true">{cantidad}</span>
            <span className="sr-only">{cantidad} {cantidad === 1 ? "organización" : "organizaciones"} sin contacto</span>
          </p>
        </div>
        <p className="text-sm">A quién hay que volver a escribir.</p>
        <p className="text-xs font-medium" data-alcance-sin-contacto>
          Alcance general: todas las organizaciones activas, sin búsqueda ni filtros.
        </p>
        <div role="status" className="empty:hidden" data-aviso-sin-contacto>
          {aviso && (
            <p className="mt-2 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm font-medium">{aviso}</p>
          )}
        </div>
        {cantidad === 0 ? (
          <p className="mt-2 text-sm text-carbon/70" data-sin-contacto-vacio>
            No hay organizaciones sin contacto: nadie superó el límite de días de su etapa.
          </p>
        ) : (
          <ul ref={lista} className="mt-3 flex flex-col gap-2" aria-label="Organizaciones sin contacto">
            {organizaciones.map((o, i) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded border-2 border-ladrillo bg-blanco px-3 py-2">
                <button
                  type="button"
                  data-abrir-org={o.id}
                  onClick={() => onAbrir?.(o)}
                  className="min-h-11 min-w-0 break-words text-left font-medium underline decoration-ladrillo decoration-2 underline-offset-4 hover:decoration-4"
                >
                  {o.nombre}
                </button>
                <span className="text-sm">
                  <strong>{diasSinContacto(o, hoy)} días</strong> sin contacto (límite: {limiteDeEtapa(o.etapa)})
                </span>
                {registrar && (
                  <div className="w-full" data-accion="fila">
                    <RegistrarContacto
                      organizacion={o}
                      datos={registrar.datos}
                      etiqueta={`Registrar contacto con ${o.nombre}`}
                      onRegistrado={() => {
                        setAviso(`Contacto registrado: ${o.nombre}.`);
                        setFoco((f) => ({ indice: i, n: (f?.n ?? 0) + 1 }));
                      }}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
