import { useId, useRef, useState, type FormEvent } from "react";
import { AvisoAccesoLocal } from "@/components/acceso/AvisoAccesoLocal";
import { SelectorPerfil } from "@/components/acceso/SelectorPerfil";
import type { PerfilId } from "@/config/perfiles";
import { useSesion } from "@/lib/perfilActivo";

/**
 * Pantalla de acceso local de demostración (Fase 3.2).
 * No muestra ni carga datos de negocio: la agenda se inicia recién después de entrar.
 * La clave escrita vive solo en el estado de este formulario y se descarta al desmontarlo.
 */
export function Acceso() {
  const { ingresar } = useSesion();
  const [clave, setClave] = useState("");
  const [perfil, setPerfil] = useState<PerfilId>("operacion");
  const [error, setError] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const idError = useId();

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ingresar(clave, perfil)) return;
    setError(true);
    campo.current?.focus();
    campo.current?.select();
  }

  return (
    <main id="acceso" className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-8">
      <div className="hoja px-5 pb-6 pt-8 sm:px-7">
        <span className="chincheta" aria-hidden="true" />
        <p className="font-titulo text-sm font-medium uppercase tracking-widest text-oliva">Cooperativa Comuna</p>
        <h1 className="mt-1 text-3xl font-bold">
          Agenda{" "}
          <span className="underline decoration-mostaza decoration-4 underline-offset-4">Comuna</span>
        </h1>
        <p className="mt-2">Elegí tu perfil y escribí la clave de la demo para entrar.</p>

        <AvisoAccesoLocal className="mt-4 rounded-md border-2 border-carbon bg-cielo-claro px-3 py-2 text-sm font-medium" />

        <form className="mt-6 flex flex-col gap-6" onSubmit={enviar} noValidate aria-label="Acceso a la agenda">
          <div className="flex flex-col gap-1">
            <label htmlFor="clave-acceso" className="font-titulo text-lg font-bold">
              Clave de la demo
            </label>
            <input
              ref={campo}
              id="clave-acceso"
              name="clave"
              type="password"
              autoComplete="off"
              autoFocus
              value={clave}
              onChange={(e) => {
                setClave(e.target.value);
                if (error) setError(false);
              }}
              aria-invalid={error}
              aria-describedby={error ? idError : undefined}
              className="min-h-11 w-full rounded-md border-2 border-carbon bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm"
            />
            <div aria-live="assertive" aria-atomic="true">
              {error && (
                <p
                  id={idError}
                  role="alert"
                  className="mt-2 rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-2 text-sm font-semibold"
                >
                  La clave no es correcta. Revisala y probá de nuevo.
                </p>
              )}
            </div>
          </div>

          <SelectorPerfil valor={perfil} onCambio={setPerfil} />

          <button type="submit" className="boton-primario w-full">
            Ingresar
          </button>
        </form>
      </div>
    </main>
  );
}
