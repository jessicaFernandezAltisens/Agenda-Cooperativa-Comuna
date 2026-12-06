/**
 * Acceso local de DEMOSTRACIÓN (Fase 3.2).
 *
 * Esta clave es SINTÉTICA y pública: está en el código y cualquiera puede leerla en el navegador.
 * No verifica identidades ni ofrece seguridad real; solo separa la entrada de la demo de las pantallas de trabajo.
 * No es una credencial real: no la reutilices en ningún otro sitio.
 *
 * Para cambiarla, edita SOLO este valor (ver README, «Acceso de demostración»).
 */
export const CLAVE_DEMO = "comuna-demo-2026";

/** Texto del aviso obligatorio, visible en la entrada y en el encabezado. */
export const AVISO_ACCESO_LOCAL =
  "Acceso local de demostración. No verifica tu identidad ni ofrece seguridad real.";

/** Comparación exacta (sin recortar espacios ni ignorar mayúsculas). */
export function claveDemoCorrecta(clave: string): boolean {
  return clave === CLAVE_DEMO;
}
