/**
 * Fase 2.1 · Infraestructura del motor de reglas.
 * Las reglas usadas aquí son AISLADAS DE PRUEBA: el motor todavía no incluye reglas de negocio reales.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { relojFijo } from "@/motor/reloj";
import type { RegistroReglas, ReglaComando } from "@/motor/tipos";
import { validarV2 } from "@/lib/validacion";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { adaptadorEnMemoria, esperarNegocioIntacto } from "./apoyoMotor";
import { copiaV2, HOY, organizacionB, type Copia } from "./fixtures";

// Mediodía en Montevideo del día de referencia de las pruebas.
const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");

/** Regla de PRUEBA para `registrar-contacto`: solo actualiza la fecha; rechaza fechas anteriores a la vigente. */
const contactoDePrueba: ReglaComando<"registrar-contacto"> = (ctx) => {
  const org = ctx.buscar(ctx.comando.entidad) as Organizacion;
  if (ctx.comando.datos.fecha < org.fechaUltimoContacto) {
    return ctx.rechazar("regla-incumplida", "La fecha es anterior al último contacto registrado.");
  }
  return ctx.aplicar({
    entidad: ctx.comando.entidad,
    estadoNuevo: { ...org, fechaUltimoContacto: ctx.comando.datos.fecha },
    efecto: "Contacto registrado",
  });
};
const REGLAS_PRUEBA: RegistroReglas = { "registrar-contacto": contactoDePrueba };

/** Estado base válido: una organización (org_b, versión 1, último contacto 2026-11-01) sin eventos. */
function base(): PersistenciaV2 {
  return { ...estadoVacio(), organizaciones: [organizacionB()] };
}

function contacto(id: string, fecha = "2026-12-01", extra: Partial<Copia> = {}): Copia {
  return {
    id,
    tipo: "registrar-contacto",
    entidad: { tipo: "organizacion", id: "org_b" },
    actor: "act_operacion",
    instante: "2026-12-04T15:00:00.000Z",
    revisionEsperada: 1,
    datos: { fecha },
    ...extra,
  };
}

let ids = 0;
const generarIdEvento = () => `evt_prueba_${++ids}` as const;
beforeEach(() => {
  ids = 0;
});

function motorCon(adaptador: AdaptadorPersistencia, reglas: RegistroReglas = REGLAS_PRUEBA): Motor {
  return crearMotor({ adaptador, reloj: RELOJ, reglas, generarIdEvento });
}

