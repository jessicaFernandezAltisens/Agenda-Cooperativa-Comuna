/**
 * AGENDA: integración entre la inicialización, el motor de reglas y la interfaz (Fase 3.1).
 * No depende de React: la capa React (`AgendaProvider`) solo se suscribe a ella.
 *
 * - Una sola instancia por aplicación (`agendaDeLaAplicacion`): una sola inicialización y un solo motor,
 *   aunque React (StrictMode) monte o ejecute efectos dos veces.
 * - `iniciar()` es idempotente. Solo con la semilla guardada o una copia válida se crea el motor operativo.
 *   Con un fallo del guardado inicial o una copia no utilizable NO hay motor ni estado provisional.
 * - El estado confirmado solo cambia cuando el motor confirma (`motor.suscribir`). Las reglas, permisos y
 *   validaciones siguen dentro del motor; los componentes solo leen y envían comandos.
 */
import { perfilDeActor, puedeRestaurar } from "@/config/copias";
import { analizarCopia, type ResumenCopia } from "@/lib/copias";
import { validarV2 } from "@/lib/validacion";
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { hoyDe, instanteDe, relojDelSistema, type Reloj } from "@/motor/reloj";
import type { ResultadoEjecucion } from "@/motor/tipos";
import { inicializarAlmacen } from "@/semilla/inicializacion";
import type { Fecha, Instante } from "@/types/comun";
import type { MotivoCopiaInvalida, PersistenciaV2 } from "@/types/persistencia";
import type { EventoId } from "@/types/registro";

export type MotivoNoUtilizable = "invalida" | "formato-desconocido" | "pendiente-migracion";

/** Fase de arranque de la agenda. Solo «lista» tiene estado confirmado y motor operativo. */
export type FaseAgenda =
  | { readonly fase: "iniciando" }
  | {
      readonly fase: "lista";
      readonly estado: Readonly<PersistenciaV2>;
      readonly origen: "sembrado" | "existente" | "migrado" | "restaurado";
      /** Fase 4.4: número del motor operativo. Cambia SOLO cuando una restauración lo sustituye. */
      readonly generacion: number;
    }
  | { readonly fase: "fallo-guardado"; readonly detalle: string }
  /** Fase 4.3: la copia v1 no se pudo guardar migrada. Sigue intacta; se puede reintentar. */
  | { readonly fase: "fallo-migracion"; readonly detalle: string }
  | { readonly fase: "no-utilizable"; readonly motivo: MotivoNoUtilizable };

export interface Agenda {
  /** Instantánea actual. Es el mismo objeto mientras no cambie (apta para `useSyncExternalStore`). */
  instantanea(): FaseAgenda;
  /** Inicializa una sola vez; las llamadas siguientes no hacen nada. */
  iniciar(): void;
  /** Vuelve a intentar la inicialización si no está «lista» (p. ej. tras un fallo del guardado inicial). */
  reintentar(): void;
  /** Envía un comando al motor. Sin motor operativo, devuelve `no-disponible` y no escribe nada. */
  ejecutar(comando: unknown): ResultadoEjecucion;
  /** «Hoy» en America/Montevideo según el reloj de la agenda. */
  hoy(): Fecha;
  /** Instante actual del reloj de la agenda (Fase 3.3: para el campo `instante` de los comandos). */
  instante(): Instante;
  suscribir(fn: () => void): () => void;
  /** Cantidad de suscriptores activos (para comprobar la liberación de suscripciones). */
  suscriptores(): number;
  /**
   * Fase 4.2 (R-16-3): rechazos definitivos cuyo registro técnico sigue pendiente en la memoria del motor.
   * El motor vive mientras dure la página: cerrar sesión o cambiar de perfil NO los pierde; cerrar o recargar, sí.
   */
  rechazosPendientes(): number;
  /** Se notifica cuando cambia `rechazosPendientes()` (sin escrituras: solo lee la memoria del motor). */
  suscribirPendientes(fn: () => void): () => void;
  /**
   * Fase 4.4 · Pasos 1-5 de la restauración: permiso (solo Operación), validación previa del texto y migración en
   * memoria si es v1. CERO escrituras. Recuerda el texto guardado en ese momento para detectar cambios.
   */
  prepararRestauracion(texto: string, actor: unknown): ResultadoPreparacion;
  /** Información en memoria que una restauración perdería (R-16-1 y R-8/R-23). */
  pendientesDeRestauracion(): { readonly rechazos: number; readonly operaciones: number };
  /**
   * Fase 4.4 · Pasos 8-13 tras la confirmación explícita: vuelve a comprobar permiso y pendientes, vuelve a validar,
   * intenta UNA escritura y, solo si se guardó, sustituye el motor por uno nuevo leído de la copia restaurada.
   */
  restaurar(preparada: RestauracionPreparada, actor: unknown, confirmacion: { readonly confirmada: boolean }): ResultadoRestauracion;
}

