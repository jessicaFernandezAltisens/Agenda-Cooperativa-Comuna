/**
 * Apoyo para pruebas de React sin librerías adicionales (Fase 3.2): escribir en un campo controlado,
 * elegir perfil y entrar o salir como lo haría una persona con teclado/ratón.
 */
import { act } from "react";
import { CLAVE_DEMO } from "@/config/acceso";
import type { PerfilId } from "@/config/perfiles";

/** Cambia el valor de un input controlado por React y dispara el evento que React escucha. */
export function escribir(campo: HTMLInputElement, valor: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export const campoClave = (c: HTMLElement) => c.querySelector<HTMLInputElement>("#clave-acceso");
export const botonPorTexto = (c: HTMLElement, textoBoton: string) =>
  [...c.querySelectorAll("button")].find((b) => b.textContent === textoBoton);

/** Completa la pantalla de acceso y pulsa «Ingresar». */
export function entrar(c: HTMLElement, { clave = CLAVE_DEMO, perfil = "operacion" as PerfilId } = {}) {
  const campo = campoClave(c);
  if (!campo) throw new Error("No está la pantalla de acceso");
  escribir(campo, clave);
  act(() => c.querySelector<HTMLInputElement>(`#perfil-${perfil}`)!.click());
  act(() => botonPorTexto(c, "Ingresar")!.click());
}

export function cerrarSesion(c: HTMLElement) {
  act(() => botonPorTexto(c, "Cerrar sesión")!.click());
}