describe("Fase 2.1 · Motor: ejecución y confirmación", () => {
  it("E1. ejecuta un comando de prueba: un evento, revisión y versión +1, una escritura", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const r = motor.ejecutar(contacto("cmd_e1"));
    expect(r.estado).toBe("aplicado");
    if (r.estado !== "aplicado") return;
    expect(r.repetido).toBe(false);
    expect(r.aplicado.revision).toBe(1);
    const estado = motor.estado()!;
    expect(estado.revision).toBe(1);
    expect(estado.organizaciones[0]).toMatchObject({ version: 2, fechaUltimoContacto: "2026-12-01", etapa: "trabajo-en-curso" });
    expect(estado.eventos).toHaveLength(1);
    expect(estado.eventos[0]).toMatchObject({
      comandoId: "cmd_e1",
      actor: "act_operacion",
      perfil: "operacion",
      instante: "2026-12-04T15:00:00.000Z",
      versionAnterior: 1,
      versionNueva: 2,
      revisionGlobal: 1,
    });
    expect(registro.escrituras).toBe(1);
    expect(JSON.parse(adaptador.crudo()!)).toEqual(estado);
    expect(validarV2(estado, HOY).ok).toBe(true);
  });

  it("E2. no muta el estado confirmado anterior ni el comando recibido", () => {
    const { adaptador } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const antes = motor.estado()!;
    const fotoAntes = JSON.stringify(antes);
    const cmd = contacto("cmd_e2");
    const fotoCmd = JSON.stringify(cmd);
    motor.ejecutar(cmd);
    expect(JSON.stringify(antes)).toBe(fotoAntes);
    expect(motor.estado()).not.toBe(antes);
    expect(JSON.stringify(cmd)).toBe(fotoCmd);
    expect(Object.isFrozen(antes.organizaciones[0])).toBe(true);
    // Alterar el comando original después no cambia lo confirmado.
    cmd.datos.fecha = "2026-12-02";
    expect(motor.estado()!.comandosAplicados[0].comando.datos).toEqual({ fecha: "2026-12-01" });
  });

  it("E3. una regla que intenta mutar el estado confirmado se rechaza sin escribir", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const mutante: ReglaComando<"registrar-contacto"> = (ctx) => {
      (ctx.buscar(ctx.comando.entidad) as { fechaUltimoContacto: string }).fechaUltimoContacto = "2026-12-01";
      return ctx.aplicar();
    };
    const motor = motorCon(adaptador, { "registrar-contacto": mutante });
    const r = motor.ejecutar(contacto("cmd_e3"));
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(motor.estado()!.organizaciones[0].fechaUltimoContacto).toBe("2026-11-01");
    expect(registro.intentos).toBe(0);
  });

  it("E4. confirma solo después de guardar: durante la escritura el estado sigue siendo el anterior", () => {
    const { adaptador } = adaptadorEnMemoria(base());
    const orden: string[] = [];
    let motor: Motor;
    const espia: AdaptadorPersistencia = {
      leer: adaptador.leer,
      guardar: (estado, hoy) => {
        orden.push(`guardar (confirmado: revisión ${motor.estado()!.revision})`);
        return adaptador.guardar(estado, hoy);
      },
    };
    motor = motorCon(espia);
    motor.suscribir((e) => orden.push(`notificado (revisión ${e.revision})`));
    const r = motor.ejecutar(contacto("cmd_e4"));
    orden.push(`resultado ${r.estado}`);
    expect(orden).toEqual(["guardar (confirmado: revisión 0)", "notificado (revisión 1)", "resultado aplicado"]);
  });

  it("E5. la instantánea resultante se valida entera: una regla defectuosa no se guarda", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const defectuosa: ReglaComando<"registrar-contacto"> = (ctx) => {
      const org = ctx.buscar(ctx.comando.entidad) as Organizacion;
      return ctx.aplicar({
        entidad: ctx.comando.entidad,
        estadoNuevo: { ...org, fechaUltimoContacto: ctx.comando.datos.fecha, nombre: "Nombre no autorizado" },
        efecto: "Contacto registrado",
      });
    };
    const motor = motorCon(adaptador, { "registrar-contacto": defectuosa });
    const r = motor.ejecutar(contacto("cmd_e5"));
    expect(r).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(registro.intentos).toBe(0);
    expect(motor.estado()!.revision).toBe(0);
  });
});

