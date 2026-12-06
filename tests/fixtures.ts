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
        decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null },
      },
      {
        id: "sol_b",
        version: 2,
        partida: { entidad: { tipo: "organizacion", id: "org_b" }, versionPartida: 1 },
        cambios: { tipo: "paso-a-finalizado" },
        motivo: "Trabajo entregado",
        creadaPor: "act_operacion",
        creadaEn: T("2026-11-03"),
        decision: { estado: "rechazada", decisor: "act_revisor", decididaEn: T("2026-11-04"), motivo: null },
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

/**
 * Copia válida con una operación legítima sobre dos registros:
 * `decidir-solicitud` aprobada (revisión 2) → evento sobre la solicitud + ajuste sobre la organización.
 */
export function copiaConAjusteAprobado(): Copia {
  const c = copiaV2();
  const orgA = c.organizaciones[0];
  const solicitudPendiente = {
    id: "sol_c",
    version: 1,
    partida: { entidad: { tipo: "organizacion", id: "org_a" }, versionPartida: 2 },
    cambios: { tipo: "correccion", campos: { contactoRol: "Secretaría General" } },
    motivo: "Rol de contacto mal cargado",
    creadaPor: "act_operacion",
    creadaEn: T("2026-11-21"),
    decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null },
  };
  const solicitudAprobada = {
    ...solicitudPendiente,
    version: 2,
    decision: { estado: "aprobada", decisor: "act_revisor", decididaEn: T("2026-11-22"), motivo: null },
  };
  const orgAjustada = { ...orgA, version: 3, contactoRol: "Secretaría General" };

  // Copias independientes: el registro actual y los estados de los eventos no comparten objetos.
  const copia = <X>(x: X): X => structuredClone(x);
  c.revision = 2;
  c.organizaciones[0] = copia(orgAjustada);
  c.solicitudes.push(copia(solicitudAprobada));
  c.comandosAplicados.push({
    comando: {
      id: "cmd_3",
      tipo: "decidir-solicitud",
      entidad: { tipo: "solicitud", id: "sol_c" },
      actor: "act_revisor",
      instante: T("2026-11-22"),
      revisionEsperada: 1,
      datos: { decision: "aprobada", motivo: null },
    },
    eventoIds: ["evt_3", "evt_4"],
    revision: 2,
  });
  const base = {
    comandoId: "cmd_3",
    actor: "act_revisor",
    perfil: "revisor",
    instante: T("2026-11-22"),
    revisionGlobal: 2,
  };
  c.eventos.push(
    {
      id: "evt_3",
      ...base,
      entidad: { tipo: "solicitud", id: "sol_c" },
      versionAnterior: 1,
      versionNueva: 2,
      estadoAnterior: copia(solicitudPendiente),
      estadoNuevo: copia(solicitudAprobada),
      efecto: "Solicitud aprobada",
      solicitudId: null,
      motivo: null,
    },
    {
      id: "evt_4",
      ...base,
      entidad: { tipo: "organizacion", id: "org_a" },
      versionAnterior: 2,
      versionNueva: 3,
      estadoAnterior: copia(orgA),
      estadoNuevo: copia(orgAjustada),
      efecto: "Ajuste de contacto",
      solicitudId: "sol_c",
      motivo: "Rol de contacto mal cargado",
    },
  );
  return c;
}

/** Copia válida con `registrar-decision-comercial` (revisión 2): la revisión 2 de prp_a pasa a aceptada. */
export function copiaConDecisionComercial(): Copia {
  const c = copiaV2();
  const anterior = structuredClone(c.propuestas[0]);
  const nuevo = structuredClone(anterior);
  nuevo.version = 4;
  nuevo.revisiones[1].decision = {
    estado: "aceptada",
    registradaPor: "act_revisor",
    registradaEn: T("2026-11-25"),
    motivo: null,
  };
  c.revision = 2;
  c.propuestas[0] = structuredClone(nuevo);
  c.comandosAplicados.push({
    comando: {
      id: "cmd_3",
      tipo: "registrar-decision-comercial",
      entidad: { tipo: "propuesta", id: "prp_a" },
      actor: "act_revisor",
      instante: T("2026-11-25"),
      revisionEsperada: 3,
      datos: { revisionId: "rpc_2", estado: "aceptada", motivo: null },
    },
    eventoIds: ["evt_3"],
    revision: 2,
  });
  c.eventos.push({
    id: "evt_3",
    comandoId: "cmd_3",
    entidad: { tipo: "propuesta", id: "prp_a" },
    actor: "act_revisor",
    perfil: "revisor",
    instante: T("2026-11-25"),
    versionAnterior: 3,
    versionNueva: 4,
    revisionGlobal: 2,
    estadoAnterior: anterior,
    estadoNuevo: structuredClone(nuevo),
    efecto: "Revisión 2 aceptada",
    solicitudId: null,
    motivo: null,
  });
  return c;
}

/**
 * Fase 1.4 · Copia válida con `crear-propuesta` (revisión 2): prp_b para org_b.
 * El comando registra la organización (`organizacionId`) y coincide con la propuesta creada.
 */
