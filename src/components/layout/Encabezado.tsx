import { SelectorPerfil } from "@/components/layout/SelectorPerfil";

export function Encabezado() {
  return (
    <header className="border-b-4 border-carbon bg-oliva text-blanco">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="flex flex-col gap-1">
          <p className="font-titulo text-sm font-medium uppercase tracking-widest text-mostaza">
            Cooperativa Comuna
          </p>
          <h1 className="text-3xl font-bold sm:text-4xl">
            Agenda{" "}
            <span className="underline decoration-mostaza decoration-4 underline-offset-4">
              Comuna
            </span>
          </h1>
          <p className="max-w-prose text-papel">
            Todas las organizaciones con las que trabajamos, en un mismo pizarrón.
          </p>
        </div>
        <SelectorPerfil />
      </div>
    </header>
  );
}