describe("Fase 2.1 · Motor: idempotencia", () => {
  it("I1. doble envío: mismo id y datos devuelve el mismo resultado sin otro efecto ni escritura", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const r1 = motor.ejecutar(contacto("cmd_i1"));
    const r2 = motor.ejecutar(contacto("cmd_i1", "2026-12-01", { instante: "2026-12-04T15:05:00.000Z" }));
    expect(r2).toMatchObject({ estado: "aplicado", repetido: true });
    if (r1.estado !== "aplicado" || r2.estado !== "aplicado") return;
    expect(r2.aplicado).toEqual(r1.aplicado);
    expect(registro.escrituras).toBe(1);
    expect(motor.estado()!.eventos).toHaveLength(1);
  });

  it("I2. el doble envío se reconoce aunque el registro haya cambiado después (idempotencia antes que versión)", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    motor.ejecutar(contacto("cmd_i2a", "2026-12-01"));
    motor.ejecutar(contacto("cmd_i2b", "2026-12-03", { revisionEsperada: 2 }));
    const r = motor.ejecutar(contacto("cmd_i2a", "2026-12-01"));
    expect(r).toMatchObject({ estado: "aplicado", repetido: true });
    expect(registro.escrituras).toBe(2);
    expect(motor.estado()!.revision).toBe(2);
  });

  it("I3. después de recargar, un comando aplicado repetido devuelve el mismo resultado sin escribir", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const r1 = motorCon(adaptador).ejecutar(contacto("cmd_i3"));
    const recargado = motorCon(adaptador);
    const r2 = recargado.ejecutar(contacto("cmd_i3"));
    expect(r2).toMatchObject({ estado: "aplicado", repetido: true });
    if (r1.estado === "aplicado" && r2.estado === "aplicado") expect(r2.aplicado).toEqual(r1.aplicado);
    expect(registro.escrituras).toBe(1);
    expect(recargado.estado()!.eventos).toHaveLength(1);
  });

  it("I4. id reutilizado con otros datos: rechazo sin escritura, también después de recargar", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    motor.ejecutar(contacto("cmd_i4", "2026-12-01"));
    const antes = motor.estado();
    expect(motor.ejecutar(contacto("cmd_i4", "2026-12-02"))).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(motorCon(adaptador).ejecutar(contacto("cmd_i4", "2026-12-02"))).toMatchObject({ codigo: "id-reutilizado" });
    expect(registro.escrituras).toBe(1);
  });

  it("I5. un antecedente rechazado persistido conserva su resultado; con otros datos, id reutilizado", () => {
    const c = copiaV2();
    const { adaptador, registro } = adaptadorEnMemoria(c);
    const motor = motorCon(adaptador);
    const original = c.antecedentesRechazados[0];
    expect(motor.ejecutar(original.comando)).toEqual({ estado: "rechazado", codigo: original.codigo, detalle: original.detalle });
    expect(motor.ejecutar({ ...original.comando, datos: { etapa: "en-pausa" } })).toMatchObject({ codigo: "id-reutilizado" });
    expect(registro.intentos).toBe(0);
  });

  it("I6. un rechazo se recuerda en la sesión aunque el estado cambie; con otros datos, id reutilizado", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const r1 = motor.ejecutar(contacto("cmd_i6", "2026-10-01")); // anterior al último contacto: regla
    expect(r1).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(motor.ejecutar(contacto("cmd_i6", "2026-10-01"))).toBe(r1);
    expect(motor.ejecutar(contacto("cmd_i6", "2026-12-01"))).toMatchObject({ codigo: "id-reutilizado" });
    expect(registro.intentos).toBe(0);
  });

  // Fase 2.7.1 (R-3 resuelto): antes documentaba la limitación «tras recargar se vuelve a evaluar».
  it("I7. después de recargar, un rechazo en uso devuelve el resultado registrado, sin escrituras de negocio", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    // Rechazo registrable (permiso) en la primera sesión: se registra (una escritura técnica)…
    const r1 = motorCon(adaptador).ejecutar(contacto("cmd_i7", "2026-12-01", { actor: "act_auditor" }));
    expect(r1).toMatchObject({ codigo: "sin-permiso" });
    // …y tras recargar se devuelve el mismo resultado sin reevaluar ni volver a escribir.
    const r = motorCon(adaptador).ejecutar(contacto("cmd_i7", "2026-12-01", { actor: "act_auditor" }));
    expect(r).toEqual(r1);
    expect(registro.intentos).toBe(0);
    expect(registro.tecnicas).toBe(1);
    // Fase 4.1: un conflicto de versión NO se registra (cero escrituras); tras recargar se reevalúa.
    const c1 = motorCon(adaptador).ejecutar(contacto("cmd_i7c", "2026-12-01", { revisionEsperada: 3 }));
    expect(c1).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 3, versionActual: 1 } });
    expect(motorCon(adaptador).ejecutar(contacto("cmd_i7c", "2026-12-01", { revisionEsperada: 3 }))).toEqual(c1);
    expect(registro.intentos + registro.intentosTecnicos).toBe(1); // solo la del permiso
  });
});

