/**
 * Fase 4.4 · Archivos en el navegador, sin servicios externos ni almacenamiento:
 * - `descargarTexto`: ofrece un texto como archivo descargable (Blob + enlace temporal). No escribe en localStorage.
 * - `leerArchivo`: lee el texto de un archivo elegido por la persona. Solo lee.
 */
export function descargarTexto(texto: string, nombre: string, tipo = "application/json"): void {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  try {
    enlace.click();
  } finally {
    enlace.remove();
    // Se libera después de que el navegador tome la descarga.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function leerArchivo(archivo: Blob): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(typeof lector.result === "string" ? lector.result : "");
    lector.onerror = () => rechazar(lector.error ?? new Error("No se pudo leer el archivo."));
    lector.readAsText(archivo);
  });
}
