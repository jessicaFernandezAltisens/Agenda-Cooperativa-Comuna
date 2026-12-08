/**
 * Fase 3.1 · Agenda: inicialización y conexión del motor, sin React (entorno Node).
 * localStorage simulado con escrituras contadas y fallos forzables; reloj fijo; semilla real.
 */
import { adaptadorLocalStorage } from "@/motor/persistencia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cantidadSinContacto, conteoPorEtapa, organizacionesActivas, organizacionesSinContacto } from "@/lib/consultas";
import { CLAVE_PERSISTENCIA, estadoVacio } from "@/lib/storage";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { relojFijo } from "@/motor/reloj";
import { idOrganizacionSemilla as org } from "@/semilla/semilla";
import type { PersistenciaV2 } from "@/types/persistencia";
import { copiaV1 } from "./fixtures";

const RELOJ = relojFijo("2026-12-04T15:00:00.000Z");
const almacen = new Map<string, string>();
let escrituras = 0;
let fallos = 0;
beforeEach(() => {
  almacen.clear();
  escrituras = 0;
  fallos = 0;
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => almacen.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (fallos > 0) {
          fallos--;
          throw new Error("QuotaExceededError");
        }
        escrituras++;
        almacen.set(k, v);
      },
      clear: () => {
        throw new Error("No se debe usar clear()");
      },
    },
  });
});

const nueva = (): Agenda => crearAgenda({ reloj: RELOJ });
const lista = (a: Agenda) => {
  const f = a.instantanea();
  if (f.fase !== "lista") throw new Error(`Fase ${f.fase}`);
  return f;
};
const contactoFederacion = (id = "cmd_ag_contacto") => ({
  id,
  tipo: "registrar-contacto",
  entidad: { tipo: "organizacion", id: org(2) },
  actor: "act_operacion",
  instante: "2026-12-04T15:00:00.000Z",
  revisionEsperada: 1,
  datos: { fecha: "2026-12-04" },
});

describe("Fase 3.1 · Agenda: inicialización", () => {
  it("AG1. antes de iniciar no hay estado ni motor; iniciar dos veces inicializa una sola vez", () => {
    const a = nueva();
    expect(a.instantanea()).toEqual({ fase: "iniciando" });
    expect(a.ejecutar(contactoFederacion())).toMatchObject({ estado: "no-disponible" });
    a.iniciar();
    a.iniciar();
    expect(lista(a).origen).toBe("sembrado");
    expect(escrituras).toBe(1);
  });

  it("AG2. la semilla se genera solo si falta la clave; al recargar se usan los datos sin reseed", () => {
    const a = nueva();
    a.iniciar();
    const guardado = almacen.get(CLAVE_PERSISTENCIA);
    const b = nueva(); // recarga
    b.iniciar();
    expect(lista(b).origen).toBe("existente");
    expect(lista(b).estado).toEqual(lista(a).estado);
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(guardado);
    expect(escrituras).toBe(1);
  });

  it("AG3. un estado válido vacío se conserva", () => {
    const vacio = JSON.stringify(estadoVacio());
    almacen.set(CLAVE_PERSISTENCIA, vacio);
    const a = nueva();
    a.iniciar();
    expect(lista(a)).toMatchObject({ origen: "existente", estado: { organizaciones: [] } });
    expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(vacio);
    expect(escrituras).toBe(0);
  });

  it("AG4. copia inválida, desconocida o v1: sin motor operativo, sin escrituras y sin tocar los datos", () => {
    // Fase 4.3: la copia v1 VÁLIDA se migra con el adaptador real (tests/migracion.test.ts); el caso «pendiente de
    // migración» se conserva con un adaptador sin migración. Una v1 inválida sigue intacta con el adaptador real.
    const sinMigracion = { leer: adaptadorLocalStorage.leer, guardar: adaptadorLocalStorage.guardar };
    const casos: [string, string, boolean][] = [
      ["{\"schemaVersion\":2,\"revision\":", "invalida", true],
      [JSON.stringify({ schemaVersion: 7 }), "formato-desconocido", true],
      [JSON.stringify(copiaV1()), "pendiente-migracion", false],
      [JSON.stringify({ ...copiaV1(), propuestas: 3 }), "invalida", true],
    ];
    for (const [texto, motivo, real] of casos) {
      almacen.set(CLAVE_PERSISTENCIA, texto);
      const a = real ? nueva() : crearAgenda({ reloj: RELOJ, adaptador: sinMigracion });
      a.iniciar();
      expect(a.instantanea()).toEqual({ fase: "no-utilizable", motivo });
      expect(a.ejecutar(contactoFederacion())).toMatchObject({ estado: "no-disponible" });
      a.reintentar();
      expect(almacen.get(CLAVE_PERSISTENCIA)).toBe(texto);
    }
    expect(escrituras).toBe(0);
  });

  it("AG5. fallo del guardado inicial: sin motor ni datos provisionales; el reintento carga la semilla", () => {
    fallos = 1;
    const a = nueva();
    a.iniciar();
    expect(a.instantanea()).toMatchObject({ fase: "fallo-guardado", detalle: "El navegador no permitió guardar." });
    expect(a.ejecutar(contactoFederacion())).toMatchObject({ estado: "no-disponible" });
    expect(almacen.has(CLAVE_PERSISTENCIA)).toBe(false);
    a.reintentar();
    expect(lista(a).origen).toBe("sembrado");
    expect(escrituras).toBe(1);
    a.reintentar(); // ya está lista: no hace nada
    expect(escrituras).toBe(1);
  });
});