describe("Fase 2.1 · Motor: rechazos", () => {
  it("R1m. conflicto de revisión: rechazo con versiones; estado confirmado intacto y sin escritura", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const antes = motor.estado();
    const r = motor.ejecutar(contacto("cmd_r1", "2026-12-01", { revisionEsperada: 2 }));
    expect(r).toEqual({
      estado: "rechazado",
      codigo: "conflicto-version",
      detalle: expect.any(String),
      conflicto: { versionEsperada: 2, versionActual: 1 },
    });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(registro.intentos).toBe(0);
  });

  it("R2m. permisos en el motor: Revisor y Auditor no pueden registrar contacto", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    expect(motor.ejecutar(contacto("cmd_r2a", "2026-12-01", { actor: "act_revisor" }))).toMatchObject({ codigo: "sin-permiso" });
    expect(motor.ejecutar(contacto("cmd_r2b", "2026-12-01", { actor: "act_auditor" }))).toMatchObject({ codigo: "sin-permiso" });
    expect(registro.intentos).toBe(0);
  });

  it("R3m. estructura, referencias y comandos sin regla se rechazan sin escribir", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    expect(motor.ejecutar({ ...contacto("x"), id: "sin-prefijo" })).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(contacto("cmd_r3a", "2026-12-05"))).toMatchObject({ codigo: "datos-invalidos" }); // futura
    expect(
      motor.ejecutar(contacto("cmd_r3b", "2026-12-01", { entidad: { tipo: "organizacion", id: "org_inexistente" } })),
    ).toMatchObject({ codigo: "datos-invalidos" });
    expect(
      motor.ejecutar({ ...contacto("cmd_r3c"), tipo: "cambiar-etapa", datos: { etapa: "en-pausa" } }),
    ).toMatchObject({ codigo: "regla-incumplida" }); // sin regla implementada todavía
    expect(registro.intentos).toBe(0);
  });

  it("R4m. reloj inyectable: «hoy» se calcula en America/Montevideo", () => {
    const { adaptador } = adaptadorEnMemoria(base());
    // 02:30 UTC del 5 de diciembre = 23:30 del 4 en Montevideo: el 5 todavía es futuro.
    const motor = crearMotor({ adaptador, reloj: relojFijo("2026-12-05T02:30:00.000Z"), reglas: REGLAS_PRUEBA, generarIdEvento });
    expect(motor.ejecutar(contacto("cmd_r4a", "2026-12-05"))).toMatchObject({ codigo: "datos-invalidos" });
    expect(motor.ejecutar(contacto("cmd_r4b", "2026-12-04"))).toMatchObject({ estado: "aplicado" });
    expect(motor.estado()!.eventos[0].instante).toBe("2026-12-05T02:30:00.000Z");
  });

  it("R6m. una regla sobre varios registros rechaza por conflicto si otro registro afectado cambió", () => {
    const estado = { ...base(), organizaciones: [organizacionB(), { ...copiaV2().organizaciones[0] }] }; // org_a en versión 2
    const { adaptador, registro } = adaptadorEnMemoria(estado);
    const conOtro: ReglaComando<"registrar-contacto"> = (ctx) => {
      const conflicto = ctx.exigirVersion({ tipo: "organizacion", id: "org_a" }, 1);
      return conflicto ? { ok: false, rechazo: conflicto } : contactoDePrueba(ctx);
    };
    const r = motorCon(adaptador, { "registrar-contacto": conOtro }).ejecutar(contacto("cmd_r6"));
    expect(r).toMatchObject({ codigo: "conflicto-version", conflicto: { versionEsperada: 1, versionActual: 2 } });
    expect(registro.intentos).toBe(0);
  });

  it("R5m. con una copia guardada no utilizable el motor no ejecuta ni escribe", () => {
    const invalida = { ...base(), organizaciones: [organizacionB(), organizacionB()] } as PersistenciaV2; // ids duplicados
    const { adaptador, registro } = adaptadorEnMemoria(invalida);
    const motor = motorCon(adaptador);
    expect(motor.lectura).toBe("invalida");
    expect(motor.estado()).toBeNull();
    expect(motor.ejecutar(contacto("cmd_r5"))).toMatchObject({ estado: "no-disponible" });
    expect(registro.intentos).toBe(0);
  });
});