/** Fase 4.4 · Restauración revisada y lista para confirmar. La candidata está congelada. */
export interface RestauracionPreparada {
  readonly candidata: Readonly<PersistenciaV2>;
  readonly resumen: ResumenCopia;
  /** Texto que tenía la clave propia al revisar la copia (`null` = no existía). Se exige igual al confirmar. */
  readonly textoEsperado: string | null;
}

export type ResultadoPreparacion =
  | { readonly estado: "preparada"; readonly preparada: RestauracionPreparada }
  | { readonly estado: "sin-permiso" }
  | { readonly estado: "no-disponible"; readonly detalle: string }
  | {
      readonly estado: "copia-invalida";
      readonly motivo: MotivoCopiaInvalida | "formato-desconocido" | "archivo-demasiado-grande";
      readonly detalle: string;
    };

export type ResultadoRestauracion =
  | { readonly estado: "restaurada"; readonly resumen: ResumenCopia }
  | { readonly estado: "sin-permiso" }
  | { readonly estado: "sin-confirmacion" }
  | { readonly estado: "no-disponible"; readonly detalle: string }
  /** Hay información que la sustitución perdería: se explica y no se escribe nada. */
  | { readonly estado: "bloqueada"; readonly rechazos: number; readonly operaciones: number }
  | { readonly estado: "copia-invalida"; readonly motivo: MotivoCopiaInvalida; readonly detalle: string }
  /** La copia guardada cambió desde la revisión (otra pestaña u otra operación): no se escribe nada. */
  | { readonly estado: "datos-cambiaron" }
  /** El navegador no guardó: copia anterior, motor anterior y candidata intactos; se puede reintentar. */
  | { readonly estado: "fallo-guardado"; readonly detalle: string };

export interface OpcionesAgenda {
  readonly adaptador?: AdaptadorPersistencia;
  readonly reloj?: Reloj;
  readonly generarIdEvento?: () => EventoId;
}

/** Congela en profundidad la candidata revisada: nadie puede cambiarla entre la revisión y la confirmación. */
function congelar<T>(valor: T): T {
  if (typeof valor === "object" && valor !== null && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const v of Object.values(valor)) congelar(v);
  }
  return valor;
}

