/**
 * Fase 2.4 · Propuestas comerciales y revisiones, con las reglas REALES del motor.
 * Reloj fijo (2026-12-04T15:00Z, mediodía en Montevideo) y datos sintéticos aislados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  conteoPorEtapa,
  decisionesHistoricas,
  estadoPropuesta,
  historialDeRegistro,
  propuestasDeOrganizacion,
  revisionesDePropuesta,
} from "@/lib/consultas";
import { estadoVacio } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import { idRevisionDe, REGLAS_PROPUESTAS } from "@/motor/reglasPropuestas";
import { relojFijo } from "@/motor/reloj";
import type { ContextoRegla, ResultadoRegla } from "@/motor/tipos";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";
import { adaptadorEnMemoria, esperarNegocioIntacto } from "./apoyoMotor";
import { HOY, propuestaRechazadaAislada, type Copia } from "./fixtures";

const INSTANTE = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(INSTANTE);

let ids = 0;
const generarIdEvento = () => `evt_prp_${++ids}` as const;
beforeEach(() => {
  ids = 0;
});

const ORG = (id: string, extra: Partial<Organizacion> = {}): Organizacion => ({
  id: id as Organizacion["id"],
  version: 1,
  nombre: `Organización comercial ${id}`,
  tipo: "sindicato",
  localidad: "Localidad Ficticia",
  contactoRol: "Secretaría de Formación",
  areaTrabajo: "formacion",
  etapa: "consulta",
  fechaUltimoContacto: "2026-12-01",
  creadaEn: "2026-10-01T12:00:00.000Z",
  archivadaEn: null,
  ...extra,
});

const PENDIENTE = { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null } as const;

/** org_act (activa), org_arch (archivada) y prp_pend (revisión 1 pendiente) sobre org_act y prp_arch sobre org_arch. */
function base(): PersistenciaV2 {
  const propuesta = (id: string, orgId: string): PropuestaComercial =>
    ({
      id,
      version: 1,
      organizacionId: orgId,
      creadaPor: "act_operacion",
      creadaEn: "2026-11-01T12:00:00.000Z",
      revisiones: [
        {
          id: `rpc_${id.slice(4)}_1`,
          numero: 1,
          revisionAnteriorId: null,
          importe: { moneda: "UYU", centesimos: 5000000 },
          creadaPor: "act_operacion",
          creadaEn: "2026-11-01T12:00:00.000Z",
          decision: PENDIENTE,
        },
      ],
    }) as PropuestaComercial;
  return {
    ...estadoVacio(),
    organizaciones: [ORG("org_act", { etapa: "propuesta-enviada" }), ORG("org_arch", { archivadaEn: "2026-11-15T12:00:00.000Z" })],
    propuestas: [propuesta("prp_pend", "org_act"), propuesta("prp_arch", "org_arch")],
  };
}

function preparar(inicial: PersistenciaV2 = base()) {
  const { adaptador, registro } = adaptadorEnMemoria(inicial);
  const motor: Motor = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento });
  return { motor, adaptador, registro };
}

const cmd = (id: string, tipo: string, entidad: Copia, revisionEsperada: number, datos: Copia, actor = "act_operacion"): Copia => ({
  id,
  tipo,
  entidad,
  actor,
  instante: INSTANTE,
  revisionEsperada,
  datos,
});
const UYU = (pesos: number) => ({ moneda: "UYU", centesimos: pesos * 100 });
const crear = (id: string, prp: string, orgId: string, importe: Copia = UYU(85000), actor?: string) =>
  cmd(id, "crear-propuesta", { tipo: "propuesta", id: prp }, 0, { organizacionId: orgId, importe }, actor);
const revisar = (id: string, prp: string, v: number, importe: Copia = UYU(90000), actor?: string) =>
  cmd(id, "crear-revision-propuesta", { tipo: "propuesta", id: prp }, v, { importe }, actor);
const decidir = (id: string, prp: string, v: number, revisionId: string, estado: string, motivo: string | null = null, actor = "act_revisor") =>
  cmd(id, "registrar-decision-comercial", { tipo: "propuesta", id: prp }, v, { revisionId, estado, motivo }, actor);

const prp = (m: Motor, id: string) => m.estado()!.propuestas.find((p) => p.id === id)!;