export function copiaConPropuestaCreada(): Copia {
  const c = copiaV2();
  const propuesta = {
    id: "prp_b",
    version: 1,
    organizacionId: "org_b",
    creadaPor: "act_operacion",
    creadaEn: T("2026-11-26"),
    revisiones: [
      {
        id: "rpc_b1",
        numero: 1,
        revisionAnteriorId: null,
        importe: { moneda: "UYU", centesimos: 8500000 },
        creadaPor: "act_operacion",
        creadaEn: T("2026-11-26"),
        decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null },
      },
    ],
  };
  c.revision = 2;
  c.propuestas.push(structuredClone(propuesta));
  c.comandosAplicados.push({
    comando: {
      id: "cmd_3",
      tipo: "crear-propuesta",
      entidad: { tipo: "propuesta", id: "prp_b" },
      actor: "act_operacion",
      instante: T("2026-11-26"),
      revisionEsperada: 0,
      datos: { organizacionId: "org_b", importe: { moneda: "UYU", centesimos: 8500000 } },
    },
    eventoIds: ["evt_3"],
    revision: 2,
  });
  c.eventos.push({
    id: "evt_3",
    comandoId: "cmd_3",
    entidad: { tipo: "propuesta", id: "prp_b" },
    actor: "act_operacion",
    perfil: "operacion",
    instante: T("2026-11-26"),
    versionAnterior: 0,
    versionNueva: 1,
    revisionGlobal: 2,
    estadoAnterior: null,
    estadoNuevo: structuredClone(propuesta),
    efecto: "Propuesta creada",
    solicitudId: null,
    motivo: null,
  });
  return c;
}

/**
 * Fase 1.4 · Copia válida con `decidir-solicitud` rechazada (revisión 2) y motivo de la DECISIÓN.
 * sol_c forma parte del estado base (pendiente, sin evento de creación). El motivo de los cambios
 * solicitados (`motivo` de la solicitud) no cambia; la decisión conserva su propio motivo.
 */
export function copiaConSolicitudRechazada(motivoDecision: string | null = "El rol vigente es correcto"): Copia {
  const c = copiaV2();
  const pendiente = {
    id: "sol_c",
    version: 1,
    partida: { entidad: { tipo: "organizacion", id: "org_a" }, versionPartida: 2 },
    cambios: { tipo: "correccion", campos: { contactoRol: "Secretaría General" } },
    motivo: "Rol de contacto mal cargado",
    creadaPor: "act_operacion",
    creadaEn: T("2026-11-21"),
    decision: { estado: "pendiente", decisor: null, decididaEn: null, motivo: null },
  };
  const rechazada = {
    ...pendiente,
    version: 2,
    decision: { estado: "rechazada", decisor: "act_revisor", decididaEn: T("2026-11-22"), motivo: motivoDecision },
  };
  c.revision = 2;
  c.solicitudes.push(structuredClone(rechazada));
  c.comandosAplicados.push({
    comando: {
      id: "cmd_3",
      tipo: "decidir-solicitud",
      entidad: { tipo: "solicitud", id: "sol_c" },
      actor: "act_revisor",
      instante: T("2026-11-22"),
      revisionEsperada: 1,
      datos: { decision: "rechazada", motivo: motivoDecision },
    },
    eventoIds: ["evt_3"],
    revision: 2,
  });
  c.eventos.push({
    id: "evt_3",
    comandoId: "cmd_3",
    entidad: { tipo: "solicitud", id: "sol_c" },
    actor: "act_revisor",
    perfil: "revisor",
    instante: T("2026-11-22"),
    versionAnterior: 1,
    versionNueva: 2,
    revisionGlobal: 2,
    estadoAnterior: structuredClone(pendiente),
    estadoNuevo: structuredClone(rechazada),
    efecto: "Solicitud rechazada",
    solicitudId: null,
    motivo: null,
  });
  return c;
}

/**
 * Fase 2.3 · Caso de aceptación aislado: Federación de Cooperativas del Litoral (ejemplo),
 * en Propuesta enviada, con último contacto hace 18 días respecto de HOY (2026-12-04 → 2026-11-16).
 */
export function federacionLitoral(): Copia {
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones: [
      {
        id: "org_federacion_litoral",
        version: 1,
        nombre: "Federación de Cooperativas del Litoral (ejemplo)",
        tipo: "cooperativa-segundo-grado",
        localidad: "Paysandú",
        contactoRol: "Secretaría de Relaciones",
        areaTrabajo: "analisis-economico",
        etapa: "propuesta-enviada",
        fechaUltimoContacto: "2026-11-16",
        creadaEn: T("2026-09-01"),
        archivadaEn: null,
      },
    ],
    propuestas: [],
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}

/**
 * Fase 2.4 · Caso de aceptación aislado: una organización activa con una propuesta comercial
 * cuya revisión 1 fue RECHAZADA (con motivo e importe de $U 120.000) por el Revisor.
 */
export function propuestaRechazadaAislada(): Copia {
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones: [
      {
        id: "org_cooperativa_aislada",
        version: 1,
        nombre: "Cooperativa Aislada de Prueba (ejemplo)",
        tipo: "cooperativa-primer-grado",
        localidad: "Localidad Ficticia",
        contactoRol: "Consejo Directivo",
        areaTrabajo: "acompanamiento-gestion",
        etapa: "propuesta-enviada",
        fechaUltimoContacto: "2026-11-30",
        creadaEn: T("2026-09-01"),
        archivadaEn: null,
      },
    ],
    propuestas: [
      {
        id: "prp_aislada",
        version: 1,
        organizacionId: "org_cooperativa_aislada",
        creadaPor: "act_operacion",
        creadaEn: T("2026-11-10"),
        revisiones: [
          {
            id: "rpc_aislada_1",
            numero: 1,
            revisionAnteriorId: null,
            importe: { moneda: "UYU", centesimos: 12000000 },
            creadaPor: "act_operacion",
            creadaEn: T("2026-11-10"),
            decision: {
              estado: "rechazada",
              registradaPor: "act_revisor",
              registradaEn: T("2026-11-20"),
              motivo: "Excede el presupuesto anual de la organización",
            },
          },
        ],
      },
    ],
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}
