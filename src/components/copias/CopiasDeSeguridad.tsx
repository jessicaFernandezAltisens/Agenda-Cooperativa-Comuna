import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PERFILES } from "@/config/perfiles";
import { puedeObtenerCopia, puedeRestaurar, PERFIL_RESTAURACION } from "@/config/copias";
import { useAgenda } from "@/estado/AgendaProvider";
import type { RestauracionPreparada, ResultadoPreparacion } from "@/estado/agenda";
import { generarCopia, nombreDeCopia, TAMANO_MAXIMO_COPIA, type ResumenCopia } from "@/lib/copias";
import { descargarTexto, leerArchivo } from "@/lib/descarga";
import { useProteccionSalida } from "@/estado/ProteccionSalida";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { PersistenciaV2 } from "@/types/persistencia";

const control = "min-h-11 w-full min-w-0 rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm";
const alerta = "rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm";
const NADA_CAMBIO = "No restauramos nada y los datos de este navegador siguen como estaban.";
const NOMBRE_RESTAURA = PERFILES.find((p) => p.id === PERFIL_RESTAURACION)!.nombre;

/** Explicación de por qué se rechazó una copia (texto de interfaz; el detalle técnico queda en `data-detalle`). */
const MOTIVOS: Readonly<Record<Extract<ResultadoPreparacion, { estado: "copia-invalida" }>["motivo"], string>> = {
  "json-invalido": "El archivo no es un JSON válido o está incompleto (puede que se haya cortado al copiarlo).",
  "formato-desconocido": "No reconocemos la versión de esta copia: no es de esta agenda o es de una versión que esta app no conoce.",
  "archivo-demasiado-grande": "El archivo es demasiado grande para ser una copia de esta agenda.",
  "estructura-incompleta": "Faltan datos obligatorios, sobran campos o alguno tiene un tipo incorrecto.",
  "valor-fuera-de-catalogo": "Hay etapas, tipos, áreas, perfiles o estados que no existen en la agenda.",
  "fecha-invalida": "Hay fechas imposibles o posteriores a hoy.",
  "ids-duplicados": "Hay identificadores repetidos.",
  "nombre-duplicado": "Hay organizaciones con el mismo nombre.",
  "referencia-inexistente": "Hay registros que apuntan a otros que no existen.",
  "secuencia-incoherente": "Las versiones de los registros o la revisión global no son coherentes.",
  "decision-incoherente": "Hay decisiones mal formadas o tomadas por quien creó el pedido.",
  "permiso-incoherente": "Hay movimientos hechos por un perfil que no tenía permiso.",
  "datos-comando-invalidos": "Hay comandos con datos incompletos o no admitidos.",
  "historial-incoherente": "El historial de movimientos no coincide con los comandos o con los registros.",
};

function textoPendientes(rechazos: number, operaciones: number): string {
  const partes = [
    rechazos > 0 && (rechazos === 1 ? "1 rechazo que todavía no pudimos registrar" : `${rechazos} rechazos que todavía no pudimos registrar`),
    operaciones > 0 &&
      (operaciones === 1 ? "1 operación que espera que la vuelvas a intentar" : `${operaciones} operaciones que esperan que las vuelvas a intentar`),
  ].filter(Boolean);
  return `Hay ${partes.join(" y ")}.`;
}

/** Pendientes en memoria (se vuelve a renderizar cuando cambia cualquiera de ellos). */
function usePendientes() {
  const agenda = useAgenda();
  useSyncExternalStore(agenda.suscribirPendientes, agenda.marcaPendientes);
  return agenda.pendientesDeRestauracion();
}

const TEXTOS_HUERFANAS = {
  titulo: "Hay cambios que no pudimos guardar",
  texto: "Ya no están en pantalla, así que no se pueden volver a intentar. Si los descartás, se pierden y vas a poder restaurar.",
  salir: "Descartarlos",
} as const;

/**
 * Fase 4.4 · Vista «Copias de seguridad». Se abre desde el pizarrón (no convive con ningún formulario abierto).
 * Obtener una copia: cualquier perfil, sin escrituras. Restaurar: solo Operación (la agenda lo vuelve a comprobar).
 */