describe("Fase 2.4 · Crear propuesta comercial", () => {
  it("PC1. creación válida: revisión 1 pendiente, creador registrado, importe en centésimos y evento", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_pc1", "prp_nueva", "org_act")).estado).toBe("aplicado");
    expect(prp(motor, "prp_nueva")).toEqual({
      id: "prp_nueva",
      version: 1,
      organizacionId: "org_act",
      creadaPor: "act_operacion",
      creadaEn: INSTANTE,
      revisiones: [
        {
          id: "rpc_pc1",
          numero: 1,
          revisionAnteriorId: null,
          importe: { moneda: "UYU", centesimos: 8500000 },
          creadaPor: "act_operacion",
          creadaEn: INSTANTE,
          decision: PENDIENTE,
        },
      ],
    });
    expect(idRevisionDe("cmd_pc1")).toBe("rpc_pc1");
    expect(motor.estado()!.eventos).toMatchObject([{ entidad: { tipo: "propuesta", id: "prp_nueva" }, versionAnterior: 0, estadoAnterior: null }]);
    expect(motor.estado()!.comandosAplicados[0].comando.datos).toEqual({ organizacionId: "org_act", importe: UYU(85000) });
    expect(registro.escrituras).toBe(1);
    expect(validarV2(motor.estado(), HOY).ok).toBe(true);
  });

  it("PC2. organización inexistente", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_pc2", "prp_nueva", "org_fantasma"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("PC3. organización archivada: sin nuevas operaciones comerciales", () => {
    const { motor, registro } = preparar();
    const rechazo = { codigo: "regla-incumplida", detalle: RECHAZO_ARCHIVADA };
    expect(motor.ejecutar(crear("cmd_pc3a", "prp_nueva", "org_arch"))).toMatchObject(rechazo);
    expect(motor.ejecutar(decidir("cmd_pc3b", "prp_arch", 1, "rpc_arch_1", "aceptada"))).toMatchObject(rechazo);
    expect(registro.intentos).toBe(0);
  });

  it("PC4. identificador de propuesta duplicado", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_pc4", "prp_pend", "org_act"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("PC5. importe inválido según el modelo; sin importe (null) es válido", () => {
    const { motor, registro } = preparar();
    const invalidos: Copia[] = [
      { moneda: "UYU", centesimos: 10.5 },
      { moneda: "UYU", centesimos: -100 },
      { moneda: "USD", centesimos: 100 },
      { centesimos: 100 },
      { moneda: "UYU", centesimos: Number.MAX_SAFE_INTEGER + 1 },
      "85000",
    ];
    invalidos.forEach((importe, i) => {
      expect(motor.ejecutar(crear(`cmd_pc5_${i}`, "prp_nueva", "org_act", importe))).toMatchObject({ codigo: "datos-invalidos" });
    });
    expect(registro.intentos).toBe(0);
    expect(motor.ejecutar(crear("cmd_pc5_null", "prp_nueva", "org_act", null)).estado).toBe("aplicado");
    expect(prp(motor, "prp_nueva").revisiones[0].importe).toBeNull();
  });

  it("PC6. crear o decidir una propuesta no cambia la etapa ni ningún otro registro", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    motor.ejecutar(crear("cmd_pc6a", "prp_nueva", "org_act"));
    motor.ejecutar(decidir("cmd_pc6b", "prp_nueva", 1, "rpc_pc6a", "aceptada"));
    motor.ejecutar(decidir("cmd_pc6c", "prp_pend", 1, "rpc_pend_1", "rechazada", "Sin presupuesto"));
    const despues = motor.estado()!;
    expect(despues.organizaciones).toEqual(antes.organizaciones);
    expect(despues.solicitudes).toEqual(antes.solicitudes);
    expect(conteoPorEtapa(despues)).toEqual(conteoPorEtapa(antes));
    expect(despues.eventos.every((e) => e.entidad.tipo === "propuesta")).toBe(true);
  });
});

