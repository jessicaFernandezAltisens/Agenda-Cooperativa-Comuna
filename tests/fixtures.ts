/**
 * Copias de prueba ficticias (sin datos reales).
 * `copiaV2()` devuelve una copia v2 válida y coherente; cada prueba la altera para romper una regla.
 */
export const HOY = "2026-12-04";
const T = (fecha: string) => `${fecha}T12:00:00.000Z`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Copia = any;

export function organizacionA(): Copia {
  return {
    id: "org_a",
    version: 2,
    nombre: "Sindicato de Prueba",
    tipo: "sindicato",
    localidad: "Localidad Ficticia",
    contactoRol: "Secretaría de Finanzas",
    areaTrabajo: "formacion",
    etapa: "consulta",
    fechaUltimoContacto: "2026-11-20",
    creadaEn: T("2026-10-01"),
    archivadaEn: null,
  };
}

export function organizacionB(): Copia {
  return {
    id: "org_b",
    version: 1,
    nombre: "Cooperativa de Ensayo",
    tipo: "cooperativa-primer-grado",
    localidad: null,
    contactoRol: "Presidencia",
    areaTrabajo: "investigacion",
    etapa: "trabajo-en-curso",
    fechaUltimoContacto: "2026-11-01",
    creadaEn: T("2026-10-02"),
    archivadaEn: null,
  };
}

export function copiaV1(): Copia {
  const { eventos, comandosAplicados, antecedentesRechazados, revision, ...resto } = copiaV2();
  void eventos;
  void comandosAplicados;
  void antecedentesRechazados;
  void revision;
  return { ...resto, schemaVersion: 1 };
}

export function copiaV2(): Copia {
  const orgA = organizacionA();
  return {
    schemaVersion: 2,
    revision: 1,
    organizaciones: [orgA, organizacionB()],
    propuestas: [
      {
        id: "prp_a",
        version: 3,
        organizacionId: "org_a",
        creadaPor: "act_operacion",
        creadaEn: T("2026-10-10"),
        revisiones: [
          {
            id: "rpc_1",
            numero: 1,
            revisionAnteriorId: null,
            importe: { moneda: "UYU", centesimos: 1500000 },
            creadaPor: "act_operacion",
            creadaEn: T("2026-10-10"),
            decision: {
              estado: "rechazada",
              registradaPor: "act_revisor",
              registradaEn: T("2026-10-20"),
              motivo: "Fuera de presupuesto",
            },
          },
          {
            id: "rpc_2",
            numero: 2,
            revisionAnteriorId: "rpc_1",
            importe: null,
            creadaPor: "act_operacion",
            creadaEn: T("2026-10-25"),
            decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null },
          },
        ],
      },
    ],
    solicitudes: [
      {
        id: "sol_a",
        version: 1,
        partida: { entidad: { tipo: "organizacion", id: "org_a" }, versionPartida: 1 },
        cambios: { tipo: "correccion", campos: { localidad: "Otra Localidad" } },
        motivo: "Localidad mal cargada",
        creadaPor: "act_operacion",
        creadaEn: T("2026-11-02"),
        decision: { estado: "pendiente", decisor: null, decididaEn: null },
      },
      {
        id: "sol_b",
        version: 2,
        partida: { entidad: { tipo: "organizacion", id: "org_b" }, versionPartida: 1 },
        cambios: { tipo: "paso-a-finalizado" },
        motivo: "Trabajo entregado",
        creadaPor: "act_operacion",
        creadaEn: T("2026-11-03"),
        decision: { estado: "rechazada", decisor: "act_revisor", decididaEn: T("2026-11-04") },
      },
    ],
    comandosAplicados: [
      {
        comando: {
          id: "cmd_1",
          tipo: "registrar-contacto",
          entidad: { tipo: "organizacion", id: "org_a" },
          actor: "act_operacion",
          instante: T("2026-11-20"),
          revisionEsperada: 1,
          datos: { fecha: "2026-11-20" },
        },
        eventoIds: ["evt_1"],
        revision: 1,
      },
    ],
    eventos: [
      {
        id: "evt_1",
        comandoId: "cmd_1",
        entidad: { tipo: "organizacion", id: "org_a" },
        actor: "act_operacion",
        perfil: "operacion",
        instante: T("2026-11-20"),
        versionAnterior: 1,
        versionNueva: 2,
        revisionGlobal: 1,
        estadoAnterior: { ...orgA, version: 1, fechaUltimoContacto: "2026-11-01" },
        estadoNuevo: { ...orgA },
        efecto: "Contacto registrado",
        solicitudId: null,
        motivo: null,
      },
    ],
    antecedentesRechazados: [
      {
        comando: {
          id: "cmd_2",
          tipo: "cambiar-etapa",
          entidad: { tipo: "organizacion", id: "org_b" },
          actor: "act_operacion",
          instante: T("2026-11-05"),
          revisionEsperada: 1,
          datos: { etapa: "finalizado" },
        },
        codigo: "regla-incumplida",
        detalle: "Finalizado requiere autorización del Revisor",
        sintetico: true,
      },
    ],
  };
}
