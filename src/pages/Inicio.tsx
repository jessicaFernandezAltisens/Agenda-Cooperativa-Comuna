import { useCallback, useEffect, useRef, useState } from "react";
import { Encabezado } from "@/components/layout/Encabezado";
import { PanelConciliacion } from "@/components/conciliacion/PanelConciliacion";
import { CopiasDeSeguridad, RestaurarCopia } from "@/components/copias/CopiasDeSeguridad";
import { EstadoArranque } from "@/components/layout/EstadoArranque";
import { ListaSinContacto } from "@/components/layout/ListaSinContacto";
import { Pizarron } from "@/components/layout/Pizarron";
import { FichaOrganizacion } from "@/components/organizaciones/FichaOrganizacion";
import { FormularioOrganizacion } from "@/components/organizaciones/FormularioOrganizacion";
import { HistorialMovimientos } from "@/components/historial/HistorialMovimientos";
import { BarraFiltros } from "@/components/panel/BarraFiltros";
import { ExportarCsv } from "@/components/panel/ExportarCsv";
import { OrganizacionesArchivadas, SinResultados } from "@/components/panel/OrganizacionesArchivadas";
import { ResumenGeneral } from "@/components/panel/ResumenGeneral";
import { SolicitudesPorRevisar } from "@/components/solicitudes/SolicitudesPorRevisar";
import { useAgenda, useFaseAgenda, useIniciarAgenda } from "@/estado/AgendaProvider";
import { CalendarioProvider, useHoy } from "@/estado/calendario";
import { puedeEjecutar } from "@/estado/formularioOrganizacion";
import {
  agruparPorEtapa,
  conteoPorEtapa,
  FILTROS_INICIALES,
  filtrarOrganizaciones,
  hayFiltros,
  organizacionesActivas,
  organizacionesArchivadas,
  organizacionesSinContacto,
  organizacionPorId,
  type FiltrosOrganizaciones,
} from "@/lib/consultas";
import { FILTROS_HISTORIAL_INICIALES, type FiltrosHistorial } from "@/lib/historial";
import { puedeRestaurar } from "@/config/copias";
import { PERFILES } from "@/config/perfiles";
import { useProteccionSalida } from "@/estado/ProteccionSalida";
import { usePerfilActivo } from "@/lib/perfilActivo";
import type { OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

const avisoClase =
  "mb-6 inline-block rounded-md border-2 border-carbon bg-blanco px-3 py-2 shadow-pizarron-sm";

/**
 * Qué se ve dentro del panel. Vive solo en memoria (sin rutas): cerrar sesión o recargar vuelven al pizarrón.
 * La ficha y el formulario leen siempre el estado CONFIRMADO; el formulario de edición guarda además la
 * versión que estaba visible al abrirlo.
 */
type Vista =
  | { readonly tipo: "pizarron"; readonly creada?: OrganizacionId; readonly enfocar?: OrganizacionId; readonly enfocarNueva?: boolean; readonly enfocarCopias?: boolean; readonly enfocarConciliacion?: boolean }
  /** `desde`: a dónde vuelve la ficha (Fase 3.7: las archivadas vuelven a su vista). */
  | { readonly tipo: "ficha"; readonly id: OrganizacionId; readonly aviso?: string; readonly desde?: "pizarron" | "archivadas" }
  | { readonly tipo: "archivadas"; readonly enfocar?: OrganizacionId }
  /** Fase 3.8: historial; `volverA` es la ficha desde la que se abrió (acceso contextual). */
  | { readonly tipo: "historial"; readonly volverA?: { readonly id: OrganizacionId; readonly desde?: "pizarron" | "archivadas" } }
  | { readonly tipo: "editar"; readonly id: OrganizacionId }
  /** Fase 4.4: copias de seguridad. Solo se abre desde el pizarrón, así que no convive con formularios abiertos. */
  | { readonly tipo: "copias" }
  /** Fase 5.2: conciliación (solo consulta, los tres perfiles). Usa los filtros vigentes del pizarrón y de archivadas. */
  | { readonly tipo: "conciliacion" }
  | { readonly tipo: "nueva" };

/**
 * Panel de trabajo. Sin motor operativo, muestra el estado de arranque y ningún dato provisional.
 * Solo se monta con sesión abierta (ver `Puerta` en App): es aquí donde se inicia la agenda.
 */
export function Inicio() {
  useIniciarAgenda();
  const agenda = useAgenda();
  const fase = useFaseAgenda();

  return (
    <>
      <a href="#pizarron" className="saltar-contenido">
        Saltar al pizarrón
      </a>
      <Encabezado />
      <main id="pizarron" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {fase.fase !== "lista" ? (
          <>
            <EstadoArranque fase={fase} onReintentar={agenda.reintentar} />
            {/* Fase 4.4: una copia local inválida no impide restaurar una copia de seguridad (sin motor ni semilla). */}
            {fase.fase === "no-utilizable" && <RecuperarConCopia />}
          </>
        ) : (
          <CalendarioProvider>
            {fase.origen === "restaurado" && <AvisoRestaurada key={fase.generacion} estado={fase.estado} />}
            {fase.origen === "migrado" && (
              // Fase 4.3: actualización correcta, informada solo después de guardar la copia v2.
              <p role="status" data-datos-migrados className="mb-6 rounded-md border-2 border-carbon bg-cielo-claro px-4 py-3 text-sm">
                <strong className="font-semibold">Actualizamos los datos guardados al formato nuevo.</strong> Se conservaron
                todas las organizaciones, propuestas y solicitudes, con sus identificadores, versiones, importes, fechas y
                decisiones. El historial de movimientos empieza desde ahora.
              </p>
            )}
            {/* Fase 4.4: una restauración cambia la generación y el panel se vuelve a montar desde cero (sin vistas,
                filtros ni operaciones que apunten a registros de la copia anterior). */}
            <Panel key={fase.generacion} estado={fase.estado} />
          </CalendarioProvider>
        )}
      </main>
    </>
  );
}

/** Fase 4.4 · Éxito: solo se informa después de que la copia restaurada se guardó y el motor nuevo la leyó. */
function AvisoRestaurada({ estado }: { estado: Readonly<PersistenciaV2> }) {
  const aviso = useRef<HTMLParagraphElement>(null);
  useEffect(() => aviso.current?.focus(), []);
  return (
    <p ref={aviso} tabIndex={-1} role="status" data-copia-restaurada className="mb-6 rounded-md border-2 border-carbon bg-oliva-claro px-4 py-3 text-sm">
      <strong className="font-semibold">Restauramos la copia de seguridad.</strong> Ahora la agenda tiene {estado.organizaciones.length}{" "}
      {estado.organizaciones.length === 1 ? "organización" : "organizaciones"}, {estado.propuestas.length}{" "}
      {estado.propuestas.length === 1 ? "propuesta" : "propuestas"} y {estado.solicitudes.length}{" "}
      {estado.solicitudes.length === 1 ? "solicitud" : "solicitudes"} (revisión {estado.revision}).
    </p>
  );
}

/** Fase 4.4 · Vía de recuperación cuando la copia local no se puede usar. */
function RecuperarConCopia() {
  const { perfil } = usePerfilActivo();
  if (puedeRestaurar(perfil)) {
    return (
      <div className="mt-6 max-w-2xl" data-recuperar-con-copia>
        <RestaurarCopia />
      </div>
    );
  }
  const nombre = PERFILES.find((p) => p.id === "operacion")!.nombre;
  return (
    <p className="mt-6 max-w-2xl rounded-md border-2 border-carbon bg-papel px-4 py-3 text-sm" data-recuperar-sin-permiso>
      Si tenés una copia de seguridad, se puede restaurar desde el perfil {nombre}: cerrá sesión y entrá como {nombre}.
    </p>
  );
}

function Panel({ estado }: { estado: Readonly<PersistenciaV2> }) {
  const { perfil } = usePerfilActivo();
  // Fase 4.4 (O-1): todo cambio de vista desmonta la vista actual; si en ella hay una operación con guardado fallido,
  // se pide confirmar antes de salir. `fijarVista` (sin protección) queda solo para transiciones tras un éxito que no
  // desmontan nada (la misma ficha con un aviso).
  // Fase 3.4 (R-17): «hoy» compartido; al cambiar el día se recalculan pizarrón, «Sin contacto» y fichas abiertas.
  const hoy = useHoy();
  const [vista, fijarVista] = useState<Vista>({ tipo: "pizarron" });
  const { proteger } = useProteccionSalida();
  const setVista = useCallback((v: Vista) => proteger(() => fijarVista(v)), [proteger]);
  // Fase 3.7: búsqueda y filtros, solo en memoria (se conservan al ir y volver de una ficha; no se guardan).
  const [filtrosActivas, setFiltrosActivas] = useState<FiltrosOrganizaciones>(FILTROS_INICIALES);
  const [filtrosArchivadas, setFiltrosArchivadas] = useState<FiltrosOrganizaciones>(FILTROS_INICIALES);
  const [filtrosHistorial, setFiltrosHistorial] = useState<FiltrosHistorial>(FILTROS_HISTORIAL_INICIALES);

  if (vista.tipo === "historial") {
    const volverA = vista.volverA;
    return (
      <HistorialMovimientos
        estado={estado}
        filtros={filtrosHistorial}
        onFiltros={setFiltrosHistorial}
        textoVolver={volverA ? "← Volver a la ficha" : "← Volver al pizarrón"}
        onVolver={() => setVista(volverA ? { tipo: "ficha", id: volverA.id, desde: volverA.desde } : { tipo: "pizarron" })}
      />
    );
  }

  if (vista.tipo === "copias") {
    return <CopiasDeSeguridad estado={estado} onVolver={() => setVista({ tipo: "pizarron", enfocarCopias: true })} />;
  }

  if (vista.tipo === "conciliacion") {
    return (
      <PanelConciliacion
        estado={estado}
        hoy={hoy}
        filtrosActivas={filtrosActivas}
        filtrosArchivadas={filtrosArchivadas}
        onVolver={() => setVista({ tipo: "pizarron", enfocarConciliacion: true })}
      />
    );
  }

  if (vista.tipo === "nueva") {
    return (
      <FormularioOrganizacion
        estado={estado}
        hoy={hoy}
        onCancelar={() => setVista({ tipo: "pizarron", enfocarNueva: true })}
        onGuardada={(id) => setVista({ tipo: "pizarron", enfocar: id, creada: id })}
      />
    );
  }

  if (vista.tipo === "archivadas") {
    return (
      <OrganizacionesArchivadas
        estado={estado}
        filtros={filtrosArchivadas}
        onFiltros={setFiltrosArchivadas}
        enfocar={vista.enfocar}
        onAbrir={(o) => setVista({ tipo: "ficha", id: o.id, desde: "archivadas" })}
        onVolver={() => setVista({ tipo: "pizarron" })}
      />
    );
  }

  const pizarra = (v: Extract<Vista, { tipo: "pizarron" }>) => (
    <Pizarra estado={estado} hoy={hoy} vista={v} setVista={setVista} perfil={perfil} filtros={filtrosActivas} onFiltros={setFiltrosActivas} />
  );

  if (vista.tipo === "ficha" || vista.tipo === "editar") {
    const organizacion = organizacionPorId(estado, vista.id);
    if (!organizacion) return pizarra({ tipo: "pizarron" });
    if (vista.tipo === "editar") {
      return (
        <FormularioOrganizacion
          key={vista.id}
          estado={estado}
          hoy={hoy}
          base={organizacion}
          onCancelar={() => setVista({ tipo: "ficha", id: vista.id })}
          onGuardada={() => setVista({ tipo: "ficha", id: vista.id, aviso: "Guardamos los cambios." })}
        />
      );
    }
    const aArchivadas = vista.desde === "archivadas";
    return (
      <FichaOrganizacion
        key={vista.id}
        organizacion={organizacion}
        estado={estado}
        hoy={hoy}
        aviso={vista.aviso ?? null}
        textoVolver={aArchivadas ? "← Volver a archivadas" : undefined}
        onVolver={() => setVista(aArchivadas ? { tipo: "archivadas", enfocar: vista.id } : { tipo: "pizarron", enfocar: vista.id })}
        onEditar={() => setVista({ tipo: "editar", id: vista.id })}
        onHistorial={() => {
          // Acceso contextual: el historial se abre filtrado por esta organización (sus propuestas y solicitudes incluidas).
          setFiltrosHistorial({ ...FILTROS_HISTORIAL_INICIALES, organizacionId: vista.id });
          setVista({ tipo: "historial", volverA: { id: vista.id, desde: vista.desde } });
        }}
        onArchivada={() =>
          fijarVista({ tipo: "ficha", id: vista.id, aviso: "Archivamos la organización. Sus antecedentes siguen guardados." })
        }
      />
    );
  }

  return pizarra(vista);
}

function Pizarra({
  estado,
  hoy,
  vista,
  setVista,
  perfil,
  filtros,
  onFiltros,
}: {
  estado: Readonly<PersistenciaV2>;
  hoy: string;
  vista: Extract<Vista, { tipo: "pizarron" }>;
  setVista: (v: Vista) => void;
  perfil: ReturnType<typeof usePerfilActivo>["perfil"];
  filtros: FiltrosOrganizaciones;
  onFiltros: (f: FiltrosOrganizaciones) => void;
}) {
  const activas = organizacionesActivas(estado);
  // Consulta filtrada central (también la usará la exportación CSV de la Fase 5).
  const resultados = filtrarOrganizaciones(estado, filtros, "activas");
  const filtrado = hayFiltros(filtros);
  const contenedor = useRef<HTMLDivElement>(null);
  const abrir = (o: { id: OrganizacionId }) => setVista({ tipo: "ficha", id: o.id });
  // El aviso de éxito se arma con el estado confirmado (el motor ya guardó).
  const creada = vista.creada ? organizacionPorId(estado, vista.creada) : undefined;

  // Al volver al pizarrón, el foco regresa a la tarjeta de la organización (si sigue visible).
  useEffect(() => {
    if (vista.enfocarNueva) contenedor.current?.querySelector<HTMLButtonElement>("[data-nueva-organizacion]")?.focus();
    if (vista.enfocarCopias) contenedor.current?.querySelector<HTMLButtonElement>("[data-ir-copias]")?.focus();
    if (vista.enfocarConciliacion) contenedor.current?.querySelector<HTMLButtonElement>("[data-ir-conciliacion]")?.focus();
    if (!vista.enfocar) return;
    const boton = contenedor.current?.querySelector<HTMLButtonElement>(`[aria-label="Etapas de la relación"] [data-abrir-org="${vista.enfocar}"]`);
    (boton ?? document.getElementById("pizarron"))?.focus();
  }, [vista]);

  return (
    <div ref={contenedor}>
      {puedeEjecutar(perfil, "crear-organizacion") && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <button type="button" data-nueva-organizacion onClick={() => setVista({ tipo: "nueva" })} className="boton-primario">
            <span aria-hidden="true">+</span>
            Nueva organización
          </button>
        </div>
      )}
      {creada && (
        <p role="status" className="mb-6 rounded-md border-2 border-carbon bg-oliva-claro px-3 py-2 font-medium">
          Guardamos «{creada.nombre}». Empieza en Consulta.
        </p>
      )}
      {activas.length === 0 && <p className={avisoClase}>Todavía no cargaste ninguna organización.</p>}
      <ResumenGeneral
        conteo={conteoPorEtapa(estado)}
        archivadas={organizacionesArchivadas(estado).length}
        onArchivadas={() => setVista({ tipo: "archivadas" })}
        onHistorial={() => setVista({ tipo: "historial" })}
        onCopias={() => setVista({ tipo: "copias" })}
        onConciliacion={() => setVista({ tipo: "conciliacion" })}
      />
      <SolicitudesPorRevisar datos={estado} onAbrir={abrir} />
      <ListaSinContacto
        organizaciones={organizacionesSinContacto(estado, hoy)}
        hoy={hoy}
        onAbrir={abrir}
        registrar={puedeEjecutar(perfil, "registrar-contacto") ? { datos: estado } : undefined}
      />
      {activas.length > 0 && (
        <>
          <BarraFiltros id="filtro-activas" filtros={filtros} onCambio={onFiltros} resultados={resultados.length} total={activas.length} alcance="activas" />
          <ExportarCsv estado={estado} filtros={filtros} alcance="activas" />
        </>
      )}
      {filtrado && resultados.length === 0 && <SinResultados onLimpiar={() => onFiltros(FILTROS_INICIALES)} />}
      <Pizarron
        porEtapa={agruparPorEtapa(resultados)}
        conteo={Object.fromEntries(Object.entries(agruparPorEtapa(resultados)).map(([k, v]) => [k, v.length])) as ReturnType<typeof conteoPorEtapa>}
        onAbrir={abrir}
        filtrado={filtrado}
      />
    </div>
  );
}
