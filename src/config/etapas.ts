/**
 * Etapas oficiales de la relación con cada organización.
 * `limiteDias`: días sin contacto antes de recibir la marca «Sin contacto».
 * `null` = sin límite: esa etapa nunca recibe la marca.
 *
 * «Sin contacto» NO es una etapa: es una marca calculada (motor de reglas, fase posterior).
 * Regla de identidad: el rojo ladrillo es EXCLUSIVO de la lista «Sin contacto»,
 * así que ninguna etapa lo usa.
 * Las clases van escritas completas para que Tailwind las detecte.
 */
/** Toda organización nueva empieza aquí. */
export const ETAPA_INICIAL = "consulta" as const;

export const ETAPAS = [
  {
    id: "consulta",
    nombre: "Consulta",
    descripcion: "Hay una consulta abierta.",
    limiteDias: 30,
    fondo: "bg-cielo-claro",
    borde: "border-cielo",
    punto: "bg-cielo",
  },
  {
    id: "propuesta-enviada",
    nombre: "Propuesta enviada",
    descripcion: "Ya mandamos la propuesta.",
    limiteDias: 15,
    fondo: "bg-mostaza-claro",
    borde: "border-mostaza",
    punto: "bg-mostaza",
  },
  {
    id: "trabajo-en-curso",
    nombre: "Trabajo en curso",
    descripcion: "Estamos trabajando juntos.",
    limiteDias: 21,
    fondo: "bg-oliva-claro",
    borde: "border-oliva",
    punto: "bg-oliva",
  },
  {
    id: "finalizado",
    nombre: "Finalizado",
    descripcion: "El trabajo terminó.",
    limiteDias: null,
    fondo: "bg-carbon-claro",
    borde: "border-carbon",
    punto: "bg-carbon",
  },
  {
    id: "en-pausa",
    nombre: "En pausa",
    descripcion: "Quedó en pausa por ahora.",
    limiteDias: null,
    fondo: "bg-papel",
    borde: "border-carbon border-dashed",
    punto: "border-2 border-carbon bg-papel",
  },
] as const;

export type Etapa = (typeof ETAPAS)[number];
export type EtapaId = Etapa["id"];
