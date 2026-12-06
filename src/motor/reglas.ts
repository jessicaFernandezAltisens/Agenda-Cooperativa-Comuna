/**
 * Registro de reglas de negocio por tipo de comando.
 *
 * Fase 2.2: organizaciones (crear, editar, archivar).
 * Fase 2.3: seguimiento (cambiar etapa, registrar contacto).
 * Fase 2.4: propuestas comerciales (crear propuesta, crear revisión, registrar decisión comercial).
 * Los demás comandos todavía no tienen regla y se rechazan con «regla-incumplida»:
 * las solicitudes (correcciones y cierres) llegarán en la Fase 2.5.
 */
import { REGLAS_ORGANIZACIONES } from "@/motor/reglasOrganizaciones";
import { REGLAS_PROPUESTAS } from "@/motor/reglasPropuestas";
import { REGLAS_SEGUIMIENTO } from "@/motor/reglasSeguimiento";
import type { RegistroReglas } from "@/motor/tipos";

export const REGLAS: RegistroReglas = {
  ...REGLAS_ORGANIZACIONES,
  ...REGLAS_SEGUIMIENTO,
  ...REGLAS_PROPUESTAS,
};
