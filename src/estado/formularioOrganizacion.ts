/**
 * Fase 3.3 · Lógica de los formularios de organizaciones, SIN reglas propias.
 *
 * - Convierte lo que se escribe en el formulario en los datos de los comandos aprobados
 *   (`crear-organizacion`, `editar-organizacion`) y normaliza los vacíos opcionales (R-7: localidad vacía → null).
 * - Señala errores por campo REUTILIZANDO las comprobaciones del motor (`validarCampoOrganizacion`) y la de nombre
 *   único (`nombreEnUso`), para no enviar comandos que el motor rechazaría por un dato mal escrito.
 * - Calcula los cambios efectivos de una edición (R-6: sin cambios no se envía nada).
 * - Traduce los rechazos del motor a mensajes de interfaz.
 * El motor sigue siendo la autoridad: valida, comprueba permisos y versiones, y guarda.
 */
import { AREAS_TRABAJO } from "@/config/areas";
import { PERFIL_POR_COMANDO } from "@/config/permisos";
import type { PerfilId } from "@/config/perfiles";
import { esFechaCalendario, iguales, validarCampoOrganizacion } from "@/lib/validacion";
import { nombreEnUso, RECHAZO_ARCHIVADA, RECHAZO_FINALIZADA } from "@/motor/reglasOrganizaciones";
import type { Rechazo } from "@/motor/tipos";
import type { Fecha } from "@/types/comun";
import {
  TIPOS_ORGANIZACION,
  type CambiosOrganizacion,
  type CampoEditableOrganizacion,
  type Organizacion,
  type OrganizacionId,
} from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { DatosPorComando, TipoComando } from "@/types/registro";

/** Orden de los campos en los formularios (los editables del modelo; nunca etapa ni archivo). */
export const CAMPOS_FORMULARIO: readonly CampoEditableOrganizacion[] = [
  "nombre",
  "tipo",
  "localidad",
  "areaTrabajo",
  "contactoRol",
  "fechaUltimoContacto",
];

export const ETIQUETAS: Readonly<Record<CampoEditableOrganizacion, string>> = {
  nombre: "Nombre",
  tipo: "Tipo de organización",
  localidad: "Localidad",
  areaTrabajo: "Área de trabajo",
  contactoRol: "Contacto (rol)",
  fechaUltimoContacto: "Fecha del último contacto",
};

/** Lo que hay escrito en el formulario: siempre texto. */
export type ValoresFormulario = Readonly<Record<CampoEditableOrganizacion, string>>;
export type ErroresFormulario = Partial<Record<CampoEditableOrganizacion, string>>;
export type DatosCrear = DatosPorComando["crear-organizacion"];

/** ¿El perfil puede ejecutar este tipo de comando? Lee la misma tabla que usa el motor. */
export const puedeEjecutar = (perfil: PerfilId, tipo: TipoComando): boolean => PERFIL_POR_COMANDO[tipo] === perfil;

export function valoresIniciales(hoy: Fecha): ValoresFormulario {
  return { nombre: "", tipo: "", localidad: "", areaTrabajo: "", contactoRol: "", fechaUltimoContacto: hoy };
}

export function valoresDe(o: Organizacion): ValoresFormulario {
  return {
    nombre: o.nombre,
    tipo: o.tipo,
    localidad: o.localidad ?? "",
    areaTrabajo: o.areaTrabajo,
    contactoRol: o.contactoRol,
    fechaUltimoContacto: o.fechaUltimoContacto,
  };
}

/**
 * Normalización conforme al modelo [T]: se quitan los espacios de los extremos de los textos y la localidad
 * vacía se envía como `null` (R-7). Los catálogos y la fecha se envían tal cual: si no son válidos,
 * los señala la validación (no se «corrigen» en silencio).
 */
export function datosDe(v: ValoresFormulario): DatosCrear {
  const localidad = v.localidad.trim();
  return {
    nombre: v.nombre.trim(),
    tipo: v.tipo as DatosCrear["tipo"],
    localidad: localidad === "" ? null : localidad,
    contactoRol: v.contactoRol.trim(),
    areaTrabajo: v.areaTrabajo as DatosCrear["areaTrabajo"],
    fechaUltimoContacto: v.fechaUltimoContacto,
  };
}

function mensajeCampo(campo: CampoEditableOrganizacion, valor: unknown): string {
  switch (campo) {
    case "nombre":
      return "Escribí el nombre de la organización.";
    case "contactoRol":
      return "Escribí el rol del contacto (por ejemplo, Secretaría).";
    case "tipo":
      return "Elegí un tipo de la lista.";
    case "areaTrabajo":
      return "Elegí un área de la lista.";
    case "localidad":
      return "Revisá la localidad.";
    case "fechaUltimoContacto":
      return esFechaCalendario(valor) ? "La fecha no puede ser posterior a hoy." : "Escribí una fecha válida.";
  }
}

