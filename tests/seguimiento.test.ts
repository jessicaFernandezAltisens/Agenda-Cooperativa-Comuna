/**
 * Fase 2.3 · Etapas, seguimiento y registro de contacto, con las reglas REALES del motor.
 * Reloj fijo: 2026-12-04T15:00Z = mediodía del 4 de diciembre en Montevideo (HOY). Datos sintéticos aislados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { EtapaId } from "@/config/etapas";
import {
  cantidadSinContacto,
  conteoPorEtapa,
  organizacionesActivas,
  organizacionesPorEtapa,
  organizacionesSinContacto,
  seguimientoActivas,
} from "@/lib/consultas";
import { diasEntre, diasSinContacto, estadoContacto } from "@/lib/seguimiento";
import { estadoVacio } from "@/lib/storage";
import { crearMotor, type Motor } from "@/motor/motor";
import { RECHAZO_ARCHIVADA } from "@/motor/reglasOrganizaciones";
import { hoyDe, relojFijo, type Reloj } from "@/motor/reloj";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria, esperarNegocioIntacto } from "./apoyoMotor";
import { copiaV2, federacionLitoral, HOY, type Copia } from "./fixtures";

const INSTANTE = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(INSTANTE);

let ids = 0;
const generarIdEvento = () => `evt_seg_${++ids}` as const;
beforeEach(() => {
  ids = 0;
});

/** Fecha `n` días de calendario antes de `desde`. */
function haceDias(n: number, desde = HOY): string {
  const [a, m, d] = desde.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d - n)).toISOString().slice(0, 10);
}

function org(id: string, etapa: EtapaId, fechaUltimoContacto = HOY, extra: Partial<Organizacion> = {}): Organizacion {
  return {
    id: id as Organizacion["id"],
    version: 1,
    nombre: `Organización de prueba ${id}`,
    tipo: "organizacion-social",
    localidad: "Localidad Ficticia",
    contactoRol: "Coordinación",
    areaTrabajo: "formacion",
    etapa,
    fechaUltimoContacto,
    creadaEn: "2026-01-01T12:00:00.000Z",
    archivadaEn: null,
    ...extra,
  };
}

const estadoCon = (...organizaciones: Organizacion[]): PersistenciaV2 => ({ ...estadoVacio(), organizaciones });

function preparar(inicial: PersistenciaV2, reloj: Reloj = RELOJ) {
  const { adaptador, registro } = adaptadorEnMemoria(inicial);
  const motor: Motor = crearMotor({ adaptador, reloj, generarIdEvento });
  return { motor, adaptador, registro };
}

const comando = (id: string, tipo: string, orgId: string, revisionEsperada: number, datos: Copia, actor = "act_operacion"): Copia => ({
  id,
  tipo,
  entidad: { tipo: "organizacion", id: orgId },
  actor,
  instante: INSTANTE,
  revisionEsperada,
  datos,
});
const etapa = (id: string, orgId: string, v: number, e: string, actor?: string) => comando(id, "cambiar-etapa", orgId, v, { etapa: e }, actor);
const contacto = (id: string, orgId: string, v: number, fecha = HOY, actor?: string) =>
  comando(id, "registrar-contacto", orgId, v, { fecha }, actor);

const buscar = (m: Motor, id: string) => m.estado()!.organizaciones.find((o) => o.id === id)!;

