import { useState } from "react";
import { Encabezado } from "@/components/layout/Encabezado";
import { Pizarron } from "@/components/layout/Pizarron";
import { ListaSinContacto } from "@/components/layout/ListaSinContacto";
import { leerEstado } from "@/lib/storage";

export function Inicio() {
  const [{ organizaciones }] = useState(leerEstado);
  // Las archivadas no entran en listas ni contadores activos.
  const activas = organizaciones.filter((o) => o.archivadaEn === null);

  return (
    <>
      <a href="#pizarron" className="saltar-contenido">
        Saltar al pizarrón
      </a>
      <Encabezado />
      <main id="pizarron" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {organizaciones.length === 0 && (
          <p className="mb-6 inline-block rounded-md border-2 border-carbon bg-blanco px-3 py-2 shadow-pizarron-sm">
            Todavía no cargaste ninguna organización.
          </p>
        )}
        <ListaSinContacto />
        <Pizarron organizaciones={activas} />
      </main>
    </>
  );
}
