/**
 * Registro de reglas de negocio por tipo de comando.
 *
 * Fase 2.1: solo infraestructura. Todavía no hay reglas de negocio implementadas; un comando sin regla
 * se rechaza con «regla-incumplida». Las reglas reales se incorporarán, una por una, en fases posteriores.
 * Las pruebas inyectan reglas aisladas para validar la infraestructura.
 */
import type { RegistroReglas } from "@/motor/tipos";

export const REGLAS: RegistroReglas = {};
