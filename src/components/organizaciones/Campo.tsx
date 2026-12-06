import type { ReactNode } from "react";

const control =
  "min-h-11 w-full min-w-0 rounded-md border-2 bg-blanco px-3 py-2 font-texto text-carbon shadow-pizarron-sm";

interface Base {
  id: string;
  etiqueta: string;
  ayuda?: string;
  error?: string;
}

function Envoltorio({ id, etiqueta, ayuda, error, children }: Base & { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-titulo font-bold">
        {etiqueta}
      </label>
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-sm text-carbon/80">
          {ayuda}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} className="rounded-md border-2 border-carbon bg-mostaza-claro px-3 py-1.5 text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}

const describir = (id: string, ayuda?: string, error?: string) =>
  [ayuda ? `${id}-ayuda` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;

export function CampoTexto({
  valor,
  onCambio,
  tipo = "text",
  max,
  ...base
}: Base & { valor: string; onCambio: (v: string) => void; tipo?: "text" | "date"; max?: string }) {
  return (
    <Envoltorio {...base}>
      <input
        id={base.id}
        type={tipo}
        max={max}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={base.error ? true : undefined}
        aria-describedby={describir(base.id, base.ayuda, base.error)}
        className={`${control} ${base.error ? "border-carbon ring-2 ring-mostaza" : "border-carbon"}`}
      />
    </Envoltorio>
  );
}

export function CampoLista({
  valor,
  onCambio,
  opciones,
  vacia,
  ...base
}: Base & {
  valor: string;
  onCambio: (v: string) => void;
  opciones: readonly { readonly id: string; readonly nombre: string }[];
  vacia: string;
}) {
  return (
    <Envoltorio {...base}>
      <select
        id={base.id}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={base.error ? true : undefined}
        aria-describedby={describir(base.id, base.ayuda, base.error)}
        className={`${control} ${base.error ? "border-carbon ring-2 ring-mostaza" : "border-carbon"}`}
      >
        <option value="">{vacia}</option>
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
    </Envoltorio>
  );
}
