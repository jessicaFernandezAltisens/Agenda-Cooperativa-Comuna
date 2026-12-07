import { useEffect, useRef, useState } from "react";
import { Encabezado } from "@/components/layout/Encabezado";
import { EstadoArranque } from "@/components/layout/EstadoArranque";
import { ListaSinContacto } from "@/components/layout/ListaSinContacto";
import { Pizarron } from "@/components/layout/Pizarron";
import { FichaOrganizacion } from "@/components/organizaciones/FichaOrganizacion";
import { FormularioOrganizacion } from "@/components/organizaciones/FormularioOrganizacion";
import { SolicitudesPorRevisar } from "@/components/solicitudes/SolicitudesPorRevisar";
import { useAgenda, useFaseAgenda, useIniciarAgenda } from "@/estado/AgendaProvider";
import { CalendarioProvider, useHoy } from "@/estado/calendario";
import { puedeEjecutar } from "@/estado/formularioOrganizacion";
import {
  conteoPorEtapa,
  organizacionesActivas,
  organizacionesPorEtapa,
  organizacionesSinContacto,
  organizacionPorId,
} from "@/lib/consultas";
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
  | { readonly tipo: "pizarron"; readonly creada?: OrganizacionId; readonly enfocar?: OrganizacionId }
  | { readonly tipo: "ficha"; readonly id: OrganizacionId; readonly aviso?: string }
  | { readonly tipo: "editar"; readonly id: OrganizacionId }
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
          <EstadoArranque fase={fase} onReintentar={agenda.reintentar} />
        ) : (
          <CalendarioProvider>
            <Panel estado={fase.estado} />
          </CalendarioProvider>
        )}
      </main>
    </>
  );
}

function Panel({ estado }: { estado: Readonly<PersistenciaV2> }) {
  const { perfil } = usePerfilActivo();
  // Fase 3.4 (R-17): «hoy» compartido; al cambiar el día se recalculan pizarrón, «Sin contacto» y fichas abiertas.
  const hoy = useHoy();
  const [vista, setVista] = useState<Vista>({ tipo: "pizarron" });

  if (vista.tipo === "nueva") {
    return (
      <FormularioOrganizacion
        estado={estado}
        hoy={hoy}
        onCancelar={() => setVista({ tipo: "pizarron" })}
        onGuardada={(id) => setVista({ tipo: "pizarron", enfocar: id, creada: id })}
      />
    );
  }

  if (vista.tipo === "ficha" || vista.tipo === "editar") {
    const organizacion = organizacionPorId(estado, vista.id);
    if (!organizacion) return <Pizarra estado={estado} hoy={hoy} vista={{ tipo: "pizarron" }} setVista={setVista} perfil={perfil} />;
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
    return (
      <FichaOrganizacion
        key={vista.id}
        organizacion={organizacion}
        estado={estado}
        hoy={hoy}
        aviso={vista.aviso ?? null}
        onVolver={() => setVista({ tipo: "pizarron", enfocar: vista.id })}
        onEditar={() => setVista({ tipo: "editar", id: vista.id })}
        onArchivada={() =>
          setVista({ tipo: "ficha", id: vista.id, aviso: "Archivamos la organización. Sus antecedentes siguen guardados." })
        }
      />
    );
  }

  return <Pizarra estado={estado} hoy={hoy} vista={vista} setVista={setVista} perfil={perfil} />;
}

function Pizarra({
  estado,
  hoy,
  vista,
  setVista,
  perfil,
}: {
  estado: Readonly<PersistenciaV2>;
  hoy: string;
  vista: Extract<Vista, { tipo: "pizarron" }>;
  setVista: (v: Vista) => void;
  perfil: ReturnType<typeof usePerfilActivo>["perfil"];
}) {
  const activas = organizacionesActivas(estado);
  const contenedor = useRef<HTMLDivElement>(null);
  const abrir = (o: { id: OrganizacionId }) => setVista({ tipo: "ficha", id: o.id });
  // El aviso de éxito se arma con el estado confirmado (el motor ya guardó).
  const creada = vista.creada ? organizacionPorId(estado, vista.creada) : undefined;

  // Al volver al pizarrón, el foco regresa a la tarjeta de la organización (si sigue activa).
  useEffect(() => {
    if (!vista.enfocar) return;
    const boton = contenedor.current?.querySelector<HTMLButtonElement>(`[aria-label="Etapas de la relación"] [data-abrir-org="${vista.enfocar}"]`);
    (boton ?? document.getElementById("pizarron"))?.focus();
  }, [vista]);

  return (
    <div ref={contenedor}>
      {puedeEjecutar(perfil, "crear-organizacion") && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setVista({ tipo: "nueva" })} className="boton-primario">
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
      <SolicitudesPorRevisar datos={estado} onAbrir={abrir} />
      <ListaSinContacto
        organizaciones={organizacionesSinContacto(estado, hoy)}
        hoy={hoy}
        onAbrir={abrir}
        registrar={puedeEjecutar(perfil, "registrar-contacto") ? { datos: estado } : undefined}
      />
      <Pizarron porEtapa={organizacionesPorEtapa(estado)} conteo={conteoPorEtapa(estado)} onAbrir={abrir} />
    </div>
  );
}
