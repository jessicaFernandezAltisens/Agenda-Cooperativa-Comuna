/**
 * Fase 3.9 · Retorno del foco al cerrar un panel (auditoría de accesibilidad).
 * El botón que abre un panel lleva `data-retorno="<clave>"`. Cuando el panel se cierra (se desmonta) y el foco quedó
 * perdido (en el cuerpo de la página o en un elemento que ya no existe), vuelve a ese botón. Si el cierre fue un éxito,
 * la sección enfoca después su mensaje de confirmación, que tiene prioridad.
 */
import { useEffect } from "react";

export function useDevolverFoco(clave: string): void {
  useEffect(() => {
    return () => {
      const activo = document.activeElement;
      if (activo && activo !== document.body && activo.isConnected) return;
      // Las claves son identificadores internos (letras, números, «_» y «-»): no hace falta escaparlas.
      const destino = Array.from(document.querySelectorAll<HTMLElement>("[data-retorno]")).find((el) => el.dataset.retorno === clave);
      destino?.focus();
    };
  }, [clave]);
}
