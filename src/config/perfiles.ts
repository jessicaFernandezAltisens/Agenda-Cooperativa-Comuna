/**
 * Perfiles locales de DEMOSTRACIÓN. No son seguridad real:
 * cualquiera puede elegir cualquier perfil y los datos viven en el navegador.
 *
 * El selector irá en la entrada cuando se implemente el acceso.
 * Perfil = conjunto de permisos. Actor sintético = identidad que firma comandos y decisiones.
 * Matriz de permisos en docs/modelo-de-datos.md.
 */
export const PERFILES = [
  {
    id: "operacion",
    nombre: "Operación",
    descripcion: "Gestiona organizaciones, crea propuestas y solicita correcciones y el paso a Finalizado.",
  },
  {
    id: "revisor",
    nombre: "Revisor",
    descripcion: "Registra decisiones comerciales, decide solicitudes y autoriza el paso a Finalizado.",
  },
  {
    id: "auditor",
    nombre: "Auditor",
    descripcion: "Consulta historial y conciliación. No modifica datos.",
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
