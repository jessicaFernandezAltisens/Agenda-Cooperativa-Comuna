/**
 * Fase 3.3 · Identificadores nuevos generados por el cliente, con el formato del modelo: prefijo + UUID
 * (igual que los eventos del motor, `evt_<uuid>`). Nunca se reutilizan.
 */
import type { OrganizacionId } from "@/types/organizacion";
import type { PropuestaId } from "@/types/propuesta";
import type { SolicitudId } from "@/types/solicitud";
import type { ComandoId } from "@/types/registro";

export const nuevoIdComando = (): ComandoId => `cmd_${crypto.randomUUID()}` as ComandoId;
export const nuevoIdOrganizacion = (): OrganizacionId => `org_${crypto.randomUUID()}` as OrganizacionId;
/** Fase 3.5. El id de cada revisión lo deriva el motor del id del comando (`idRevisionDe`). */
export const nuevoIdPropuesta = (): PropuestaId => `prp_${crypto.randomUUID()}` as PropuestaId;
/** Fase 3.6. */
export const nuevoIdSolicitud = (): SolicitudId => `sol_${crypto.randomUUID()}` as SolicitudId;