export function crearAgenda(opciones: OpcionesAgenda = {}): Agenda {
  const adaptador = opciones.adaptador ?? adaptadorLocalStorage;
  const reloj = opciones.reloj ?? relojDelSistema;
  let fase: FaseAgenda = { fase: "iniciando" };
  let motor: Motor | null = null;
  let iniciada = false;
  const oyentes = new Set<() => void>();
  const oyentesPendientes = new Set<() => void>();
  let pendientes = 0;
  let generacion = 0;
  let anularSuscripcion: (() => void) | null = null;
  const revisarPendientes = () => {
    const n = motor?.rechazosPendientes() ?? 0;
    if (n === pendientes) return;
    pendientes = n;
    for (const fn of [...oyentesPendientes]) fn();
  };

  const cambiar = (nueva: FaseAgenda) => {
    fase = nueva;
    for (const fn of [...oyentes]) fn();
  };

  function cargar(): void {
    const r = inicializarAlmacen(adaptador, reloj);
    if (r.estado === "fallo-guardado") return cambiar({ fase: "fallo-guardado", detalle: r.detalle });
    // Fase 4.3: sin copia v2 confirmada no se crea el motor.
    if (r.estado === "fallo-migracion") return cambiar({ fase: "fallo-migracion", detalle: r.detalle });
    if (r.estado === "no-utilizable") return cambiar({ fase: "no-utilizable", motivo: r.lectura });
    const nuevo = crearMotor({ adaptador, reloj, generarIdEvento: opciones.generarIdEvento });
    const estado = nuevo.estado();
    if (!estado) {
      // La copia cambió entre la inicialización y la lectura del motor: no se opera con ella.
      const motivo = nuevo.lectura === "inexistente" || nuevo.lectura === "valida" ? "invalida" : nuevo.lectura;
      return cambiar({ fase: "no-utilizable", motivo });
    }
    activar(nuevo, estado, r.estado);
  }

  /** Pone en marcha un motor nuevo. Si había otro, se le quita la suscripción: ya no puede cambiar el estado. */
  function activar(nuevo: Motor, estado: Readonly<PersistenciaV2>, origen: Extract<FaseAgenda, { fase: "lista" }>["origen"]): void {
    anularSuscripcion?.();
    motor = nuevo;
    const n = ++generacion;
    // Solo las confirmaciones del motor actualizan el estado (también el registro técnico de rechazos).
    anularSuscripcion = nuevo.suscribir((confirmado) => cambiar({ fase: "lista", estado: confirmado, origen, generacion: n }));
    cambiar({ fase: "lista", estado, origen, generacion: n });
    revisarPendientes();
  }

  const admiteRestauracion = () => fase.fase === "lista" || fase.fase === "no-utilizable";
  const pendientesDeRestauracion = () => ({
    rechazos: motor?.rechazosPendientes() ?? 0,
    operaciones: motor?.operacionesEnEspera() ?? 0,
  });

  return {
    instantanea: () => fase,
    iniciar: () => {
      if (iniciada) return;
      iniciada = true;
      cargar();
    },
    reintentar: () => {
      if (!iniciada || fase.fase === "lista") return;
      cargar();
    },
    ejecutar: (comando) => {
      if (!motor) return { estado: "no-disponible", detalle: "La agenda no está disponible: no se guardó ningún cambio." };
      const r = motor.ejecutar(comando);
      revisarPendientes();
      return r;
    },
    hoy: () => hoyDe(reloj),
    instante: () => instanteDe(reloj),
    suscribir: (fn) => {
      oyentes.add(fn);
      return () => {
        oyentes.delete(fn);
      };
    },
    suscriptores: () => oyentes.size,
    rechazosPendientes: () => pendientes,
    suscribirPendientes: (fn) => {
      oyentesPendientes.add(fn);
      return () => {
        oyentesPendientes.delete(fn);
      };
    },
    pendientesDeRestauracion,
    prepararRestauracion: (texto, actor) => {
      // 1. Permiso (también aquí, no solo en la interfaz).
      const perfil = perfilDeActor(actor);
      if (!perfil || !puedeRestaurar(perfil)) return { estado: "sin-permiso" };
      if (!admiteRestauracion() || !adaptador.restaurar || !adaptador.leerTexto) {
        return { estado: "no-disponible", detalle: "La restauración no está disponible en este momento." };
      }
      // 2-5. Lectura (ya hecha por la interfaz), validación de la copia original, migración en memoria y validación íntegra.
      const analisis = analizarCopia(texto, hoyDe(reloj));
      if (!analisis.ok) return { estado: "copia-invalida", motivo: analisis.motivo, detalle: analisis.detalle };
      let textoEsperado: string | null;
      try {
        textoEsperado = adaptador.leerTexto();
      } catch {
        return { estado: "no-disponible", detalle: "No se pudo acceder al almacenamiento." };
      }
      return { estado: "preparada", preparada: Object.freeze({ candidata: congelar(analisis.candidata), resumen: Object.freeze(analisis.resumen), textoEsperado }) };
    },
    restaurar: (preparada, actor, confirmacion) => {
      // 7. Confirmación explícita.
      if (confirmacion?.confirmada !== true) return { estado: "sin-confirmacion" };
      // 8. Condiciones: permiso, fase y ninguna información en memoria que la sustitución pudiera perder.
      const perfil = perfilDeActor(actor);
      if (!perfil || !puedeRestaurar(perfil)) return { estado: "sin-permiso" };
      if (!admiteRestauracion() || !adaptador.restaurar) {
        return { estado: "no-disponible", detalle: "La restauración no está disponible en este momento." };
      }
      const p = pendientesDeRestauracion();
      if (p.rechazos > 0 || p.operaciones > 0) return { estado: "bloqueada", ...p };
      // 9. Nueva validación íntegra con la fecha de AHORA.
      const hoy = hoyDe(reloj);
      const r = validarV2(preparada.candidata, hoy);
      if (!r.ok) return { estado: "copia-invalida", motivo: r.motivo, detalle: r.detalle };
      // 10. Una única escritura (protegida por el texto esperado).
      let escritura;
      try {
        escritura = adaptador.restaurar(preparada.candidata as PersistenciaV2, preparada.textoEsperado, hoy);
      } catch (e) {
        escritura = { ok: false as const, motivo: "error-almacenamiento" as const, detalle: e instanceof Error ? e.message : String(e) };
      }
      if (!escritura.ok) {
        if (escritura.motivo === "copia-protegida") return { estado: "datos-cambiaron" };
        if (escritura.motivo === "estado-invalido") return { estado: "copia-invalida", motivo: "estructura-incompleta", detalle: escritura.detalle };
        // Copia anterior y motor anterior intactos: nada se confirmó.
        return { estado: "fallo-guardado", detalle: escritura.detalle };
      }
      // 11-13. Confirmada: motor NUEVO leído de la copia guardada (sin memorias de sesión, idempotencia, R-8 ni R-23
      // del motor anterior). Las vistas se actualizan con la nueva generación.
      const nuevo = crearMotor({ adaptador, reloj, generarIdEvento: opciones.generarIdEvento });
      const estado = nuevo.estado();
      if (!estado) {
        anularSuscripcion?.();
        anularSuscripcion = null;
        motor = null;
        cambiar({ fase: "no-utilizable", motivo: nuevo.lectura === "inexistente" || nuevo.lectura === "valida" ? "invalida" : nuevo.lectura });
        revisarPendientes();
        return { estado: "no-disponible", detalle: "La copia guardada no se pudo volver a leer." };
      }
      iniciada = true;
      activar(nuevo, estado, "restaurado");
      return { estado: "restaurada", resumen: preparada.resumen };
    },
  };
}

/** Instancia única de la aplicación (se crea sin efectos: lee y escribe solo al llamar a `iniciar`). */
export const agendaDeLaAplicacion: Agenda = crearAgenda();
