/**
 * Fase 3.3 · Identificadores nuevos generados por el cliente, con el formato del modelo: prefijo + UUID
 * (igual que los eventos del motor, `evt_<uuid>`). Nunca se reutilizan.
 */
import type { OrganizacionId } from "@/types/organizacion";
import type { ComandoId } from "@/types/registro";

export const nuevoIdComando = (): ComandoId => `cmd_${crypto.randomUUID()}` as ComandoId;
export const nuevoIdOrganizacion = (): OrganizacionId => `org_${crypto.randomUUID()}` as OrganizacionId;
