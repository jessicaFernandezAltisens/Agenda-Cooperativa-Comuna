/**
 * Inicialización del almacenamiento (Fase 2.6). La semilla SOLO se carga si la clave propia no existe.
 *
 * | Lectura de `agenda-comuna:estado` | Resultado |
 * |---|---|
 * | inexistente | Se genera la semilla, se valida y se guarda UNA vez → `sembrado` |
 * | valida (incluidas listas vacías) | Se conserva tal cual → `existente` |
 * | v1 válida (Fase 4.3) | Se transforma a v2, se valida entera y se guarda UNA vez → `migrado`. Si falla el guardado → |
 * |  | `fallo-migracion` (la copia v1 sigue intacta; reintento explícito, que vuelve a leer y validar) |
 * | invalida, formato-desconocido (o v1 sin adaptador de migración) | No se escribe ni se regenera → `no-utilizable` |
 * | inexistente + fallo al guardar | No hay estado confirmado → `fallo-guardado`. La clave sigue sin existir, así que
 * |  | se puede reintentar más tarde; no se debe crear el motor hasta que la inicialización sea `sembrado` o `existente` |
 *
 * No usa `localStorage.clear()` ni toca otras claves: todo pasa por el adaptador de la clave propia.
 * Una copia v1 inválida, truncada o con fechas incompatibles con el reloj ya es `invalida` al leerla: no se migra.
 */
import { migrarV1aV2 } from "@/lib/migracion";
import { validarV2 } from "@/lib/validacion";
import { adaptadorLocalStorage, type AdaptadorPersistencia } from "@/motor/persistencia";
import { hoyDe, relojDelSistema, type Reloj } from "@/motor/reloj";
import { generarSemilla, SemillaInvalida } from "@/semilla/semilla";
import type { LecturaPersistencia, PersistenciaV2 } from "@/types/persistencia";

export type ResultadoInicializacion =
  | { readonly estado: "sembrado"; readonly datos: PersistenciaV2 }
  | { readonly estado: "existente"; readonly datos: PersistenciaV2 }
  | { readonly estado: "migrado"; readonly datos: PersistenciaV2 }
  | { readonly estado: "fallo-migracion"; readonly detalle: string }
  | { readonly estado: "no-utilizable"; readonly lectura: Exclude<LecturaPersistencia["estado"], "inexistente" | "valida"> }
  | { readonly estado: "fallo-guardado"; readonly detalle: string };

export function inicializarAlmacen(
  adaptador: AdaptadorPersistencia = adaptadorLocalStorage,
  reloj: Reloj = relojDelSistema,
): ResultadoInicializacion {
  const hoy = hoyDe(reloj);
  const lectura = adaptador.leer(hoy);
  if (lectura.estado === "valida") return { estado: "existente", datos: lectura.datos };
  if (lectura.estado === "pendiente-migracion" && adaptador.migrar) {
    // 1-3. Leída, identificada como v1 y validada (leerEstado). 4. Candidata v2. 5. Validación íntegra.
    const candidata = migrarV1aV2(lectura.datos);
    const r = validarV2(candidata, hoy);
    if (!r.ok) return { estado: "no-utilizable", lectura: "invalida" };
    // 6. Un solo intento de guardado. 7. Solo se confirma si se guardó.
    let escritura;
    try {
      escritura = adaptador.migrar(candidata, hoy);
    } catch (e) {
      escritura = { ok: false as const, detalle: e instanceof Error ? e.message : String(e) };
    }
    return escritura.ok ? { estado: "migrado", datos: candidata } : { estado: "fallo-migracion", detalle: escritura.detalle };
  }
  if (lectura.estado !== "inexistente") return { estado: "no-utilizable", lectura: lectura.estado };

  let semilla: PersistenciaV2;
  try {
    semilla = generarSemilla(reloj);
  } catch (e) {
    const detalle = e instanceof SemillaInvalida ? e.message : String(e);
    return { estado: "fallo-guardado", detalle: `No se pudo generar la semilla: ${detalle}` };
  }
  let escritura;
  try {
    escritura = adaptador.guardar(semilla, hoy);
  } catch (e) {
    escritura = { ok: false as const, detalle: e instanceof Error ? e.message : String(e) };
  }
  return escritura.ok ? { estado: "sembrado", datos: semilla } : { estado: "fallo-guardado", detalle: escritura.detalle };
}