describe("Fase 2.3 · Cambiar etapa", () => {
  it("S1. cambios permitidos encadenados: Consulta → Propuesta enviada → Trabajo en curso → Consulta", () => {
    const { motor } = preparar(estadoCon(org("org_s1", "consulta")));
    expect(motor.ejecutar(etapa("cmd_s1a", "org_s1", 1, "propuesta-enviada")).estado).toBe("aplicado");
    expect(motor.ejecutar(etapa("cmd_s1b", "org_s1", 2, "trabajo-en-curso")).estado).toBe("aplicado");
    expect(motor.ejecutar(etapa("cmd_s1c", "org_s1", 3, "consulta")).estado).toBe("aplicado");
    expect(buscar(motor, "org_s1")).toMatchObject({ etapa: "consulta", version: 4 });
    expect(motor.estado()!.eventos.map((e) => e.efecto)).toEqual([
      "Etapa: Consulta → Propuesta enviada",
      "Etapa: Propuesta enviada → Trabajo en curso",
      "Etapa: Trabajo en curso → Consulta",
    ]);
  });

  it("S2. paso a En pausa desde todas las demás etapas", () => {
    for (const desde of ["consulta", "propuesta-enviada", "trabajo-en-curso", "finalizado"] as EtapaId[]) {
      const { motor } = preparar(estadoCon(org("org_s2", desde)));
      expect(motor.ejecutar(etapa(`cmd_s2_${desde}`, "org_s2", 1, "en-pausa")).estado).toBe("aplicado");
      expect(buscar(motor, "org_s2").etapa).toBe("en-pausa");
    }
  });

  it("S3. salida de Finalizado hacia cualquier otra etapa", () => {
    for (const hacia of ["consulta", "propuesta-enviada", "trabajo-en-curso", "en-pausa"]) {
      const { motor } = preparar(estadoCon(org("org_s3", "finalizado")));
      expect(motor.ejecutar(etapa(`cmd_s3_${hacia}`, "org_s3", 1, hacia)).estado).toBe("aplicado");
      expect(buscar(motor, "org_s3").etapa).toBe(hacia);
    }
  });

  it("S4. el paso directo a Finalizado se rechaza desde cualquier etapa, sin escribir", () => {
    for (const desde of ["consulta", "propuesta-enviada", "trabajo-en-curso", "en-pausa"] as EtapaId[]) {
      const { motor, registro } = preparar(estadoCon(org("org_s4", desde)));
      expect(motor.ejecutar(etapa(`cmd_s4_${desde}`, "org_s4", 1, "finalizado"))).toMatchObject({ codigo: "datos-invalidos" });
      expect(registro.intentos).toBe(0);
    }
  });

  it("S5. cambiar a la misma etapa no es un cambio", () => {
    const { motor, registro } = preparar(estadoCon(org("org_s5", "consulta")));
    expect(motor.ejecutar(etapa("cmd_s5", "org_s5", 1, "consulta"))).toMatchObject({ codigo: "regla-incumplida" });
    expect(registro.intentos).toBe(0);
  });

  it("S6. el cambio de etapa conserva la fecha de contacto, los demás datos y las propuestas con sus decisiones", () => {
    const { motor } = preparar(copiaV2()); // org_a (Consulta, v2) tiene la propuesta prp_a con una revisión rechazada
    const antes = motor.estado()!;
    expect(motor.ejecutar(etapa("cmd_s6", "org_a", 2, "trabajo-en-curso")).estado).toBe("aplicado");
    const despues = motor.estado()!;
    expect(despues.organizaciones[0]).toEqual({ ...antes.organizaciones[0], etapa: "trabajo-en-curso", version: 3 });
    expect(despues.propuestas).toEqual(antes.propuestas);
    expect(despues.eventos.at(-1)).toMatchObject({ estadoAnterior: antes.organizaciones[0], estadoNuevo: despues.organizaciones[0] });
  });
});

