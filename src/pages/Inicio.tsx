import { Encabezado } from "@/components/layout/Encabezado";
import { EstadoArranque } from "@/components/layout/EstadoArranque";
import { ListaSinContacto } from "@/components/layout/ListaSinContacto";
import { Pizarron } from "@/components/layout/Pizarron";
import { useAgenda, useFaseAgenda, useIniciarAgenda } from "@/estado/AgendaProvider";
import {
  conteoPorEtapa,
  organizacionesActivas,
  organizacionesPorEtapa,
  organizacionesSinContacto,
} from "@/lib/consultas";

const avisoClase =
  "mb-6 inline-block rounded-md border-2 border-carbon bg-blanco px-3 py-2 shadow-pizarron-sm";

/**
 * Pizarrón inicial. Lee el estado CONFIRMADO de la agenda y lo muestra mediante las consultas de dominio
 * (nada derivado se guarda). Sin motor operativo, muestra el estado de arranque y ningún dato provisional.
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
          <Pizarra estado={fase.estado} hoy={agenda.hoy()} />
        )}
      </main>
    </>
  );
}

function Pizarra({ estado, hoy }: { estado: Parameters<typeof organizacionesActivas>[0]; hoy: string }) {
  const activas = organizacionesActivas(estado);
  return (
    <>
      {activas.length === 0 && <p className={avisoClase}>Todavía no cargaste ninguna organización.</p>}
      <ListaSinContacto organizaciones={organizacionesSinContacto(estado, hoy)} hoy={hoy} />
      <Pizarron porEtapa={organizacionesPorEtapa(estado)} conteo={conteoPorEtapa(estado)} />
    </>
  );
}
