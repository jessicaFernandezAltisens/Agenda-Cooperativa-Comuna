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
 * Idempotencia (R-3, aprobada en la Fase 1.6):
 * - Aplicados y antecedentes rechazados: resultado persistido; se mantiene después de recargar.
 * - Rechazos y conflictos en uso: se recuerdan en memoria durante la sesión. Después de recargar se
 *   vuelven a evaluar (limitación documentada, pendiente de validar contra el criterio de aceptación 10).
 * - Fallo de persistencia: no es un resultado definitivo. No se recuerda; el estado confirmado no cambia y
 *   el mismo id puede reintentarse.
 * - Mismo id con otros datos y un resultado registrado: `id-reutilizado`, sin escritura.
 */
import { ACTORES_DEMO, type PerfilId } from "@/config/perfiles";
import { PERFIL_POR_COMANDO, COMANDOS_DE_CREACION } from "@/config/permisos";
import { estadoVacio } from "@/lib/storage";
import { iguales, validarEstructuraComando, validarV2 } from "@/lib/validacion";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { REGLAS } from "@/motor/reglas";
import { hoyDe, instanteDe, relojDelSistema, type Reloj } from "@/motor/reloj";
import type {
  ContextoRegla,
  EfectoRegla,
  Rechazo,
  RegistroReglas,
  ReglaComando,
  ResultadoEjecucion,
  ResultadoRegla,
} from "@/motor/tipos";
import type { Fecha, Instante } from "@/types/comun";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";
import type {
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

  /** Rechazos y conflictos recordados durante la sesión (nunca fallos de persistencia). */
  const sesion = new Map<string, { readonly comando: unknown; readonly resultado: Rechazo }>();
  const suscriptores = new Set<(estado: Readonly<PersistenciaV2>) => void>();

  function resultadoAnterior(estado: PersistenciaV2, id: string): { comando: unknown; resultado: ResultadoComando } | null {
    const aplicado = estado.comandosAplicados.find((a) => a.comando.id === id);
    if (aplicado) return { comando: aplicado.comando, resultado: { estado: "aplicado", aplicado, repetido: true } };
    const antecedente = estado.antecedentesRechazados.find((r) => r.comando.id === id);
    if (antecedente) {
      return {
        comando: antecedente.comando,
        resultado: { estado: "rechazado", codigo: antecedente.codigo, detalle: antecedente.detalle },
      };
    }
    return sesion.get(id) ?? null;
  }

  /** Pasos 3 a 10. No toca el estado confirmado ni escribe. */
  function preparar(estado: PersistenciaV2, comando: Comando, hoy: Fecha, instante: Instante): Rechazo | Preparado {
    // 3. Estructura
    const estructura = validarEstructuraComando(comando, hoy);
    if (!estructura.ok) return rechazo("datos-invalidos", estructura.detalle);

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
      hoy,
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

    // 10. Validación completa de la instantánea resultante
    const validacion = validarV2(nuevo, hoy);
    if (!validacion.ok) return rechazo("regla-incumplida", `${validacion.motivo}: ${validacion.detalle}`);
    return { nuevo, aplicado };
  }

  function ejecutar(entrada: unknown): ResultadoEjecucion {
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
    const anterior = resultadoAnterior(estado, id);
    if (anterior) {
      return mismosDatos(anterior.comando, comando)
        ? anterior.resultado
        : rechazo("id-reutilizado", `El id ${id} ya tiene un resultado registrado con otros datos.`);
    }

    // 3 a 10
    const hoy = hoyDe(reloj);
    const preparado = preparar(estado, comando, hoy, instanteDe(reloj));
    if ("estado" in preparado) {
      sesion.set(id, { comando, resultado: preparado });
      return preparado;
    }

    // 11. Una sola escritura
    let escritura;
    try {
      escritura = adaptador.guardar(preparado.nuevo, hoy);
    } catch (e) {
      escritura = { ok: false as const, detalle: e instanceof Error ? e.message : String(e) };
    }
    if (!escritura.ok) {
      // No es un resultado definitivo: no se recuerda y el estado confirmado no cambia.
      return { estado: "fallo-persistencia", comandoId: id, detalle: escritura.detalle };
    }

    // 12. Confirmación, solo después de guardar correctamente
    confirmado = congelar(preparado.nuevo);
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
  };
}
