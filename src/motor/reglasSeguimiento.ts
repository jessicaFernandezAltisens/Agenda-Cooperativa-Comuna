/**
 * Reglas de SEGUIMIENTO (Fase 2.3): cambiar etapa y registrar contacto.
 *
 * El motor ya ha comprobado estructura, permisos (solo Operación), existencia y revisión esperada.
 * La estructura de `cambiar-etapa` ya rechaza «finalizado»: Finalizado solo se alcanza con una solicitud
 * de cierre aprobada por un Revisor (A-1; la aprobación llega en la Fase 2.5).
 */
import { ETAPAS } from "@/config/etapas";
import { RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import type { RegistroReglas, ReglaComando } from "@/motor/tipos";
import type { Organizacion } from "@/types/organizacion";

const nombreEtapa = (id: string) => ETAPAS.find((e) => e.id === id)?.nombre ?? id;

/**
 * La persona usuaria elige la etapa (A-1). Desde cualquier etapa a cualquier otra, incluida En pausa,
 * y desde Finalizado a cualquier etapa (A-2). Nunca a Finalizado. No toca la fecha de último contacto,
 * ni propuestas comerciales ni sus decisiones.
 */
const cambiarEtapa: ReglaComando<"cambiar-etapa"> = (ctx) => {
  const { entidad, datos } = ctx.comando;
  const actual = ctx.buscar(entidad) as Organizacion;
  if (actual.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  if (datos.etapa === actual.etapa) {
    return ctx.rechazar("regla-incumplida", `La organización ya está en ${nombreEtapa(actual.etapa)}.`);
  }
  return ctx.aplicar({
    entidad,
    estadoNuevo: { ...actual, etapa: datos.etapa },
    efecto: `Etapa: ${nombreEtapa(actual.etapa)} → ${nombreEtapa(datos.etapa)}`,
  });
};

/**
 * Registrar contacto fija la fecha de último contacto en «hoy» (America/Montevideo, según el reloj del motor),
 * sin cambiar la etapa ni ningún otro dato. La fecha viaja en el comando (forma aprobada `{ fecha }`) y debe ser
 * exactamente «hoy»: una fecha anterior se rechaza (la futura ya la rechaza la estructura).
 */
const registrarContacto: ReglaComando<"registrar-contacto"> = (ctx) => {
  const { entidad, datos } = ctx.comando;
  const actual = ctx.buscar(entidad) as Organizacion;
  if (actual.archivadaEn !== null) return ctx.rechazar("regla-incumplida", RECHAZO_ARCHIVADA);
  if (datos.fecha !== ctx.hoy) {
    return ctx.rechazar("regla-incumplida", `El contacto se registra con la fecha de hoy (${ctx.hoy}), no ${datos.fecha}.`);
  }
  return ctx.aplicar({
    entidad,
    estadoNuevo: { ...actual, fechaUltimoContacto: ctx.hoy },
    efecto: "Contacto registrado",
  });
};

export const REGLAS_SEGUIMIENTO: RegistroReglas = {
  "cambiar-etapa": cambiarEtapa,
  "registrar-contacto": registrarContacto,
};