describe("Fase 3.1 · Agenda: confirmaciones, suscripciones y consultas", () => {
  it("AG6. una confirmación del motor actualiza la instantánea y avisa a los suscriptores", () => {
    const a = nueva();
    a.iniciar();
    const antes = lista(a).estado;
    const avisos = vi.fn();
    a.suscribir(avisos);
    expect(a.ejecutar(contactoFederacion()).estado).toBe("aplicado");
    expect(avisos).toHaveBeenCalledTimes(1);
    const despues = lista(a).estado;
    expect(despues).not.toBe(antes);
    expect(despues.revision).toBe(antes.revision + 1);
    expect(a.instantanea()).toBe(a.instantanea()); // instantánea estable entre cambios
  });

  it("AG7. un fallo de persistencia no cambia el estado confirmado ni avisa", () => {
    const a = nueva();
    a.iniciar();
    const antes = a.instantanea();
    const avisos = vi.fn();
    a.suscribir(avisos);
    fallos = 1;
    expect(a.ejecutar(contactoFederacion()).estado).toBe("fallo-persistencia");
    expect(a.instantanea()).toBe(antes);
    expect(avisos).not.toHaveBeenCalled();
  });

  it("AG8. las suscripciones se liberan", () => {
    const a = nueva();
    a.iniciar();
    const avisos = vi.fn();
    const baja = a.suscribir(avisos);
    expect(a.suscriptores()).toBe(1);
    baja();
    expect(a.suscriptores()).toBe(0);
    a.ejecutar(contactoFederacion());
    expect(avisos).not.toHaveBeenCalled();
  });

  it("AG9. los contadores derivados de la semilla son correctos y cambian con el estado confirmado", () => {
    const a = nueva();
    a.iniciar();
    const hoy = a.hoy();
    const e = (): PersistenciaV2 => lista(a).estado as PersistenciaV2;
    expect(hoy).toBe("2026-12-04");
    expect(organizacionesActivas(e())).toHaveLength(10);
    expect(conteoPorEtapa(e())).toEqual({ consulta: 2, "propuesta-enviada": 3, "trabajo-en-curso": 2, finalizado: 2, "en-pausa": 1 });
    expect(organizacionesSinContacto(e(), hoy).map((o) => o.id)).toEqual([org(5), org(1), org(2)]);
    a.ejecutar(contactoFederacion());
    expect(cantidadSinContacto(e(), hoy)).toBe(2);
    expect(Object.keys(e())).not.toContain("conteoPorEtapa");
  });
});
