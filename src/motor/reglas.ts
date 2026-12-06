/**
 * Registro de reglas de negocio por tipo de comando.
 *
 * Fase 2.2: organizaciones (crear, editar, archivar).
 * Fase 2.3: seguimiento (cambiar etapa, registrar contacto).
 * Fase 2.4: propuestas comerciales (crear propuesta, crear revisión, registrar decisión comercial).
 * Fase 2.5: solicitudes (correcciones, ajustes y cierres: crear y decidir).
 * Todos los tipos de comando del modelo tienen regla. Un registro incompleto (p. ej. en pruebas)
 * rechaza el comando sin regla con «regla-incumplida».
 */
import { REGLAS_ORGANIZACIONES } from "@/motor/reglasOrganizaciones";
import { REGLAS_PROPUESTAS } from "@/motor/reglasPropuestas";
import { REGLAS_SEGUIMIENTO } from "@/motor/reglasSeguimiento";
import { REGLAS_SOLICITUDES } from "@/motor/reglasSolicitudes";
import type { RegistroReglas } from "@/motor/tipos";

export const REGLAS: RegistroReglas = {
  ...REGLAS_ORGANIZACIONES,
  ...REGLAS_SEGUIMIENTO,
  ...REGLAS_PROPUESTAS,
  ...REGLAS_SOLICITUDES,
};
