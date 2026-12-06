/**
 * SEMILLA (Fase 2.6): datos sintéticos iniciales de Cooperativa Comuna. Todos son de ejemplo.
 *
 * Plan aprobado (docs/modelo-de-datos.md, sección 7):
 * - Estado base (revisión 0, sin eventos): 10 organizaciones del catálogo y 3 propuestas comerciales.
 *   La organización 7 parte de Trabajo en curso (dato sintético completado) y el cierre la deja en Finalizado.
 * - Antecedentes: 5 comandos aplicados (revisiones 1 a 5) y 1 rechazado (organización 3, aprobado en la Fase 2.6).
 * - Instantánea final con los efectos ya aplicados. Los comandos NO se vuelven a ejecutar al cargar.
 *
 * Los antecedentes se construyen con el MOTOR REAL (reglas y validación completa), no a mano.
 * Por qué hay un «fechado» posterior: las fechas de último contacto del catálogo son las FINALES (p. ej. la 3,
 * hace 5 días). Si el motor se ejecutara con el reloj 40 días atrás, la validación vería esas fechas como futuras.
 * Por eso cada comando se ejecuta en el día de generación con un instante MARCADOR único y, después, cada marcador
 * se sustituye por su instante histórico (de 40 a 4 días antes). La instantánea resultante se valida entera.
 *
 * Las fechas relativas se calculan UNA SOLA VEZ, al generar. Una vez guardadas no se recalculan.
 */
import { crearMotor } from "@/motor/motor";
import type { AdaptadorPersistencia } from "@/motor/persistencia";
import { hoyDe, type Reloj } from "@/motor/reloj";
import { validarV2 } from "@/lib/validacion";
import type { AreaTrabajoId } from "@/config/areas";
import type { EtapaId } from "@/config/etapas";
import type { Fecha, Instante } from "@/types/comun";
import type { Organizacion, OrganizacionId, TipoOrganizacion } from "@/types/organizacion";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { PropuestaComercial } from "@/types/propuesta";
import type { AntecedenteRechazado, Comando, EventoId } from "@/types/registro";

/** Fila del catálogo obligatorio (briefing). Días 7, 8 y 9: datos sintéticos aprobados en la Fase 1. */
interface FilaCatalogo {
  readonly n: number;
  readonly nombre: string;
  readonly tipo: TipoOrganizacion;
  readonly localidad: string;
  readonly areaTrabajo: AreaTrabajoId;
  readonly etapa: EtapaId;
  readonly diasSinContacto: number;
  /** Centésimos enteros UYU; null = sin importe. */
  readonly importeCentesimos: number | null;
  /** Rol sintético de contacto: nunca el nombre de una persona. */
  readonly contactoRol: string;
}

export const CATALOGO: readonly FilaCatalogo[] = [
  { n: 1, nombre: "Sindicato de Trabajadores Gráficos (ejemplo)", tipo: "sindicato", localidad: "Montevideo", areaTrabajo: "formacion", etapa: "propuesta-enviada", diasSinContacto: 20, importeCentesimos: 8_500_000, contactoRol: "Secretaría de Formación Sindical" },
  { n: 2, nombre: "Federación de Cooperativas del Litoral (ejemplo)", tipo: "cooperativa-segundo-grado", localidad: "Paysandú", areaTrabajo: "analisis-economico", etapa: "propuesta-enviada", diasSinContacto: 18, importeCentesimos: 14_000_000, contactoRol: "Secretaría Ejecutiva" },
  { n: 3, nombre: "Cooperativa de Vivienda Barrio Norte (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Montevideo", areaTrabajo: "investigacion", etapa: "trabajo-en-curso", diasSinContacto: 5, importeCentesimos: null, contactoRol: "Comisión Directiva" },
  { n: 4, nombre: "Red de Ollas Comunitarias del Oeste (ejemplo)", tipo: "organizacion-social", localidad: "Montevideo", areaTrabajo: "acompanamiento-gestion", etapa: "trabajo-en-curso", diasSinContacto: 12, importeCentesimos: null, contactoRol: "Coordinación General" },
  { n: 5, nombre: "Gremial de Pequeños Comercios (ejemplo)", tipo: "gremial", localidad: "Canelones", areaTrabajo: "analisis-economico", etapa: "consulta", diasSinContacto: 35, importeCentesimos: null, contactoRol: "Gerencia de la Gremial" },
  { n: 6, nombre: "Sindicato de la Salud Privada (ejemplo)", tipo: "sindicato", localidad: "Salto", areaTrabajo: "formacion", etapa: "consulta", diasSinContacto: 8, importeCentesimos: null, contactoRol: "Secretaría de Formación" },
  { n: 7, nombre: "Cooperativa Textil Las Piedras (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Canelones", areaTrabajo: "acompanamiento-gestion", etapa: "finalizado", diasSinContacto: 45, importeCentesimos: null, contactoRol: "Consejo Directivo" },
  { n: 8, nombre: "Colectivo de Huertas Urbanas (ejemplo)", tipo: "organizacion-social", localidad: "Montevideo", areaTrabajo: "investigacion", etapa: "finalizado", diasSinContacto: 90, importeCentesimos: null, contactoRol: "Comisión de Coordinación" },
  { n: 9, nombre: "Instituto de Estudios Laborales (ejemplo)", tipo: "otra-institucion", localidad: "Montevideo", areaTrabajo: "investigacion", etapa: "en-pausa", diasSinContacto: 60, importeCentesimos: null, contactoRol: "Dirección Académica" },
  { n: 10, nombre: "Cooperativa de Transporte del Este (ejemplo)", tipo: "cooperativa-primer-grado", localidad: "Maldonado", areaTrabajo: "analisis-economico", etapa: "propuesta-enviada", diasSinContacto: 3, importeCentesimos: 6_000_000, contactoRol: "Consejo de Administración" },
];

