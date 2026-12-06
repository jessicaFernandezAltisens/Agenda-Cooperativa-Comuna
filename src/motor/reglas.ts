/**
 * Registro de reglas de negocio por tipo de comando.
 *
 * Fase 2.2: organizaciones (crear, editar, archivar).
 * Fase 2.3: seguimiento (cambiar etapa, registrar contacto).
 * Los demás comandos todavía no tienen regla y se rechazan con «regla-incumplida»:
 * propuestas comerciales y solicitudes (correcciones y cierres) llegarán en fases posteriores.
 */
import { REGLAS_ORGANIZACIONES } from "@/motor/reglasOrganizaciones";
import { REGLAS_SEGUIMIENTO } from "@/motor/reglasSeguimiento";
import type { RegistroReglas } from "@/motor/tipos";

export const REGLAS: RegistroReglas = {
  ...REGLAS_ORGANIZACIONES,
  ...REGLAS_SEGUIMIENTO,
};
