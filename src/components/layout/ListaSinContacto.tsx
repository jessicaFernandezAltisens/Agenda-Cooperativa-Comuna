/**
 * Lista «Sin contacto»: único lugar donde se usa el rojo ladrillo.
 * Por ahora es solo el contenedor visual; el cálculo llega con el motor de reglas.
 */
export function ListaSinContacto() {
  return (
    <section
      aria-labelledby="titulo-sin-contacto"
      className="hoja mb-8 border-ladrillo bg-ladrillo-claro"
    >
      <span aria-hidden="true" className="chincheta" />
      <div className="flex flex-col gap-1 p-4 pt-5">
        <h2 id="titulo-sin-contacto" className="flex items-center gap-2 text-xl font-bold text-ladrillo">
          <span aria-hidden="true" className="h-3 w-3 rounded-full bg-ladrillo" />
          Sin contacto
        </h2>
        <p className="text-sm">A quién hay que volver a escribir.</p>
        <p className="mt-2 text-sm text-carbon/70">El cálculo de contactos pendientes todavía no está activo.</p>
      </div>
    </section>
  );
}
