// @vitest-environment jsdom
/**
 * Fase 4.5 · Validación integral de las fases 4.1–4.4: solo las CADENAS entre funcionalidades que ninguna prueba
 * anterior recorre juntas (cada pieza ya está probada por separado; ver la matriz de docs/modelo-de-datos.md §27).
 * Datos sintéticos aislados; localStorage de jsdom con espía y una clave ajena que no se toca.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearAgenda, type Agenda } from "@/estado/agenda";
import { generarCopia } from "@/lib/copias";
import { migrarV1aV2 } from "@/lib/migracion";
import { CLAVE_PERSISTENCIA } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import type { Reloj } from "@/motor/reloj";
import type { PersistenciaV2 } from "@/types/persistencia";

const D4 = "2026-12-04T15:00:00.000Z";
const D5 = "2026-12-05T15:00:00.000Z";
const V1 = {
  schemaVersion: 1,
  organizaciones: [
    { id: "org_if_a", version: 2, nombre: "Cooperativa Integral (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Durazno", contactoRol: "Presidencia",
      areaTrabajo: "formacion", etapa: "propuesta-enviada", fechaUltimoContacto: "2026-11-20", creadaEn: "2026-09-01T12:00:00.000Z", archivadaEn: null },
    { id: "org_if_b", version: 1, nombre: "Gremial Integral (ejemplo)", tipo: "gremial", localidad: null, contactoRol: "Tesorería",
      areaTrabajo: "investigacion", etapa: "consulta", fechaUltimoContacto: "2026-10-05", creadaEn: "2026-08-15T12:00:00.000Z", archivadaEn: null },
  ],
  propuestas: [
    { id: "prp_if_a", version: 1, organizacionId: "org_if_a", creadaPor: "act_operacion", creadaEn: "2026-10-01T12:00:00.000Z",
      revisiones: [{ id: "rpc_if_1", numero: 1, revisionAnteriorId: null, importe: { moneda: "UYU", centesimos: 1234567 }, creadaPor: "act_operacion",
        creadaEn: "2026-10-01T12:00:00.000Z", decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null } }] },
  ],
  solicitudes: [],
};

let setItem: ReturnType<typeof vi.spyOn>;
const escrituras = () => setItem.mock.calls.filter(([k]) => k === CLAVE_PERSISTENCIA).length;
const crudo = () => window.localStorage.getItem(CLAVE_PERSISTENCIA);
const guardado = () => JSON.parse(crudo()!) as PersistenciaV2;
const fallar = () =>
  setItem.mockImplementationOnce(() => {
    throw new Error("QuotaExceededError");
  });
function reloj(inicio: string) {
  let t = new Date(inicio);
  return { reloj: { ahora: () => new Date(t) } as Reloj, mover: (i: string) => (t = new Date(i)) };
}
const cmd = (id: string, tipo: string, org: string, rev: number, datos: unknown, instante = D5, actor = "act_operacion") => ({
  id, tipo, entidad: { tipo: "organizacion", id: org }, actor, instante, revisionEsperada: rev, datos,
});
const negocio = (e: PersistenciaV2) => ({ organizaciones: e.organizaciones, propuestas: e.propuestas, solicitudes: e.solicitudes, eventos: e.eventos, revision: e.revision });
function restaurar(a: Agenda, texto: string) {
  const p = a.prepararRestauracion(texto, "act_operacion");
  if (p.estado !== "preparada") return p;
  return a.restaurar(p.preparada, "act_operacion", { confirmada: true });
}
/** Integridad histórica: revisiones 1..n sin huecos, eventos únicos y referenciados, copia v2 válida. */
function integridad(e: PersistenciaV2, hoy: string) {
  expect(validarV2(e, hoy)).toEqual({ ok: true });
  const revs = e.comandosAplicados.map((c) => c.revision);
  expect(revs).toEqual([...revs].sort((x, y) => x - y));
  expect(new Set(e.eventos.map((v) => v.id)).size).toBe(e.eventos.length);
  expect(new Set(e.comandosAplicados.map((c) => c.comando.id)).size).toBe(e.comandosAplicados.length);
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("otra-app:datos", "intacto");
  window.localStorage.setItem(CLAVE_PERSISTENCIA, JSON.stringify(V1));
  setItem = vi.spyOn(Storage.prototype, "setItem");
});
afterEach(() => vi.restoreAllMocks());

