/**
 * MOTOR DE REGLAS — infraestructura (Fase 2.1). Independiente de los componentes visuales.
 *
 * Secuencia de `ejecutar(comando)`:
 *   1. Recibir el comando (copia independiente: el llamador no puede alterarlo después).
 *   2. Identificador y resultados anteriores (idempotencia ANTES que cualquier otra comprobación):
 *      comandos aplicados y antecedentes rechazados persistidos, y rechazos recordados en la sesión.
 *   3. Estructura (forma, objetivo, revisión esperada de creación y datos admitidos).
 *   4. Permisos del perfil del actor (en el motor, no en la interfaz).
 *   5. Referencias: el registro objetivo existe (o no existe todavía, si el comando lo crea).
 *   6. Revisión esperada = versión actual del registro objetivo.
 *   7. Regla de negocio del tipo de comando.
 *   8. Nuevo estado sin mutar el confirmado (el confirmado está congelado).
 *   9. Eventos: versiones, estados anterior y nuevo, actor, perfil, instante y revisión global.
 *  10. Validación completa de la instantánea resultante (`validarV2`).
 *  11. Una sola escritura mediante el adaptador.
 *  12. Confirmación (estado en memoria, suscriptores y resultado) SOLO si la escritura fue correcta.
 *
 * Idempotencia (R-3; opción B autorizada en la Fase 2.7.1, D-9 revisada):
 * - Aplicados: resultado persistido (`comandosAplicados` + eventos).
 * - Rechazos DEFINITIVOS (regla, permiso, datos) de comandos IDENTIFICABLES: se registran UNA vez
 *   en `antecedentesRechazados` (`sintetico: false`). Es un registro técnico de resultados: no cambia
 *   organizaciones, propuestas, solicitudes, eventos ni la revisión global (estado de negocio). Tras recargar,
 *   el mismo id devuelve el mismo rechazo, aunque las condiciones de negocio hayan cambiado.
 * - Conflictos de versión (`conflicto-version`, Fase 4.1): NINGUNA escritura, tampoco técnica. Se devuelven con
 *   las versiones esperada y actual y se recuerdan SOLO en la sesión (repetirlos no escribe ni se convierte en
 *   aplicado). Tras recargar no hay registro: el mismo comando se reevalúa. Si la revisión esperada es anterior a
 *   la vigente vuelve a ser conflicto (las versiones solo crecen); la idempotencia de conflictos NO está
 *   garantizada entre recargas. Las copias que ya contengan un conflicto registrado se siguen respetando.
 * - Si ese registro no se puede guardar: el rechazo se devuelve con `registroPendiente` y se recuerda en la
 *   sesión; reenviar el mismo comando reintenta solo el registro.
 * - Comandos no identificables (forma básica inválida): su rechazo se recuerda solo en la sesión.
 * - Mismo id con otros datos y un resultado registrado: `id-reutilizado`, SIN escritura y sin registrarse.
 * - Fallo de persistencia de una operación: no es un resultado definitivo. No se recuerda como resultado; el estado
 *   confirmado no cambia y el mismo id puede reintentarse.
 *
 * Fase 4.2 · R-8 (opción A): si `registrar-contacto` supera TODAS las comprobaciones y falla al guardar, se recuerda
 * en la sesión el comando original y el día de referencia de ese intento. El reintento con el mismo id y los mismos
 * datos ejecuta el comando ORIGINAL y se evalúa de nuevo por completo (estado vigente, permisos, referencias y
 * revisión esperada); solo la regla de registrar contacto usa el día de referencia como «hoy». La estructura y la
 * validación completa usan la fecha real; el evento lleva el instante real de confirmación. Un comando nuevo nunca
 * se beneficia de esa memoria; el mismo id con otros datos se rechaza (`id-reutilizado`) sin escrituras.
 *
 * Fase 4.2 · R-16 (opción 1): los rechazos definitivos cuyo registro técnico quedó pendiente se incorporan, sin
 * ninguna llamada adicional a `guardar`, a la SIGUIENTE escritura autorizada (una operación aplicada o el registro
 * técnico de otro rechazo), dentro de la misma copia y de forma atómica: cada pendiente se prueba UNO A UNO contra la
 * copia completa (uno inválido no bloquea a los demás ni el registro de un rechazo nuevo, y sigue en memoria), la
 * copia final se valida entera, y solo si el guardado se confirma los incorporados dejan de estar pendientes. No cambian entidades, eventos ni la revisión global. Nunca en
 * conflictos, repeticiones idempotentes ni `id-reutilizado` (no escriben). Si se pierde la memoria de la sesión antes
 * de un guardado correcto, un rechazo que nunca se persistió no se puede recuperar (riesgo residual documentado).
 *
 * Fase 4.2 · R-23 (opción A): `validarV2` es una función pura de (copia, hoy) y todas sus comprobaciones que dependen
 * de «hoy» son `fecha-invalida`. El motor recuerda la última fecha con la que la copia confirmada se validó bien
 * (carga y cada guardado). Si la copia resultante de una operación no es válida y, además: la fecha actual es
 * ANTERIOR a esa referencia, la copia confirmada (válida con la referencia) deja de serlo HOY por `fecha-invalida`, y
 * la copia resultante SÍ es válida con la referencia, el fallo se debe exclusivamente al reloj: se devuelve
 * `reloj-incompatible` (no definitivo), sin escribir, registrar ni notificar, y se recuerda el comando original en
 * la sesión. Al reintentarlo (mismo id y datos) se ejecuta el ORIGINAL, revalidado por completo. Cualquier otro fallo
 * sigue siendo un rechazo definitivo (errores reales de integridad o de reglas no se ocultan).
 */
