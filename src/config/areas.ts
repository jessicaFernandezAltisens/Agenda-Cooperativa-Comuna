/**
 * Áreas de trabajo. Catálogo cerrado: no se agregan valores desde la app.
 * A qué entidad se asignan y cuántas por registro está pendiente (docs/modelo-de-datos.md, punto 17).
 */
export const AREAS_TRABAJO = [
  { id: "investigacion", nombre: "Investigación" },
  { id: "formacion", nombre: "Formación" },
  { id: "analisis-economico", nombre: "Análisis económico" },
  { id: "acompanamiento-gestion", nombre: "Acompañamiento de gestión" },
] as const;

export type AreaTrabajo = (typeof AREAS_TRABAJO)[number];
export type AreaTrabajoId = AreaTrabajo["id"];