describe("Fase 4.5 · Integración de las fases 4.1–4.4", () => {
  it("IF1. v1 → migración → operaciones (CA-10, CA-11, R-8, R-16, R-23) → copia → restauración → recarga", () => {
    const t = reloj(D5);
    const a = crearAgenda({ reloj: t.reloj });
    // (5) Migración al arrancar: una escritura, mismos ids, cantidades y referencias.
    a.iniciar();
    expect(a.instantanea()).toMatchObject({ fase: "lista", origen: "migrado" });
    expect(escrituras()).toBe(1);
    expect(guardado()).toEqual(migrarV1aV2(V1 as never));
    setItem.mockClear();

    // (1) Doble envío: mismo resultado, un único efecto.
    const editar = cmd("cmd_if_editar", "editar-organizacion", "org_if_a", 2, { campos: { localidad: "Florida" } });
    const r1 = a.ejecutar(editar);
    const r2 = a.ejecutar(editar);
    expect(r1).toMatchObject({ estado: "aplicado", repetido: false });
    expect(r2).toMatchObject({ estado: "aplicado", repetido: true });
    expect({ ...r2, repetido: false }).toEqual(r1); // mismo resultado
    expect(escrituras()).toBe(1);
    // (2) Mismo id, datos distintos: rechazo sin escrituras.
    expect(a.ejecutar({ ...editar, datos: { campos: { localidad: "Rocha" } } })).toMatchObject({ codigo: "id-reutilizado" });
    // (3) Revisión desactualizada: conflicto explícito y cero escrituras.
    expect(a.ejecutar(cmd("cmd_if_viejo", "editar-organizacion", "org_if_a", 2, { campos: { localidad: "Rivera" } }))).toMatchObject({
      estado: "rechazado", codigo: "conflicto-version",
    });
    expect(escrituras()).toBe(1);
    // CA-11 · Requisito inválido: el estado de negocio queda intacto; solo se añade el registro técnico del rechazo.
    const antes = guardado();
    expect(a.ejecutar(cmd("cmd_if_regla", "cambiar-etapa", "org_if_b", 1, { etapa: "consulta" }))).toMatchObject({ estado: "rechazado", codigo: "regla-incumplida" });
    expect(negocio(guardado())).toEqual(negocio(antes));
    expect(guardado().antecedentesRechazados.map((x) => x.comando.id)).toEqual([...antes.antecedentesRechazados.map((x) => x.comando.id), "cmd_if_regla"]);
    expect(escrituras()).toBe(2);

    // (4) + R-8: fallo real de persistencia; estado intacto; reintento con el mismo id y un único efecto.
    const intacto = crudo();
    const contacto = cmd("cmd_if_contacto", "registrar-contacto", "org_if_b", 1, { fecha: "2026-12-05" });
    fallar();
    expect(a.ejecutar(contacto).estado).toBe("fallo-persistencia");
    expect(crudo()).toBe(intacto);
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 1 });
    expect(a.ejecutar(contacto)).toMatchObject({ estado: "aplicado", repetido: false });
    // R-16: un rechazo cuyo registro falla viaja en la siguiente escritura autorizada.
    fallar();
    expect(a.ejecutar(cmd("cmd_if_r16", "cambiar-etapa", "org_if_b", 2, { etapa: "consulta" }))).toHaveProperty("registroPendiente");
    expect(a.pendientesDeRestauracion().rechazos).toBe(1);
    // R-23: con el reloj atrasado una operación espera; con el reloj corregido se aplica con el mismo id.
    t.mover(D4);
    const espera = cmd("cmd_if_r23", "editar-organizacion", "org_if_a", 3, { campos: { contactoRol: "Secretaría" } }, D4);
    expect(a.ejecutar(espera).estado).toBe("reloj-incompatible");
    t.mover(D5);
    expect(a.ejecutar(espera)).toMatchObject({ estado: "aplicado", repetido: false });
    expect(guardado().antecedentesRechazados.map((x) => x.comando.id)).toContain("cmd_if_r16");
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
    integridad(guardado(), "2026-12-05");

    // (6) Copia y restauración tras más cambios: confirmación, una escritura, motor nuevo.
    const copia = generarCopia(guardado());
    const posterior = cmd("cmd_if_post", "editar-organizacion", "org_if_a", 4, { campos: { localidad: "Treinta y Tres" } });
    expect(a.ejecutar(posterior).estado).toBe("aplicado");
    setItem.mockClear();
    expect(restaurar(a, copia)).toMatchObject({ estado: "restaurada" });
    expect(escrituras()).toBe(1);
    expect(guardado()).toEqual(JSON.parse(copia));
    // Los comandos INCLUIDOS en la copia siguen siendo idempotentes; el posterior no (limitación de CA-10, §26.5).
    setItem.mockClear();
    expect(a.ejecutar(editar)).toMatchObject({ estado: "aplicado", repetido: true });
    expect(a.ejecutar(contacto)).toMatchObject({ estado: "aplicado", repetido: true });
    expect(escrituras()).toBe(0);
    expect(a.ejecutar(posterior)).toMatchObject({ estado: "aplicado", repetido: false });

    // (10) Recarga: datos restaurados + la operación posterior, historia íntegra y una sola clave propia.
    setItem.mockClear();
    const recargada = crearAgenda({ reloj: t.reloj });
    recargada.iniciar();
    expect(recargada.instantanea()).toMatchObject({ fase: "lista", origen: "existente", estado: guardado() });
    expect(escrituras()).toBe(0);
    integridad(guardado(), "2026-12-05");
    expect(guardado().organizaciones.map((o) => o.id)).toEqual(["org_if_a", "org_if_b"]);
    expect(guardado().propuestas[0]).toEqual(V1.propuestas[0]);
    expect(Object.keys(window.localStorage).sort()).toEqual([CLAVE_PERSISTENCIA, "otra-app:datos"]);
    expect(window.localStorage.getItem("otra-app:datos")).toBe("intacto");
  });

  it("IF2. (7) restauraciones inválidas sobre una copia migrada: rechazo íntegro, sin escrituras ni semilla", () => {
    const a = crearAgenda({ reloj: reloj(D5).reloj });
    a.iniciar();
    const migrada = crudo();
    setItem.mockClear();
    const dup = migrarV1aV2(V1 as never) as PersistenciaV2;
    const conDuplicado = { ...dup, organizaciones: [...dup.organizaciones, dup.organizaciones[0]] };
    for (const texto of ["{", JSON.stringify({ schemaVersion: 3 }), JSON.stringify(conDuplicado), JSON.stringify({ ...V1, propuestas: [{ ...V1.propuestas[0], organizacionId: "org_no" }] })]) {
      expect(restaurar(a, texto)).toMatchObject({ estado: "copia-invalida" });
    }
    expect(escrituras()).toBe(0);
    expect(crudo()).toBe(migrada);
    expect(a.instantanea()).toMatchObject({ origen: "migrado" });
    // Restaurar la propia v1 sobre los datos migrados: mismos ids, sin historial inventado.
    expect(restaurar(a, JSON.stringify(V1))).toMatchObject({ estado: "restaurada" });
    expect(guardado()).toEqual(migrarV1aV2(V1 as never));
    expect(escrituras()).toBe(1);
  });

  it("IF3. (9) los pendientes bloquean y los permisos se mantienen en toda la cadena, sin escrituras", () => {
    const a = crearAgenda({ reloj: reloj(D5).reloj });
    a.iniciar();
    const copia = generarCopia(guardado());
    setItem.mockClear();
    fallar();
    expect(a.ejecutar(cmd("cmd_if3", "registrar-contacto", "org_if_a", 2, { fecha: "2026-12-05" })).estado).toBe("fallo-persistencia");
    a.anotarSinGuardar("cmd_if3_form", { ambito: null, alDescartar: () => {} }); // un formulario con guardado fallido
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 2 });
    expect(restaurar(a, copia)).toMatchObject({ estado: "bloqueada", operaciones: 2 });
    for (const actor of ["act_revisor", "act_auditor"]) expect(a.prepararRestauracion(copia, actor)).toEqual({ estado: "sin-permiso" });
    a.descartarSinGuardar(["cmd_if3_form", "cmd_if3"]); // descarte expreso (también olvida el reintento R-8)
    expect(a.pendientesDeRestauracion()).toEqual({ rechazos: 0, operaciones: 0 });
    expect(escrituras()).toBe(1); // solo el intento fallido
    expect(restaurar(a, copia)).toMatchObject({ estado: "restaurada" });
  });
});
