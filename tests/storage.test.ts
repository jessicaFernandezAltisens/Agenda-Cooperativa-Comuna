import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_PERSISTENCIA, estadoVacio, guardarEstado, leerEstado } from "@/lib/storage";
import { esFechaCalendario, hoyEnReferencia, normalizarNombre } from "@/lib/validacion";
import { copiaV1, copiaV2, HOY, type Copia } from "./fixtures";

// localStorage simulado: cuenta escrituras para demostrar que no se escribe nada.
const almacen = new Map<string, string>();
let escrituras = 0;
vi.stubGlobal("window", {
  localStorage: {
    getItem: (k: string) => (almacen.has(k) ? almacen.get(k)! : null),
    setItem: (k: string, v: string) => {
      escrituras++;
      almacen.set(k, v);
    },
  },
});

beforeEach(() => {
  almacen.clear();
  escrituras = 0;
});

function guardarCrudo(texto: string) {
  almacen.set(CLAVE_PERSISTENCIA, texto);
}

/** Comprueba que la copia se rechaza entera y que ni leer ni intentar guardar la modifican. */
function esperarInvalida(copia: Copia, motivo?: string) {
  const texto = JSON.stringify(copia);
  guardarCrudo(texto);
  const lectura = leerEstado(HOY);
  expect(lectura.estado).toBe("invalida");
  if (motivo && lectura.estado === "invalida") expect(lectura.motivo).toBe(motivo);
  const escritura = guardarEstado(estadoVacio(), HOY);
  expect(escritura.ok).toBe(false);
  expect(escrituras).toBe(0);
  expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(texto);
}