describe("Fase 2.3 · Días sin contacto y marca «Sin contacto»", () => {
  const casos: [EtapaId, number, boolean][] = [
    ["consulta", 30, false],
    ["consulta", 31, true],
    ["propuesta-enviada", 15, false],
    ["propuesta-enviada", 16, true],
    ["trabajo-en-curso", 21, false],
    ["trabajo-en-curso", 22, true],
  ];
  it.each(casos)("D1. %s con %i días → sin contacto: %s", (e, dias, esperado) => {
    const o = org("org_d1", e, haceDias(dias));
    expect(estadoContacto(o, HOY)).toEqual({
      organizacionId: "org_d1",
      diasSinContacto: dias,
      limiteDias: { consulta: 30, "propuesta-enviada": 15, "trabajo-en-curso": 21 }[e as string],
      sinContacto: esperado,
    });
    expect(organizacionesSinContacto(estadoCon(o), HOY).length).toBe(esperado ? 1 : 0);
  });

  it("D2. Finalizado y En pausa nunca aparecen, aunque pasen años", () => {
    for (const e of ["finalizado", "en-pausa"] as EtapaId[]) {
      const o = org("org_d2", e, "2020-01-01");
      expect(estadoContacto(o, HOY)).toMatchObject({ limiteDias: null, sinContacto: false });
      expect(cantidadSinContacto(estadoCon(o), HOY)).toBe(0);
    }
  });

  it("D3. una organización archivada no aparece en ninguna consulta activa", () => {
    const archivada = org("org_d3", "consulta", haceDias(90), { archivadaEn: "2026-11-01T12:00:00.000Z" });
    const s = estadoCon(archivada, org("org_d3b", "consulta"));
    expect(estadoContacto(archivada, HOY).sinContacto).toBe(false);
    expect(organizacionesSinContacto(s, HOY)).toEqual([]);
    expect(organizacionesActivas(s).map((o) => o.id)).toEqual(["org_d3b"]);
    expect(conteoPorEtapa(s).consulta).toBe(1);
    expect(seguimientoActivas(s, HOY).map((e) => e.organizacionId)).toEqual(["org_d3b"]);
  });

  it("D4. el día cambia a medianoche de Montevideo (UTC−3), no de UTC", () => {
    const o = org("org_d4", "consulta", "2026-11-04");
    // 2026-12-05 02:59 UTC = 23:59 del 4 en Montevideo → 30 días; 03:00 UTC = 00:00 del 5 → 31 días.
    expect(estadoContacto(o, hoyDe(relojFijo("2026-12-05T02:59:00.000Z")))).toMatchObject({ diasSinContacto: 30, sinContacto: false });
    expect(estadoContacto(o, hoyDe(relojFijo("2026-12-05T03:00:00.000Z")))).toMatchObject({ diasSinContacto: 31, sinContacto: true });
  });

  it("D5. se cuentan días de calendario, no períodos de 24 horas", () => {
    const o = org("org_d5", "consulta", "2026-12-03");
    expect(diasSinContacto(o, hoyDe(relojFijo("2026-12-04T02:59:00.000Z")))).toBe(0); // 23:59 del día 3
    expect(diasSinContacto(o, hoyDe(relojFijo("2026-12-04T03:01:00.000Z")))).toBe(1); // 00:01 del día 4
    expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
    expect(diasEntre("2024-02-28", "2024-03-01")).toBe(2); // año bisiesto
    expect(diasEntre("2026-02-28", "2026-03-01")).toBe(1);
    expect(diasEntre("2026-01-01", "2026-12-31")).toBe(364);
  });

  it("D6. el cálculo usa el reloj vigente en cada consulta y nunca se guarda", () => {
    const { motor, adaptador } = preparar(estadoCon(org("org_d6", "propuesta-enviada", haceDias(15))));
    const estado = motor.estado()!;
    expect(cantidadSinContacto(estado, HOY)).toBe(0);
    expect(cantidadSinContacto(estado, hoyDe(relojFijo("2026-12-05T15:00:00.000Z")))).toBe(1);
    const guardado = adaptador.crudo()!;
    expect(guardado).not.toMatch(/sinContacto|diasSinContacto/);
  });
});