describe("Fase 2.4 · Decisiones comerciales", () => {
  it("PC7. decisión válida: fecha, decisor y decisión registrados; evento", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(decidir("cmd_pc7", "prp_pend", 1, "rpc_pend_1", "aceptada", "Conforme con el alcance")).estado).toBe("aplicado");
    expect(prp(motor, "prp_pend")).toMatchObject({ version: 2 });
    expect(prp(motor, "prp_pend").revisiones[0].decision).toEqual({
      estado: "aceptada",
      registradaPor: "act_revisor",
      registradaEn: INSTANTE,
      motivo: "Conforme con el alcance",
    });
    expect(motor.estado()!.eventos.at(-1)).toMatchObject({ efecto: "Revisión 1 aceptada", actor: "act_revisor", perfil: "revisor" });
  });

  it("PC8. actores no autorizados: solo Operación crea y revisa; solo Revisor decide; Auditor nada", () => {
    const { motor, registro } = preparar(propuestaRechazadaAislada());
    const r = { codigo: "sin-permiso" };
    expect(motor.ejecutar(crear("cmd_pc8a", "prp_x", "org_cooperativa_aislada", UYU(1), "act_revisor"))).toMatchObject(r);
    expect(motor.ejecutar(crear("cmd_pc8b", "prp_x", "org_cooperativa_aislada", UYU(1), "act_auditor"))).toMatchObject(r);
    expect(motor.ejecutar(revisar("cmd_pc8c", "prp_aislada", 1, UYU(1), "act_revisor"))).toMatchObject(r);
    expect(motor.ejecutar(revisar("cmd_pc8d", "prp_aislada", 1, UYU(1), "act_auditor"))).toMatchObject(r);
    expect(motor.ejecutar(revisar("cmd_pc8e", "prp_aislada", 1)).estado).toBe("aplicado");
    expect(motor.ejecutar(decidir("cmd_pc8f", "prp_aislada", 2, "rpc_pc8e", "aceptada", null, "act_operacion"))).toMatchObject(r);
    expect(motor.ejecutar(decidir("cmd_pc8g", "prp_aislada", 2, "rpc_pc8e", "aceptada", null, "act_auditor"))).toMatchObject(r);
    expect(registro.escrituras).toBe(1);
  });

  it("PC9. creador y decisor iguales: el motor lo rechaza (permiso) y la regla también lo impide por sí misma", () => {
    // En el motor, el creador (Operación) no tiene permiso para decidir.
    const { motor } = preparar();
    expect(motor.ejecutar(decidir("cmd_pc9", "prp_pend", 1, "rpc_pend_1", "aceptada", null, "act_operacion"))).toMatchObject({
      codigo: "sin-permiso",
    });
    // Defensa propia de la regla: una revisión creada por el mismo actor que decide.
    const propuesta = { ...base().propuestas[0] };
    const revisiones = [{ ...propuesta.revisiones[0], creadaPor: "act_revisor" as const }];
    const estado = { ...base(), propuestas: [{ ...propuesta, revisiones }] };
    const comando = decidir("cmd_pc9b", "prp_pend", 1, "rpc_pend_1", "aceptada");
    const ctx = {
      comando,
      perfil: "revisor",
      estado,
      hoy: HOY,
      instante: INSTANTE,
      buscar: (ref: Copia) => [...estado.organizaciones, ...estado.propuestas].find((r) => r.id === ref.id),
      exigirVersion: () => null,
      rechazar: (codigo: string, detalle: string) => ({ ok: false, rechazo: { estado: "rechazado", codigo, detalle } }),
      aplicar: (...efectos: Copia[]) => ({ ok: true, efectos }),
    } as unknown as ContextoRegla<"registrar-decision-comercial">;
    const r = REGLAS_PROPUESTAS["registrar-decision-comercial"]!(ctx) as ResultadoRegla;
    expect(r).toMatchObject({ ok: false, rechazo: { codigo: "sin-permiso" } });
  });

  it("PC10. transiciones inválidas: decidir dos veces, revisar una pendiente o una aceptada", () => {
    const { motor, registro } = preparar();
    const regla = { codigo: "regla-incumplida" };
    expect(motor.ejecutar(revisar("cmd_pc10a", "prp_pend", 1))).toMatchObject(regla); // pendiente
    motor.ejecutar(decidir("cmd_pc10b", "prp_pend", 1, "rpc_pend_1", "aceptada"));
    expect(motor.ejecutar(decidir("cmd_pc10c", "prp_pend", 2, "rpc_pend_1", "rechazada"))).toMatchObject(regla); // ya aceptada
    expect(motor.ejecutar(revisar("cmd_pc10d", "prp_pend", 2))).toMatchObject(regla); // aceptada: final
    expect(motor.ejecutar(decidir("cmd_pc10e", "prp_pend", 2, "rpc_pend_1", "pendiente"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.escrituras).toBe(1);
  });

  it("PC11. una revisión rechazada no pasa directamente a aceptada", () => {
    const { motor, registro } = preparar(propuestaRechazadaAislada());
    const antes = motor.estado();
    expect(motor.ejecutar(decidir("cmd_pc11", "prp_aislada", 1, "rpc_aislada_1", "aceptada"))).toMatchObject({
      codigo: "regla-incumplida",
      detalle: expect.stringContaining("histórica"),
    });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.intentos).toBe(0);
  });

  it("PC12. el motivo de rechazo se conserva; también puede omitirse (null)", () => {
    const { motor } = preparar();
    motor.ejecutar(decidir("cmd_pc12a", "prp_pend", 1, "rpc_pend_1", "rechazada", "Fuera de plazo"));
    expect(prp(motor, "prp_pend").revisiones[0].decision.motivo).toBe("Fuera de plazo");
    motor.ejecutar(revisar("cmd_pc12b", "prp_pend", 2));
    motor.ejecutar(decidir("cmd_pc12c", "prp_pend", 3, "rpc_pc12b", "rechazada"));
    expect(prp(motor, "prp_pend").revisiones.map((r) => r.decision.motivo)).toEqual(["Fuera de plazo", null]);
  });

  it("PC13. referencia a una revisión inexistente", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(decidir("cmd_pc13", "prp_pend", 1, "rpc_no_existe", "aceptada"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(decidir("cmd_pc13b", "prp_pend", 1, "rpc_arch_1", "aceptada"))).toMatchObject({ codigo: "datos-invalidos" }); // de otra propuesta
    expect(registro.intentos).toBe(0);
  });
});

