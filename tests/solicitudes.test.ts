/**
 * Fase 2.5 · Correcciones, ajustes, cierres y permisos, con las reglas REALES del motor.
 * Reloj fijo (2026-12-04T15:00Z, mediodía en Montevideo) y datos sintéticos aislados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  ajustesPendientes,
  antecedentesDeSolicitud,
  cierresConfirmados,
  conteoPorEtapa,
  solicitudesAprobadas,
  solicitudesDeOrganizacion,
  solicitudesPendientes,
  solicitudesRechazadas,
} from "@/lib/consultas";
import { estadoVacio } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { REGLAS } from "@/motor/reglas";
import { RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import { REGLAS_SOLICITUDES } from "@/motor/reglasSolicitudes";
import { relojFijo } from "@/motor/reloj";
import type { ContextoRegla, ResultadoRegla } from "@/motor/tipos";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { TIPOS_COMANDO } from "@/types/registro";
import type { Solicitud } from "@/types/solicitud";
import { adaptadorEnMemoria, esperarNegocioIntacto } from "./apoyoMotor";
import { HOY, type Copia } from "./fixtures";

const INSTANTE = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(INSTANTE);

let ids = 0;
const generarIdEvento = () => `evt_sol_${++ids}` as const;
beforeEach(() => {
  ids = 0;
});

const ORG = (id: string, nombre: string, extra: Partial<Organizacion> = {}): Organizacion => ({
  id: id as Organizacion["id"],
  version: 1,
  nombre,
  tipo: "cooperativa-primer-grado",
  localidad: "Localidad Ficticia",
  contactoRol: "Presidencia",
  areaTrabajo: "investigacion",
  etapa: "trabajo-en-curso",
  fechaUltimoContacto: "2026-11-20",
  creadaEn: "2026-09-01T12:00:00.000Z",
  archivadaEn: null,
  ...extra,
});

/** Fixture aislada: una en curso, una vecina (para nombres), una Finalizada, una archivada y una propuesta decidida. */
function base(): PersistenciaV2 {
  return {
    ...estadoVacio(),
    organizaciones: [
      ORG("org_tec", "Cooperativa de Pruebas Sur"),
      ORG("org_vecina", "Sindicato Vecino", { tipo: "sindicato", etapa: "consulta" }),
      ORG("org_fin", "Colectivo Finalizado de Prueba", { tipo: "organizacion-social", etapa: "finalizado" }),
      ORG("org_arch", "Gremial Archivada de Prueba", { tipo: "gremial", etapa: "consulta", archivadaEn: "2026-11-01T12:00:00.000Z" }),
    ],
    propuestas: [
      {
        id: "prp_tec",
        version: 1,
        organizacionId: "org_tec",
        creadaPor: "act_operacion",
        creadaEn: "2026-10-01T12:00:00.000Z",
        revisiones: [
          {
            id: "rpc_tec_1",
            numero: 1,
            revisionAnteriorId: null,
            importe: { moneda: "UYU", centesimos: 7000000 },
            creadaPor: "act_operacion",
            creadaEn: "2026-10-01T12:00:00.000Z",
            decision: { estado: "aceptada", registradaPor: "act_revisor", registradaEn: "2026-10-10T12:00:00.000Z", motivo: null },
          },
        ],
      },
    ],
  };
}

function preparar(inicial: PersistenciaV2 = base()) {
  const { adaptador, registro } = adaptadorEnMemoria(inicial);
  const motor: Motor = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento });
  return { motor, adaptador, registro };
}

const MOTIVO = "Rol de contacto mal cargado";
const correccion = (campos: Copia) => ({ tipo: "correccion", campos });
const CIERRE = { tipo: "paso-a-finalizado" };

const crearSol = (id: string, sol: string, orgId: string, versionPartida: number, cambios: Copia, motivo = MOTIVO, actor = "act_operacion"): Copia => ({
  id,
  tipo: "crear-solicitud",
  entidad: { tipo: "solicitud", id: sol },
  actor,
  instante: INSTANTE,
  revisionEsperada: 0,
  datos: { partida: { entidad: { tipo: "organizacion", id: orgId }, versionPartida }, cambios, motivo },
});
const decidirSol = (id: string, sol: string, v: number, decision: string, motivo: string | null = null, actor = "act_revisor"): Copia => ({
  id,
  tipo: "decidir-solicitud",
  entidad: { tipo: "solicitud", id: sol },
  actor,
  instante: INSTANTE,
  revisionEsperada: v,
  datos: { decision, motivo },
});
const cmdOrg = (id: string, tipo: string, orgId: string, v: number, datos: Copia): Copia => ({
  id,
  tipo,
  entidad: { tipo: "organizacion", id: orgId },
  actor: "act_operacion",
  instante: INSTANTE,
  revisionEsperada: v,
  datos,
});