export function CopiasDeSeguridad({ estado, onVolver }: { estado: Readonly<PersistenciaV2>; onVolver: () => void }) {
  const { perfil } = usePerfilActivo();
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  return (
    <section aria-labelledby="copias-titulo" data-vista="copias">
      <button type="button" onClick={onVolver} className="boton-secundario mb-4">
        ← Volver al pizarrón
      </button>
      <h2 id="copias-titulo" ref={titulo} tabIndex={-1} className="text-2xl font-bold">
        Copias de seguridad
      </h2>
      <p className="mb-6 mt-1 max-w-prose text-sm">
        Guardá en un archivo JSON todos los datos confirmados de la agenda, o restaurá una copia que guardaste antes. Los
        datos viven solo en este navegador: una copia es la única forma de no perderlos.
      </p>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {puedeObtenerCopia(perfil) && <ObtenerCopia estado={estado} />}
        {puedeRestaurar(perfil) ? (
          <RestaurarCopia actual={estado} />
        ) : (
          <section aria-labelledby="restaurar-titulo" className="hoja p-5 pt-6" data-restaurar-no-permitido>
            <span aria-hidden="true" className="chincheta" />
            <h3 id="restaurar-titulo" className="text-xl font-bold">
              Restaurar una copia
            </h3>
            <p className="mt-2 text-sm">
              Restaurar una copia reemplaza todos los datos, así que está reservado al perfil {NOMBRE_RESTAURA}. Para hacerlo,
              cerrá sesión y entrá como {NOMBRE_RESTAURA}.
            </p>
          </section>
        )}
      </div>
    </section>
  );
}

/** Descarga del estado CONFIRMADO. No modifica el estado ni escribe en el almacenamiento. */
export function ObtenerCopia({ estado }: { estado: Readonly<PersistenciaV2> }) {
  const agenda = useAgenda();
  const pendientes = usePendientes();
  const [hecha, setHecha] = useState<{ nombre: string; revision: number } | null>(null);
  const hayPendientes = pendientes.rechazos > 0 || pendientes.operaciones > 0;

  function obtener() {
    const nombre = nombreDeCopia(agenda.hoy(), agenda.instante());
    descargarTexto(generarCopia(estado), nombre);
    setHecha({ nombre, revision: estado.revision });
  }

  return (
    <section aria-labelledby="obtener-titulo" className="hoja p-5 pt-6" data-obtener-copia>
      <span aria-hidden="true" className="chincheta" />
      <h3 id="obtener-titulo" className="text-xl font-bold">
        Obtener una copia
      </h3>
      <p className="mt-2 text-sm">
        Incluye todas las organizaciones (también las archivadas), propuestas, solicitudes, el historial de movimientos y los
        rechazos registrados, tal como están guardados. No incluye la clave de acceso ni el perfil con el que entraste.
      </p>
      {hayPendientes && (
        <p className={`${alerta} mt-3`} data-copia-solo-confirmados>
          <strong className="font-semibold">{textoPendientes(pendientes.rechazos, pendientes.operaciones)}</strong> La copia solo
          tiene los datos confirmados: eso no va a estar en el archivo.
        </p>
      )}
      <button type="button" onClick={obtener} className="boton-primario mt-4" data-descargar-copia>
        Descargar copia JSON
      </button>
      <div role="status" className="empty:hidden">
        {hecha && (
          <p className="mt-3 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 text-sm" data-copia-descargada>
            Preparamos <strong className="break-all font-semibold">{hecha.nombre}</strong> con los datos confirmados (revisión{" "}
            {hecha.revision}). Guardala en un lugar seguro.
          </p>
        )}
      </div>
    </section>
  );
}

type Paso =
  | { readonly paso: "elegir" }
  | { readonly paso: "leyendo"; readonly archivo: string }
  | { readonly paso: "invalida"; readonly archivo: string; readonly motivo: keyof typeof MOTIVOS; readonly detalle: string }
  | { readonly paso: "revisar"; readonly archivo: string; readonly preparada: RestauracionPreparada; readonly falta?: boolean }
  | { readonly paso: "fallo"; readonly archivo: string; readonly preparada: RestauracionPreparada }
  | { readonly paso: "aviso"; readonly texto: string };

