/**
 * Fase 2.7.1 · Correcciones de la auditoría: R-3 (registro de rechazos definitivos, D-9 revisada) y R-13
 * (sin edición directa de organizaciones en Finalizado). Semilla real, motor completo y reloj fijo.
 *
 * Estado de NEGOCIO confirmado = organizaciones, propuestas, solicitudes, eventos, comandos aplicados y revisión.
 * REGISTRO TÉCNICO de resultados = `antecedentesRechazados`. Los contadores del adaptador los separan.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { RECHAZO_FINALIZADA } from "@/motor/reglasOrganizaciones";
import { relojFijo } from "@/motor/reloj";
import { generarSemilla, idOrganizacionSemilla as org, ID_SEMILLA } from "@/semilla/semilla";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria, negocio } from "./apoyoMotor";
import type { Copia } from "./fixtures";

const AHORA = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(AHORA);
const HOY = "2026-12-04";

let n = 0;
const generarIdEvento = () => `evt_c271_${++n}` as const;
beforeEach(() => {
  n = 0;
});

function preparar(inicial: PersistenciaV2 = generarSemilla(RELOJ)) {
  const { adaptador, registro } = adaptadorEnMemoria(inicial);
  const abrir = (): Motor => crearMotor({ adaptador, reloj: RELOJ, generarIdEvento });
  return { abrir, adaptador, registro, guardado: () => JSON.parse(adaptador.crudo()!) as PersistenciaV2 };
}

const cmd = (id: string, tipo: string, entidad: Copia, rev: number, datos: Copia, actor = "act_operacion"): Copia => ({
  id,
  tipo,
  entidad,
  actor,
  instante: AHORA,
  revisionEsperada: rev,
  datos,
});
const O = (k: number) => ({ tipo: "organizacion", id: org(k) });
const S = (id: string) => ({ tipo: "solicitud", id });
/** Propuesta para una organización que aún no existe: rechazo hasta que se crea. */
const propuestaPara = (id: string, orgId: string) => cmd(id, "crear-propuesta", { tipo: "propuesta", id: `prp_${id}` }, 0, { organizacionId: orgId, importe: null });
const crearOrg = (id: string, orgId: string) =>
  cmd(id, "crear-organizacion", { tipo: "organizacion", id: orgId }, 0, {
    nombre: `Organización ${orgId} (ejemplo)`, tipo: "gremial", localidad: "Durazno", contactoRol: "Secretaría General", areaTrabajo: "formacion", fechaUltimoContacto: HOY,
  });
const tecnicos = (e: PersistenciaV2) => e.antecedentesRechazados.filter((r) => !r.sintetico);