describe("Clasificación de copias y protección contra escrituras", () => {
  it("1. clave inexistente: se clasifica y admite escritura", () => {
    expect(leerEstado(HOY).estado).toBe("inexistente");
    expect(guardarEstado(estadoVacio(), HOY).ok).toBe(true);
    expect(escrituras).toBe(1);
  });

  it("2. copia truncada: inválida, sin escritura", () => {
    guardarCrudo('{"schemaVersion":2,"organiz');
    expect(leerEstado(HOY)).toMatchObject({ estado: "invalida", motivo: "json-invalido" });
    expect(guardarEstado(estadoVacio(), HOY).ok).toBe(false);
    expect(escrituras).toBe(0);
  });

  it("3. schemaVersion desconocido: formato desconocido, sin escritura", () => {
    guardarCrudo('{"schemaVersion":7}');
    expect(leerEstado(HOY)).toMatchObject({ estado: "formato-desconocido", schemaVersion: 7 });
    expect(guardarEstado(estadoVacio(), HOY)).toMatchObject({ ok: false, motivo: "copia-protegida" });
    expect(escrituras).toBe(0);
  });

  it("4. v1 válida: pendiente de migración, sin escritura", () => {
    guardarCrudo(JSON.stringify(copiaV1()));
    expect(leerEstado(HOY).estado).toBe("pendiente-migracion");
    expect(guardarEstado(estadoVacio(), HOY)).toMatchObject({ ok: false, motivo: "copia-protegida" });
    expect(escrituras).toBe(0);
  });

  it("5. v2 válida y completa: válida y admite escritura", () => {
    guardarCrudo(JSON.stringify(copiaV2()));
    expect(leerEstado(HOY).estado).toBe("valida");
    expect(guardarEstado(copiaV2(), HOY).ok).toBe(true);
  });

  it("6. v2 con solo schemaVersion: no es válida", () => {
    esperarInvalida({ schemaVersion: 2 }, "estructura-incompleta");
  });

  it("7. ids duplicados", () => {
    const c = copiaV2();
    c.organizaciones[1].id = "org_a";
    esperarInvalida(c, "ids-duplicados");
  });

  it("8. propuesta con organización inexistente", () => {
    const c = copiaV2();
    c.propuestas[0].organizacionId = "org_x";
    esperarInvalida(c, "referencia-inexistente");
  });

  it("9. v1 con eventos o comandos", () => {
    esperarInvalida({ ...copiaV1(), eventos: [] }, "estructura-incompleta");
  });

  it("10. revisiones de comandos no consecutivas", () => {
    const c = copiaV2();
    c.revision = 3;
    c.comandosAplicados[0].revision = 3;
    c.eventos[0].revisionGlobal = 3;
    c.comandosAplicados.push({ ...structuredClone(c.comandosAplicados[0]), revision: 5 });
    c.comandosAplicados[1].comando.id = "cmd_9";
    c.comandosAplicados[1].eventoIds = ["evt_9"];
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("11. revisión global distinta del último comando", () => {
    const c = copiaV2();
    c.revision = 4;
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("12. guardarEstado no escribe un estado nuevo inválido", () => {
    const c = copiaV2();
    c.organizaciones[0].etapa = "inexistente";
    expect(guardarEstado(c, HOY)).toMatchObject({ ok: false, motivo: "estado-invalido" });
    expect(escrituras).toBe(0);
    expect(almacen.has(CLAVE_PERSISTENCIA)).toBe(false);
  });
});

describe("Hallazgos de la auditoría (11 casos antes aceptados)", () => {
  it("A1. organización con campos obligatorios ausentes", () => {
    const c = copiaV2();
    delete c.organizaciones[1].contactoRol;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("A2. etapa fuera del catálogo", () => {
    const c = copiaV2();
    c.organizaciones[1].etapa = "cerrada";
    esperarInvalida(c, "valor-fuera-de-catalogo");
  });

  it("A3. fecha de calendario imposible", () => {
    const c = copiaV2();
    c.organizaciones[1].fechaUltimoContacto = "2026-02-30";
    esperarInvalida(c, "fecha-invalida");
  });

  it("A4. nombre duplicado ignorando mayúsculas y tildes", () => {
    const c = copiaV2();
    c.organizaciones[1].nombre = "  SINDICATO de prúeba ";
    esperarInvalida(c, "nombre-duplicado");
  });

  it("A5. propuesta sin revisiones", () => {
    const c = copiaV2();
    c.propuestas[0].revisiones = [];
    esperarInvalida(c, "estructura-incompleta");
  });

  it("A6. revisión comercial sin decisión", () => {
    const c = copiaV2();
    delete c.propuestas[0].revisiones[1].decision;
    esperarInvalida(c, "decision-incoherente");
  });

  it("A7. evento no incluido entre los eventos de su comando", () => {
    const c = copiaV2();
    c.eventos.push({ ...structuredClone(c.eventos[0]), id: "evt_2" });
    esperarInvalida(c, "referencia-inexistente");
  });

  it("A8. evento con tipo de entidad incompatible con su referencia", () => {
    const c = copiaV2();
    c.eventos[0].entidad = { tipo: "propuesta", id: "org_a" };
    esperarInvalida(c, "referencia-inexistente");
  });

  it("A9. evento vinculado a una solicitud inexistente", () => {
    const c = copiaV2();
    c.eventos[0].solicitudId = "sol_x";
    c.eventos[0].motivo = "Ajuste";
    esperarInvalida(c, "referencia-inexistente");
  });

  it("A10. evento sin estados anteriores y nuevos ni versiones", () => {
    const c = copiaV2();
    for (const k of ["estadoAnterior", "estadoNuevo", "versionAnterior", "versionNueva"]) delete c.eventos[0][k];
    esperarInvalida(c, "estructura-incompleta");
  });

  it("A11. comando aplicado incompleto y sin eventos", () => {
    const c = copiaV2();
    c.comandosAplicados[0] = { comando: { id: "cmd_1" }, eventoIds: [], revision: 1 };
    esperarInvalida(c, "estructura-incompleta");
  });
});

describe("Integridad adicional: catálogos, decisiones y versiones", () => {
  it("B1. fecha de último contacto futura", () => {
    const c = copiaV2();
    c.organizaciones[1].fechaUltimoContacto = "2026-12-05";
    esperarInvalida(c, "fecha-invalida");
  });

  it("B2. tipo de organización fuera del catálogo", () => {
    const c = copiaV2();
    c.organizaciones[1].tipo = "empresa";
    esperarInvalida(c, "valor-fuera-de-catalogo");
  });

  it("B3. campo desconocido en una entidad", () => {
    const c = copiaV2();
    c.organizaciones[1].contador = 3;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("B4. decisión comercial registrada por su creador", () => {
    const c = copiaV2();
    c.propuestas[0].revisiones[0].creadaPor = "act_operacion";
    c.propuestas[0].revisiones[0].decision.registradaPor = "act_operacion";
    esperarInvalida(c, "decision-incoherente");
  });

  it("B5. solicitud decidida por su creador", () => {
    const c = copiaV2();
    c.solicitudes[1].decision.decisor = "act_operacion";
    esperarInvalida(c, "decision-incoherente");
  });

  it("B6. revisión intermedia no rechazada", () => {
    const c = copiaV2();
    c.propuestas[0].revisiones[0].decision.estado = "aceptada";
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("B7. importe con decimales", () => {
    const c = copiaV2();
    c.propuestas[0].revisiones[0].importe.centesimos = 10.5;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("B8. corrección con un campo no autorizado (etapa)", () => {
    const c = copiaV2();
    c.solicitudes[0].cambios.campos = { etapa: "finalizado" };
    esperarInvalida(c, "estructura-incompleta");
  });

  it("B9. comando emitido por el Auditor", () => {
    const c = copiaV2();
    c.antecedentesRechazados[0].comando.actor = "act_auditor";
    esperarInvalida(c, "decision-incoherente");
  });

  it("B10. evento cuyo comando de origen es un antecedente rechazado", () => {
    const c = copiaV2();
    c.eventos[0].comandoId = "cmd_2";
    esperarInvalida(c, "referencia-inexistente");
  });

  it("B11. versión del registro distinta de la de su último evento", () => {
    const c = copiaV2();
    c.organizaciones[0].version = 5;
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("B12. estado nuevo del evento con versión que no corresponde", () => {
    const c = copiaV2();
    c.eventos[0].estadoNuevo.version = 7;
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("B13. evento con perfil distinto del de su actor", () => {
    const c = copiaV2();
    c.eventos[0].perfil = "revisor";
    esperarInvalida(c, "decision-incoherente");
  });

  it("B14. antecedente rechazado sin marca sintética", () => {
    const c = copiaV2();
    c.antecedentesRechazados[0].sintetico = false;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("B15. v1 con entidades inválidas no queda pendiente de migración", () => {
    const c = copiaV1();
    c.organizaciones[0].areaTrabajo = "marketing";
    esperarInvalida(c, "valor-fuera-de-catalogo");
  });
});

describe("Utilidades", () => {
  it("normaliza nombres sin mayúsculas, tildes ni espacios sobrantes", () => {
    expect(normalizarNombre("  Coopérativa   ÚNICA ")).toBe("cooperativa unica");
  });

  it("valida fechas reales", () => {
    expect(esFechaCalendario("2024-02-29")).toBe(true);
    expect(esFechaCalendario("2026-02-29")).toBe(false);
    expect(esFechaCalendario("2026-13-01")).toBe(false);
  });

  it("calcula «hoy» en America/Montevideo (UTC−3)", () => {
    expect(hoyEnReferencia(new Date("2026-12-05T02:30:00Z"))).toBe("2026-12-04");
  });
});