describe("Fase 2.4 · Revisiones y antecedentes", () => {
  it("PC14. nueva revisión vinculada: número siguiente, revisión anterior, creador y decisión pendiente", () => {
    const { motor } = preparar(propuestaRechazadaAislada());
    expect(motor.ejecutar(revisar("cmd_pc14", "prp_aislada", 1, UYU(95000))).estado).toBe("aplicado");
    expect(prp(motor, "prp_aislada").revisiones[1]).toEqual({
      id: "rpc_pc14",
      numero: 2,
      revisionAnteriorId: "rpc_aislada_1",
      importe: UYU(95000),
      creadaPor: "act_operacion",
      creadaEn: INSTANTE,
      decision: PENDIENTE,
    });
    expect(estadoPropuesta(prp(motor, "prp_aislada"))).toEqual({ propuestaId: "prp_aislada", numeroVigente: 2, estado: "pendiente" });
  });

  it("PC15. decisiones e importes históricos intactos tras revisiones y decisiones posteriores", () => {
    const { motor } = preparar(propuestaRechazadaAislada());
    const original = structuredClone(propuestaRechazadaAislada().propuestas[0].revisiones[0]);
    motor.ejecutar(revisar("cmd_pc15a", "prp_aislada", 1, UYU(100000)));
    motor.ejecutar(decidir("cmd_pc15b", "prp_aislada", 2, "rpc_pc15a", "rechazada", "Sigue alto"));
    motor.ejecutar(revisar("cmd_pc15c", "prp_aislada", 3, UYU(80000)));
    motor.ejecutar(decidir("cmd_pc15d", "prp_aislada", 4, "rpc_pc15c", "aceptada"));
    const revs = prp(motor, "prp_aislada").revisiones;
    expect(revs[0]).toEqual(original);
    expect(revs.map((r) => [r.numero, r.importe?.centesimos, r.decision.estado])).toEqual([
      [1, 12000000, "rechazada"],
      [2, 10000000, "rechazada"],
      [3, 8000000, "aceptada"],
    ]);
  });

  it("PC16. los antecedentes confirmados no se pueden modificar por ninguna vía de comando", () => {
    const { motor, registro } = preparar(propuestaRechazadaAislada());
    const antes = motor.estado();
    // Volver a decidir una revisión histórica, con otro motivo o con la misma decisión.
    expect(motor.ejecutar(decidir("cmd_pc16a", "prp_aislada", 1, "rpc_aislada_1", "rechazada", "Otro motivo"))).toMatchObject({
      codigo: "regla-incumplida",
    });
    // La edición de organizaciones no admite tocar propuestas.
    expect(
      motor.ejecutar(cmd("cmd_pc16b", "editar-organizacion", { tipo: "organizacion", id: "org_cooperativa_aislada" }, 1, { campos: { propuestas: [] } })),
    ).toMatchObject({ codigo: "datos-invalidos" });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.intentos).toBe(0);
  });

  it("PC17. revisión desactualizada: conflicto al decidir y al revisar", () => {
    const { motor } = preparar(propuestaRechazadaAislada());
    motor.ejecutar(revisar("cmd_pc17a", "prp_aislada", 1)); // propuesta en versión 2
    const antes = motor.estado();
    expect(motor.ejecutar(decidir("cmd_pc17b", "prp_aislada", 1, "rpc_pc17a", "aceptada"))).toMatchObject({
      codigo: "conflicto-version",
      conflicto: { versionEsperada: 1, versionActual: 2 },
    });
    expect(motor.ejecutar(revisar("cmd_pc17c", "prp_aislada", 1))).toMatchObject({ codigo: "conflicto-version" });
    esperarNegocioIntacto(motor.estado(), antes);
  });
});