/** Copia escrita por la versión anterior del motor, que registraba los conflictos (Fases 2.7.1–3.10.1). */
function conConflictoHeredado(e: PersistenciaV2, comando: Copia, detalle: string, conflicto: { versionEsperada: number; versionActual: number }): PersistenciaV2 {
  const antecedente = { comando, codigo: "conflicto-version", detalle, sintetico: false, registradoEn: AHORA, conflicto };
  return { ...e, antecedentesRechazados: [...e.antecedentesRechazados, antecedente] } as unknown as PersistenciaV2;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7.1 · R-3: rechazos definitivos registrados", () => {
  it("N1. un rechazo definitivo se registra una vez y se repite tras recargar con el mismo resultado, sin escrituras", () => {
    const { abrir, registro, guardado } = preparar();
    const r1 = abrir().ejecutar(propuestaPara("cmd_n1", "org_n1"));
    expect(r1).toEqual({ estado: "rechazado", codigo: "datos-invalidos", detalle: "La organización org_n1 no existe." });
    expect(registro.tecnicas).toBe(1);
    const r2 = abrir().ejecutar(propuestaPara("cmd_n1", "org_n1"));
    expect(r2).toEqual(r1);
    expect(registro.tecnicas).toBe(1);
    expect(registro.intentos).toBe(0);
    expect(tecnicos(guardado())).toHaveLength(1);
  });

  it("N2. aunque el requisito incumplido se cumpla después, el mismo comando conserva su rechazo (en la sesión y tras recargar)", () => {
    const { abrir, guardado } = preparar();
    const m = abrir();
    const r1 = m.ejecutar(propuestaPara("cmd_n2", "org_n2"));
    expect(m.ejecutar(crearOrg("cmd_n2_org", "org_n2")).estado).toBe("aplicado");
    expect(m.ejecutar(propuestaPara("cmd_n2", "org_n2"))).toBe(r1);
    expect(abrir().ejecutar(propuestaPara("cmd_n2", "org_n2"))).toEqual(r1);
    expect(guardado().propuestas.some((p) => p.id === "prp_cmd_n2")).toBe(false);
    // Un comando NUEVO (otro id) sí se evalúa con las condiciones actuales.
    expect(abrir().ejecutar(propuestaPara("cmd_n2_bis", "org_n2")).estado).toBe("aplicado");
  });

  it("N3. id rechazado reutilizado con otros datos: id-reutilizado sin ninguna escritura (sesión y recarga)", () => {
    const { abrir, registro, guardado } = preparar();
    const m = abrir();
    m.ejecutar(propuestaPara("cmd_n3", "org_n3"));
    const antes = guardado();
    const otros = cmd("cmd_n3", "registrar-contacto", O(5), 1, { fecha: HOY });
    expect(m.ejecutar(otros)).toMatchObject({ codigo: "id-reutilizado" });
    expect(abrir().ejecutar(otros)).toMatchObject({ codigo: "id-reutilizado" });
    expect(registro.intentos + registro.intentosTecnicos).toBe(1); // solo el registro del primer rechazo
    expect(guardado()).toEqual(antes);
  });

  it("N4. se conserva el resultado original completo, incluido el conflicto", () => {
    const { abrir, guardado, registro } = preparar();
    const c = cmd("cmd_n4", "registrar-contacto", O(5), 7, { fecha: HOY });
    const m = abrir();
    const r1 = m.ejecutar(c);
    expect(r1).toEqual({ estado: "rechazado", codigo: "conflicto-version", detalle: expect.any(String), conflicto: { versionEsperada: 7, versionActual: 1 } });
    // Fase 4.1: el conflicto ya no se registra (cero escrituras); en la sesión se devuelve el MISMO resultado…
    expect(tecnicos(guardado())).toEqual([]);
    expect(registro.intentos + registro.intentosTecnicos).toBe(0);
    expect(m.ejecutar(c)).toBe(r1);
    // …y tras recargar se reevalúa con el mismo resultado completo (la versión sigue sin coincidir).
    expect(abrir().ejecutar(c)).toEqual(r1);
    // Una copia que ya tenga el conflicto registrado (versión anterior del motor) se respeta completa.
    const heredada = conConflictoHeredado(guardado(), c, (r1 as { detalle: string }).detalle, { versionEsperada: 7, versionActual: 1 });
    const h = preparar(heredada);
    expect(h.abrir().ejecutar(c)).toEqual(r1);
    expect(h.registro.intentos + h.registro.intentosTecnicos).toBe(0);
  });

  it("N5. un rechazo no genera eventos, no incrementa la revisión global y deja íntegras las entidades", () => {
    const { abrir, guardado } = preparar();
    const antes = guardado();
    const m = abrir();
    m.ejecutar(cmd("cmd_n5a", "cambiar-etapa", O(6), 1, { etapa: "finalizado" })); // datos
    m.ejecutar(cmd("cmd_n5b", "cambiar-etapa", O(6), 1, { etapa: "en-pausa" }, "act_auditor")); // permiso
    m.ejecutar(cmd("cmd_n5c", "registrar-contacto", O(6), 4, { fecha: HOY })); // conflicto
    m.ejecutar(cmd("cmd_n5d", "decidir-solicitud", S(ID_SEMILLA.correccion4), 2, { decision: "aprobada", motivo: null }, "act_revisor")); // regla
    const despues = guardado();
    expect(despues.eventos).toEqual(antes.eventos);
    expect(despues.revision).toBe(antes.revision);
    expect(negocio(despues)).toEqual(negocio(antes));
    expect(tecnicos(despues).map((r) => [r.comando.id, r.codigo])).toEqual([
      ["cmd_n5a", "datos-invalidos"],
      ["cmd_n5b", "sin-permiso"],
      // cmd_n5c (conflicto de versión) no se registra desde la Fase 4.1
      ["cmd_n5d", "regla-incumplida"],
    ]);
    expect(validarV2(despues, HOY)).toEqual({ ok: true });
  });

  it("N6. no se registran: id reutilizado, comandos no identificables ni fallos de persistencia de operaciones", () => {
    const { abrir, adaptador, registro, guardado } = preparar();
    const m = abrir();
    // No identificable: actor fuera del catálogo (solo se recuerda en la sesión).
    const raro = cmd("cmd_n6a", "registrar-contacto", O(5), 1, { fecha: HOY }, "act_admin");
    const r = m.ejecutar(raro);
    expect(r).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.ejecutar(raro)).toBe(r);
    // Fallo de persistencia de una operación válida: no es un rechazo.
    adaptador.fallarProximas(1);
    expect(m.ejecutar(cmd("cmd_n6b", "registrar-contacto", O(5), 1, { fecha: HOY })).estado).toBe("fallo-persistencia");
    expect(tecnicos(guardado())).toEqual([]);
    expect(registro.tecnicas).toBe(0);
  });

  it("N7. compatibilidad con la semilla: antecedentes sintéticos y registrados conviven y se validan", () => {
    const { abrir, guardado } = preparar();
    const m = abrir();
    const semilla = m.estado()!.antecedentesRechazados[0];
    expect(semilla.sintetico).toBe(true);
    expect(m.ejecutar(semilla.comando)).toEqual({ estado: "rechazado", codigo: semilla.codigo, detalle: semilla.detalle });
    m.ejecutar(propuestaPara("cmd_n7", "org_n7"));
    const g = guardado();
    expect(g.antecedentesRechazados.map((x) => [x.comando.id, x.sintetico])).toEqual([["cmd_semilla_6", true], ["cmd_n7", false]]);
    expect(validarV2(g, HOY)).toEqual({ ok: true });
  });

  it("N8. la validación de la instantánea protege el registro técnico", () => {
    // Fase 4.1: el motor ya no registra conflictos; se valida una copia heredada que sí lo contiene.
    const c = cmd("cmd_n8", "registrar-contacto", O(5), 9, { fecha: HOY });
    const ok = conConflictoHeredado(generarSemilla(RELOJ), c, "El registro cambió.", { versionEsperada: 9, versionActual: 1 });
    expect(validarV2(ok, HOY)).toEqual({ ok: true });
    expect(preparar(ok).abrir().estado()).not.toBeNull();
    const variante = (f: (r: Copia) => void) => {
      const c = structuredClone(ok) as Copia;
      f(c.antecedentesRechazados[1]);
      return validarV2(c, HOY);
    };
    expect(variante((r) => delete r.registradoEn)).toMatchObject({ ok: false, motivo: "estructura-incompleta" });
    expect(variante((r) => (r.registradoEn = "ayer"))).toMatchObject({ ok: false, motivo: "fecha-invalida" });
    expect(variante((r) => (r.codigo = "regla-incumplida"))).toMatchObject({ ok: false }); // conflicto con otro código
    expect(variante((r) => (r.codigo = "id-reutilizado"))).toMatchObject({ ok: false });
    expect(variante((r) => (r.conflicto = { versionEsperada: -1, versionActual: 1 }))).toMatchObject({ ok: false });
    expect(variante((r) => (r.comando.id = "cmd_semilla_1"))).toMatchObject({ ok: false, motivo: "ids-duplicados" });
  });
});

