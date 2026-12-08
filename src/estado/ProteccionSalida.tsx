/**
 * Fase 4.4 (O-1) · Confirmación antes de abandonar una operación cuyo guardado FALLÓ y que todavía se puede reintentar.
 *
 * - Solo protege esas operaciones (anotadas por `useOperacion` en la agenda): no es un sistema de borradores.
 * - `proteger(accion)`: si la acción haría perder operaciones en pantalla, pregunta antes. Sin opciones considera todas
 *   (navegación del panel, cerrar sesión); con `ambitos` solo las de esas secciones (abrir otro panel en la ficha);
 *   con `ids`, exactamente esas («Cancelar» de un formulario).
 * - «Seguir editando»: no pasa nada (borrador, comando, id y reintento intactos; cero escrituras) y el foco vuelve.
 * - «Salir sin guardar»: descarta SOLO esas operaciones (sin escrituras, eventos ni antecedentes) y sigue la acción.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAgenda } from "@/estado/AgendaProvider";

export interface OpcionesProteccion {
  readonly ids?: readonly string[];
  readonly ambitos?: readonly string[];
  /** Textos del diálogo (por defecto, los de salir de una pantalla). */
  readonly textos?: { readonly titulo: string; readonly texto: string; readonly salir: string };
}

interface Contexto {
  proteger(accion: () => void, opciones?: OpcionesProteccion): void;
}

const ProteccionCtx = createContext<Contexto | null>(null);
/** Ámbito (sección de la pantalla) de las operaciones que se crean dentro. */
const AmbitoCtx = createContext<string | null>(null);

export const TEXTOS_SALIDA = {
  titulo: "Hay cambios que no pudimos guardar",
  texto: "Si salís ahora, vas a perderlos. ¿Querés salir sin guardar?",
  salir: "Salir sin guardar",
} as const;

export function AmbitoOperaciones({ nombre, children }: { nombre: string; children: ReactNode }) {
  return <AmbitoCtx.Provider value={nombre}>{children}</AmbitoCtx.Provider>;
}
export const useAmbitoOperaciones = () => useContext(AmbitoCtx);

/** Sin proveedor (componentes probados por separado) no hay a quién preguntar: la acción se ejecuta. */
export function useProteccionSalida(): Contexto {
  return useContext(ProteccionCtx) ?? SIN_PROTECCION;
}
const SIN_PROTECCION: Contexto = { proteger: (accion) => accion() };

interface Pedido {
  readonly ids: readonly string[];
  readonly accion: () => void;
  readonly origen: HTMLElement | null;
  readonly textos: NonNullable<OpcionesProteccion["textos"]>;
}

export function ProteccionSalidaProvider({ children }: { children: ReactNode }) {
  const agenda = useAgenda();
  const [pedido, setPedido] = useState<Pedido | null>(null);

  const proteger = useCallback(
    (accion: () => void, o: OpcionesProteccion = {}) => {
      const afectadas = o.ids
        ? o.ids.filter((id) => agenda.operacionesSinGuardar().some((x) => x.id === id))
        : agenda
            .operacionesSinGuardar()
            .filter((x) => x.enPantalla && (!o.ambitos || (x.ambito !== null && o.ambitos.includes(x.ambito))))
            .map((x) => x.id);
      if (afectadas.length === 0) return accion();
      const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPedido({ ids: afectadas, accion, origen, textos: o.textos ?? TEXTOS_SALIDA });
    },
    [agenda],
  );
  const valor = useMemo(() => ({ proteger }), [proteger]);

  function seguir() {
    const origen = pedido?.origen;
    setPedido(null);
    // El foco vuelve a donde estaba (el control que pidió salir), si sigue en pantalla.
    setTimeout(() => (origen?.isConnected ? origen.focus() : undefined), 0);
  }
  function salir() {
    if (!pedido) return;
    agenda.descartarSinGuardar(pedido.ids);
    setPedido(null);
    pedido.accion();
  }

  return (
    <ProteccionCtx.Provider value={valor}>
      {children}
      {pedido && <DialogoSalida textos={pedido.textos} onSeguir={seguir} onSalir={salir} />}
    </ProteccionCtx.Provider>
  );
}

function DialogoSalida({ textos, onSeguir, onSalir }: { textos: Pedido["textos"]; onSeguir: () => void; onSalir: () => void }) {
  const seguir = useRef<HTMLButtonElement>(null);
  const salir = useRef<HTMLButtonElement>(null);
  // Por defecto, la opción que no pierde nada.
  useEffect(() => seguir.current?.focus(), []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon/60 p-4" data-dialogo-salida>
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="salida-titulo"
        aria-describedby="salida-texto"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onSeguir();
          }
          // El foco queda dentro del diálogo (dos botones).
          if (e.key === "Tab") {
            e.preventDefault();
            (document.activeElement === seguir.current ? salir : seguir).current?.focus();
          }
        }}
        className="hoja w-full max-w-md p-5 pt-6"
      >
        <span aria-hidden="true" className="chincheta" />
        <h2 id="salida-titulo" className="text-xl font-bold">
          {textos.titulo}
        </h2>
        <p id="salida-texto" className="mt-2">
          {textos.texto}
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <button ref={seguir} type="button" className="boton-primario" data-seguir-editando onClick={onSeguir}>
            Seguir editando
          </button>
          <button ref={salir} type="button" className="boton-secundario" data-salir-sin-guardar onClick={onSalir}>
            {textos.salir}
          </button>
        </div>
      </section>
    </div>
  );
}