describe("Fase 2.1 · Motor: fallos de persistencia", () => {
  it("P1m. fallo del adaptador: resultado no definitivo, estado anterior intacto y sin eventos", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    const antes = motor.estado();
    const notificaciones: number[] = [];
    motor.suscribir((e) => notificaciones.push(e.revision));
    adaptador.fallarProximas(1);
    const r = motor.ejecutar(contacto("cmd_p1"));
    expect(r).toEqual({ estado: "fallo-persistencia", comandoId: "cmd_p1", detalle: "Cuota simulada agotada." });
    esperarNegocioIntacto(motor.estado(), antes);
    expect(motor.estado()!.eventos).toHaveLength(0);
    expect(notificaciones).toEqual([]);
    expect(registro.escrituras).toBe(0);
    expect(JSON.parse(adaptador.crudo()!)).toEqual(base());
  });

  it("P2m. reintento con el mismo id tras un fallo: un solo efecto", () => {
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    adaptador.fallarProximas(2);
    expect(motor.ejecutar(contacto("cmd_p2")).estado).toBe("fallo-persistencia");
    expect(motor.ejecutar(contacto("cmd_p2")).estado).toBe("fallo-persistencia");
    const r = motor.ejecutar(contacto("cmd_p2"));
    expect(r).toMatchObject({ estado: "aplicado", repetido: false });
    expect(motor.ejecutar(contacto("cmd_p2"))).toMatchObject({ estado: "aplicado", repetido: true });
    expect(registro.intentos).toBe(3);
    expect(registro.escrituras).toBe(1);
  });

  it("P3m. sin eventos ni comandos duplicados tras fallos, reintentos, dobles envíos y recarga", () => {
    const { adaptador } = adaptadorEnMemoria(base());
    const motor = motorCon(adaptador);
    adaptador.fallarProximas(1);
    motor.ejecutar(contacto("cmd_p3"));
    motor.ejecutar(contacto("cmd_p3"));
    motor.ejecutar(contacto("cmd_p3"));
    motorCon(adaptador).ejecutar(contacto("cmd_p3"));
    const final = JSON.parse(adaptador.crudo()!) as PersistenciaV2;
    expect(final.comandosAplicados.map((a) => a.comando.id)).toEqual(["cmd_p3"]);
    expect(final.eventos).toHaveLength(1);
    expect(new Set(final.eventos.map((e) => e.id)).size).toBe(final.eventos.length);
    expect(final.revision).toBe(1);
  });

  it("P4m. un fallo no se recuerda: el mismo id puede usarse después con otros datos", () => {
    // Fase 4.2: se comprueba con un comando que no es «registrar contacto» (reglas reales): un fallo de guardado
    // no deja resultado y el mismo id puede usarse después con otros datos.
    const { adaptador, registro } = adaptadorEnMemoria(base());
    const motor = crearMotor({ adaptador, reloj: RELOJ, generarIdEvento });
    const editar = (localidad: string): Copia => ({ ...contacto("cmd_p4"), tipo: "editar-organizacion", datos: { campos: { localidad } } });
    adaptador.fallarProximas(1);
    expect(motor.ejecutar(editar("Florida")).estado).toBe("fallo-persistencia");
    expect(motor.ejecutar(editar("Durazno"))).toMatchObject({ estado: "aplicado" });
    // Excepción autorizada (R-8): un «registrar contacto» que falló conserva su intento; otros datos con el mismo
    // id se rechazan sin escrituras.
    const conPrueba = motorCon(adaptador); // regla de prueba de «registrar contacto»
    const intentos = registro.intentos + registro.intentosTecnicos;
    adaptador.fallarProximas(1);
    expect(conPrueba.ejecutar(contacto("cmd_p4c", "2026-12-01", { revisionEsperada: 2 })).estado).toBe("fallo-persistencia");
    expect(conPrueba.ejecutar(contacto("cmd_p4c", "2026-12-02", { revisionEsperada: 2 }))).toMatchObject({ estado: "rechazado", codigo: "id-reutilizado" });
    expect(registro.intentos + registro.intentosTecnicos).toBe(intentos + 1); // solo el intento fallido
  });
});

describe("Fase 2.1 · Motor con el adaptador real de localStorage", () => {
  const almacen = new Map<string, string>();
  let lanzar = false;
  beforeEach(() => {
    almacen.clear();
    lanzar = false;
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => (almacen.has(k) ? almacen.get(k)! : null),
        setItem: (k: string, v: string) => {
          if (lanzar) throw new Error("QuotaExceededError");
          almacen.set(k, v);
        },
      },
    });
  });

  it("L1. guarda en la clave propia y un fallo real del navegador deja la copia anterior intacta", () => {
    almacen.set(CLAVE_PERSISTENCIA, JSON.stringify(base()));
    const motor = crearMotor({ adaptador: adaptadorLocalStorage, reloj: RELOJ, reglas: REGLAS_PRUEBA, generarIdEvento });
    lanzar = true;
    const previo = almacen.get(CLAVE_PERSISTENCIA);
    expect(motor.ejecutar(contacto("cmd_l1")).estado).toBe("fallo-persistencia");
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(previo);
    lanzar = false;
    expect(motor.ejecutar(contacto("cmd_l1")).estado).toBe("aplicado");
    expect(JSON.parse(almacen.get(CLAVE_PERSISTENCIA)!).revision).toBe(1);
    expect([...almacen.keys()]).toEqual([CLAVE_PERSISTENCIA]);
  });
});
