/** Identificador con prefijo legible + UUID. Ej.: "org_3f2a…". Nunca se reutiliza. */
export type Id<P extends string> = `${P}_${string}`;

/** Instante exacto, ISO 8601 en UTC. Ej.: "2026-12-04T15:20:00.000Z". */
export type Instante = string;

/** Fecha de calendario sin hora, ISO 8601. Ej.: "2026-12-04". */
export type Fecha = string;
