/**
 * Fase 4.4 · Copias de seguridad JSON: generación y validación previa. PURO: no lee ni escribe almacenamiento.
 *
 * Generación: el estado CONFIRMADO en el formato vigente (v2), con exactamente sus campos persistidos (revisión global,
 * todas las organizaciones —también las archivadas—, propuestas, solicitudes, eventos, comandos aplicados y
 * antecedentes rechazados persistidos), sin transformar ids, versiones, importes ni fechas. No incluye clave de
 * acceso, perfil ni sesión, borradores, memorias del motor ni contadores derivados (no forman parte del estado).
 *
 * Validación previa: la MISMA clasificación que la copia guardada (`clasificarTexto` → `validarV1` / `validarV2`).
 * Una copia v1 válida se transforma con `migrarV1aV2` (no hay otra lógica de migración) y la candidata se valida
 * entera con `validarV2`. Cualquier copia inválida se rechaza ÍNTEGRAMENTE: nunca se descartan registros defectuosos.
 */
import { migrarV1aV2 } from "@/lib/migracion";
import { clasificarTexto } from "@/lib/storage";
import { validarV2 } from "@/lib/validacion";
import type { Fecha, Instante } from "@/types/comun";
import type { MotivoCopiaInvalida, PersistenciaV2 } from "@/types/persistencia";

/** Tamaño máximo de archivo que se llega a leer (localStorage admite unos 5 MB por sitio). */
export const TAMANO_MAXIMO_COPIA = 5 * 1024 * 1024;

export interface ResumenCopia {
  readonly versionOrigen: 1 | 2;
  readonly versionDestino: 2;
  readonly organizaciones: number;
  readonly archivadas: number;
  readonly propuestas: number;
  readonly solicitudes: number;
  readonly eventos: number;
  readonly comandosAplicados: number;
  readonly antecedentesRechazados: number;
  readonly revision: number;
}

export type AnalisisCopia =
  | { readonly ok: true; readonly candidata: PersistenciaV2; readonly resumen: ResumenCopia }
  | {
      readonly ok: false;
      readonly motivo: MotivoCopiaInvalida | "formato-desconocido" | "archivo-demasiado-grande";
      readonly detalle: string;
    };

/** Copia del estado confirmado con SOLO los campos del formato vigente, en orden estable. */
function soloPersistido(estado: Readonly<PersistenciaV2>): PersistenciaV2 {
  return {
    schemaVersion: 2,
    revision: estado.revision,
    organizaciones: estado.organizaciones,
    propuestas: estado.propuestas,
    solicitudes: estado.solicitudes,
    eventos: estado.eventos,
    comandosAplicados: estado.comandosAplicados,
    antecedentesRechazados: estado.antecedentesRechazados,
  };
}

/** Texto JSON de la copia de seguridad (legible, con sangría). No modifica el estado. */
export function generarCopia(estado: Readonly<PersistenciaV2>): string {
  return `${JSON.stringify(soloPersistido(estado), null, 2)}\n`;
}

/** `agenda-comuna-copia-AAAA-MM-DD-HHMMSS.json` (fecha de Montevideo y hora UTC del instante de generación). */
export function nombreDeCopia(hoy: Fecha, instante: Instante): string {
  const hora = instante.slice(11, 19).split(":").join("");
  return `agenda-comuna-copia-${hoy}-${hora}.json`;
}

export function resumirCopia(candidata: PersistenciaV2, versionOrigen: 1 | 2): ResumenCopia {
  return {
    versionOrigen,
    versionDestino: 2,
    organizaciones: candidata.organizaciones.length,
    archivadas: candidata.organizaciones.filter((o) => o.archivadaEn !== null).length,
    propuestas: candidata.propuestas.length,
    solicitudes: candidata.solicitudes.length,
    eventos: candidata.eventos.length,
    comandosAplicados: candidata.comandosAplicados.length,
    antecedentesRechazados: candidata.antecedentesRechazados.length,
    revision: candidata.revision,
  };
}

/**
 * Validación previa de un archivo de copia. No escribe nada. Devuelve una candidata v2 INDEPENDIENTE del texto (nadie
 * más tiene referencias a ella) y su resumen, o el motivo del rechazo.
 */
export function analizarCopia(texto: string, hoy: Fecha): AnalisisCopia {
  if (texto.length > TAMANO_MAXIMO_COPIA) {
    return { ok: false, motivo: "archivo-demasiado-grande", detalle: "El archivo supera el tamaño admitido." };
  }
  const c = clasificarTexto(texto, hoy);
  if (c.estado === "invalida") return { ok: false, motivo: c.motivo, detalle: c.detalle };
  if (c.estado === "formato-desconocido") {
    return { ok: false, motivo: "formato-desconocido", detalle: `Versión no reconocida: ${JSON.stringify(c.schemaVersion) ?? "sin versión"}.` };
  }
  const versionOrigen = c.estado === "valida" ? 2 : 1;
  const candidata = c.estado === "valida" ? structuredClone(c.datos) : migrarV1aV2(c.datos);
  const r = validarV2(candidata, hoy);
  if (!r.ok) return { ok: false, motivo: r.motivo, detalle: r.detalle };
  return { ok: true, candidata, resumen: resumirCopia(candidata, versionOrigen) };
}