/**
 * Restauración (solo Operación). Seleccionar el archivo solo lo LEE y lo valida: ninguna escritura hasta la
 * confirmación explícita. `actual` es el estado confirmado vigente (ausente si la copia local no se puede usar).
 */
export function RestaurarCopia({ actual }: { actual?: Readonly<PersistenciaV2> }) {
  const agenda = useAgenda();
  const { actor } = usePerfilActivo();
  const pendientes = usePendientes();
  const [paso, setPaso] = useState<Paso>({ paso: "elegir" });
  const [confirmo, setConfirmo] = useState(false);
  /** A dónde va el foco después de cada paso (se aplica tras el renderizado, con los controles ya habilitados). */
  const [foco, setFoco] = useState<{ destino: "resultado" | "entrada" | "casilla"; n: number } | null>(null);
  const enfocar = (destino: "resultado" | "entrada" | "casilla") => setFoco((f) => ({ destino, n: (f?.n ?? 0) + 1 }));
  const entrada = useRef<HTMLInputElement>(null);
  const resultado = useRef<HTMLDivElement>(null);
  const casilla = useRef<HTMLInputElement>(null);
  const bloqueada = pendientes.rechazos > 0 || pendientes.operaciones > 0;
  const { proteger } = useProteccionSalida();
  // O-1: operaciones con guardado fallido cuyo formulario ya no está en pantalla (no se pueden reintentar). Solo se
  // liberan con un descarte EXPRESO, para que no bloqueen la restauración para siempre.
  const huerfanas = agenda.operacionesSinGuardar().filter((o) => !o.enPantalla).map((o) => o.id);

  // El foco va al resultado de cada paso (validación, fallo, aviso) para que se anuncie y se pueda seguir con teclado;
  // al cancelar, vuelve a la selección de archivo; si falta la confirmación, a la casilla.
  useEffect(() => {
    if (!foco) return;
    const destino = foco.destino === "entrada" ? entrada.current : foco.destino === "casilla" ? casilla.current : resultado.current;
    destino?.focus();
  }, [foco]);

  function mostrar(siguiente: Paso) {
    setPaso(siguiente);
    enfocar("resultado");
  }

  function volverAElegir(aviso?: string) {
    if (entrada.current) entrada.current.value = "";
    setConfirmo(false);
    if (aviso) return mostrar({ paso: "aviso", texto: aviso });
    setPaso({ paso: "elegir" });
    enfocar("entrada");
  }

  async function elegir(archivo: File | undefined) {
    setConfirmo(false);
    if (!archivo) return setPaso({ paso: "elegir" });
    if (archivo.size > TAMANO_MAXIMO_COPIA) {
      return mostrar({ paso: "invalida", archivo: archivo.name, motivo: "archivo-demasiado-grande", detalle: `${archivo.size} bytes` });
    }
    setPaso({ paso: "leyendo", archivo: archivo.name });
    let texto: string;
    try {
      texto = await leerArchivo(archivo);
    } catch {
      return mostrar({ paso: "invalida", archivo: archivo.name, motivo: "json-invalido", detalle: "No se pudo leer el archivo." });
    }
    const r = agenda.prepararRestauracion(texto, actor.id);
    if (r.estado === "preparada") return mostrar({ paso: "revisar", archivo: archivo.name, preparada: r.preparada });
    if (r.estado === "copia-invalida") return mostrar({ paso: "invalida", archivo: archivo.name, motivo: r.motivo, detalle: r.detalle });
    volverAElegir(r.estado === "sin-permiso" ? `Restaurar está reservado al perfil ${NOMBRE_RESTAURA}.` : `${r.detalle} ${NADA_CAMBIO}`);
  }

  function restaurar(preparada: RestauracionPreparada, archivo: string) {
    if (!confirmo) {
      setPaso({ paso: "revisar", archivo, preparada, falta: true });
      enfocar("casilla");
      return;
    }
    const r = agenda.restaurar(preparada, actor.id, { confirmada: true });
    switch (r.estado) {
      case "restaurada":
        return; // La agenda cambia de motor: el panel se vuelve a montar y muestra el aviso de éxito.
      case "guardada-sin-activar":
        return; // O-2: la agenda pasa a su fase de recuperación (este componente se desmonta); no se ofrece repetir.
      case "fallo-guardado":
        return mostrar({ paso: "fallo", archivo, preparada });
      case "bloqueada":
        return mostrar({ paso: "revisar", archivo, preparada });
      case "datos-cambiaron":
        return volverAElegir(
          `Los datos guardados cambiaron desde que revisaste la copia (por ejemplo, en otra pestaña). ${NADA_CAMBIO} Volvé a elegir el archivo para revisarlo con los datos de ahora.`,
        );
      case "copia-invalida":
        return mostrar({ paso: "invalida", archivo, motivo: r.motivo, detalle: r.detalle });
      case "sin-permiso":
        return volverAElegir(`Restaurar está reservado al perfil ${NOMBRE_RESTAURA}. ${NADA_CAMBIO}`);
      case "sin-confirmacion":
        setPaso({ paso: "revisar", archivo, preparada, falta: true });
        return enfocar("casilla");
      case "no-disponible":
        return volverAElegir(`${r.detalle} ${NADA_CAMBIO}`);
    }
  }

  const ocupado = paso.paso === "revisar" || paso.paso === "fallo";

  return (
    <section aria-labelledby="restaurar-titulo" className="hoja p-5 pt-6" data-restaurar-copia>
      <span aria-hidden="true" className="chincheta" />
      <h3 id="restaurar-titulo" className="text-xl font-bold">
        Restaurar una copia
      </h3>
      <p className="mt-2 text-sm">
        Elegí un archivo de copia de esta agenda. Primero lo revisamos: elegirlo no cambia ningún dato.
      </p>
      {bloqueada && (
        <div role="alert" className={`${alerta} mt-3`} data-restauracion-bloqueada>
          <p className="font-semibold">Antes de restaurar hay que resolver lo pendiente.</p>
          <p className="mt-1">
            {textoPendientes(pendientes.rechazos, pendientes.operaciones)} Si restaurás ahora se perdería. Volvé a esa operación
            y probá de nuevo; cuando se guarde, vas a poder restaurar.
          </p>
          {huerfanas.length > 0 && (
            <button
              type="button"
              className="boton-secundario mt-2"
              data-descartar-huerfanas
              onClick={() => proteger(() => undefined, { ids: huerfanas, textos: TEXTOS_HUERFANAS })}
            >
              Descartar lo que ya no está en pantalla
            </button>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-col gap-1">
        <label htmlFor="archivo-copia" className="font-titulo font-bold">
          Archivo de copia (.json)
        </label>
        <input
          ref={entrada}
          id="archivo-copia"
          type="file"
          accept="application/json,.json"
          disabled={ocupado}
          onChange={(e) => void elegir(e.target.files?.[0])}
          className={`${control} file:mr-3 file:rounded file:border-2 file:border-carbon file:bg-papel file:px-3 file:py-1 file:font-titulo file:font-bold`}
        />
      </div>

      <div ref={resultado} tabIndex={-1} className="mt-4 empty:hidden focus:outline-none" data-resultado-restauracion>
        {paso.paso === "leyendo" && <p role="status">Revisando «{paso.archivo}»…</p>}

        {paso.paso === "aviso" && (
          <p role="alert" className={alerta} data-aviso-restauracion>
            {paso.texto}
          </p>
        )}

        {paso.paso === "invalida" && (
          <div role="alert" className={alerta} data-copia-invalida={paso.motivo} data-detalle={paso.detalle}>
            <p className="font-semibold">No podemos usar «{paso.archivo}».</p>
            <p className="mt-1">
              {MOTIVOS[paso.motivo]} {NADA_CAMBIO}
            </p>
          </div>
        )}

        {(paso.paso === "revisar" || paso.paso === "fallo") && (
          <div className="flex flex-col gap-4">
            {paso.paso === "fallo" && (
              <p role="alert" className={`${alerta} font-semibold`} data-fallo-restauracion>
                No pudimos guardar la copia restaurada en este navegador. Los datos anteriores siguen como estaban. Probá de
                nuevo; si sigue pasando, revisá que el navegador permita guardar datos de este sitio.
              </p>
            )}
            <Resumen archivo={paso.archivo} resumen={paso.preparada.resumen} actual={actual} />
            <div className="rounded-md border-2 border-ladrillo bg-ladrillo-claro px-3 py-2 text-sm" data-advertencia-sustitucion>
              <p className="font-semibold">Restaurar reemplaza todos los datos actuales.</p>
              <p className="mt-1">
                {actual
                  ? "Las organizaciones, propuestas, solicitudes e historial guardados en este navegador se cambian por los de esta copia. No se puede deshacer: si querés conservar lo actual, descargá antes una copia."
                  : "Los datos dañados de este navegador se cambian por los de esta copia, y solo si la copia se guarda bien."}
              </p>
            </div>
            {!bloqueada && (
              <>
                <label
                  htmlFor="confirmar-restauracion"
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 border-carbon/40 px-3 py-2 text-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon"
                >
                  <input
                    ref={casilla}
                    id="confirmar-restauracion"
                    type="checkbox"
                    checked={confirmo}
                    onChange={(e) => setConfirmo(e.target.checked)}
                    aria-describedby={paso.paso === "revisar" && paso.falta ? "confirmar-restauracion-error" : undefined}
                    className="h-5 w-5 shrink-0 accent-oliva"
                  />
                  <span>Entiendo que se van a reemplazar todos los datos actuales por los de esta copia.</span>
                </label>
                {paso.paso === "revisar" && paso.falta && !confirmo && (
                  <p id="confirmar-restauracion-error" role="alert" className={`${alerta} font-semibold`}>
                    Para restaurar, marcá que entendés que se reemplazan los datos.
                  </p>
                )}
              </>
            )}
            <div className="flex flex-col gap-3 sm:flex-row">
              {!bloqueada && (
                <button type="button" className="boton-primario" data-confirmar-restauracion onClick={() => restaurar(paso.preparada, paso.archivo)}>
                  {paso.paso === "fallo" ? "Probar de nuevo" : "Restaurar esta copia"}
                </button>
              )}
              <button type="button" className="boton-secundario" data-cancelar-restauracion onClick={() => volverAElegir()}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Resumen({ archivo, resumen: r, actual }: { archivo: string; resumen: ResumenCopia; actual?: Readonly<PersistenciaV2> }) {
  const filas: [string, string, string?][] = [
    ["Versión de la copia", r.versionOrigen === 2 ? "2 (formato actual)" : "1 (formato anterior)"],
    ["Versión que se restaura", r.versionOrigen === 2 ? "2" : "2 (se actualiza al restaurar; el historial empieza vacío)"],
    ["Organizaciones", r.archivadas > 0 ? `${r.organizaciones} (${r.archivadas} ${r.archivadas === 1 ? "archivada" : "archivadas"})` : `${r.organizaciones}`, "organizaciones"],
    ["Propuestas", `${r.propuestas}`, "propuestas"],
    ["Solicitudes", `${r.solicitudes}`, "solicitudes"],
    ["Movimientos del historial", `${r.eventos}`, "eventos"],
    ["Comandos aplicados", `${r.comandosAplicados}`, "comandos"],
    ["Rechazos registrados", `${r.antecedentesRechazados}`, "rechazos"],
    ["Revisión global", `${r.revision}`, "revision"],
  ];
  return (
    <div className="rounded-md border-2 border-carbon bg-papel p-4" data-resumen-copia>
      <p role="status" className="font-semibold">
        La copia «<span className="break-all">{archivo}</span>» es válida.
      </p>
      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
        {filas.map(([etiqueta, valor, clave]) => (
          <div key={etiqueta} className="contents" data-resumen={clave}>
            <dt>{etiqueta}</dt>
            <dd className="text-right font-titulo font-bold">{valor}</dd>
          </div>
        ))}
      </dl>
      {actual && (
        <p className="mt-3 text-sm" data-datos-actuales>
          Ahora hay {actual.organizaciones.length} {actual.organizaciones.length === 1 ? "organización" : "organizaciones"},{" "}
          {actual.propuestas.length} {actual.propuestas.length === 1 ? "propuesta" : "propuestas"} y {actual.solicitudes.length}{" "}
          {actual.solicitudes.length === 1 ? "solicitud" : "solicitudes"} (revisión {actual.revision}).
        </p>
      )}
    </div>
  );
}
