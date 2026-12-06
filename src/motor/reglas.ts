/**
 * Registro de reglas de negocio por tipo de comando.
 *
 * Fase 2.2: organizaciones (crear, editar, archivar).
 * Los demás comandos todavía no tienen regla y se rechazan con «regla-incumplida»:
 * cambiar etapa, registrar contacto, propuestas comerciales y solicitudes llegarán en fases posteriores.
 */
import { REGLAS_ORGANIZACIONES } from "@/motor/reglasOrganizaciones";
import type { RegistroReglas } from "@/motor/tipos";

export const REGLAS: RegistroReglas = {
  ...REGLAS_ORGANIZACIONES,
};
