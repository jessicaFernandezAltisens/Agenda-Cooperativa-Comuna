import type { FaseAgenda } from "@/estado/agenda";

const NO_TOCAMOS = "No los modificamos ni los borramos.";

const MENSAJES = {
  invalida: {
    titulo: "No podemos usar los datos guardados",
    texto: `Los datos de la agenda guardados en este navegador están dañados o incompletos. ${NO_TOCAMOS}`,
  },
  "formato-desconocido": {
    titulo: "No reconocemos los datos guardados",
    texto: `Los datos guardados en este navegador tienen un formato que esta versión de la agenda no reconoce. ${NO_TOCAMOS}`,
  },
  "pendiente-migracion": {
    titulo: "Los datos guardados son de una versión anterior",
    texto: `Hace falta actualizarlos para usarlos, y esa opción todavía no está disponible. ${NO_TOCAMOS}`,
  },
} as const;

interface Props {
  fase: Exclude<FaseAgenda, { fase: "lista" }>;
  onReintentar: () => void;
}

/** Pantalla de arranque: carga y situaciones en las que la agenda no puede operar. Sin datos provisionales. */
export function EstadoArranque({ fase, onReintentar }: Props) {
  if (fase.fase === "iniciando") {
    return (
      <p role="status" className="hoja inline-block px-4 py-3">
        Cargando la agenda…
      </p>
    );
  }
  const { titulo, texto } =
    fase.fase === "restauracion-sin-activar"
      ? {
          // Fase 4.4 (O-2): la escritura YA se hizo. No se afirma que los datos anteriores sigan intactos.
          titulo: "Guardamos la copia restaurada, pero no pudimos abrir la agenda",
          texto: "Guardamos la copia restaurada, pero no pudimos abrir la agenda con ella. Probá de nuevo o recargá la página. No hace falta volver a restaurar.",
        }
      : fase.fase === "fallo-guardado"
      ? {
          titulo: "No pudimos preparar la agenda",
          texto:
            "No se pudieron guardar los datos iniciales en este navegador, así que no cargamos nada a medias. Probá de nuevo; si sigue pasando, revisá que el navegador permita guardar datos de este sitio.",
        }
      : fase.fase === "fallo-migracion"
        ? {
            // Fase 4.3: la copia v1 sigue guardada tal cual; reintentar vuelve a leerla y validarla.
            titulo: "No pudimos actualizar los datos guardados",
            texto: `Los datos de este navegador están en el formato anterior y no pudimos guardarlos actualizados, así que no cargamos nada a medias. ${NO_TOCAMOS} Probá de nuevo; si sigue pasando, revisá que el navegador permita guardar datos de este sitio.`,
          }
        : MENSAJES[fase.motivo];
  const reintentable = fase.fase === "fallo-guardado" || fase.fase === "fallo-migracion" || fase.fase === "restauracion-sin-activar";
  return (
    <section role="alert" aria-labelledby="titulo-arranque" className="hoja max-w-2xl">
      <span aria-hidden="true" className="chincheta" />
      <div className="flex flex-col gap-3 p-5 pt-6">
        <h2 id="titulo-arranque" className="text-xl font-bold">
          {titulo}
        </h2>
        <p>{texto}</p>
        {fase.fase === "restauracion-sin-activar" && fase.intentos > 0 && (
          <p role="status" data-reintento-apertura className="text-sm">
            Volvimos a leer la copia guardada y todavía no pudimos abrirla (intento {fase.intentos}). No escribimos nada.
          </p>
        )}
        {reintentable && (
          <div>
            <button type="button" className="boton boton-primario" onClick={onReintentar}>
              Probar de nuevo
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