import { ACTORES_DEMO, type PerfilId } from "@/config/perfiles";
import { PERFIL_POR_COMANDO, COMANDOS_DE_CREACION } from "@/config/permisos";
import { estadoVacio } from "@/lib/storage";
import { esComandoIdentificable, iguales, validarEstructuraComando, validarV2 } from "@/lib/validacion";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { REGLAS } from "@/motor/reglas";
import { hoyDe, instanteDe, relojDelSistema, type Reloj } from "@/motor/reloj";
import type {
  ContextoRegla,
  EfectoRegla,
  Rechazo,
  RegistroReglas,
  ReglaComando,
  RelojIncompatible,
  ResultadoEjecucion,
  ResultadoRegla,
} from "@/motor/tipos";
import type { Fecha, Instante } from "@/types/comun";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";
import type {
  AntecedenteRechazado,
  CodigoRechazo,
  Comando,
  ComandoAplicado,
  Evento,
  EventoId,
  InstantaneaRegistro,
  RefEntidad,
  ResultadoComando,
} from "@/types/registro";

const PERFIL_DE_ACTOR = new Map<string, PerfilId>(ACTORES_DEMO.map((a) => [a.id, a.perfil]));

type Coleccion = "organizaciones" | "propuestas" | "solicitudes";
const COLECCION: Readonly<Record<RefEntidad["tipo"], Coleccion>> = {
  organizacion: "organizaciones",
  propuesta: "propuestas",
  solicitud: "solicitudes",
};

export interface OpcionesMotor {
  readonly adaptador?: AdaptadorPersistencia;
  readonly reloj?: Reloj;
  readonly reglas?: RegistroReglas;
  /** Generador de ids de evento. Por defecto `evt_<uuid>`. */
  readonly generarIdEvento?: () => EventoId;
}

