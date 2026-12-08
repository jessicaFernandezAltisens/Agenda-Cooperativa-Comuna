/**
 * Fase 4.4 · Permisos locales de DEMOSTRACIÓN para las copias de seguridad JSON. No son seguridad real: cualquiera
 * puede elegir cualquier perfil y los datos viven en el navegador. No cambian la matriz de comandos
 * (`PERFIL_POR_COMANDO`): obtener o restaurar una copia no es un comando de negocio ni genera eventos.
 *
 * - Obtener una copia: cualquier perfil (solo lee el estado confirmado; el Auditor la usa para consultar).
 * - Restaurar: SOLO Operación, con confirmación explícita. Que el Revisor apruebe solicitudes no le da este permiso.
 *   La agenda vuelve a comprobarlo al ejecutar la restauración, no solo al mostrar los botones.
 */
import { ACTORES_DEMO, type PerfilId } from "@/config/perfiles";

export const PERFIL_RESTAURACION: PerfilId = "operacion";

export const puedeObtenerCopia = (perfil: PerfilId): boolean => ["operacion", "revisor", "auditor"].includes(perfil);
export const puedeRestaurar = (perfil: PerfilId): boolean => perfil === PERFIL_RESTAURACION;

/** Perfil del actor sintético que pide la restauración (o `null` si el actor no existe). */
export function perfilDeActor(actor: unknown): PerfilId | null {
  return ACTORES_DEMO.find((a) => a.id === actor)?.perfil ?? null;
}