/** Ids fijos y legibles de la semilla (prefijo del modelo + sufijo estable). */
const dos = (n: number) => String(n).padStart(2, "0");
export const idOrganizacionSemilla = (n: number) => `org_semilla_${dos(n)}` as OrganizacionId;
export const ID_SEMILLA = {
  cierre7: "sol_semilla_cierre_07",
  ajuste7: "sol_semilla_ajuste_07",
  correccion4: "sol_semilla_correccion_04",
} as const;

/** Días antes de la generación de cada antecedente (orden cronológico). */
export const DIAS_ANTECEDENTES = { 1: 40, 2: 38, 3: 30, 4: 10, 5: 6, rechazado: 4 } as const;

/** Fecha `n` días de calendario antes de `hoy`. */
export function restarDias(hoy: Fecha, n: number): Fecha {
  const [a, m, d] = hoy.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d - n)).toISOString().slice(0, 10);
}
/** Mediodía de Montevideo (15:00 UTC) de esa fecha. */
const mediodia = (f: Fecha): Instante => `${f}T15:00:00.000Z`;

function estadoBase(hoy: Fecha): PersistenciaV2 {
  const organizaciones: Organizacion[] = CATALOGO.map((c) => ({
    id: idOrganizacionSemilla(c.n),
    version: 1,
    nombre: c.nombre,
    tipo: c.tipo,
    localidad: c.localidad,
    contactoRol: c.contactoRol,
    areaTrabajo: c.areaTrabajo,
    // Única diferencia con el catálogo en el estado base: la 7 parte de Trabajo en curso; el cierre la finaliza.
    etapa: c.n === 7 ? "trabajo-en-curso" : c.etapa,
    fechaUltimoContacto: restarDias(hoy, c.diasSinContacto),
    creadaEn: mediodia(restarDias(hoy, 200 - c.n)),
    archivadaEn: null,
  }));
  const propuestas: PropuestaComercial[] = CATALOGO.filter((c) => c.importeCentesimos !== null).map((c) => {
    // La propuesta se envió el día del último contacto («Propuesta enviada hace N días»).
    const creadaEn = mediodia(restarDias(hoy, c.diasSinContacto));
    return {
      id: `prp_semilla_${dos(c.n)}`,
      version: 1,
      organizacionId: idOrganizacionSemilla(c.n),
      creadaPor: "act_operacion",
      creadaEn,
      revisiones: [
        {
          id: `rpc_semilla_${dos(c.n)}_1`,
          numero: 1,
          revisionAnteriorId: null,
          importe: { moneda: "UYU", centesimos: c.importeCentesimos as number },
          creadaPor: "act_operacion",
          creadaEn,
          decision: { estado: "pendiente", registradaPor: null, registradaEn: null, motivo: null },
        },
      ],
    };
  });
  return {
    schemaVersion: 2,
    revision: 0,
    organizaciones,
    propuestas,
    solicitudes: [],
    eventos: [],
    comandosAplicados: [],
    antecedentesRechazados: [],
  };
}

