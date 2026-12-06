import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_PERSISTENCIA, estadoVacio, guardarEstado, leerEstado } from "@/lib/storage";
import { esFechaCalendario, hoyEnReferencia, normalizarNombre } from "@/lib/validacion";
import {
  copiaConAjusteAprobado,
  copiaConDecisionComercial,
  copiaConPropuestaCreada,
  copiaConSolicitudRechazada,
  copiaV1,
  copiaV2,
  HOY,
  type Copia,
} from "./fixtures";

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

  it("B9. comando aplicado emitido por el Auditor", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.actor = "act_auditor";
    c.eventos[0].actor = "act_auditor";
    c.eventos[0].perfil = "auditor";
    esperarInvalida(c, "permiso-incoherente");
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

function esperarValida(copia: Copia) {
  guardarCrudo(JSON.stringify(copia));
  const lectura = leerEstado(HOY);
  expect(lectura.estado === "invalida" ? lectura : "valida").toBe("valida");
}

describe("Fase 2.6 · Integridad histórica", () => {
  // H1. Último estado de los eventos frente al registro actual
  it("H1a. registro actual distinto de su último evento con la misma versión", () => {
    const c = copiaV2();
    c.organizaciones[0].localidad = "Localidad Cambiada";
    esperarInvalida(c, "historial-incoherente");
  });

  it("H1b. diferencia anidada en una propuesta con la misma versión", () => {
    const c = copiaConAjusteAprobado();
    c.solicitudes[2].decision.decididaEn = "2026-11-23T12:00:00.000Z";
    esperarInvalida(c, "historial-incoherente");
  });

  // H2. Revisión esperada frente a versión anterior del objetivo
  it("H2a. revisión esperada distinta de la versión anterior del registro objetivo", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.revisionEsperada = 2;
    esperarInvalida(c, "historial-incoherente");
  });

  it("H2b. comando de creación con revisión esperada distinta de 0", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.tipo = "crear-organizacion";
    esperarInvalida(c, "historial-incoherente");
  });

  // H3. Correspondencia comando–entidad–eventos
  it("H3a. operación legítima sobre dos registros (solicitud aprobada + ajuste) es válida", () => {
    esperarValida(copiaConAjusteAprobado());
  });

  it("H3b. comando sin evento sobre su registro objetivo", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.entidad = { tipo: "organizacion", id: "org_b" };
    esperarInvalida(c, "historial-incoherente");
  });

  it("H3c. comando de un solo registro con eventos sobre otro registro", () => {
    const c = copiaV2();
    const orgB = structuredClone(c.organizaciones[1]);
    const orgB2 = { ...orgB, version: 2, fechaUltimoContacto: "2026-11-20" };
    c.organizaciones[1] = structuredClone(orgB2);
    c.comandosAplicados[0].eventoIds.push("evt_b");
    c.eventos.push({
      ...structuredClone(c.eventos[0]),
      id: "evt_b",
      entidad: { tipo: "organizacion", id: "org_b" },
      estadoAnterior: orgB,
      estadoNuevo: structuredClone(orgB2),
    });
    esperarInvalida(c, "historial-incoherente");
  });

  it("H3f. ajuste vinculado a una solicitud rechazada", () => {
    const c = copiaConAjusteAprobado();
    c.comandosAplicados[1].comando.datos = { decision: "rechazada", motivo: null };
    c.solicitudes[2].decision.estado = "rechazada";
    c.eventos[1].estadoNuevo.decision.estado = "rechazada";
    esperarInvalida(c, "decision-incoherente");
  });

  it("H3d. ajuste sobre una organización distinta de la de partida", () => {
    const c = copiaConAjusteAprobado();
    c.solicitudes[2].partida.entidad.id = "org_b";
    c.solicitudes[2].partida.versionPartida = 1;
    c.eventos[1].estadoAnterior.partida = structuredClone(c.solicitudes[2].partida);
    c.eventos[1].estadoNuevo.partida = structuredClone(c.solicitudes[2].partida);
    esperarInvalida(c, "historial-incoherente");
  });

  it("H3e. ajuste que no aplica exactamente los campos autorizados", () => {
    const c = copiaConAjusteAprobado();
    c.organizaciones[0].contactoRol = "Otro Rol";
    c.eventos[2].estadoNuevo.contactoRol = "Otro Rol";
    esperarInvalida(c, "historial-incoherente");
  });

  // H4. Permisos de los comandos históricos
  it("H4a. registrar contacto aplicado por el Revisor", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.actor = "act_revisor";
    c.eventos[0].actor = "act_revisor";
    c.eventos[0].perfil = "revisor";
    esperarInvalida(c, "permiso-incoherente");
  });

  it("H4b. decidir una solicitud aplicado por Operación", () => {
    const c = copiaConAjusteAprobado();
    c.comandosAplicados[1].comando.actor = "act_operacion";
    for (const e of [c.eventos[1], c.eventos[2]]) {
      e.actor = "act_operacion";
      e.perfil = "operacion";
    }
    esperarInvalida(c, "permiso-incoherente");
  });

  it("H4c. cambio de etapa directo a Finalizado aplicado", () => {
    const c = copiaV2();
    const cmd = c.comandosAplicados[0].comando;
    cmd.tipo = "cambiar-etapa";
    cmd.datos = { etapa: "finalizado" };
    esperarInvalida(c, "datos-comando-invalidos");
  });

  // H5. Enteros seguros
  it("H5a. importe fuera del rango de enteros seguros", () => {
    const c = copiaV2();
    c.propuestas[0].revisiones[0].importe.centesimos = Number.MAX_SAFE_INTEGER + 1;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("H5b. versión fuera del rango de enteros seguros", () => {
    const c = copiaV2();
    c.organizaciones[1].version = 2 ** 53;
    esperarInvalida(c, "secuencia-incoherente");
  });

  it("H5c. revisión global fuera del rango de enteros seguros", () => {
    const c = copiaV2();
    c.revision = 2 ** 60;
    esperarInvalida(c, "secuencia-incoherente");
  });

  // H6. Datos admitidos por tipo de comando
  it("H6a. datos nulos en un comando que requiere información", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.datos = null;
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("H6b. datos incompletos", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.datos = {};
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("H6c. datos con campos no admitidos", () => {
    const c = copiaV2();
    c.comandosAplicados[0].comando.datos = { fecha: "2026-11-20", etapa: "finalizado" };
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("H6d. decisión de solicitud con valor no admitido", () => {
    const c = copiaConAjusteAprobado();
    c.comandosAplicados[1].comando.datos = { decision: "aceptada" };
    esperarInvalida(c, "datos-comando-invalidos");
  });

  // Antecedentes rechazados frente a comandos aplicados
  it("R1. antecedente rechazado que documenta una operación inválida no invalida la copia", () => {
    const c = copiaV2();
    c.antecedentesRechazados[0].comando = {
      ...c.antecedentesRechazados[0].comando,
      actor: "act_auditor",
      entidad: { tipo: "organizacion", id: "org_inexistente" },
      datos: null,
    };
    esperarValida(c);
  });

  it("R2. antecedente rechazado con evento de dominio sigue siendo inválido", () => {
    const c = copiaV2();
    c.eventos[0].comandoId = c.antecedentesRechazados[0].comando.id;
    esperarInvalida(c, "referencia-inexistente");
  });
});

describe("Fase 2.7 · Protección de integridad histórica", () => {
  it("P0. registrar una decisión comercial sin tocar nada más es válido", () => {
    esperarValida(copiaConDecisionComercial());
  });

  it("P1. registrar contacto modifica también un campo no autorizado", () => {
    const c = copiaV2();
    c.organizaciones[0].nombre = "Nombre Cambiado";
    c.eventos[0].estadoNuevo.nombre = "Nombre Cambiado";
    esperarInvalida(c, "historial-incoherente");
  });

  it("P2. registrar una decisión comercial modifica el importe histórico de esa revisión", () => {
    const c = copiaConDecisionComercial();
    const importe = { moneda: "UYU", centesimos: 99900 };
    c.propuestas[0].revisiones[1].importe = importe;
    c.eventos[1].estadoNuevo.revisiones[1].importe = { ...importe };
    esperarInvalida(c, "historial-incoherente");
  });

  it("P3. aprobar una corrección modifica campos no incluidos en la solicitud", () => {
    const c = copiaConAjusteAprobado();
    c.organizaciones[0].localidad = "Localidad No Pedida";
    c.eventos[2].estadoNuevo.localidad = "Localidad No Pedida";
    esperarInvalida(c, "historial-incoherente");
  });

  it("P4. estadoAnterior de un evento consecutivo distinto del estadoNuevo del anterior", () => {
    const c = copiaConAjusteAprobado();
    // evt_4 parte de un estado que nunca produjo evt_1, aunque las versiones encajan (2 → 3).
    c.eventos[2].estadoAnterior.localidad = "Localidad Inventada";
    c.eventos[2].estadoNuevo.localidad = "Localidad Inventada";
    c.organizaciones[0].localidad = "Localidad Inventada";
    esperarInvalida(c, "historial-incoherente");
  });
});

describe("Fase 1.4 · Organización en crear-propuesta", () => {
  it("F1. crear-propuesta con organizacionId coherente es válida", () => {
    esperarValida(copiaConPropuestaCreada());
  });

  it("F2. crear-propuesta sin organizacionId en los datos", () => {
    const c = copiaConPropuestaCreada();
    delete c.comandosAplicados[1].comando.datos.organizacionId;
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("F3. organizacionId con formato inválido", () => {
    const c = copiaConPropuestaCreada();
    c.comandosAplicados[1].comando.datos.organizacionId = "sindicato";
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("F4. organizacionId de una organización inexistente", () => {
    const c = copiaConPropuestaCreada();
    c.comandosAplicados[1].comando.datos.organizacionId = "org_inexistente";
    esperarInvalida(c, "referencia-inexistente");
  });

  it("F5. organizacionId distinto del de la propuesta creada", () => {
    const c = copiaConPropuestaCreada();
    c.comandosAplicados[1].comando.datos.organizacionId = "org_a";
    esperarInvalida(c, "historial-incoherente");
  });

  it("F6. un antecedente rechazado de crear-propuesta conserva sus datos tal como se intentaron", () => {
    const c = copiaV2();
    c.antecedentesRechazados[0].comando = {
      ...c.antecedentesRechazados[0].comando,
      tipo: "crear-propuesta",
      entidad: { tipo: "propuesta", id: "prp_nunca_creada" },
      revisionEsperada: 0,
      datos: { importe: null },
    };
    esperarValida(c);
  });
});

describe("Fase 1.4 · Motivo de la decisión de una solicitud", () => {
  it("M1. una solicitud rechazada conserva el motivo de su decisión", () => {
    const c = copiaConSolicitudRechazada();
    guardarCrudo(JSON.stringify(c));
    const lectura = leerEstado(HOY);
    expect(lectura.estado).toBe("valida");
    if (lectura.estado !== "valida") return;
    const sol = lectura.datos.solicitudes.find((s) => s.id === "sol_c");
    expect(sol?.decision.motivo).toBe("El rol vigente es correcto");
    expect(sol?.motivo).toBe("Rol de contacto mal cargado");
  });

  it("M2. el motivo de la decisión es opcional (null)", () => {
    esperarValida(copiaConSolicitudRechazada(null));
  });

  it("M3. una decisión pendiente no puede tener motivo", () => {
    const c = copiaV2();
    c.solicitudes[0].decision.motivo = "Anticipado";
    esperarInvalida(c, "decision-incoherente");
  });

  it("M4. decisión sin la clave motivo", () => {
    const c = copiaV2();
    delete c.solicitudes[1].decision.motivo;
    esperarInvalida(c, "estructura-incompleta");
  });

  it("M5. motivo de la decisión vacío", () => {
    const c = copiaV2();
    c.solicitudes[1].decision.motivo = "   ";
    esperarInvalida(c, "estructura-incompleta");
  });

  it("M6. decidir-solicitud sin motivo en los datos", () => {
    const c = copiaConSolicitudRechazada();
    c.comandosAplicados[1].comando.datos = { decision: "rechazada" };
    esperarInvalida(c, "datos-comando-invalidos");
  });

  it("M7. el motivo registrado en la decisión no coincide con el del comando", () => {
    const c = copiaConSolicitudRechazada();
    c.solicitudes[2].decision.motivo = "Otro motivo";
    c.eventos[1].estadoNuevo.decision.motivo = "Otro motivo";
    esperarInvalida(c, "historial-incoherente");
  });

  it("M8. la decisión no puede sustituir el motivo de los cambios solicitados", () => {
    const c = copiaConSolicitudRechazada();
    c.solicitudes[2].motivo = "El rol vigente es correcto";
    c.eventos[1].estadoNuevo.motivo = "El rol vigente es correcto";
    esperarInvalida(c, "historial-incoherente");
  });

  it("M9. v1: la decisión con motivo queda pendiente de migración; sin la clave es inválida", () => {
    const v1 = copiaV1();
    v1.solicitudes[1].decision.motivo = "No corresponde todavía";
    guardarCrudo(JSON.stringify(v1));
    expect(leerEstado(HOY).estado).toBe("pendiente-migracion");
    delete v1.solicitudes[1].decision.motivo;
    esperarInvalida(v1, "estructura-incompleta");
  });
});

describe("Fase 1.4 · Verificación D-3 (revisiones en operaciones sobre varios registros)", () => {
  it("V1. aprobación cuya versión de partida no es la versión vigente de la organización", () => {
    const c = copiaConAjusteAprobado();
    // org_a estaba en la versión 2 al aprobarse; la solicitud decía partir de la 1 (desactualizada).
    c.solicitudes[2].partida.versionPartida = 1;
    c.eventos[1].estadoAnterior.partida.versionPartida = 1;
    c.eventos[1].estadoNuevo.partida.versionPartida = 1;
    esperarInvalida(c, "historial-incoherente");
  });
});

describe("Fase 1.5 · R-2 · Motivo de la corrección en el evento confirmado", () => {
  const MOTIVO_DECISION = "Corrección verificada con la organización";
  /** Aprobación con un motivo de la decisión distinto del motivo de los cambios solicitados. */
  function aprobadaConMotivoDeDecision(): Copia {
    const c = copiaConAjusteAprobado();
    c.solicitudes[2].decision.motivo = MOTIVO_DECISION;
    c.eventos[1].estadoNuevo.decision.motivo = MOTIVO_DECISION;
    c.comandosAplicados[1].comando.datos.motivo = MOTIVO_DECISION;
    return c;
  }

  it("C1. el ajuste conserva el motivo de la solicitud aunque la decisión tenga otro motivo", () => {
    const c = aprobadaConMotivoDeDecision();
    expect(c.eventos[2].motivo).toBe(c.solicitudes[2].motivo);
    esperarValida(c);
  });

  it("C2. evento de ajuste con un motivo distinto del de la solicitud", () => {
    const c = copiaConAjusteAprobado();
    c.eventos[2].motivo = "Motivo que nadie solicitó";
    esperarInvalida(c, "historial-incoherente");
  });

  it("C3. el motivo de la decisión no puede sustituir al de la solicitud en el ajuste", () => {
    const c = aprobadaConMotivoDeDecision();
    c.eventos[2].motivo = MOTIVO_DECISION;
    esperarInvalida(c, "historial-incoherente");
  });

  it("C4. reescribir el motivo de la solicitud sin su ajuste confirmado invalida la copia entera", () => {
    const c = copiaConAjusteAprobado();
    const reescrito = "Motivo reescrito después";
    c.solicitudes[2].motivo = reescrito;
    c.eventos[1].estadoAnterior.motivo = reescrito;
    c.eventos[1].estadoNuevo.motivo = reescrito;
    esperarInvalida(c, "historial-incoherente");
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
