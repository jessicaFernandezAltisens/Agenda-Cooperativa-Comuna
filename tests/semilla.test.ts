/**
 * Fase 2.6 · Semilla: generación, coherencia histórica e inicialización.
 * Reloj fijo de generación: 2026-12-04T15:00Z (mediodía del 4 de diciembre en Montevideo).
 * El catálogo esperado se transcribe AQUÍ del briefing, de forma independiente del módulo de la semilla.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ajustesPendientes,
  cierresConfirmados,
  conteoPorEtapa,
  organizacionesActivas,
  organizacionesSinContacto,
  seguimientoActivas,
  solicitudesPendientes,
  solicitudesRechazadas,
} from "@/lib/consultas";
import { diasSinContacto } from "@/lib/seguimiento";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import { crearMotor } from "@/motor/motor";
import { adaptadorLocalStorage } from "@/motor/persistencia";
import { hoyDe, relojFijo } from "@/motor/reloj";
import { inicializarAlmacen } from "@/semilla/inicializacion";
import { generarSemilla, idOrganizacionSemilla, ID_SEMILLA } from "@/semilla/semilla";
import type { Organizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import { copiaV1, copiaV2 } from "./fixtures";

const GENERACION = "2026-12-04T15:00:00.000Z";
const RELOJ = relojFijo(GENERACION);
const HOY = hoyDe(RELOJ);

// Catálogo del briefing: nombre, tipo, localidad, área, etapa, días sin contacto, importe en pesos.
const ESPERADO: [string, string, string, string, string, number, number | null][] = [
  ["Sindicato de Trabajadores Gráficos", "sindicato", "Montevideo", "formacion", "propuesta-enviada", 20, 85000],
  ["Federación de Cooperativas del Litoral", "cooperativa-segundo-grado", "Paysandú", "analisis-economico", "propuesta-enviada", 18, 140000],
  ["Cooperativa de Vivienda Barrio Norte", "cooperativa-primer-grado", "Montevideo", "investigacion", "trabajo-en-curso", 5, null],
  ["Red de Ollas Comunitarias del Oeste", "organizacion-social", "Montevideo", "acompanamiento-gestion", "trabajo-en-curso", 12, null],
  ["Gremial de Pequeños Comercios", "gremial", "Canelones", "analisis-economico", "consulta", 35, null],
  ["Sindicato de la Salud Privada", "sindicato", "Salto", "formacion", "consulta", 8, null],
  ["Cooperativa Textil Las Piedras", "cooperativa-primer-grado", "Canelones", "acompanamiento-gestion", "finalizado", 45, null],
  ["Colectivo de Huertas Urbanas", "organizacion-social", "Montevideo", "investigacion", "finalizado", 90, null],
  ["Instituto de Estudios Laborales", "otra-institucion", "Montevideo", "investigacion", "en-pausa", 60, null],
  ["Cooperativa de Transporte del Este", "cooperativa-primer-grado", "Maldonado", "analisis-economico", "propuesta-enviada", 3, 60000],
];

let s: PersistenciaV2;
beforeEach(() => {
  s = generarSemilla(RELOJ);
});
const orgN = (n: number) => s.organizaciones.find((o) => o.id === idOrganizacionSemilla(n))!;
const solicitud = (id: string) => s.solicitudes.find((x) => x.id === id)!;

describe("Fase 2.6 · Catálogo inicial", () => {
  it("SE1. diez organizaciones activas, sin ninguna adicional (ni el ciclo de formación propio)", () => {
    expect(s.organizaciones).toHaveLength(10);
    expect(organizacionesActivas(s)).toHaveLength(10);
    expect(s.organizaciones.some((o) => /ciclo|formación abierto|Comuna/i.test(o.nombre))).toBe(false);
  });

  it("SE2. correspondencia exacta con el catálogo, identificadas como datos de ejemplo", () => {
    ESPERADO.forEach(([nombre, tipo, localidad, area, etapa, dias], i) => {
      const o = orgN(i + 1);
      expect(o).toMatchObject({ nombre: `${nombre} (ejemplo)`, tipo, localidad, areaTrabajo: area, etapa, archivadaEn: null });
      expect(diasSinContacto(o, HOY)).toBe(dias);
    });
  });

  it("SE3. distribución por etapas", () => {
    expect(conteoPorEtapa(s)).toEqual({ consulta: 2, "propuesta-enviada": 3, "trabajo-en-curso": 2, finalizado: 2, "en-pausa": 1 });
  });

  it("SE4. importes comerciales: solo las organizaciones 1, 2 y 10, en centésimos, revisión 1 pendiente", () => {
    const resumen = s.propuestas.map((p) => [p.organizacionId, p.revisiones.length, p.revisiones[0].importe, p.revisiones[0].decision.estado, p.creadaPor]);
    expect(resumen).toEqual(
      ESPERADO.map((e, i) => [i + 1, e[6]] as const)
        .filter(([, pesos]) => pesos !== null)
        .map(([n, pesos]) => [idOrganizacionSemilla(n), 1, { moneda: "UYU", centesimos: (pesos as number) * 100 }, "pendiente", "act_operacion"]),
    );
    expect(s.propuestas.map((p) => p.revisiones[0].importe!.centesimos)).toEqual([8500000, 14000000, 6000000]);
  });

  it("SE5. exactamente tres organizaciones en «Sin contacto»", () => {
    const lista = organizacionesSinContacto(s, HOY).map((o) => [o.nombre, diasSinContacto(o, HOY)]);
    expect(lista).toEqual([
      ["Gremial de Pequeños Comercios (ejemplo)", 35],
      ["Sindicato de Trabajadores Gráficos (ejemplo)", 20],
      ["Federación de Cooperativas del Litoral (ejemplo)", 18],
    ]);
  });

  it("SE6. Finalizado y En pausa quedan fuera de «Sin contacto» aunque superen cualquier límite", () => {
    const fuera = seguimientoActivas(s, HOY).filter((e) => [7, 8, 9].map(idOrganizacionSemilla).includes(e.organizacionId));
    expect(fuera.map((e) => [e.diasSinContacto, e.limiteDias, e.sinContacto])).toEqual([
      [45, null, false],
      [90, null, false],
      [60, null, false],
    ]);
  });

  it("SE7. un contacto por rol, nunca un nombre de persona", () => {
    for (const o of s.organizaciones) {
      expect(o.contactoRol).toMatch(/^(Secretaría|Comisión|Coordinación|Gerencia|Consejo|Dirección)\b/);
    }
  });
});

describe("Fase 2.6 · Coherencia histórica", () => {
  it("SE8. identificadores únicos en toda la instantánea", () => {
    const ids = [
      ...s.organizaciones.map((o) => o.id),
      ...s.propuestas.flatMap((p) => [p.id, ...p.revisiones.map((r) => r.id)]),
      ...s.solicitudes.map((x) => x.id),
      ...s.comandosAplicados.map((a) => a.comando.id),
      ...s.antecedentesRechazados.map((r) => r.comando.id),
      ...s.eventos.map((e) => e.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("SE9. referencias válidas y validación completa de la instantánea", () => {
    expect(validarV2(s, HOY)).toEqual({ ok: true });
    const orgs = new Set(s.organizaciones.map((o) => o.id));
    expect(s.propuestas.every((p) => orgs.has(p.organizacionId))).toBe(true);
    expect(s.solicitudes.every((x) => orgs.has(x.partida.entidad.id))).toBe(true);
    const cmds = new Set(s.comandosAplicados.map((a) => a.comando.id));
    expect(s.eventos.every((e) => cmds.has(e.comandoId))).toBe(true);
  });

  it("SE10. cinco comandos aplicados con revisiones consecutivas 1–5", () => {
    expect(s.revision).toBe(5);
    expect(s.comandosAplicados.map((a) => [a.comando.id, a.comando.tipo, a.comando.actor, a.revision])).toEqual([
      ["cmd_semilla_1", "crear-solicitud", "act_operacion", 1],
      ["cmd_semilla_2", "decidir-solicitud", "act_revisor", 2],
      ["cmd_semilla_3", "crear-solicitud", "act_operacion", 3],
      ["cmd_semilla_4", "crear-solicitud", "act_operacion", 4],
      ["cmd_semilla_5", "decidir-solicitud", "act_revisor", 5],
    ]);
    expect(s.eventos.map((e) => [e.comandoId, e.entidad.id, e.versionAnterior, e.versionNueva, e.revisionGlobal])).toEqual([
      ["cmd_semilla_1", ID_SEMILLA.cierre7, 0, 1, 1],
      ["cmd_semilla_2", ID_SEMILLA.cierre7, 1, 2, 2],
      ["cmd_semilla_2", idOrganizacionSemilla(7), 1, 2, 2],
      ["cmd_semilla_3", ID_SEMILLA.ajuste7, 0, 1, 3],
      ["cmd_semilla_4", ID_SEMILLA.correccion4, 0, 1, 4],
      ["cmd_semilla_5", ID_SEMILLA.correccion4, 1, 2, 5],
    ]);
  });

  it("SE11. un antecedente rechazado sin evento: Operación intenta finalizar directamente la organización 3", () => {
    expect(s.antecedentesRechazados).toHaveLength(1);
    const [r] = s.antecedentesRechazados;
    expect(r).toMatchObject({
      comando: { id: "cmd_semilla_6", tipo: "cambiar-etapa", actor: "act_operacion", entidad: { id: idOrganizacionSemilla(3) }, datos: { etapa: "finalizado" } },
      codigo: "datos-invalidos",
      detalle: expect.stringContaining("Finalizado requiere solicitud autorizada"),
      sintetico: true,
    });
    expect(s.eventos.some((e) => e.comandoId === "cmd_semilla_6")).toBe(false);
    expect(orgN(3)).toMatchObject({ etapa: "trabajo-en-curso", version: 1 });
  });

  it("SE12. cierre confirmado de la organización 7: de Trabajo en curso a Finalizado", () => {
    expect(cierresConfirmados(s).map((x) => x.id)).toEqual([ID_SEMILLA.cierre7]);
    expect(orgN(7)).toMatchObject({ etapa: "finalizado", version: 2 });
    const ev = s.eventos.find((e) => e.entidad.id === idOrganizacionSemilla(7))!;
    expect((ev.estadoAnterior as Organizacion).etapa).toBe("trabajo-en-curso");
    expect(ev).toMatchObject({ solicitudId: ID_SEMILLA.cierre7, motivo: solicitud(ID_SEMILLA.cierre7).motivo });
  });

  it("SE13. ajuste pendiente sobre la organización 7 cerrada, sin efectos", () => {
    expect(ajustesPendientes(s).map((x) => x.id)).toEqual([ID_SEMILLA.ajuste7]);
    expect(solicitud(ID_SEMILLA.ajuste7).partida).toEqual({ entidad: { tipo: "organizacion", id: idOrganizacionSemilla(7) }, versionPartida: 2 });
    expect(orgN(7).contactoRol).toBe("Consejo Directivo");
    expect(solicitudesPendientes(s).map((x) => x.id)).toEqual([ID_SEMILLA.ajuste7]);
  });

  it("SE14. solicitud rechazada sobre la organización 4, con motivo de la decisión; la 4 intacta", () => {
    expect(solicitudesRechazadas(s).map((x) => x.id)).toEqual([ID_SEMILLA.correccion4]);
    expect(solicitud(ID_SEMILLA.correccion4).decision).toMatchObject({ estado: "rechazada", decisor: "act_revisor", motivo: expect.any(String) });
    expect(orgN(4)).toMatchObject({ version: 1, contactoRol: "Coordinación General" });
    expect(s.eventos.some((e) => e.entidad.id === idOrganizacionSemilla(4))).toBe(false);
  });

  it("SE15. creador y decisor distintos en todas las decisiones", () => {
    for (const x of s.solicitudes.filter((y) => y.decision.estado !== "pendiente")) {
      expect(x.creadaPor).toBe("act_operacion");
      expect(x.decision.decisor).toBe("act_revisor");
    }
  });

  it("SE16. valores históricos conservados y orden cronológico entre 40 y 4 días antes", () => {
    for (const x of s.solicitudes) {
      const creacion = s.eventos.find((e) => e.entidad.id === x.id && e.versionAnterior === 0)!;
      expect((creacion.estadoNuevo as typeof x).motivo).toBe(x.motivo);
    }
    const instantes = [...s.comandosAplicados.map((a) => a.comando.instante), s.antecedentesRechazados[0].comando.instante];
    expect([...instantes].sort()).toEqual(instantes);
    expect(instantes[0]).toBe("2026-10-25T15:00:00.000Z"); // 40 días antes
    expect(instantes.at(-1)).toBe("2026-11-30T15:00:00.000Z"); // 4 días antes
    // Cada evento tiene el instante histórico de su comando (sin restos del fechado).
    for (const e of s.eventos) {
      expect(e.instante).toBe(s.comandosAplicados.find((a) => a.comando.id === e.comandoId)!.comando.instante);
    }
    expect(JSON.stringify(s)).not.toContain("2026-12-04T15:00:00.00");
  });

  it("SE17. la generación es determinista para el mismo reloj", () => {
    expect(generarSemilla(RELOJ)).toEqual(s);
  });
});

describe("Fase 2.6 · Inicialización con la clave agenda-comuna:estado", () => {
  const almacen = new Map<string, string>();
  let escrituras = 0;
  let lanzar = false;
  beforeEach(() => {
    almacen.clear();
    almacen.set("otra-app:datos", "intacto");
    escrituras = 0;
    lanzar = false;
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => (almacen.has(k) ? almacen.get(k)! : null),
        setItem: (k: string, v: string) => {
          if (lanzar) throw new Error("QuotaExceededError");
          escrituras++;
          almacen.set(k, v);
        },
        clear: () => {
          throw new Error("No se debe usar clear()");
        },
      },
    });
  });
  const iniciar = (reloj = RELOJ) => inicializarAlmacen(adaptadorLocalStorage, reloj);

  it("SE18. sin clave: genera, valida y guarda la semilla una sola vez", () => {
    const r = iniciar();
    expect(r.estado).toBe("sembrado");
    expect(escrituras).toBe(1);
    expect(JSON.parse(almacen.get(CLAVE_PERSISTENCIA)!)).toEqual(s);
    expect(almacen.get("otra-app:datos")).toBe("intacto");
  });

  it("SE19. una lista vacía válida se conserva: no es una primera visita", () => {
    const vacio = JSON.stringify(estadoVacio());
    almacen.set(CLAVE_PERSISTENCIA, vacio);
    expect(iniciar()).toMatchObject({ estado: "existente", datos: { organizaciones: [] } });
    expect(escrituras).toBe(0);
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(vacio);
  });

  it("SE20. los datos existentes válidos se conservan", () => {
    const existentes = JSON.stringify(copiaV2());
    almacen.set(CLAVE_PERSISTENCIA, existentes);
    expect(iniciar().estado).toBe("existente");
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(existentes);
    expect(escrituras).toBe(0);
  });

  it("SE21. datos inválidos, truncados, desconocidos o v1: ni se sobrescriben ni se regenera la semilla", () => {
    // Fase 4.3: una copia v1 VÁLIDA ya no queda «pendiente»: con el adaptador real se migra (tests/migracion.test.ts).
    // Aquí se conserva la comprobación con un adaptador SIN migración, que la deja intacta como antes.
    const sinMigracion = { leer: adaptadorLocalStorage.leer, guardar: adaptadorLocalStorage.guardar };
    const casos: [string, boolean][] = [
      [JSON.stringify(copiaV2()).slice(0, 80), true],
      [JSON.stringify({ ...copiaV2(), organizaciones: "x" }), true],
      [JSON.stringify({ schemaVersion: 9 }), true],
      [JSON.stringify(copiaV1()), false],
      [JSON.stringify({ ...copiaV1(), organizaciones: "x" }), true], // v1 inválida: tampoco con el adaptador real
    ];
    const lecturas = casos.map(([texto, real]) => {
      almacen.set(CLAVE_PERSISTENCIA, texto);
      const r = real ? iniciar() : inicializarAlmacen(sinMigracion, RELOJ);
      expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(texto);
      return r;
    });
    expect(lecturas.map((r) => [r.estado, "lectura" in r ? r.lectura : null])).toEqual([
      ["no-utilizable", "invalida"],
      ["no-utilizable", "invalida"],
      ["no-utilizable", "formato-desconocido"],
      ["no-utilizable", "pendiente-migracion"],
      ["no-utilizable", "invalida"],
    ]);
    expect(escrituras).toBe(0);
  });

  it("SE22. fallo del guardado inicial: sin estado confirmado, la clave sigue ausente y se puede reintentar", () => {
    lanzar = true;
    expect(iniciar()).toMatchObject({ estado: "fallo-guardado" });
    expect(almacen.has(CLAVE_PERSISTENCIA)).toBe(false);
    lanzar = false;
    expect(iniciar().estado).toBe("sembrado");
    expect(escrituras).toBe(1);
  });

  it("SE23. al recargar no se repiten los comandos históricos", () => {
    iniciar();
    expect(iniciar().estado).toBe("existente"); // recarga
    const motor = crearMotor({ adaptador: adaptadorLocalStorage, reloj: RELOJ });
    expect(motor.estado()!.comandosAplicados).toHaveLength(5);
    expect(motor.estado()!.eventos).toHaveLength(6);
    // Volver a enviar un antecedente devuelve su resultado registrado, sin efectos ni escrituras.
    expect(motor.ejecutar(s.comandosAplicados[1].comando)).toMatchObject({ estado: "aplicado", repetido: true });
    expect(motor.ejecutar(s.antecedentesRechazados[0].comando)).toEqual({
      estado: "rechazado",
      codigo: "datos-invalidos",
      detalle: s.antecedentesRechazados[0].detalle,
    });
    expect(escrituras).toBe(1);
  });

  it("SE24. las fechas guardadas no se recalculan al recargar días después", () => {
    iniciar();
    const guardado = almacen.get(CLAVE_PERSISTENCIA);
    const despues = iniciar(relojFijo("2026-12-14T15:00:00.000Z"));
    expect(despues.estado).toBe("existente");
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(guardado);
    if (despues.estado === "existente") {
      expect(despues.datos.organizaciones.map((o) => o.fechaUltimoContacto)).toEqual(s.organizaciones.map((o) => o.fechaUltimoContacto));
    }
  });

  it("SE25. los días sin contacto evolucionan con el reloj sobre las fechas guardadas", () => {
    const r = iniciar();
    const datos = (r as { datos: PersistenciaV2 }).datos;
    const sin = (fecha: string) => organizacionesSinContacto(datos, fecha).map((o) => o.id);
    expect(sin("2026-12-04")).toEqual([5, 1, 2].map(idOrganizacionSemilla));
    expect(sin("2026-12-13")).toEqual([5, 1, 2].map(idOrganizacionSemilla)); // la 4 llega a 21: todavía no
    expect(sin("2026-12-14")).toEqual([5, 1, 2, 4].map(idOrganizacionSemilla)); // la 4 supera 21
    expect(sin("2026-12-27")).toContain(idOrganizacionSemilla(6)); // la 6 llega a 31 en Consulta
    expect(sin("2026-12-27")).not.toContain(idOrganizacionSemilla(9)); // En pausa, nunca
  });
});

describe("Fase 2.6 · Caso de aceptación de la Federación con la semilla real", () => {
  it("FS. 18 días y en «Sin contacto»; tras registrar contacto, 0 días, fuera de la lista y en Propuesta enviada", () => {
    const almacen = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => (almacen.has(k) ? almacen.get(k)! : null),
        setItem: (k: string, v: string) => void almacen.set(k, v),
      },
    });
    expect(inicializarAlmacen(adaptadorLocalStorage, RELOJ).estado).toBe("sembrado");
    const motor = crearMotor({ adaptador: adaptadorLocalStorage, reloj: RELOJ });
    const id = idOrganizacionSemilla(2);
    const fed = () => motor.estado()!.organizaciones.find((o) => o.id === id)!;

    expect(fed().nombre).toBe("Federación de Cooperativas del Litoral (ejemplo)");
    expect(diasSinContacto(fed(), HOY)).toBe(18);
    expect(organizacionesSinContacto(motor.estado()!, HOY).map((o) => o.id)).toContain(id);

    const r = motor.ejecutar({
      id: "cmd_federacion_contacto",
      tipo: "registrar-contacto",
      entidad: { tipo: "organizacion", id },
      actor: "act_operacion",
      instante: GENERACION,
      revisionEsperada: 1,
      datos: { fecha: HOY },
    });
    expect(r.estado).toBe("aplicado");
    expect(diasSinContacto(fed(), HOY)).toBe(0);
    expect(organizacionesSinContacto(motor.estado()!, HOY).map((o) => o.id)).not.toContain(id);
    expect(fed().etapa).toBe("propuesta-enviada");
    expect(JSON.parse(almacen.get(CLAVE_PERSISTENCIA)!).revision).toBe(6);
  });
});
