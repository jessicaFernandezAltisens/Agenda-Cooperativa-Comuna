/**
 * Perfil autorizado para cada tipo de comando aplicado (mínimo privilegio).
 * Los perfiles son de demostración: no son seguridad real.
 * El Auditor no emite ningún comando.
 */
import type { PerfilId } from "@/config/perfiles";
import type { TipoComando } from "@/types/registro";

export const PERFIL_POR_COMANDO: Readonly<Record<TipoComando, Exclude<PerfilId, "auditor">>> = {
  "crear-organizacion": "operacion",
  "editar-organizacion": "operacion",
  "cambiar-etapa": "operacion",
  "registrar-contacto": "operacion",
  "archivar-organizacion": "operacion",
  "crear-propuesta": "operacion",
  "crear-revision-propuesta": "operacion",
  "registrar-decision-comercial": "revisor",
  "crear-solicitud": "operacion",
  "decidir-solicitud": "revisor",
};

/** Comandos que crean su registro objetivo (revisionEsperada = 0). */
export const COMANDOS_DE_CREACION: ReadonlySet<TipoComando> = new Set([
  "crear-organizacion",
  "crear-propuesta",
  "crear-solicitud",
]);