export interface Motor {
  /** Ejecuta un comando. Síncrono: localStorage también lo es. */
  ejecutar(comando: unknown): ResultadoEjecucion;
  /** Estado confirmado (congelado), o null si la copia guardada no es utilizable. */
  estado(): Readonly<PersistenciaV2> | null;
  /** Clasificación de la copia leída al arrancar. */
  readonly lectura: LecturaPersistencia["estado"];
  /** Se notifica SOLO después de una escritura correcta. Devuelve la función para anular la suscripción. */
  suscribir(fn: (estado: Readonly<PersistenciaV2>) => void): () => void;
  /** R-16 (Fase 4.2): cantidad de rechazos definitivos cuyo registro técnico sigue pendiente (solo en memoria). */
  rechazosPendientes(): number;
  /**
   * Fase 4.4: operaciones que la sesión conserva para reintentarlas (R-8: contactos cuyo guardado falló; R-23: en
   * espera por el reloj). Solo lectura; no cambia ninguna regla. Una restauración no puede descartarlas.
   */
  operacionesEnEspera(): number;
  /** Fase 4.4 (O-1): ids de esas operaciones (para no contarlas dos veces junto con las de la interfaz). */
  idsEnEspera(): readonly string[];
  /**
   * Fase 4.4 (O-1): la persona descartó EXPRESAMENTE esa operación. Olvida solo su reintento (R-8) o su espera por el
   * reloj (R-23). Sin escrituras ni eventos; nunca toca los rechazos pendientes de registro (R-16).
   */
  abandonar(id: string): void;
  /**
   * Fase 4.4 (O-2): retira el motor tras una restauración. Deja de notificar y cualquier ejecución posterior devuelve
   * `no-disponible` sin leer ni escribir nada. No se puede revertir.
   */
  retirar(): void;
}

const rechazo = (
  codigo: CodigoRechazo,
  detalle: string,
  conflicto?: Rechazo["conflicto"],
): Rechazo => (conflicto ? { estado: "rechazado", codigo, detalle, conflicto } : { estado: "rechazado", codigo, detalle });

/** Congela en profundidad: cualquier intento de mutar el estado confirmado falla. */
function congelar<T>(valor: T): T {
  if (typeof valor === "object" && valor !== null && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const v of Object.values(valor)) congelar(v);
  }
  return valor;
}

/** «Mismos datos»: mismo tipo, entidad, actor, revisión esperada y datos. El instante no cuenta. */
function mismosDatos(a: unknown, b: unknown): boolean {
  const campos = (c: unknown) => {
    const x = (c ?? {}) as Record<string, unknown>;
    return [x.tipo, x.entidad, x.actor, x.revisionEsperada, x.datos];
  };
  return iguales(campos(a), campos(b));
}

function buscarRegistro(estado: PersistenciaV2, ref: RefEntidad): InstantaneaRegistro | undefined {
  const lista = estado[COLECCION[ref.tipo]] as readonly InstantaneaRegistro[];
  return lista.find((r) => r.id === ref.id);
}

interface Preparado {
  readonly nuevo: PersistenciaV2;
  readonly aplicado: ComandoAplicado;
}