describe("Fase 2.7.1 · R-3: fallo al guardar un rechazo", () => {
  it("N9. si el registro falla: mismo rechazo con aviso, negocio intacto y nada guardado", () => {
    const { abrir, adaptador, guardado } = preparar();
    const antes = guardado();
    const m = abrir();
    adaptador.fallarProximas(1);
    const r = m.ejecutar(propuestaPara("cmd_n9", "org_n9"));
    expect(r).toEqual({
      estado: "rechazado",
      codigo: "datos-invalidos",
      detalle: "La organización org_n9 no existe.",
      registroPendiente: { detalle: "Cuota simulada agotada." },
    });
    expect(guardado()).toEqual(antes);
    expect(negocio(m.estado())).toEqual(negocio(antes));
  });

  it("N10. recuperación: reenviar el mismo comando reintenta solo el registro; queda una sola vez", () => {
    const { abrir, adaptador, registro, guardado } = preparar();
    const m = abrir();
    adaptador.fallarProximas(2);
    expect(m.ejecutar(propuestaPara("cmd_n10", "org_n10"))).toHaveProperty("registroPendiente");
    // Mientras tanto la organización llega a existir: el reintento NO reevalúa el negocio.
    expect(m.ejecutar(crearOrg("cmd_n10_org", "org_n10")).estado).toBe("fallo-persistencia");
    expect(m.ejecutar(crearOrg("cmd_n10_org", "org_n10")).estado).toBe("aplicado");
    const r = m.ejecutar(propuestaPara("cmd_n10", "org_n10"));
    expect(r).toEqual({ estado: "rechazado", codigo: "datos-invalidos", detalle: "La organización org_n10 no existe." });
    expect(m.ejecutar(propuestaPara("cmd_n10", "org_n10"))).toBe(r);
    expect(tecnicos(guardado()).map((x) => x.comando.id)).toEqual(["cmd_n10"]);
    expect(guardado().propuestas.some((p) => p.id === "prp_cmd_n10")).toBe(false);
    // Fase 4.2 (R-16, opción 1): el antecedente pendiente viajó en la escritura del alta de la organización, sin
    // llamada adicional; el reenvío posterior ya no necesita escribir. Queda registrado una sola vez.
    expect(registro.tecnicas).toBe(0);
    expect(registro.escrituras).toBe(1);
    // Mientras estaba pendiente, otros datos con el mismo id también se rechazan sin escritura.
    expect(m.ejecutar(cmd("cmd_n10", "registrar-contacto", O(5), 1, { fecha: HOY }))).toMatchObject({ codigo: "id-reutilizado" });
  });

  it("N11. con el registro pendiente y una recarga antes de guardarlo, el resultado no era permanente: se reevalúa", () => {
    const { abrir, adaptador } = preparar();
    adaptador.fallarProximas(1);
    expect(abrir().ejecutar(propuestaPara("cmd_n11", "org_n11"))).toHaveProperty("registroPendiente");
    // Límite documentado: sin registro guardado no hay resultado permanente que devolver.
    expect(abrir().ejecutar(propuestaPara("cmd_n11", "org_n11"))).toEqual({
      estado: "rechazado",
      codigo: "datos-invalidos",
      detalle: "La organización org_n11 no existe.",
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════
describe("Fase 2.7.1 · R-13: organizaciones en Finalizado", () => {
  it("N12. la edición directa de una organización finalizada se rechaza sin cambios ni eventos", () => {
    const { abrir, registro, guardado } = preparar();
    const m = abrir();
    const antes = guardado();
    for (const k of [7, 8]) {
      const v = m.estado()!.organizaciones.find((o) => o.id === org(k))!.version;
      expect(m.ejecutar(cmd(`cmd_n12_${k}`, "editar-organizacion", O(k), v, { campos: { contactoRol: "Secretaría Nueva" } }))).toEqual({
        estado: "rechazado",
        codigo: "regla-incumplida",
        detalle: RECHAZO_FINALIZADA,
      });
    }
    expect(negocio(guardado())).toEqual(negocio(antes));
    expect(registro.intentos).toBe(0);
  });

  it("N13. ajuste autorizado: pendiente sin efectos; aplicado tras aprobación; sigue en Finalizado con motivo e historial", () => {
    const { abrir } = preparar();
    const m = abrir();
    const antes = m.estado()!.organizaciones.find((o) => o.id === org(8))!;
    m.ejecutar(cmd("cmd_n13a", "crear-solicitud", S("sol_n13"), 0, {
      partida: { entidad: O(8), versionPartida: 1 },
      cambios: { tipo: "correccion", campos: { contactoRol: "Comisión Fiscal", localidad: "Montevideo (Cerro)" } },
      motivo: "Datos de contacto desactualizados tras el cierre",
    }));
    expect(m.estado()!.organizaciones.find((o) => o.id === org(8))).toBe(antes);
    expect(m.ejecutar(cmd("cmd_n13b", "decidir-solicitud", S("sol_n13"), 1, { decision: "aprobada", motivo: "Verificado" }, "act_revisor")).estado).toBe("aplicado");
    const despues = m.estado()!.organizaciones.find((o) => o.id === org(8))!;
    expect(despues).toEqual({ ...antes, contactoRol: "Comisión Fiscal", localidad: "Montevideo (Cerro)", version: 2 });
    const ev = m.estado()!.eventos.at(-1)!;
    expect(ev).toMatchObject({ entidad: O(8), solicitudId: "sol_n13", motivo: "Datos de contacto desactualizados tras el cierre", efecto: "Ajuste aplicado: contactoRol, localidad" });
    expect(ev.estadoAnterior).toEqual(antes);
    expect((ev.estadoNuevo as Organizacion).etapa).toBe("finalizado");
  });

  it("N14. el ajuste pendiente de la semilla sigue siendo aprobable: la edición directa ya no lo invalida", () => {
    const { abrir } = preparar();
    const m = abrir();
    m.ejecutar(cmd("cmd_n14a", "editar-organizacion", O(7), 2, { campos: { contactoRol: "Otra" } })); // rechazada
    expect(m.ejecutar(cmd("cmd_n14b", "decidir-solicitud", S(ID_SEMILLA.ajuste7), 1, { decision: "aprobada", motivo: null }, "act_revisor")).estado).toBe("aplicado");
    expect(m.estado()!.organizaciones.find((o) => o.id === org(7))).toMatchObject({ etapa: "finalizado", contactoRol: "Secretaría de Administración" });
  });

  it("N15. sin vías alternativas con los permisos aprobados", () => {
    const { abrir } = preparar();
    const m = abrir();
    m.ejecutar(cmd("cmd_n15a", "crear-solicitud", S("sol_n15"), 0, { partida: { entidad: O(8), versionPartida: 1 }, cambios: { tipo: "correccion", campos: { contactoRol: "X" } }, motivo: "m" }));
    // El creador (Operación) no puede aprobar; el Revisor no puede crear; el Auditor nada.
    expect(m.ejecutar(cmd("cmd_n15b", "decidir-solicitud", S("sol_n15"), 1, { decision: "aprobada", motivo: null }))).toMatchObject({ codigo: "sin-permiso" });
    expect(m.ejecutar(cmd("cmd_n15c", "crear-solicitud", S("sol_n15c"), 0, { partida: { entidad: O(8), versionPartida: 1 }, cambios: { tipo: "correccion", campos: { contactoRol: "Y" } }, motivo: "m" }, "act_revisor"))).toMatchObject({ codigo: "sin-permiso" });
    expect(m.ejecutar(cmd("cmd_n15d", "editar-organizacion", O(8), 1, { campos: { contactoRol: "Z" } }, "act_auditor"))).toMatchObject({ codigo: "sin-permiso" });
    // Una corrección no puede sacar a la organización de Finalizado ni tocar su etapa.
    expect(m.ejecutar(cmd("cmd_n15e", "crear-solicitud", S("sol_n15e"), 0, { partida: { entidad: O(8), versionPartida: 1 }, cambios: { tipo: "correccion", campos: { etapa: "consulta" } }, motivo: "m" }))).toMatchObject({ codigo: "datos-invalidos" });
    // Salida de Finalizado (A-2, aprobada): permitida y trazada; volver a Finalizado exige otro cierre del Revisor.
    expect(m.ejecutar(cmd("cmd_n15f", "cambiar-etapa", O(8), 1, { etapa: "consulta" })).estado).toBe("aplicado");
    expect(m.ejecutar(cmd("cmd_n15g", "cambiar-etapa", O(8), 2, { etapa: "finalizado" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(m.estado()!.eventos.at(-1)).toMatchObject({ entidad: O(8), efecto: "Etapa: Finalizado → Consulta" });
  });
});