describe("Fase 2.3 · Registrar contacto", () => {
  it("C1. registro válido: fecha de hoy, misma etapa, resto intacto, evento y cero días", () => {
    const o = org("org_c1", "trabajo-en-curso", haceDias(25));
    const { motor, registro } = preparar(estadoCon(o));
    expect(motor.ejecutar(contacto("cmd_c1", "org_c1", 1)).estado).toBe("aplicado");
    expect(buscar(motor, "org_c1")).toEqual({ ...o, fechaUltimoContacto: HOY, version: 2 });
    expect(motor.estado()!.eventos.at(-1)).toMatchObject({ efecto: "Contacto registrado", estadoAnterior: o });
    expect(estadoContacto(buscar(motor, "org_c1"), HOY)).toMatchObject({ diasSinContacto: 0, sinContacto: false });
    expect(registro.escrituras).toBe(1);
  });

  it("C2. solo con la fecha de hoy: una anterior se rechaza y una futura también", () => {
    const { motor, registro } = preparar(estadoCon(org("org_c2", "consulta", haceDias(40))));
    expect(motor.ejecutar(contacto("cmd_c2a", "org_c2", 1, haceDias(1)))).toMatchObject({ codigo: "regla-incumplida" });
    expect(motor.ejecutar(contacto("cmd_c2b", "org_c2", 1, "2026-12-05"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("C3. «hoy» del registro es el de Montevideo: a las 23:30 del día 4 (02:30 UTC del 5) se registra el 4", () => {
    const { motor } = preparar(estadoCon(org("org_c3", "consulta", haceDias(40))), relojFijo("2026-12-05T02:30:00.000Z"));
    expect(motor.ejecutar(contacto("cmd_c3a", "org_c3", 1, "2026-12-05"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(contacto("cmd_c3b", "org_c3", 1, "2026-12-04")).estado).toBe("aplicado");
  });
});

describe("Fase 2.3 · Consultas y contadores derivados", () => {
  it("Q1. contadores por etapa y «Sin contacto» cambian en cuanto se confirma cada operación", () => {
    const { motor } = preparar(
      estadoCon(
        org("org_q1", "consulta", haceDias(31)),
        org("org_q2", "propuesta-enviada", haceDias(16)),
        org("org_q3", "trabajo-en-curso", haceDias(3)),
        org("org_q4", "en-pausa", haceDias(200)),
      ),
    );
    const ver = () => ({ etapas: conteoPorEtapa(motor.estado()!), sin: cantidadSinContacto(motor.estado()!, HOY) });
    expect(ver()).toEqual({
      etapas: { consulta: 1, "propuesta-enviada": 1, "trabajo-en-curso": 1, finalizado: 0, "en-pausa": 1 },
      sin: 2,
    });
    expect(organizacionesSinContacto(motor.estado()!, HOY).map((o) => o.id)).toEqual(["org_q1", "org_q2"]); // más días primero

    motor.ejecutar(etapa("cmd_q1", "org_q1", 1, "en-pausa")); // sale de «Sin contacto» por etapa sin límite
    expect(ver()).toEqual({ etapas: { consulta: 0, "propuesta-enviada": 1, "trabajo-en-curso": 1, finalizado: 0, "en-pausa": 2 }, sin: 1 });

    motor.ejecutar(contacto("cmd_q2", "org_q2", 1)); // sale por contacto
    expect(ver().sin).toBe(0);

    motor.ejecutar(etapa("cmd_q3", "org_q4", 1, "consulta")); // 200 días en Consulta: entra
    expect(organizacionesSinContacto(motor.estado()!, HOY).map((o) => o.id)).toEqual(["org_q4"]);
    expect(organizacionesPorEtapa(motor.estado()!).consulta.map((o) => o.id)).toEqual(["org_q4"]);
    expect(seguimientoActivas(motor.estado()!, HOY).find((e) => e.organizacionId === "org_q2")!.diasSinContacto).toBe(0);
  });
});

describe("Fase 2.3 · Permisos, revisión, doble envío y persistencia", () => {
  it("G1. Revisor y Auditor no pueden cambiar etapa ni registrar contacto", () => {
    const { motor, registro } = preparar(estadoCon(org("org_g1", "consulta", haceDias(5))));
    for (const actor of ["act_revisor", "act_auditor"]) {
      expect(motor.ejecutar(etapa(`cmd_g1e_${actor}`, "org_g1", 1, "en-pausa", actor))).toMatchObject({ codigo: "sin-permiso" });
      expect(motor.ejecutar(contacto(`cmd_g1c_${actor}`, "org_g1", 1, HOY, actor))).toMatchObject({ codigo: "sin-permiso" });
    }
    expect(registro.intentos).toBe(0);
  });

  it("G2. revisión desactualizada: conflicto en ambos comandos y estado intacto", () => {
    const { motor, registro } = preparar(estadoCon(org("org_g2", "consulta", haceDias(5))));
    motor.ejecutar(contacto("cmd_g2a", "org_g2", 1)); // versión 2
    const antes = motor.estado();
    expect(motor.ejecutar(etapa("cmd_g2b", "org_g2", 1, "en-pausa"))).toMatchObject({
      codigo: "conflicto-version",
      conflicto: { versionEsperada: 1, versionActual: 2 },
    });
    expect(motor.ejecutar(contacto("cmd_g2c", "org_g2", 1))).toMatchObject({ codigo: "conflicto-version" });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.escrituras).toBe(1);
  });

  it("G3. doble envío: un solo efecto y un solo evento por comando", () => {
    const { motor, registro } = preparar(estadoCon(org("org_g3", "consulta", haceDias(5))));
    motor.ejecutar(etapa("cmd_g3a", "org_g3", 1, "propuesta-enviada"));
    expect(motor.ejecutar(etapa("cmd_g3a", "org_g3", 1, "propuesta-enviada"))).toMatchObject({ repetido: true });
    motor.ejecutar(contacto("cmd_g3b", "org_g3", 2));
    expect(motor.ejecutar(contacto("cmd_g3b", "org_g3", 2))).toMatchObject({ repetido: true });
    expect(motor.estado()!.eventos).toHaveLength(2);
    expect(registro.escrituras).toBe(2);
  });

  it("G4. fallo de persistencia: estado confirmado intacto y reintento con el mismo id", () => {
    const { motor, adaptador } = preparar(estadoCon(org("org_g4", "consulta", haceDias(40))));
    const antes = motor.estado();
    adaptador.fallarProximas(2);
    expect(motor.ejecutar(contacto("cmd_g4a", "org_g4", 1)).estado).toBe("fallo-persistencia");
    expect(motor.ejecutar(etapa("cmd_g4b", "org_g4", 1, "en-pausa")).estado).toBe("fallo-persistencia");
    esperarNegocioIntacto(motor.estado(), antes);
    expect(cantidadSinContacto(motor.estado()!, HOY)).toBe(1);
    expect(motor.ejecutar(contacto("cmd_g4a", "org_g4", 1)).estado).toBe("aplicado");
    expect(motor.ejecutar(etapa("cmd_g4b", "org_g4", 1, "en-pausa"))).toMatchObject({ codigo: "conflicto-version" });
    expect(motor.ejecutar(etapa("cmd_g4c", "org_g4", 2, "en-pausa")).estado).toBe("aplicado");
    expect(motor.estado()!.eventos).toHaveLength(2);
  });

  it("G5. R-5: una organización archivada no admite edición, cambio de etapa ni registro de contacto", () => {
    const { motor, registro } = preparar(estadoCon(org("org_g5", "consulta", haceDias(40))));
    motor.ejecutar(comando("cmd_g5a", "archivar-organizacion", "org_g5", 1, {}));
    const archivado = motor.estado()!;
    const rechazo = { codigo: "regla-incumplida", detalle: RECHAZO_ARCHIVADA };
    expect(motor.ejecutar(comando("cmd_g5b", "editar-organizacion", "org_g5", 2, { campos: { contactoRol: "Otra" } }))).toMatchObject(rechazo);
    expect(motor.ejecutar(etapa("cmd_g5c", "org_g5", 2, "en-pausa"))).toMatchObject(rechazo);
    expect(motor.ejecutar(contacto("cmd_g5d", "org_g5", 2))).toMatchObject(rechazo);
    esperarNegocioIntacto(motor.estado(), archivado);
    expect(archivado.eventos).toHaveLength(1);
    expect(registro.escrituras).toBe(1);
  });
});

describe("Fase 2.3 · Caso de aceptación: Federación de Cooperativas del Litoral", () => {
  it("F1. aparece en «Sin contacto» con 18 días; tras registrar contacto desaparece, sigue en Propuesta enviada y muestra 0 días", () => {
    const { motor } = preparar(federacionLitoral());
    const id = "org_federacion_litoral";
    const hoy = hoyDe(RELOJ);
    expect(hoy).toBe("2026-12-04");

    const antes = motor.estado()!;
    expect(seguimientoActivas(antes, hoy)).toEqual([{ organizacionId: id, diasSinContacto: 18, limiteDias: 15, sinContacto: true }]);
    expect(organizacionesSinContacto(antes, hoy).map((o) => o.nombre)).toEqual(["Federación de Cooperativas del Litoral (ejemplo)"]);

    expect(motor.ejecutar(contacto("cmd_federacion_contacto", id, 1, hoy)).estado).toBe("aplicado");

    const despues = motor.estado()!;
    expect(organizacionesSinContacto(despues, hoy)).toEqual([]);
    expect(buscar(motor, id)).toMatchObject({ etapa: "propuesta-enviada", fechaUltimoContacto: "2026-12-04" });
    expect(seguimientoActivas(despues, hoy)).toEqual([{ organizacionId: id, diasSinContacto: 0, limiteDias: 15, sinContacto: false }]);
  });
});