const org = (m: Motor, id: string) => m.estado()!.organizaciones.find((o) => o.id === id)!;
const sol = (m: Motor, id: string) => m.estado()!.solicitudes.find((s) => s.id === id)!;

describe("Fase 2.5 · Crear solicitudes", () => {
  it("SL1. corrección válida: pendiente, partida, cambios, motivo y creador; la organización no cambia", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    expect(motor.ejecutar(crearSol("cmd_sl1", "sol_sl1", "org_tec", 1, correccion({ contactoRol: "Secretaría General" }))).estado).toBe("aplicado");
    expect(sol(motor, "sol_sl1")).toEqual({
      id: "sol_sl1",
      version: 1,
      partida: { entidad: { tipo: "organizacion", id: "org_tec" }, versionPartida: 1 },
      cambios: correccion({ contactoRol: "Secretaría General" }),
      motivo: MOTIVO,
      creadaPor: "act_operacion",
      creadaEn: INSTANTE,
      decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null },
    });
    expect(org(motor, "org_tec")).toBe(antes);
    expect(motor.estado()!.eventos).toMatchObject([{ entidad: { tipo: "solicitud", id: "sol_sl1" }, efecto: "Solicitud de corrección: contactoRol pendiente" }]);
  });

  it("SL2. solicitud de cierre válida: la etapa no cambia mientras está pendiente", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl2", "sol_sl2", "org_tec", 1, CIERRE, "Trabajo entregado")).estado).toBe("aplicado");
    expect(org(motor, "org_tec").etapa).toBe("trabajo-en-curso");
    expect(sol(motor, "sol_sl2").cambios).toEqual(CIERRE);
  });

  it("SL3. referencias inexistentes", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl3a", "sol_x", "org_fantasma", 1, CIERRE))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(decidirSol("cmd_sl3b", "sol_fantasma", 1, "aprobada"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("SL4. versión de partida incorrecta: conflicto explícito; inválida: datos inválidos", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl4a", "sol_x", "org_tec", 2, CIERRE))).toMatchObject({
      codigo: "conflicto-version",
      conflicto: { versionEsperada: 2, versionActual: 1 },
    });
    expect(motor.ejecutar(crearSol("cmd_sl4b", "sol_x", "org_tec", 0, CIERRE))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("SL5. una solicitud pendiente no tiene efectos sobre ningún registro confirmado", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    motor.ejecutar(crearSol("cmd_sl5a", "sol_a", "org_tec", 1, correccion({ nombre: "Nombre Nuevo de Prueba" })));
    motor.ejecutar(crearSol("cmd_sl5b", "sol_b", "org_tec", 1, CIERRE, "Trabajo entregado"));
    const despues = motor.estado()!;
    expect(despues.organizaciones).toEqual(antes.organizaciones);
    expect(despues.propuestas).toEqual(antes.propuestas);
    expect(conteoPorEtapa(despues)).toEqual(conteoPorEtapa(antes));
    expect(despues.eventos.every((e) => e.entidad.tipo === "solicitud")).toBe(true);
  });

  it("SL6. nombres duplicados: al crear la corrección y otra vez al aprobarla", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl6a", "sol_x", "org_tec", 1, correccion({ nombre: "SINDICATO vecino" })))).toMatchObject({
      codigo: "regla-incumplida",
    });
    expect(registro.intentos).toBe(0);
    // Nombre libre al crear la solicitud…
    motor.ejecutar(crearSol("cmd_sl6b", "sol_n", "org_tec", 1, correccion({ nombre: "Nombre Libre de Prueba" })));
    // …pero otra organización lo toma antes de la aprobación: se vuelve a validar y se rechaza.
    motor.ejecutar(cmdOrg("cmd_sl6c", "editar-organizacion", "org_vecina", 1, { campos: { nombre: "Nombre libre de prueba" } }));
    const antes = motor.estado();
    expect(motor.ejecutar(decidirSol("cmd_sl6d", "sol_n", 1, "aprobada"))).toMatchObject({
      codigo: "regla-incumplida",
      detalle: expect.stringContaining("Ya existe"),
    });
    esperarNegocioIntacto(motor.estado(), antes);
  });

  it("SL7. fechas futuras en una corrección", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl7", "sol_x", "org_tec", 1, correccion({ fechaUltimoContacto: "2026-12-05" })))).toMatchObject({
      codigo: "datos-invalidos",
    });
    expect(registro.intentos).toBe(0);
  });

  it("SL8. una corrección no puede tocar campos reservados ni antecedentes", () => {
    const { motor, registro } = preparar();
    const prohibidos: Copia[] = [{ etapa: "finalizado" }, { id: "org_x" }, { version: 7 }, { archivadaEn: null }, { creadaEn: INSTANTE }, {}];
    prohibidos.forEach((campos, i) => {
      expect(motor.ejecutar(crearSol(`cmd_sl8_${i}`, `sol_${i}`, "org_tec", 1, correccion(campos)))).toMatchObject({ codigo: "datos-invalidos" });
    });
    expect(motor.ejecutar(crearSol("cmd_sl8_t", "sol_t", "org_tec", 1, { tipo: "anular-propuesta" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });
});

describe("Fase 2.5 · Decidir solicitudes", () => {
  it("SL9. corrección aprobada: solo los cambios solicitados, versiones, estados y motivo de la solicitud", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    motor.ejecutar(crearSol("cmd_sl9a", "sol_sl9", "org_tec", 1, correccion({ contactoRol: "Secretaría General", localidad: null })));
    expect(motor.ejecutar(decidirSol("cmd_sl9b", "sol_sl9", 1, "aprobada", "Verificado con la organización")).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toEqual({ ...antes, contactoRol: "Secretaría General", localidad: null, version: 2 });
    expect(sol(motor, "sol_sl9")).toMatchObject({ version: 2, motivo: MOTIVO });
    expect(sol(motor, "sol_sl9").decision).toEqual({
      estado: "aprobada",
      decisor: "act_revisor",
      decididaEn: INSTANTE,
      motivo: "Verificado con la organización",
    });
    const [evSol, evOrg] = motor.estado()!.eventos.slice(-2);
    expect(evSol).toMatchObject({ comandoId: "cmd_sl9b", entidad: { tipo: "solicitud", id: "sol_sl9" }, efecto: "Corrección aprobada" });
    expect(evOrg).toMatchObject({
      comandoId: "cmd_sl9b",
      entidad: { tipo: "organizacion", id: "org_tec" },
      estadoAnterior: antes,
      solicitudId: "sol_sl9",
      motivo: MOTIVO, // R-2: el de la solicitud, no el de la decisión
      efecto: "Corrección aplicada: contactoRol, localidad",
    });
    expect(motor.estado()!.propuestas).toEqual(base().propuestas); // decisiones comerciales intactas
  });

  it("SL10. corrección rechazada: motivo de la decisión conservado y organización intacta", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    motor.ejecutar(crearSol("cmd_sl10a", "sol_sl10", "org_tec", 1, correccion({ contactoRol: "Tesorería" })));
    expect(motor.ejecutar(decidirSol("cmd_sl10b", "sol_sl10", 1, "rechazada", "El rol vigente es correcto")).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toBe(antes);
    expect(sol(motor, "sol_sl10")).toMatchObject({ motivo: MOTIVO, decision: { estado: "rechazada", motivo: "El rol vigente es correcto" } });
    expect(motor.estado()!.eventos.filter((e) => e.comandoId === "cmd_sl10b")).toHaveLength(1);
  });

  it("SL11. cierre aprobado: Finalizado, sin cambiar la fecha de contacto ni otros datos", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    motor.ejecutar(crearSol("cmd_sl11a", "sol_sl11", "org_tec", 1, CIERRE, "Trabajo entregado"));
    expect(motor.ejecutar(decidirSol("cmd_sl11b", "sol_sl11", 1, "aprobada")).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toEqual({ ...antes, etapa: "finalizado", version: 2 });
    expect(motor.estado()!.eventos.at(-1)).toMatchObject({ efecto: "Cierre aplicado: paso a Finalizado", motivo: "Trabajo entregado" });
  });

  it("SL12. cierre rechazado: se conserva la etapa anterior", () => {
    const { motor } = preparar();
    motor.ejecutar(crearSol("cmd_sl12a", "sol_sl12", "org_tec", 1, CIERRE, "Trabajo entregado"));
    motor.ejecutar(decidirSol("cmd_sl12b", "sol_sl12", 1, "rechazada", "Falta el informe final"));
    expect(org(motor, "org_tec")).toMatchObject({ etapa: "trabajo-en-curso", version: 1 });
  });

  it("SL13. no se pide el cierre de una organización ya Finalizada", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl13", "sol_x", "org_fin", 1, CIERRE))).toMatchObject({ codigo: "regla-incumplida" });
  });

  it("SL14. ajuste sobre una organización Finalizada: pendiente sin efectos; aprobado, sigue en Finalizado", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_fin");
    motor.ejecutar(crearSol("cmd_sl14a", "sol_aj", "org_fin", 1, correccion({ contactoRol: "Coordinación" }), "Cambió el rol de contacto"));
    expect(org(motor, "org_fin")).toBe(antes);
    expect(ajustesPendientes(motor.estado()!).map((s) => s.id)).toEqual(["sol_aj"]);
    expect(motor.estado()!.eventos.at(-1)!.efecto).toBe("Solicitud de ajuste: contactoRol pendiente");
    motor.ejecutar(decidirSol("cmd_sl14b", "sol_aj", 1, "aprobada"));
    expect(motor.estado()!.eventos.slice(-2).map((e) => e.efecto)).toEqual(["Ajuste aprobado", "Ajuste aplicado: contactoRol"]);
    expect(org(motor, "org_fin")).toMatchObject({ etapa: "finalizado", contactoRol: "Coordinación", version: 2 });
    expect(ajustesPendientes(motor.estado()!)).toEqual([]);
  });

  it("SL15. una decisión histórica es inmutable: ni otra decisión ni rechazada → aprobada", () => {
    const { motor, registro } = preparar();
    motor.ejecutar(crearSol("cmd_sl15a", "sol_r", "org_tec", 1, correccion({ contactoRol: "Tesorería" })));
    motor.ejecutar(decidirSol("cmd_sl15b", "sol_r", 1, "rechazada"));
    const antes = motor.estado();
    expect(motor.ejecutar(decidirSol("cmd_sl15c", "sol_r", 2, "aprobada"))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("histórica") });
    expect(motor.ejecutar(decidirSol("cmd_sl15d", "sol_r", 2, "rechazada", "Otro motivo"))).toMatchObject({ codigo: "regla-incumplida" });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.escrituras).toBe(2);
  });

  it("SL16. creador y decisor iguales: rechazo en el motor y en la propia regla", () => {
    const { motor } = preparar();
    motor.ejecutar(crearSol("cmd_sl16a", "sol_p", "org_tec", 1, CIERRE));
    expect(motor.ejecutar(decidirSol("cmd_sl16b", "sol_p", 1, "aprobada", null, "act_operacion"))).toMatchObject({ codigo: "sin-permiso" });
    // Defensa propia de la regla: una solicitud creada por el mismo actor que decide.
    const solicitud = { ...sol(motor, "sol_p"), creadaPor: "act_revisor" } as unknown as Solicitud;
    const ctx = {
      comando: decidirSol("cmd_sl16c", "sol_p", 1, "aprobada"),
      perfil: "revisor",
      estado: motor.estado(),
      hoy: HOY,
      instante: INSTANTE,
      buscar: () => solicitud,
      exigirVersion: () => null,
      rechazar: (codigo: string, detalle: string) => ({ ok: false, rechazo: { estado: "rechazado", codigo, detalle } }),
      aplicar: (...efectos: Copia[]) => ({ ok: true, efectos }),
    } as unknown as ContextoRegla<"decidir-solicitud">;
    expect(REGLAS_SOLICITUDES["decidir-solicitud"]!(ctx) as ResultadoRegla).toMatchObject({ ok: false, rechazo: { codigo: "sin-permiso" } });
  });

  it("SL17. actores no autorizados y Auditor sin escritura", () => {
    const { motor, registro } = preparar();
    for (const actor of ["act_revisor", "act_auditor"]) {
      expect(motor.ejecutar(crearSol(`cmd_sl17_${actor}`, "sol_x", "org_tec", 1, CIERRE, MOTIVO, actor))).toMatchObject({ codigo: "sin-permiso" });
    }
    motor.ejecutar(crearSol("cmd_sl17_ok", "sol_ok", "org_tec", 1, CIERRE));
    for (const actor of ["act_operacion", "act_auditor"]) {
      expect(motor.ejecutar(decidirSol(`cmd_sl17d_${actor}`, "sol_ok", 1, "aprobada", null, actor))).toMatchObject({ codigo: "sin-permiso" });
    }
    expect(registro.escrituras).toBe(1);
  });

  it("SL18. organización archivada: no se crean solicitudes y una pendiente no se puede aprobar; sí rechazar", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(crearSol("cmd_sl18a", "sol_x", "org_arch", 1, CIERRE))).toMatchObject({ codigo: "regla-incumplida", detalle: RECHAZO_ARCHIVADA });
    // Solicitud pendiente y, después, archivo de la organización.
    motor.ejecutar(crearSol("cmd_sl18b", "sol_pend", "org_tec", 1, correccion({ contactoRol: "Tesorería" })));
    motor.ejecutar(cmdOrg("cmd_sl18c", "archivar-organizacion", "org_tec", 1, {}));
    const archivada = org(motor, "org_tec");
    expect(motor.ejecutar(decidirSol("cmd_sl18d", "sol_pend", 1, "aprobada"))).toMatchObject({ codigo: "regla-incumplida", detalle: RECHAZO_ARCHIVADA });
    expect(motor.ejecutar(decidirSol("cmd_sl18e", "sol_pend", 1, "rechazada", "La organización se archivó")).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toBe(archivada);
    expect(solicitudesDeOrganizacion(motor.estado()!, "org_tec").map((s) => [s.id, s.decision.estado])).toEqual([["sol_pend", "rechazada"]]);
  });

  it("SL19. revisión desactualizada de la propia solicitud: conflicto", () => {
    const { motor } = preparar();
    motor.ejecutar(crearSol("cmd_sl19a", "sol_v", "org_tec", 1, CIERRE));
    expect(motor.ejecutar(decidirSol("cmd_sl19b", "sol_v", 2, "aprobada"))).toMatchObject({ codigo: "conflicto-version" });
  });
});

