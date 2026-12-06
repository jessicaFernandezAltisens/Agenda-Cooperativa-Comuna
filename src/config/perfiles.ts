/**
 * Perfiles locales de DEMOSTRACIÓN. No son seguridad real:
 * cualquiera puede elegir cualquier perfil y los datos viven en el navegador.
 *
 * El perfil se elige en la pantalla de acceso (Fase 3.2) y solo cambia cerrando sesión y volviendo a entrar.
 * Las descripciones son texto de interfaz: los permisos reales los aplica el motor (src/config/permisos.ts).
 * Perfil = conjunto de permisos. Actor sintético = identidad que firma comandos y decisiones.
 * Matriz de permisos en docs/modelo-de-datos.md.
 */
export const PERFILES = [
  {
    id: "operacion",
    nombre: "Operación",
    descripcion: "Gestionás organizaciones, registrás contactos, cambiás etapas, creás propuestas y revisiones, y pedís correcciones, ajustes y cierres.",
  },
  {
    id: "revisor",
    nombre: "Revisor",
    descripcion: "Consultás los registros, registrás decisiones comerciales y decidís solicitudes. Nunca aprobás una solicitud propia.",
  },
  {
    id: "auditor",
    nombre: "Auditor",
    descripcion: "Consultás registros, historial y conciliación. No hacés cambios en los datos.",
  },
] as const;

export type Perfil = (typeof PERFILES)[number];
export type PerfilId = Perfil["id"];

/** Un actor sintético por perfil. Nunca nombres de personas reales. */
export const ACTORES_DEMO = [
  { id: "act_operacion", perfil: "operacion", alias: "Operación (demo)" },
  { id: "act_revisor", perfil: "revisor", alias: "Revisor (demo)" },
  { id: "act_auditor", perfil: "auditor", alias: "Auditor (demo)" },
] as const;

export type ActorDemo = (typeof ACTORES_DEMO)[number];
export type ActorId = ActorDemo["id"];
