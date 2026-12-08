import { AvisoAccesoLocal } from "@/components/acceso/AvisoAccesoLocal";
import { useProteccionSalida } from "@/estado/ProteccionSalida";
import { usePerfilActivo } from "@/lib/perfilActivo";

/** Encabezado de las pantallas de trabajo: nombre, perfil activo de la demo y «Cerrar sesión». */
export function Encabezado() {
  const { datosPerfil, cerrarSesion } = usePerfilActivo();
  // Fase 4.4 (O-1): cerrar sesión (o cambiar de perfil) no pierde en silencio una operación con guardado fallido.
  const { proteger } = useProteccionSalida();
  return (
    <header className="sobre-oliva border-b-4 border-carbon bg-oliva text-blanco">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="flex min-w-0 flex-col gap-1">
          {/* Fase 3.9: dorado claro (mismo tono) para alcanzar el contraste AA sobre el oliva; el dorado pleno daba 3,7:1. */}
          <p className="font-titulo text-sm font-medium uppercase tracking-widest text-mostaza-claro">Cooperativa Comuna</p>
          <h1 className="text-3xl font-bold sm:text-4xl">
            Agenda{" "}
            <span className="underline decoration-mostaza decoration-4 underline-offset-4">Comuna</span>
          </h1>
          <p className="max-w-prose text-papel">Todas las organizaciones con las que trabajamos, en un mismo pizarrón.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:items-end">
          <p data-perfil-activo className="font-titulo">
            <span className="text-sm text-papel">Entraste como </span>
            <strong className="rounded-sm bg-mostaza px-2 py-0.5 font-bold text-carbon">{datosPerfil.nombre}</strong>
          </p>
          <button type="button" onClick={() => proteger(cerrarSesion)} className="boton-secundario" data-cerrar-sesion>
            Cerrar sesión
          </button>
          <AvisoAccesoLocal className="max-w-xs text-xs text-papel sm:text-right" />
        </div>
      </div>
    </header>
  );
}