describe("Fase 2.5 · Doble envío, efectos parciales, eventos y consultas", () => {
  it("SL20. doble envío de crear y decidir: un solo efecto", () => {
    const { motor, registro } = preparar();
    const c = crearSol("cmd_sl20a", "sol_d", "org_tec", 1, correccion({ contactoRol: "Tesorería" }));
    const d = decidirSol("cmd_sl20b", "sol_d", 1, "aprobada");
    for (const p of [c, d]) {
      expect(motor.ejecutar(p).estado).toBe("aplicado");
      expect(motor.ejecutar(p)).toMatchObject({ repetido: true });
    }
    expect(org(motor, "org_tec").version).toBe(2);
    expect(motor.estado()!.eventos.map((e) => e.comandoId)).toEqual(["cmd_sl20a", "cmd_sl20b", "cmd_sl20b"]);
    expect(registro.escrituras).toBe(2);
  });

  it("SL21. sin efectos parciales: un rechazo de la aprobación deja intactas la solicitud y la organización", () => {
    const { motor, registro } = preparar();
    motor.ejecutar(crearSol("cmd_sl21a", "sol_e", "org_tec", 1, correccion({ contactoRol: "Tesorería" })));
    motor.ejecutar(cmdOrg("cmd_sl21b", "registrar-contacto", "org_tec", 1, { fecha: HOY })); // la organización cambia
    const antes = motor.estado()!;
    expect(motor.ejecutar(decidirSol("cmd_sl21c", "sol_e", 1, "aprobada")).estado).toBe("rechazado");
    esperarNegocioIntacto(motor.estado(), antes);
    expect(sol(motor, "sol_e").decision.estado).toBe("pendiente");
    expect(registro.escrituras).toBe(2);
  });

  it("SL22. consultas: por organización, por estado, cierres, ajustes pendientes y antecedentes", () => {
    const { motor } = preparar();
    motor.ejecutar(crearSol("cmd_q1", "sol_cierre", "org_tec", 1, CIERRE, "Trabajo entregado"));
    motor.ejecutar(decidirSol("cmd_q2", "sol_cierre", 1, "aprobada"));
    motor.ejecutar(crearSol("cmd_q3", "sol_ajuste", "org_tec", 2, correccion({ contactoRol: "Coordinación" }), "Cambió el rol"));
    motor.ejecutar(crearSol("cmd_q4", "sol_vec", "org_vecina", 1, correccion({ localidad: "Otra Localidad" })));
    motor.ejecutar(decidirSol("cmd_q5", "sol_vec", 1, "rechazada", "No corresponde"));
    const e = motor.estado()!;
    expect(solicitudesDeOrganizacion(e, "org_tec").map((s) => s.id)).toEqual(["sol_cierre", "sol_ajuste"]);
    expect(solicitudesPendientes(e).map((s) => s.id)).toEqual(["sol_ajuste"]);
    expect(solicitudesAprobadas(e).map((s) => s.id)).toEqual(["sol_cierre"]);
    expect(solicitudesRechazadas(e).map((s) => s.id)).toEqual(["sol_vec"]);
    expect(cierresConfirmados(e).map((s) => s.id)).toEqual(["sol_cierre"]);
    expect(ajustesPendientes(e).map((s) => s.id)).toEqual(["sol_ajuste"]);
    const ant = antecedentesDeSolicitud(e, "sol_cierre");
    expect(ant.solicitud?.decision.estado).toBe("aprobada");
    expect(ant.eventos.map((ev) => ev.efecto)).toEqual(["Solicitud de cierre (paso a Finalizado) pendiente", "Cierre aprobado", "Cierre aplicado: paso a Finalizado"]);
    expect(validarV2(e, HOY).ok).toBe(true);
  });

  it("SL23. el registro de reglas del motor cubre todos los tipos de comando del modelo", () => {
    expect(TIPOS_COMANDO.filter((t) => !REGLAS[t])).toEqual([]);
  });
});