describe("Fase 2.4 · Doble envío, persistencia y consultas", () => {
  it("PC18. doble envío de crear, revisar y decidir: un solo efecto y un solo evento por comando", () => {
    const { motor, registro } = preparar();
    const pasos = [
      crear("cmd_pc18a", "prp_nueva", "org_act"),
      decidir("cmd_pc18b", "prp_nueva", 1, "rpc_pc18a", "rechazada"),
      revisar("cmd_pc18c", "prp_nueva", 2),
    ];
    for (const p of pasos) {
      expect(motor.ejecutar(p).estado).toBe("aplicado");
      expect(motor.ejecutar(p)).toMatchObject({ repetido: true });
    }
    expect(prp(motor, "prp_nueva").revisiones).toHaveLength(2);
    expect(motor.estado()!.eventos.map((e) => e.comandoId)).toEqual(["cmd_pc18a", "cmd_pc18b", "cmd_pc18c"]);
    expect(registro.escrituras).toBe(3);
  });

  it("PC19. fallo de persistencia: estado intacto; el reintento con el mismo id crea la misma revisión una vez", () => {
    const { motor, adaptador } = preparar();
    const antes = motor.estado();
    adaptador.fallarProximas(1);
    expect(motor.ejecutar(crear("cmd_pc19", "prp_nueva", "org_act")).estado).toBe("fallo-persistencia");
    esperarNegocioIntacto(motor.estado(), antes);
    expect(JSON.parse(adaptador.crudo()!)).toEqual(base());
    expect(motor.ejecutar(crear("cmd_pc19", "prp_nueva", "org_act")).estado).toBe("aplicado");
    expect(prp(motor, "prp_nueva").revisiones.map((r) => r.id)).toEqual(["rpc_pc19"]);
  });

  it("PC20. sin efectos ni eventos duplicados tras fallos, reintentos, dobles envíos y recarga", () => {
    const { motor, adaptador } = preparar(propuestaRechazadaAislada());
    adaptador.fallarProximas(1);
    motor.ejecutar(revisar("cmd_pc20", "prp_aislada", 1));
    motor.ejecutar(revisar("cmd_pc20", "prp_aislada", 1));
    motor.ejecutar(revisar("cmd_pc20", "prp_aislada", 1));
    crearMotor({ adaptador, reloj: RELOJ, generarIdEvento }).ejecutar(revisar("cmd_pc20", "prp_aislada", 1));
    const final = JSON.parse(adaptador.crudo()!) as PersistenciaV2;
    expect(final.propuestas[0].revisiones.map((r) => r.numero)).toEqual([1, 2]);
    expect(final.eventos).toHaveLength(1);
    expect(final.comandosAplicados.map((a) => a.comando.id)).toEqual(["cmd_pc20"]);
  });

  it("PC21. consultas de propuestas, revisiones, decisión vigente e historial (también de archivadas)", () => {
    const { motor } = preparar();
    motor.ejecutar(crear("cmd_pc21a", "prp_otra", "org_act", UYU(60000)));
    motor.ejecutar(decidir("cmd_pc21b", "prp_pend", 1, "rpc_pend_1", "rechazada", "Plazos"));
    motor.ejecutar(revisar("cmd_pc21c", "prp_pend", 2, UYU(45000)));
    const e = motor.estado()!;
    expect(propuestasDeOrganizacion(e, "org_act").map((p) => p.id)).toEqual(["prp_pend", "prp_otra"]);
    expect(propuestasDeOrganizacion(e, "org_arch").map((p) => p.id)).toEqual(["prp_arch"]); // antecedentes de archivada
    expect(revisionesDePropuesta(e, "prp_pend").map((r) => r.id)).toEqual(["rpc_pend_1", "rpc_pc21c"]);
    expect(revisionesDePropuesta(e, "prp_inexistente")).toEqual([]);
    expect(estadoPropuesta(prp(motor, "prp_pend"))).toEqual({ propuestaId: "prp_pend", numeroVigente: 2, estado: "pendiente" });
    expect(decisionesHistoricas(prp(motor, "prp_pend"))).toMatchObject([
      { numero: 1, estado: "rechazada", motivo: "Plazos", registradaPor: "act_revisor", importe: UYU(50000) },
      { numero: 2, revisionAnteriorId: "rpc_pend_1", estado: "pendiente", motivo: null, importe: UYU(45000) },
    ]);
    expect(historialDeRegistro(e, { tipo: "propuesta", id: "prp_pend" }).map((ev) => ev.efecto)).toEqual([
      "Revisión 1 rechazada",
      "Revisión 2 creada a partir de la revisión 1",
    ]);
  });
});