export function crearMotor(opciones: OpcionesMotor = {}): Motor {
  const adaptador = opciones.adaptador ?? adaptadorLocalStorage;
  const reloj = opciones.reloj ?? relojDelSistema;
  const reglas = opciones.reglas ?? REGLAS;
  const generarIdEvento = opciones.generarIdEvento ?? (() => `evt_${crypto.randomUUID()}` as EventoId);

  const lectura = adaptador.leer(hoyDe(reloj));
  // La semilla no existe todavía: sin clave, el motor parte de un estado vacío EN MEMORIA (no escribe nada).
  let confirmado: PersistenciaV2 | null =
    lectura.estado === "valida" ? lectura.datos : lectura.estado === "inexistente" ? estadoVacio() : null;
  if (confirmado) congelar(confirmado);

  /**
   * Rechazos recordados en la sesión (nunca fallos de persistencia de operaciones):
   * `pendiente` = definitivo e identificable, pero su registro técnico todavía no se ha guardado; `instante` es el
   * instante del rechazo, que se conserva como `registradoEn` cuando por fin se guarda.
   */
  const sesion = new Map<
    string,
    { readonly comando: unknown; readonly resultado: Rechazo; readonly pendiente: boolean; readonly instante?: Instante }
  >();
  /** R-23: operaciones en espera por un reloj incompatible (id → comando original). Solo en memoria. */
  const esperaReloj = new Map<string, Comando>();
  /** R-23: última fecha con la que la copia confirmada se validó correctamente (carga o guardado). */
  let fechaCompatible: Fecha | null = confirmado ? hoyDe(reloj) : null;
  const anotarCompatible = (hoy: Fecha) => {
    if (fechaCompatible === null || hoy > fechaCompatible) fechaCompatible = hoy;
  };
  /** R-8: `registrar-contacto` válidos cuyo guardado falló. Solo en memoria; nunca es un resultado. */
  const reintentosContacto = new Map<string, { readonly comando: Comando; readonly hoyReferencia: Fecha }>();
  const suscriptores = new Set<(estado: Readonly<PersistenciaV2>) => void>();

  function resultadoAnterior(
    estado: PersistenciaV2,
    id: string,
  ): { comando: unknown; resultado: ResultadoComando; pendiente?: boolean; instante?: Instante } | null {
    const aplicado = estado.comandosAplicados.find((a) => a.comando.id === id);
    if (aplicado) return { comando: aplicado.comando, resultado: { estado: "aplicado", aplicado, repetido: true } };
    // La sesión primero: devuelve el MISMO objeto de resultado que la primera vez.
    const enSesion = sesion.get(id);
    if (enSesion) return enSesion;
    const antecedente = estado.antecedentesRechazados.find((r) => r.comando.id === id);
    if (antecedente) {
      const resultado: Rechazo = { estado: "rechazado", codigo: antecedente.codigo, detalle: antecedente.detalle };
      return { comando: antecedente.comando, resultado: antecedente.conflicto ? { ...resultado, conflicto: antecedente.conflicto } : resultado };
    }
    return null;
  }

  /**
   * Registra un rechazo definitivo en `antecedentesRechazados` con una sola escritura.
   * Solo cambia esa colección: el estado de negocio (entidades, eventos y revisión global) queda intacto.
   * Devuelve null si se guardó, o el detalle del fallo de persistencia.
   */
  function registrarRechazo(estado: PersistenciaV2, comando: Comando, r: Rechazo, hoy: Fecha, instante: Instante): string | null {
    const propio = antecedenteDe(comando, r, instante);
    const solo: PersistenciaV2 = { ...estado, antecedentesRechazados: [...estado.antecedentesRechazados, propio] };
    const validacion = validarV2(solo, hoy);
    if (!validacion.ok) return `Registro de rechazo inválido: ${validacion.motivo}: ${validacion.detalle}`;
    // R-16 (opción 1): los demás pendientes viajan en esta MISMA escritura autorizada, uno a uno (Fase 4.2,
    // validación complementaria): un pendiente que no pueda incorporarse no impide registrar este rechazo.
    const previos = incorporar(estado, pendientesParaIncorporar(estado, comando.id), hoy);
    let nuevo: PersistenciaV2 = { ...previos.copia, antecedentesRechazados: [...previos.copia.antecedentesRechazados, propio] };
    let otros = previos.ids;
    if (otros.length > 0 && !validarV2(nuevo, hoy).ok) {
      nuevo = solo;
      otros = [];
    }
    let escritura;
    try {
      escritura = adaptador.guardar(nuevo, hoy);
    } catch (e) {
      escritura = { ok: false as const, detalle: e instanceof Error ? e.message : String(e) };
    }
    if (!escritura.ok) return escritura.detalle;
    confirmado = congelar(nuevo);
    anotarCompatible(hoy);
    marcarRegistrados(otros);
    for (const fn of suscriptores) fn(confirmado);
    return null;
  }

  /**
   * R-16: incorpora los pendientes UNO A UNO sobre `base`, en orden, conservando solo los que mantienen válida la copia
   * completa. Los que no, siguen pendientes en memoria, sin modificarse ni descartarse. No escribe.
   */
  function incorporar(base: PersistenciaV2, lista: readonly { id: string; antecedente: AntecedenteRechazado }[], hoy: Fecha) {
    let copia = base;
    const ids: string[] = [];
    for (const p of lista) {
      const candidata: PersistenciaV2 = { ...copia, antecedentesRechazados: [...copia.antecedentesRechazados, p.antecedente] };
      if (validarV2(candidata, hoy).ok) {
        copia = candidata;
        ids.push(p.id);
      }
    }
    return { copia, ids };
  }

  function antecedenteDe(comando: Comando, r: Rechazo, instante: Instante): AntecedenteRechazado {
    return {
      comando: comando as unknown as AntecedenteRechazado["comando"],
      codigo: r.codigo,
      detalle: r.detalle,
      sintetico: false,
      registradoEn: instante,
      ...(r.conflicto ? { conflicto: r.conflicto } : {}),
    };
  }

  /**
   * R-16: rechazos con registro pendiente que todavía no están en la copia (sin duplicados), en el orden en que
   * se produjeron. Nunca incluye conflictos: no se recuerdan como pendientes.
   */
  function pendientesParaIncorporar(estado: PersistenciaV2, excluir?: string) {
    const yaRegistrados = new Set<string>(estado.antecedentesRechazados.map((a) => a.comando.id));
    const lista: { id: string; antecedente: AntecedenteRechazado }[] = [];
    for (const [id, e] of sesion) {
      if (!e.pendiente || id === excluir || yaRegistrados.has(id)) continue;
      lista.push({ id, antecedente: antecedenteDe(e.comando as Comando, e.resultado, e.instante ?? instanteDe(reloj)) });
    }
    return lista;
  }

  /** Solo tras confirmar el guardado: los incorporados dejan de estar pendientes (el resultado no cambia). */
  function marcarRegistrados(ids: readonly string[]): void {
    for (const id of ids) {
      const e = sesion.get(id);
      if (e) sesion.set(id, { ...e, pendiente: false });
    }
  }

  /**
   * Rechazo definitivo: se registra si el comando es identificable; si no, solo se recuerda en la sesión.
   * Los conflictos de versión nunca se registran (Fase 4.1: cero escrituras), vengan del registro objetivo
   * (paso 6) o de un registro relacionado (`exigirVersion` en las reglas de solicitudes).
   */
  function rechazoDefinitivo(estado: PersistenciaV2, comando: Comando, r: Rechazo, hoy: Fecha): Rechazo {
    if (r.codigo === "conflicto-version" || !esComandoIdentificable(comando)) {
      sesion.set(comando.id, { comando, resultado: r, pendiente: false });
      return r;
    }
    const instante = instanteDe(reloj);
    const fallo = registrarRechazo(estado, comando, r, hoy, instante);
    if (fallo === null) {
      sesion.set(comando.id, { comando, resultado: r, pendiente: false, instante });
      return r;
    }
    sesion.set(comando.id, { comando, resultado: r, pendiente: true, instante });
    return { ...r, registroPendiente: { detalle: fallo } };
  }

  /** Pasos 3 a 10. No toca el estado confirmado ni escribe. */
  function preparar(
    estado: PersistenciaV2,
    comando: Comando,
    hoy: Fecha,
    instante: Instante,
    hoyReferencia: Fecha = hoy,
  ): Rechazo | Preparado | RelojIncompatible {
    // 3. Estructura
    const estructura = validarEstructuraComando(comando, hoy);
    // R-8 + R-23: `hoyReferencia` solo es POSTERIOR a hoy en el reintento de un `registrar-contacto` que ya superó
    // todas las comprobaciones en ese día y falló al guardar (memoria `reintentosContacto`): el reloj retrocedió.
    // Si su fecha solo resulta «futura» por eso (la estructura es válida en el día de referencia), se sigue evaluando
    // por completo (permisos, referencias, revisión y reglas), pero NUNCA se confirma con el reloj atrasado (paso 10).
    const soloPorElReloj =
      !estructura.ok &&
      comando.tipo === "registrar-contacto" &&
      hoyReferencia > hoy &&
      validarEstructuraComando(comando, hoyReferencia).ok;
    if (!estructura.ok && !soloPorElReloj) return rechazo("datos-invalidos", estructura.detalle);

    // 4. Permisos del perfil del actor
    const perfil = PERFIL_DE_ACTOR.get(comando.actor) as PerfilId;
    if (PERFIL_POR_COMANDO[comando.tipo] !== perfil) {
      return rechazo("sin-permiso", `El perfil ${perfil} no puede ejecutar ${comando.tipo}.`);
    }

    // 5. Referencias del registro objetivo
    const actual = buscarRegistro(estado, comando.entidad);
    if (COMANDOS_DE_CREACION.has(comando.tipo)) {
      if (actual) return rechazo("datos-invalidos", `El registro ${comando.entidad.id} ya existe.`);
    } else if (!actual) {
      return rechazo("datos-invalidos", `El registro ${comando.entidad.id} no existe.`);
    }

    // 6. Revisión esperada
    const versionActual = actual?.version ?? 0;
    if (comando.revisionEsperada !== versionActual) {
      return rechazo(
        "conflicto-version",
        `El registro ${comando.entidad.id} cambió: se esperaba la versión ${comando.revisionEsperada} y está en la ${versionActual}.`,
        { versionEsperada: comando.revisionEsperada, versionActual },
      );
    }

    // 7. Regla de negocio
    const regla = reglas[comando.tipo] as ReglaComando | undefined;
    if (!regla) return rechazo("regla-incumplida", `El comando ${comando.tipo} todavía no está disponible.`);
    const ctx: ContextoRegla = {
      comando,
      perfil,
      estado,
      // R-8: la excepción temporal se limita a registrar contacto (reintento legítimo tras un fallo de guardado).
      hoy: comando.tipo === "registrar-contacto" ? hoyReferencia : hoy,
      instante,
      buscar: (ref) => buscarRegistro(estado, ref),
      exigirVersion: (ref, esperada) => {
        const v = buscarRegistro(estado, ref)?.version ?? 0;
        return v === esperada
          ? null
          : rechazo("conflicto-version", `El registro ${ref.id} cambió: se esperaba la versión ${esperada} y está en la ${v}.`, {
              versionEsperada: esperada,
              versionActual: v,
            });
      },
      rechazar: (codigo, detalle) => ({ ok: false, rechazo: rechazo(codigo, detalle) }),
      aplicar: (...efectos) => ({ ok: true, efectos }),
    };
    let resultado: ResultadoRegla;
    try {
      resultado = regla(ctx);
    } catch (e) {
      // Incluye cualquier intento de mutar el estado confirmado (está congelado).
      return rechazo("regla-incumplida", `La regla de ${comando.tipo} falló: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!resultado.ok) return resultado.rechazo;
    if (resultado.efectos.length === 0) return rechazo("regla-incumplida", "La regla no produjo ningún cambio.");
    const afectados = new Set(resultado.efectos.map((e) => e.entidad.id));
    if (afectados.size !== resultado.efectos.length) {
      return rechazo("regla-incumplida", "La regla produjo dos cambios sobre el mismo registro.");
    }

    // 8 y 9. Nuevo estado y eventos (todo son objetos nuevos; el confirmado no se toca)
    const revision = estado.revision + 1;
    const colecciones: Record<Coleccion, InstantaneaRegistro[]> = {
      organizaciones: [...estado.organizaciones],
      propuestas: [...estado.propuestas],
      solicitudes: [...estado.solicitudes],
    };
    const eventos: Evento[] = [];
    for (const ef of resultado.efectos as readonly EfectoRegla[]) {
      const anterior = buscarRegistro(estado, ef.entidad);
      const versionAnterior = anterior?.version ?? 0;
      const estadoNuevo = { ...structuredClone(ef.estadoNuevo), version: versionAnterior + 1 } as InstantaneaRegistro;
      if (estadoNuevo.id !== ef.entidad.id) return rechazo("regla-incumplida", "La regla cambió el id de un registro.");
      const lista = colecciones[COLECCION[ef.entidad.tipo]];
      const i = lista.findIndex((r) => r.id === ef.entidad.id);
      if (i >= 0) lista[i] = estadoNuevo;
      else lista.push(estadoNuevo);
      eventos.push({
        id: generarIdEvento(),
        comandoId: comando.id,
        entidad: ef.entidad,
        actor: comando.actor,
        perfil,
        instante,
        versionAnterior,
        versionNueva: versionAnterior + 1,
        revisionGlobal: revision,
        estadoAnterior: anterior ? structuredClone(anterior) : null,
        estadoNuevo: structuredClone(estadoNuevo),
        efecto: ef.efecto,
        solicitudId: ef.solicitudId ?? null,
        motivo: ef.motivo ?? null,
      });
    }
    const aplicado: ComandoAplicado = { comando, eventoIds: eventos.map((e) => e.id), revision };
    const nuevo = {
      ...estado,
      revision,
      ...colecciones,
      eventos: [...estado.eventos, ...eventos],
      comandosAplicados: [...estado.comandosAplicados, aplicado],
    } as PersistenciaV2;

    // 10. Validación completa de la instantánea resultante (siempre con la fecha REAL)
    const validacion = validarV2(nuevo, hoy);
    if (!validacion.ok || soloPorElReloj) {
      const referencia =
        incompatibilidadDelReloj(estado, nuevo, hoy) ?? (soloPorElReloj ? reintentoBloqueadoPorElReloj(estado, nuevo, hoyReferencia) : null);
      if (referencia !== null) {
        return {
          estado: "reloj-incompatible",
          comandoId: comando.id,
          detalle: soloPorElReloj
            ? `La fecha del dispositivo (${hoy}) es anterior a la del intento original (${referencia}). No se modificó nada.`
            : `La fecha del dispositivo (${hoy}) es anterior a datos ya confirmados (válidos el ${referencia}). No se modificó nada.`,
          fechaDispositivo: hoy,
          fechaReferencia: referencia,
        };
      }
      return rechazo("regla-incumplida", validacion.ok ? "Fecha del contacto posterior a la fecha actual." : `${validacion.motivo}: ${validacion.detalle}`);
    }
    return { nuevo, aplicado };
  }

  /**
   * R-8 + R-23: el reintento de un contacto validado en `hoyReferencia` solo choca con el reloj atrasado si la copia
   * confirmada y la resultante son íntegras con ese día. Si no, es un error real y sigue siendo definitivo.
   */
  function reintentoBloqueadoPorElReloj(estado: PersistenciaV2, nuevo: PersistenciaV2, hoyReferencia: Fecha): Fecha | null {
    return validarV2(estado, hoyReferencia).ok && validarV2(nuevo, hoyReferencia).ok ? hoyReferencia : null;
  }

  /**
   * R-23: devuelve la fecha de referencia si el fallo de validación se debe EXCLUSIVAMENTE al reloj; si no, null.
   * Las cuatro condiciones se comprueban con la validación existente, sin relajarla.
   */
  function incompatibilidadDelReloj(estado: PersistenciaV2, nuevo: PersistenciaV2, hoy: Fecha): Fecha | null {
    const referencia = fechaCompatible;
    if (referencia === null || !(hoy < referencia)) return null; // 1. el reloj está por detrás de la referencia
    const confirmadaHoy = validarV2(estado, hoy);
    if (confirmadaHoy.ok || confirmadaHoy.motivo !== "fecha-invalida") return null; // 2. lo confirmado choca con «hoy»
    if (!validarV2(estado, referencia).ok) return null; // 3. lo confirmado es íntegro con la referencia
    if (!validarV2(nuevo, referencia).ok) return null; // 4. la operación no tiene errores propios
    return referencia;
  }

  let retirado = false;

  function ejecutar(entrada: unknown): ResultadoEjecucion {
    if (retirado) {
      return { estado: "no-disponible", detalle: "Este motor ya no está en uso: la agenda se abrió con otra copia. No se guardó nada." };
    }
    if (!confirmado) {
      return { estado: "no-disponible", detalle: `Los datos guardados no se pueden usar (${lectura.estado}). Quedaron intactos.` };
    }
    const estado = confirmado;

    // 1. Recibir: copia independiente del llamador
    let comando: Comando;
    try {
      comando = structuredClone(entrada) as Comando;
    } catch {
      return rechazo("datos-invalidos", "El comando no se puede copiar.");
    }

    // 2. Identificador y resultados anteriores
    const id = (comando as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !/^cmd_.+/.test(id)) return rechazo("datos-invalidos", "Identificador de comando inválido.");
    const hoy = hoyDe(reloj);
    const anterior = resultadoAnterior(estado, id);
    if (anterior) {
      // Otros datos: rechazo SIN escritura y sin registrarse (no sustituye el resultado existente).
      if (!mismosDatos(anterior.comando, comando)) {
        return rechazo("id-reutilizado", `El id ${id} ya tiene un resultado registrado con otros datos.`);
      }
      // Rechazo cuyo registro quedó pendiente: se reintenta SOLO el registro, sin reevaluar el negocio.
      if (anterior.pendiente) {
        const r = anterior.resultado as Rechazo;
        const instante = anterior.instante ?? instanteDe(reloj);
        const fallo = registrarRechazo(estado, anterior.comando as Comando, r, hoy, instante);
        if (fallo === null) {
          sesion.set(id, { comando: anterior.comando, resultado: r, pendiente: false, instante });
          return r;
        }
        return { ...r, registroPendiente: { detalle: fallo } };
      }
      return anterior.resultado;
    }

    // R-8: ¿reintento legítimo de un registro de contacto que falló al guardar?
    const previo = reintentosContacto.get(id);
    if (previo && !mismosDatos(previo.comando, comando)) {
      return rechazo("id-reutilizado", `El id ${id} ya tiene un intento en curso con otros datos.`);
    }
    // R-23: ¿reintento de una operación que quedó en espera por un reloj incompatible?
    const enEspera = esperaReloj.get(id);
    if (enEspera && !mismosDatos(enEspera, comando)) {
      return rechazo("id-reutilizado", `El id ${id} ya tiene una operación en espera con otros datos.`);
    }
    // Se ejecuta el comando ORIGINAL, evaluado de nuevo por completo (nunca un estado candidato anterior).
    const aEjecutar = previo ? previo.comando : (enEspera ?? comando);

    // 3 a 10
    const preparado = preparar(estado, aEjecutar, hoy, instanteDe(reloj), previo?.hoyReferencia ?? hoy);
    if ("estado" in preparado) {
      if (preparado.estado === "reloj-incompatible") {
        // No definitivo: sin escrituras, registros ni notificaciones; se recuerda el original para reintentarlo.
        esperaReloj.set(id, aEjecutar);
        return preparado;
      }
      reintentosContacto.delete(id);
      esperaReloj.delete(id);
      return rechazoDefinitivo(estado, aEjecutar, preparado, hoy);
    }

    // R-16 (opción 1): los rechazos con registro pendiente viajan en esta misma escritura, UNO A UNO: solo los que
    // mantienen válida la copia completa; los demás siguen pendientes en memoria. La operación ya es válida por sí
    // sola (paso 10); la copia final se valida entera antes de guardar.
    let { copia: candidato, ids: incorporados } = incorporar(preparado.nuevo, pendientesParaIncorporar(estado), hoy);
    if (incorporados.length > 0 && !validarV2(candidato, hoy).ok) {
      candidato = preparado.nuevo;
      incorporados = [];
    }

    // 11. Una sola escritura
    let escritura;
    try {
      escritura = adaptador.guardar(candidato, hoy);
    } catch (e) {
      escritura = { ok: false as const, detalle: e instanceof Error ? e.message : String(e) };
    }
    if (!escritura.ok) {
      // No es un resultado definitivo: el estado confirmado no cambia y los pendientes siguen pendientes.
      // R-8: un registro de contacto conserva su comando y su día de referencia (también tras fallos seguidos).
      if (aEjecutar.tipo === "registrar-contacto" && !previo) reintentosContacto.set(id, { comando: aEjecutar, hoyReferencia: hoy });
      return { estado: "fallo-persistencia", comandoId: id, detalle: escritura.detalle };
    }

    // 12. Confirmación, solo después de guardar correctamente
    reintentosContacto.delete(id);
    esperaReloj.delete(id);
    confirmado = congelar(candidato);
    anotarCompatible(hoy);
    marcarRegistrados(incorporados);
    for (const fn of suscriptores) fn(confirmado);
    return { estado: "aplicado", aplicado: preparado.aplicado, repetido: false };
  }

  return {
    ejecutar,
    estado: () => confirmado,
    lectura: lectura.estado,
    suscribir: (fn) => {
      suscriptores.add(fn);
      return () => suscriptores.delete(fn);
    },
    rechazosPendientes: () => [...sesion.values()].filter((e) => e.pendiente).length,
    operacionesEnEspera: () => new Set([...reintentosContacto.keys(), ...esperaReloj.keys()]).size,
    idsEnEspera: () => [...new Set([...reintentosContacto.keys(), ...esperaReloj.keys()])],
    abandonar: (id) => {
      reintentosContacto.delete(id);
      esperaReloj.delete(id);
    },
    retirar: () => {
      retirado = true;
      suscriptores.clear();
    },
  };
}