describe("Fase 2.5 · Casos de aceptación", () => {
  it("CASO A. corrección autorizada", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    // 1. Operación crea la corrección. 2. El registro confirmado no cambia.
    expect(motor.ejecutar(crearSol("cmd_a1", "sol_a", "org_tec", 1, correccion({ contactoRol: "Secretaría de Finanzas" }))).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toBe(antes);
    // 3. El Revisor la aprueba.
    expect(motor.ejecutar(decidirSol("cmd_a2", "sol_a", 1, "aprobada", "Confirmado por teléfono")).estado).toBe("aplicado");
    // 4. Solo cambian los campos solicitados.
    expect(org(motor, "org_tec")).toEqual({ ...antes, contactoRol: "Secretaría de Finanzas", version: 2 });
    // 5. El historial conserva el valor anterior y el nuevo. 6. Con el motivo original de la corrección.
    const ev = antecedentesDeSolicitud(motor.estado()!, "sol_a").eventos.find((e) => e.entidad.tipo === "organizacion")!;
    expect((ev.estadoAnterior as Organizacion).contactoRol).toBe("Presidencia");
    expect((ev.estadoNuevo as Organizacion).contactoRol).toBe("Secretaría de Finanzas");
    expect(ev.motivo).toBe(MOTIVO);
    expect(ev.motivo).not.toBe("Confirmado por teléfono");
  });

  it("CASO B. corrección rechazada", () => {
    const { motor } = preparar();
    const antes = org(motor, "org_tec");
    motor.ejecutar(crearSol("cmd_b1", "sol_b", "org_tec", 1, correccion({ localidad: "Otra Localidad" })));
    expect(motor.ejecutar(decidirSol("cmd_b2", "sol_b", 1, "rechazada", "La localidad registrada es correcta")).estado).toBe("aplicado");
    expect(sol(motor, "sol_b").decision.motivo).toBe("La localidad registrada es correcta");
    expect(org(motor, "org_tec")).toBe(antes);
    expect(motor.ejecutar(decidirSol("cmd_b3", "sol_b", 2, "aprobada"))).toMatchObject({ codigo: "regla-incumplida" });
    expect(org(motor, "org_tec")).toBe(antes);
  });

  it("CASO C. cierre y ajuste", () => {
    const { motor } = preparar();
    // 1. En Trabajo en curso. 2. Operación pide el cierre. 3. La etapa no cambia mientras está pendiente.
    expect(org(motor, "org_tec").etapa).toBe("trabajo-en-curso");
    motor.ejecutar(crearSol("cmd_c1", "sol_cierre", "org_tec", 1, CIERRE, "Trabajo entregado y aprobado"));
    expect(org(motor, "org_tec").etapa).toBe("trabajo-en-curso");
    // 4. El Revisor aprueba. 5. Finalizado.
    motor.ejecutar(decidirSol("cmd_c2", "sol_cierre", 1, "aprobada"));
    expect(org(motor, "org_tec")).toMatchObject({ etapa: "finalizado", version: 2 });
    // 6. Operación pide un ajuste. 7. Queda pendiente sin modificar la organización.
    const cerrada = org(motor, "org_tec");
    expect(motor.ejecutar(crearSol("cmd_c3", "sol_ajuste", "org_tec", 2, correccion({ contactoRol: "Consejo Directivo" }), "Cambió el rol de contacto")).estado).toBe("aplicado");
    expect(org(motor, "org_tec")).toBe(cerrada);
    expect(ajustesPendientes(motor.estado()!).map((s) => s.id)).toEqual(["sol_ajuste"]);
    expect(cierresConfirmados(motor.estado()!).map((s) => s.id)).toEqual(["sol_cierre"]);
  });

  it("CASO D. conflicto de revisión del registro objetivo", () => {
    const { motor, registro } = preparar();
    // 1. Solicitud sobre la versión 1.
    motor.ejecutar(crearSol("cmd_d1", "sol_d", "org_tec", 1, correccion({ contactoRol: "Tesorería" })));
    // 2. La organización cambia por una operación autorizada (versión 2).
    motor.ejecutar(cmdOrg("cmd_d2", "cambiar-etapa", "org_tec", 1, { etapa: "en-pausa" }));
    const antes = motor.estado();
    // 3 y 4. Aprobar la solicitud anterior: conflicto explícito.
    expect(motor.ejecutar(decidirSol("cmd_d3", "sol_d", 1, "aprobada"))).toMatchObject({
      estado: "rechazado",
      codigo: "conflicto-version",
      conflicto: { versionEsperada: 1, versionActual: 2 },
    });
    // 5. Ningún dato confirmado cambia.
    esperarNegocioIntacto(motor.estado(), antes);
    expect(org(motor, "org_tec")).toMatchObject({ etapa: "en-pausa", contactoRol: "Presidencia" });
    expect(sol(motor, "sol_d").decision.estado).toBe("pendiente");
    expect(registro.escrituras).toBe(2);
  });

  it("CASO E. fallo de persistencia al aprobar y reintento con el mismo id", () => {
    const { motor, adaptador } = preparar();
    motor.ejecutar(crearSol("cmd_e1", "sol_e", "org_tec", 1, CIERRE, "Trabajo entregado"));
    const antes = motor.estado()!;
    const guardadoAntes = adaptador.crudo();
    // 1 y 2. La aprobación falla al guardar. 3. Solicitud y organización intactas.
    adaptador.fallarProximas(1);
    expect(motor.ejecutar(decidirSol("cmd_e2", "sol_e", 1, "aprobada")).estado).toBe("fallo-persistencia");
    esperarNegocioIntacto(motor.estado(), antes);
    expect(adaptador.crudo()).toBe(guardadoAntes);
    expect(sol(motor, "sol_e").decision.estado).toBe("pendiente");
    expect(org(motor, "org_tec").etapa).toBe("trabajo-en-curso");
    // 4. Reintento con el mismo id. 5. Se aplica una sola vez.
    expect(motor.ejecutar(decidirSol("cmd_e2", "sol_e", 1, "aprobada")).estado).toBe("aplicado");
    expect(motor.ejecutar(decidirSol("cmd_e2", "sol_e", 1, "aprobada"))).toMatchObject({ repetido: true });
    const final = JSON.parse(adaptador.crudo()!) as PersistenciaV2;
    expect(final.eventos.filter((ev) => ev.comandoId === "cmd_e2")).toHaveLength(2); // solicitud + organización
    expect(final.comandosAplicados.filter((a) => a.comando.id === "cmd_e2")).toHaveLength(1);
    expect(final.organizaciones.find((o) => o.id === "org_tec")).toMatchObject({ etapa: "finalizado", version: 2 });
  });
});
