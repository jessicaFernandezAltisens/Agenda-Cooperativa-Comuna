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
import { crearMotor, type Motor } from "@/motor/motor";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { hoyDe, instanteDe, relojDelSistema, type Reloj } from "@/motor/reloj";
import type { ResultadoEjecucion } from "@/motor/tipos";
import { inicializarAlmacen } from "@/semilla/inicializacion";
import type { Fecha, Instante } from "@/types/comun";
import type { PersistenciaV2 } from "@/types/persistencia";
import type { EventoId } from "@/types/registro";

export type MotivoNoUtilizable = "invalida" | "formato-desconocido" | "pendiente-migracion";

/** Fase de arranque de la agenda. Solo «lista» tiene estado confirmado y motor operativo. */
export type FaseAgenda =
  | { readonly fase: "iniciando" }
  | { readonly fase: "lista"; readonly estado: Readonly<PersistenciaV2>; readonly origen: "sembrado" | "existente" | "migrado" }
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
}

export interface OpcionesAgenda {
  readonly adaptador?: AdaptadorPersistencia;
  readonly reloj?: Reloj;
  readonly generarIdEvento?: () => EventoId;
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
    motor = nuevo;
    const origen = r.estado;
    // Solo las confirmaciones del motor actualizan el estado (también el registro técnico de rechazos).
    nuevo.suscribir((confirmado) => cambiar({ fase: "lista", estado: confirmado, origen }));
    cambiar({ fase: "lista", estado, origen });
  }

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
  };
}

/** Instancia única de la aplicación (se crea sin efectos: lee y escribe solo al llamar a `iniciar`). */
export const agendaDeLaAplicacion: Agenda = crearAgenda();