describe("Fase 2.4 · Caso de aceptación: propuesta rechazada y nueva revisión", () => {
  it("AC. el rechazo histórico se conserva y la nueva revisión sigue su propio flujo", () => {
    const { motor, registro } = preparar(propuestaRechazadaAislada());

    // 1. Existe una propuesta con una decisión de rechazo registrada.
    const inicial = motor.estado()!;
    const rechazoOriginal = structuredClone(inicial.propuestas[0].revisiones[0]);
    expect(rechazoOriginal.decision).toMatchObject({ estado: "rechazada", motivo: "Excede el presupuesto anual de la organización" });

    // 2 y 3. Convertirla directamente en aceptada: rechazo sin tocar el estado ni escribir.
    expect(motor.ejecutar(decidir("cmd_ac_directa", "prp_aislada", 1, "rpc_aislada_1", "aceptada"))).toMatchObject({
      estado: "rechazado",
      codigo: "regla-incumplida",
    });
    esperarNegocioIntacto(motor.estado(), inicial);
    expect(registro.intentos).toBe(0);

    // 4. Nueva revisión vinculada a la anterior.
    expect(motor.ejecutar(revisar("cmd_ac_revision", "prp_aislada", 1, UYU(98000))).estado).toBe("aplicado");
    const revs = prp(motor, "prp_aislada").revisiones;
    expect(revs[1]).toMatchObject({ id: "rpc_ac_revision", numero: 2, revisionAnteriorId: "rpc_aislada_1", decision: PENDIENTE });

    // 5. La revisión sigue su flujo autorizado: el Revisor (distinto del creador) la acepta.
    expect(motor.ejecutar(decidir("cmd_ac_acepta", "prp_aislada", 2, "rpc_ac_revision", "aceptada")).estado).toBe("aplicado");
    const final = prp(motor, "prp_aislada");
    expect(final.revisiones[1].decision).toMatchObject({ estado: "aceptada", registradaPor: "act_revisor" });
    expect(final.revisiones[1].creadaPor).not.toBe(final.revisiones[1].decision.registradaPor);

    // 6, 7 y 8. Decisión, motivo e importe históricos intactos.
    expect(final.revisiones[0]).toEqual(rechazoOriginal);
    expect(final.revisiones[0].decision.motivo).toBe("Excede el presupuesto anual de la organización");
    expect(final.revisiones[0].importe).toEqual(UYU(120000));
    expect(estadoPropuesta(final)).toEqual({ propuestaId: "prp_aislada", numeroVigente: 2, estado: "aceptada" });

    // 9. El historial identifica ambas revisiones y sus decisiones.
    expect(decisionesHistoricas(final).map((d) => [d.revisionId, d.numero, d.estado, d.importe?.centesimos])).toEqual([
      ["rpc_aislada_1", 1, "rechazada", 12000000],
      ["rpc_ac_revision", 2, "aceptada", 9800000],
    ]);
    expect(historialDeRegistro(motor.estado()!, { tipo: "propuesta", id: "prp_aislada" }).map((e) => e.efecto)).toEqual([
      "Revisión 2 creada a partir de la revisión 1",
      "Revisión 2 aceptada",
    ]);
    expect(validarV2(motor.estado(), HOY).ok).toBe(true);
  });
});
