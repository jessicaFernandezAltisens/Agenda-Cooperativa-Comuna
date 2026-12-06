import { PERFILES, type PerfilId } from "@/config/perfiles";

/**
 * Selector de perfil de la pantalla de acceso (controlado). Grupo de opciones nativo:
 * se recorre con Tab y flechas, y cada opción lleva su descripción asociada.
 */
export function SelectorPerfil({ valor, onCambio }: { valor: PerfilId; onCambio: (perfil: PerfilId) => void }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-titulo text-lg font-bold">¿Con qué perfil entrás?</legend>
      {PERFILES.map((p) => {
        const id = `perfil-${p.id}`;
        const elegido = valor === p.id;
        return (
          <label
            key={p.id}
            htmlFor={id}
            className={`flex cursor-pointer items-start gap-3 rounded-md border-2 border-carbon px-3 py-3 shadow-pizarron-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-carbon ${
              elegido ? "bg-oliva-claro" : "bg-blanco hover:bg-papel"
            }`}
          >
            <input
              id={id}
              type="radio"
              name="perfil"
              value={p.id}
              checked={elegido}
              onChange={() => onCambio(p.id)}
              aria-describedby={`${id}-ayuda`}
              className="mt-1 h-5 w-5 shrink-0 accent-oliva"
            />
            <span className="flex min-w-0 flex-col">
              <span className="font-titulo font-bold">{p.nombre}</span>
              <span id={`${id}-ayuda`} className="text-sm">
                {p.descripcion}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