/**
 * Errores por campo con las mismas comprobaciones del motor. `excluir` es la propia organización al editar.
 * Solo se validan `campos` (en la edición, los que cambian).
 */
export function erroresDe(
  datos: Partial<DatosCrear>,
  campos: readonly CampoEditableOrganizacion[],
  estado: Readonly<PersistenciaV2>,
  hoy: Fecha,
  excluir: OrganizacionId | null,
): ErroresFormulario {
  const errores: ErroresFormulario = {};
  for (const campo of campos) {
    const r = validarCampoOrganizacion(campo, datos[campo], hoy);
    if (!r.ok) errores[campo] = mensajeCampo(campo, datos[campo]);
  }
  if (campos.includes("nombre") && !errores.nombre && typeof datos.nombre === "string") {
    const otra = nombreEnUso(estado, datos.nombre, excluir);
    if (otra) errores.nombre = mensajeNombreRepetido(otra);
  }
  return errores;
}

export const mensajeNombreRepetido = (otra: Organizacion) =>
  `Ya hay una organización llamada «${otra.nombre}»${otra.archivadaEn ? " (archivada)" : ""}. Usá otro nombre.`;

/** Campos que cambian respecto de la versión de partida (R-6). Vacío = no hay nada que guardar. */
export function cambiosEfectivos(base: Organizacion, datos: DatosCrear): CambiosOrganizacion {
  const cambios: Record<string, unknown> = {};
  for (const campo of CAMPOS_FORMULARIO) {
    if (!iguales(base[campo], datos[campo])) cambios[campo] = datos[campo];
  }
  return cambios as CambiosOrganizacion;
}

/** Texto legible de un valor guardado (para la ficha y para explicar un conflicto). */
export function textoDeValor(campo: CampoEditableOrganizacion, o: Organizacion): string {
  switch (campo) {
    case "tipo":
      return TIPOS_ORGANIZACION[o.tipo];
    case "areaTrabajo":
      return AREAS_TRABAJO.find((a) => a.id === o.areaTrabajo)?.nombre ?? o.areaTrabajo;
    case "localidad":
      return o.localidad ?? "Sin localidad";
    case "fechaUltimoContacto":
      return formatoFecha(o.fechaUltimoContacto);
    default:
      return o[campo];
  }
}

/** AAAA-MM-DD → DD/MM/AAAA (sin conversiones horarias: es una fecha de calendario). */
export function formatoFecha(f: Fecha): string {
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a}`;
}

/** Campos que cambiaron entre dos versiones confirmadas de la misma organización (para explicar un conflicto). */
export function camposDistintos(antes: Organizacion, ahora: Organizacion): CampoEditableOrganizacion[] {
  return CAMPOS_FORMULARIO.filter((c) => !iguales(antes[c], ahora[c]));
}

/**
 * Tras un conflicto, la persona revisa los datos sobre la versión actual sin perder su borrador:
 * los campos que había cambiado conservan lo que escribió; los que no tocó toman el valor actual
 * (así no se deshace sin querer un cambio ajeno). [T]
 */
export function rebasarBorrador(borrador: ValoresFormulario, base: Organizacion, actual: Organizacion): ValoresFormulario {
  const desdeBase = valoresDe(base);
  const desdeActual = valoresDe(actual);
  const nuevo = { ...borrador } as Record<CampoEditableOrganizacion, string>;
  for (const c of CAMPOS_FORMULARIO) if (borrador[c] === desdeBase[c]) nuevo[c] = desdeActual[c];
  return nuevo;
}

/** Mensaje de interfaz para un rechazo definitivo del motor (los conflictos se explican aparte). */
export function mensajeRechazo(
  r: Rechazo,
  estado: Readonly<PersistenciaV2> | null,
  nombre?: string,
  excluir: OrganizacionId | null = null,
): string {
  if (r.codigo === "sin-permiso") return "Tu perfil no puede hacer esta acción.";
  if (r.detalle === RECHAZO_ARCHIVADA || r.detalle === "La organización ya está archivada.") {
    return "La organización está archivada: ya no se puede modificar.";
  }
  if (r.detalle === RECHAZO_FINALIZADA) {
    return "La organización está en Finalizado: corregir sus datos requiere una solicitud de ajuste que apruebe un Revisor.";
  }
  if (estado && nombre !== undefined && r.detalle.startsWith("Ya existe una organización con ese nombre")) {
    const otra = nombreEnUso(estado, nombre, excluir);
    if (otra) return mensajeNombreRepetido(otra);
  }
  if (r.codigo === "datos-invalidos") return "Revisá los datos: hay algo que no se puede guardar.";
  return `No se pudo guardar: ${r.detalle}`;
}
