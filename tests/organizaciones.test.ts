/**
 * Fase 2.2 · Reglas de organizaciones (crear, editar, archivar) con las reglas REALES del motor.
 * Reloj fijo y datos sintéticos aislados (fixtures). Base: copiaV2() con org_a (v2, con evento),
 * org_b «Cooperativa de Ensayo» (v1), la propuesta prp_a y las solicitudes sol_a y sol_b sobre ellas.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { organizacionesActivas } from "@/lib/consultas";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { REGLAS } from "@/motor/reglas";
import { relojFijo, type Reloj } from "@/motor/reloj";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria, esperarNegocioIntacto } from "./apoyoMotor";
import { copiaV2, HOY, type Copia } from "./fixtures";

const INSTANTE = "2026-12-04T15:00:00.000Z"; // mediodía en Montevideo del día de referencia
const RELOJ = relojFijo(INSTANTE);

let ids = 0;
const generarIdEvento = () => `evt_org_${++ids}` as const;
beforeEach(() => {
  ids = 0;
});

function preparar(inicial: PersistenciaV2 = copiaV2(), reloj: Reloj = RELOJ) {
  const { adaptador, registro } = adaptadorEnMemoria(inicial);
  const motor: Motor = crearMotor({ adaptador, reloj, generarIdEvento }); // reglas reales por defecto
  return { motor, adaptador, registro };
}

const DATOS_NUEVA = {
  nombre: "Gremial de Pruebas Sintéticas",
  tipo: "gremial",
  localidad: "Localidad Ficticia",
  contactoRol: "Secretaría de Organización",
  areaTrabajo: "analisis-economico",
  fechaUltimoContacto: "2026-12-01",
};

function crear(id = "cmd_crear", datos: Copia = {}, extra: Copia = {}): Copia {
  return {
    id,
    tipo: "crear-organizacion",
    entidad: { tipo: "organizacion", id: "org_nueva" },
    actor: "act_operacion",
    instante: INSTANTE,
    revisionEsperada: 0,
    datos: { ...DATOS_NUEVA, ...datos },
    ...extra,
  };
}

function editar(id: string, campos: Copia, extra: Copia = {}): Copia {
  return {
    id,
    tipo: "editar-organizacion",
    entidad: { tipo: "organizacion", id: "org_b" },
    actor: "act_operacion",
    instante: INSTANTE,
    revisionEsperada: 1,
    datos: { campos },
    ...extra,
  };
}

function archivar(id: string, extra: Copia = {}): Copia {
  return {
    id,
    tipo: "archivar-organizacion",
    entidad: { tipo: "organizacion", id: "org_a" },
    actor: "act_operacion",
    instante: INSTANTE,
    revisionEsperada: 2,
    datos: {},
    ...extra,
  };
}

const org = (m: Motor, id: string) => m.estado()!.organizaciones.find((o) => o.id === id);

describe("Fase 2.2 · Crear organización", () => {
  it("O1. creación válida: versión 1, evento de creación, una escritura y copia válida", () => {
    const { motor, registro } = preparar();
    const r = motor.ejecutar(crear());
    expect(r).toMatchObject({ estado: "aplicado", repetido: false });
    expect(org(motor, "org_nueva")).toEqual({
      id: "org_nueva",
      version: 1,
      ...DATOS_NUEVA,
      etapa: "consulta",
      creadaEn: INSTANTE,
      archivadaEn: null,
    });
    const ev = motor.estado()!.eventos.at(-1)!;
    expect(ev).toMatchObject({ entidad: { tipo: "organizacion", id: "org_nueva" }, versionAnterior: 0, versionNueva: 1, estadoAnterior: null });
    expect(registro.escrituras).toBe(1);
    expect(validarV2(motor.estado(), HOY).ok).toBe(true);
  });

  it("O2. la etapa inicial es siempre Consulta: no se puede crear en otra etapa", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o2a", { etapa: "trabajo-en-curso" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
    motor.ejecutar(crear("cmd_o2b"));
    expect(org(motor, "org_nueva")!.etapa).toBe("consulta");
  });

  it("O3. nombre vacío, solo espacios o no textual", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o3a", { nombre: "" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(crear("cmd_o3b", { nombre: "   " }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(crear("cmd_o3c", { nombre: 42 }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("O4. nombre duplicado", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o4", { nombre: "Cooperativa de Ensayo" }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("Ya existe") });
    expect(registro.intentos).toBe(0);
  });

  it("O5. duplicado con diferencias de mayúsculas y espacios", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(crear("cmd_o5", { nombre: "  COOPERATIVA   de ensayo " }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("Ya existe") });
  });

  it("O6. duplicado con diferencias de tildes", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(crear("cmd_o6", { nombre: "Cóoperativa de Énsayo" }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("Ya existe") });
  });

  it("O7. el nombre de una organización archivada sigue reservado", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(archivar("cmd_o7a")).estado).toBe("aplicado");
    expect(motor.ejecutar(crear("cmd_o7b", { nombre: "sindicato de prueba" }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("Ya existe") });
  });

  it("O8. tipo de organización y área de trabajo fuera de catálogo", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o8a", { tipo: "empresa" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(crear("cmd_o8b", { areaTrabajo: "facturacion" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(editar("cmd_o8c", { tipo: "empresa" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(editar("cmd_o8d", { areaTrabajo: "facturacion" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("O9. fecha de último contacto futura (creación y edición)", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o9a", { fechaUltimoContacto: "2026-12-05" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(editar("cmd_o9b", { fechaUltimoContacto: "2026-12-05" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(registro.intentos).toBe(0);
  });

  it("O10. la fecha de hoy es válida según America/Montevideo, no según UTC", () => {
    // 02:30 UTC del día 5 = 23:30 del día 4 en Montevideo.
    const { motor } = preparar(copiaV2(), relojFijo("2026-12-05T02:30:00.000Z"));
    expect(motor.ejecutar(crear("cmd_o10a", { fechaUltimoContacto: "2026-12-05" }))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(crear("cmd_o10b", { fechaUltimoContacto: "2026-12-04" }))).toMatchObject({ estado: "aplicado" });
  });

  it("O11. identificador único: no se puede crear sobre un id existente", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(crear("cmd_o11", {}, { entidad: { tipo: "organizacion", id: "org_b" } }))).toMatchObject({
      codigo: "datos-invalidos",
    });
    expect(registro.intentos).toBe(0);
  });
});

describe("Fase 2.2 · Editar organización", () => {
  it("O12. edición válida: estado anterior y nuevo registrados, ids y antecedentes intactos", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    const r = motor.ejecutar(editar("cmd_o12", { contactoRol: "Secretaría General", localidad: null }));
    expect(r.estado).toBe("aplicado");
    const ev = motor.estado()!.eventos.at(-1)!;
    expect(ev.estadoAnterior).toEqual(antes.organizaciones[1]);
    expect(ev.estadoNuevo).toEqual({ ...antes.organizaciones[1], version: 2, contactoRol: "Secretaría General", localidad: null });
    expect(motor.estado()!.eventos.slice(0, -1)).toEqual(antes.eventos);
    expect(motor.estado()!.propuestas).toEqual(antes.propuestas);
    expect(motor.estado()!.solicitudes).toEqual(antes.solicitudes);
  });

  it("O13. edición sin conflicto con su propio nombre (cambio de mayúsculas)", () => {
    const { motor } = preparar();
    expect(motor.ejecutar(editar("cmd_o13", { nombre: "COOPERATIVA DE ENSAYO" })).estado).toBe("aplicado");
    expect(org(motor, "org_b")!.nombre).toBe("COOPERATIVA DE ENSAYO");
  });

  it("O14. edición con el nombre de otra organización", () => {
    const { motor, registro } = preparar();
    expect(motor.ejecutar(editar("cmd_o14", { nombre: "Sindicato de Prueba" }))).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("Ya existe") });
    expect(registro.intentos).toBe(0);
  });

  it("O15. la edición genérica no admite campos reservados a otros comandos", () => {
    const { motor, registro } = preparar();
    for (const [i, campos] of [{ etapa: "finalizado" }, { id: "org_x" }, { version: 9 }, { archivadaEn: null }, { creadaEn: INSTANTE }, {}].entries()) {
      expect(motor.ejecutar(editar(`cmd_o15_${i}`, campos))).toMatchObject({ codigo: "datos-invalidos" });
    }
    expect(registro.intentos).toBe(0);
  });

  it("O16. edición con revisión desactualizada: conflicto y estado intacto", () => {
    const { motor, registro } = preparar();
    const antes = motor.estado();
    expect(motor.ejecutar(editar("cmd_o16", { contactoRol: "Tesorería" }, { revisionEsperada: 3 }))).toMatchObject({
      codigo: "conflicto-version",
      conflicto: { versionEsperada: 3, versionActual: 1 },
    });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.intentos).toBe(0);
  });

  it("O17. edición de un registro inexistente", () => {
    const { motor } = preparar();
    expect(
      motor.ejecutar(editar("cmd_o17", { contactoRol: "Tesorería" }, { entidad: { tipo: "organizacion", id: "org_fantasma" } })),
    ).toMatchObject({ codigo: "datos-invalidos" });
  });
});

describe("Fase 2.2 · Archivar organización", () => {
  it("O18. archivo válido: lógico, sin borrar el registro ni cambiar su etapa", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    expect(motor.ejecutar(archivar("cmd_o18")).estado).toBe("aplicado");
    expect(motor.estado()!.organizaciones).toHaveLength(antes.organizaciones.length);
    expect(org(motor, "org_a")).toEqual({ ...antes.organizaciones[0], version: 3, archivadaEn: INSTANTE });
  });

  it("O19. el historial se conserva después del archivo", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    motor.ejecutar(archivar("cmd_o19"));
    const despues = motor.estado()!;
    expect(despues.eventos.slice(0, antes.eventos.length)).toEqual(antes.eventos);
    expect(despues.comandosAplicados.slice(0, antes.comandosAplicados.length)).toEqual(antes.comandosAplicados);
    expect(despues.antecedentesRechazados).toEqual(antes.antecedentesRechazados);
    expect(despues.eventos.at(-1)).toMatchObject({ estadoAnterior: antes.organizaciones[0], efecto: "Organización archivada" });
  });

  it("O20. se conservan las referencias: propuestas y solicitudes de la organización archivada", () => {
    const { motor } = preparar();
    const antes = motor.estado()!;
    motor.ejecutar(archivar("cmd_o20"));
    const despues = motor.estado()!;
    expect(despues.propuestas).toEqual(antes.propuestas);
    expect(despues.propuestas[0].organizacionId).toBe("org_a");
    expect(despues.solicitudes).toEqual(antes.solicitudes);
    expect(validarV2(despues, HOY).ok).toBe(true);
  });

  it("O21. las archivadas quedan fuera de las consultas activas", () => {
    const { motor } = preparar();
    expect(organizacionesActivas(motor.estado()!).map((o) => o.id)).toEqual(["org_a", "org_b"]);
    motor.ejecutar(archivar("cmd_o21"));
    expect(organizacionesActivas(motor.estado()!).map((o) => o.id)).toEqual(["org_b"]);
  });

  it("O22. una organización ya archivada no se vuelve a archivar", () => {
    const { motor } = preparar();
    motor.ejecutar(archivar("cmd_o22a"));
    expect(motor.ejecutar(archivar("cmd_o22b", { revisionEsperada: 3 }))).toMatchObject({ codigo: "regla-incumplida" });
  });
});

describe("Fase 2.2 · Permisos, doble envío y persistencia", () => {
  it("O23. actores no autorizados: Revisor y Auditor no crean, editan ni archivan", () => {
    const { motor, registro } = preparar();
    for (const actor of ["act_revisor", "act_auditor"]) {
      expect(motor.ejecutar(crear(`cmd_o23c_${actor}`, {}, { actor }))).toMatchObject({ codigo: "sin-permiso" });
      expect(motor.ejecutar(editar(`cmd_o23e_${actor}`, { contactoRol: "Tesorería" }, { actor }))).toMatchObject({ codigo: "sin-permiso" });
      expect(motor.ejecutar(archivar(`cmd_o23a_${actor}`, { actor }))).toMatchObject({ codigo: "sin-permiso" });
    }
    expect(registro.intentos).toBe(0);
  });

  it("O24. doble envío de la creación: un solo registro y un solo evento", () => {
    const { motor, registro } = preparar();
    motor.ejecutar(crear("cmd_o24"));
    expect(motor.ejecutar(crear("cmd_o24"))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(motor.estado()!.organizaciones.filter((o) => o.id === "org_nueva")).toHaveLength(1);
    expect(motor.estado()!.eventos.filter((e) => e.comandoId === "cmd_o24")).toHaveLength(1);
    expect(registro.escrituras).toBe(1);
  });

  it("O25. fallo de persistencia: el estado confirmado no cambia y el reintento aplica una sola vez", () => {
    const { motor, adaptador } = preparar();
    const antes = motor.estado();
    adaptador.fallarProximas(1);
    expect(motor.ejecutar(crear("cmd_o25")).estado).toBe("fallo-persistencia");
    esperarNegocioIntacto(motor.estado(), antes);
    expect(org(motor, "org_nueva")).toBeUndefined();
    expect(JSON.parse(adaptador.crudo()!)).toEqual(copiaV2());
    expect(motor.ejecutar(crear("cmd_o25")).estado).toBe("aplicado");
    expect(motor.estado()!.organizaciones.filter((o) => o.id === "org_nueva")).toHaveLength(1);
  });

  // Fase 2.3 y 2.4: O26 se adaptó a medida que los comandos recibían regla.
  // Fase 2.5: todos los comandos tienen regla, así que O26 verifica el mismo camino («comando sin regla»)
  // con un registro de reglas de PRUEBA incompleto: las reglas reales sin las de solicitudes.
  it("O26. con un registro de reglas incompleto, un comando sin regla se rechaza sin escribir", () => {
    const { adaptador, registro } = adaptadorEnMemoria(copiaV2());
    const { "crear-solicitud": _c, "decidir-solicitud": _d, ...incompleto } = REGLAS;
    void _c;
    void _d;
    const motor = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento, reglas: incompleto });
    const base = { actor: "act_operacion", instante: INSTANTE, revisionEsperada: 0 };
    expect(
      motor.ejecutar({
        ...base,
        id: "cmd_o26a",
        tipo: "decidir-solicitud",
        actor: "act_revisor",
        entidad: { tipo: "solicitud", id: "sol_a" },
        revisionEsperada: 1,
        datos: { decision: "rechazada", motivo: null },
      }),
    ).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("todavía no está disponible") });
    expect(
      motor.ejecutar({
        ...base,
        id: "cmd_o26b",
        tipo: "crear-solicitud",
        entidad: { tipo: "solicitud", id: "sol_nueva" },
        datos: {
          partida: { entidad: { tipo: "organizacion", id: "org_b" }, versionPartida: 1 },
          cambios: { tipo: "correccion", campos: { contactoRol: "Tesorería" } },
          motivo: "Rol mal cargado",
        },
      }),
    ).toMatchObject({ codigo: "regla-incumplida", detalle: expect.stringContaining("todavía no está disponible") });
    expect(registro.intentos).toBe(0);
  });
});
