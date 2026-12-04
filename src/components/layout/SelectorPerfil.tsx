import { PERFILES, type PerfilId } from "@/config/perfiles";
import { usePerfilActivo } from "@/lib/perfilActivo";

export function SelectorPerfil() {
  const { perfil, elegirPerfil } = usePerfilActivo();
  const actual = PERFILES.find((p) => p.id === perfil);

  return (
    <div className="flex flex-col gap-1 sm:items-end">
      <label htmlFor="selector-perfil" className="font-titulo text-sm font-bold">
        Entrás como
      </label>
      <select
        id="selector-perfil"
        value={perfil}
        onChange={(e) => elegirPerfil(e.target.value as PerfilId)}
        aria-describedby="perfil-ayuda"
        className="min-h-11 w-full rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm sm:w-56"
      >
        {PERFILES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
      <p id="perfil-ayuda" className="max-w-xs text-xs text-papel sm:text-right">
        {actual?.descripcion} Es solo una demo: no es seguridad real.
      </p>
    </div>
  );
}