/** Los seis comandos históricos, con instantes ya históricos en `comando.instante`. */
function comandosHistoricos(hoy: Fecha) {
  const org = (n: number) => ({ tipo: "organizacion" as const, id: idOrganizacionSemilla(n) });
  const sol = (id: string) => ({ tipo: "solicitud" as const, id: id as `sol_${string}` });
  const en = (dias: number) => mediodia(restarDias(hoy, dias));
  const aplicados: Comando[] = [
    {
      id: "cmd_semilla_1",
      tipo: "crear-solicitud",
      entidad: sol(ID_SEMILLA.cierre7),
      actor: "act_operacion",
      instante: en(DIAS_ANTECEDENTES[1]),
      revisionEsperada: 0,
      datos: { partida: { entidad: org(7), versionPartida: 1 }, cambios: { tipo: "paso-a-finalizado" }, motivo: "Trabajo de acompañamiento de gestión entregado" },
    },
    {
      id: "cmd_semilla_2",
      tipo: "decidir-solicitud",
      entidad: sol(ID_SEMILLA.cierre7),
      actor: "act_revisor",
      instante: en(DIAS_ANTECEDENTES[2]),
      revisionEsperada: 1,
      datos: { decision: "aprobada", motivo: null },
    },
    {
      id: "cmd_semilla_3",
      tipo: "crear-solicitud",
      entidad: sol(ID_SEMILLA.ajuste7),
      actor: "act_operacion",
      instante: en(DIAS_ANTECEDENTES[3]),
      revisionEsperada: 0,
      datos: {
        partida: { entidad: org(7), versionPartida: 2 },
        cambios: { tipo: "correccion", campos: { contactoRol: "Secretaría de Administración" } },
        motivo: "El rol de contacto cambió después del cierre",
      },
    },
    {
      id: "cmd_semilla_4",
      tipo: "crear-solicitud",
      entidad: sol(ID_SEMILLA.correccion4),
      actor: "act_operacion",
      instante: en(DIAS_ANTECEDENTES[4]),
      revisionEsperada: 0,
      datos: {
        partida: { entidad: org(4), versionPartida: 1 },
        cambios: { tipo: "correccion", campos: { contactoRol: "Comisión de Finanzas" } },
        motivo: "Actualizar el rol de contacto de la red",
      },
    },
    {
      id: "cmd_semilla_5",
      tipo: "decidir-solicitud",
      entidad: sol(ID_SEMILLA.correccion4),
      actor: "act_revisor",
      instante: en(DIAS_ANTECEDENTES[5]),
      revisionEsperada: 1,
      datos: { decision: "rechazada", motivo: "La coordinación general sigue siendo el contacto vigente" },
    },
  ] as Comando[];
  const rechazado = {
    id: "cmd_semilla_6",
    tipo: "cambiar-etapa",
    entidad: org(3),
    actor: "act_operacion",
    instante: en(DIAS_ANTECEDENTES.rechazado),
    revisionEsperada: 1,
    datos: { etapa: "finalizado" },
  } as unknown as Comando;
  return { aplicados, rechazado };
}

/** Adaptador en memoria, solo para construir los antecedentes: nunca toca localStorage. */
function adaptadorDeConstruccion(inicial: PersistenciaV2): AdaptadorPersistencia {
  let guardado = JSON.stringify(inicial);
  return {
    leer: (hoy) => {
      const datos = JSON.parse(guardado);
      const r = validarV2(datos, hoy);
      return r.ok ? { estado: "valida", datos } : { estado: "invalida", motivo: r.motivo, detalle: r.detalle };
    },
    guardar: (estado) => {
      guardado = JSON.stringify(estado);
      return { ok: true };
    },
  };
}

export class SemillaInvalida extends Error {}

/**
 * Genera la instantánea inicial completa con el reloj dado. Función pura respecto del almacenamiento.
 * Lanza `SemillaInvalida` si algún antecedente no se aplica como se espera o la instantánea no es válida.
 */
export function generarSemilla(reloj: Reloj): PersistenciaV2 {
  const hoy = hoyDe(reloj);
  const base = estadoBase(hoy);
  const { aplicados, rechazado } = comandosHistoricos(hoy);

  // Instantes marcador: el día de generación, uno por comando (ms distintos). Se sustituyen después.
  const inicio = reloj.ahora().getTime();
  const marcadores = aplicados.map((_, i) => new Date(inicio + i + 1).toISOString());
  let paso = 0;
  const relojDeConstruccion: Reloj = { ahora: () => new Date(marcadores[paso]) };
  let nEvento = 0;
  const motor = crearMotor({
    adaptador: adaptadorDeConstruccion(base),
    reloj: relojDeConstruccion,
    generarIdEvento: () => `evt_semilla_${dos(++nEvento)}` as EventoId,
  });

  aplicados.forEach((comando, i) => {
    paso = i;
    const r = motor.ejecutar(comando);
    if (r.estado !== "aplicado") throw new SemillaInvalida(`El antecedente ${comando.id} no se aplicó: ${JSON.stringify(r)}`);
  });
  // El sexto se envía al motor real para obtener EXACTAMENTE su rechazo (sin efectos ni eventos). Desde la
  // Fase 2.7.1 el motor lo registra como rechazo en uso (`sintetico: false`); la semilla lo sustituye abajo por
  // el antecedente sintético equivalente (`sintetico: true`), con el mismo comando, código y detalle.
  const r6 = motor.ejecutar(rechazado);
  if (r6.estado !== "rechazado") throw new SemillaInvalida(`El antecedente ${rechazado.id} debía rechazarse: ${JSON.stringify(r6)}`);

  // Fechado: cada marcador pasa a su instante histórico (comando.instante del mismo paso).
  let texto = JSON.stringify(motor.estado());
  marcadores.forEach((m, i) => {
    texto = texto.split(m).join(aplicados[i].instante);
  });
  const antecedente: AntecedenteRechazado = {
    comando: { ...rechazado },
    codigo: r6.codigo,
    detalle: r6.detalle,
    sintetico: true,
  };
  const semilla: PersistenciaV2 = { ...(JSON.parse(texto) as PersistenciaV2), antecedentesRechazados: [antecedente] };

  const validacion = validarV2(semilla, hoy);
  if (!validacion.ok) throw new SemillaInvalida(`Semilla inválida: ${validacion.motivo}: ${validacion.detalle}`);
  return semilla;
}
