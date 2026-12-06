/**
 * Reglas de negocio de ORGANIZACIONES (Fase 2.2): crear, editar y archivar.
 *
 * El motor ya ha comprobado, antes de llegar aquí:
 * - estructura y datos admitidos (claves exactas, catálogos de tipo y área, textos no vacíos,
 *   fechas reales y no futuras en America/Montevideo, solo campos editables en la edición);
 * - permisos del perfil (solo Operación), existencia del registro y revisión esperada.
 * Después validará la instantánea completa (unicidad, correspondencia y campos autorizados).
 *
 * Aquí se aplican las reglas que dependen del estado: nombre único sin distinguir mayúsculas ni tildes
 * (incluidas las archivadas; al editar se excluye el propio registro), etapa inicial y archivo lógico.
 */
import { ETAPA_INICIAL } from "@/config/etapas";
import { normalizarNombre } from "@/lib/validacion";
import type { RegistroReglas, ReglaComando } from "@/motor/tipos";
import type { Organizacion, OrganizacionId } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";

/** Organización (activa o archivada) que ya usa ese nombre, salvo `excluir`. */
export function nombreEnUso(
  estado: Readonly<PersistenciaV2>,
  nombre: string,
  excluir: OrganizacionId | null,
): Organizacion | undefined {
  const buscado = normalizarNombre(nombre);
  return estado.organizaciones.find((o) => o.id !== excluir && normalizarNombre(o.nombre) === buscado);
}

const rechazoNombre = (o: Organizacion) =>
  `Ya existe una organización con ese nombre: «${o.nombre}»${o.archivadaEn ? " (archivada)" : ""}.`;

const crearOrganizacion: ReglaComando<"crear-organizacion"> = (ctx) => {
  const { entidad, datos } = ctx.comando;
  const duplicada = nombreEnUso(ctx.estado, datos.nombre, null);
  if (duplicada) return ctx.rechazar("regla-incumplida", rechazoNombre(duplicada));
  const organizacion: Organizacion = {
    id: entidad.id as OrganizacionId,
    version: 1, // lo fija el motor
    nombre: datos.nombre,
    tipo: datos.tipo,
    localidad: datos.localidad,
    contactoRol: datos.contactoRol,
    areaTrabajo: datos.areaTrabajo,
    etapa: ETAPA_INICIAL, // siempre Consulta: los datos del comando no admiten etapa
    fechaUltimoContacto: datos.fechaUltimoContacto,
    creadaEn: ctx.instante,
    archivadaEn: null,
  };
  return ctx.aplicar({ entidad, estadoNuevo: organizacion, efecto: "Organización creada en Consulta" });
};

/**
 * R-5 (decisión técnica de protección del archivo lógico, Fase 2.3; no es un requisito literal del briefing):
 * una organización archivada no admite modificaciones ordinarias (editar, cambiar etapa, registrar contacto).
 */
export const RECHAZO_ARCHIVADA = "La organización está archivada: no admite modificaciones ordinarias.";

export const RECHAZO_FINALIZADA =
  "La organización está en Finalizado: sus datos se corrigen con una solicitud de ajuste aprobada por un Revisor.";

const editarOrganizacion: ReglaComando<"editar-organizacion"> = (ctx) => {
  const { entidad, datos } = ctx.comando;
  const actual = ctx.buscar(entidad) as Organizacion;
  if (actual.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  // R-13 (Fase 2.7.1): una organización en Finalizado solo se corrige mediante una solicitud de ajuste
  // aprobada por un Revisor distinto del creador; la edición genérica no está disponible.
  if (actual.etapa === "finalizado") return ctx.rechazar("regla-incumplida", RECHAZO_FINALIZADA);
  if (datos.campos.nombre !== undefined) {
    const duplicada = nombreEnUso(ctx.estado, datos.campos.nombre, actual.id);
    if (duplicada) return ctx.rechazar("regla-incumplida", rechazoNombre(duplicada));
  }
  // Solo campos editables (validados por estructura): nunca etapa, ids, versiones, fechas de sistema ni archivo.
  return ctx.aplicar({
    entidad,
    estadoNuevo: { ...actual, ...datos.campos },
    efecto: `Organización editada: ${Object.keys(datos.campos).join(", ")}`,
  });
};

const archivarOrganizacion: ReglaComando<"archivar-organizacion"> = (ctx) => {
  const { entidad } = ctx.comando;
  const actual = ctx.buscar(entidad) as Organizacion;
  if (actual.archivadaEn !== null) return ctx.rechazar("regla-incumplida", "La organización ya está archivada.");
  // Archivo lógico: el registro, sus propuestas, solicitudes, referencias e historial se conservan.
  return ctx.aplicar({ entidad, estadoNuevo: { ...actual, archivadaEn: ctx.instante }, efecto: "Organización archivada" });
};

export const REGLAS_ORGANIZACIONES: RegistroReglas = {
  "crear-organizacion": crearOrganizacion,
  "editar-organizacion": editarOrganizacion,
  "archivar-organizacion": archivarOrganizacion,
};
