/**
 * Cuándo la app se actualiza sola (16/12, COD-041).
 *
 * La versión nueva espera a que alguien toque «Actualizar». La PC del local
 * queda abierta días: si nadie toca el cartel, se sigue vendiendo con la
 * versión vieja, y cada arreglo publicado depende de que alguien lo toque.
 *
 * Ahora se aplica sola cuando es seguro: no hay nada a medio cargar (lo que
 * ya mira lib/sinGuardar.ts) y pasa una de estas:
 * - la app se acaba de abrir (recargar recién abierta no corta nada);
 * - cambió el día desde que se abrió;
 * - la pestaña está oculta (nadie la está mirando);
 * - se vuelve a la pestaña después de un rato sin usarla;
 * - no hay ningún turno abierto hoy en este aparato y nadie tocó nada en un
 *   rato (no se está vendiendo).
 * El cartel y el botón 🔄 siguen para hacerlo a mano.
 */

/** Hasta cuánto después de abrir la app cuenta como «recién abierta». */
export const RECIEN_ABIERTA_MS = 2 * 60_000
/** Cuánto tiene que haber estado oculta la pestaña para actualizar al volver. */
export const OCULTA_UN_RATO_MS = 10 * 60_000
/** Cuánto sin tocar nada, sin turno abierto, para actualizar en pantalla. */
export const SIN_USO_MS = 5 * 60_000

export interface MomentoDeLaApp {
  hayVersionNueva: boolean
  /** Lo que está a medio cargar (lib/sinGuardar.ts). */
  sinGuardar: readonly string[]
  ahora: number
  /** Cuándo se abrió (cargó) la app. */
  abiertaEn: number
  /** La fecha (yyyy-mm-dd, local) de cuando se abrió, y la de ahora. */
  diaDeApertura: string
  hoy: string
  /** Si la pestaña está oculta ahora. */
  oculta: boolean
  /** Cuánto estuvo oculta, si se acaba de volver a ella; si no, 0. */
  volvioDespuesDe: number
  hayTurnoAbiertoHoy: boolean
  /** La última vez que alguien tocó algo (tecla, clic, toque). */
  ultimaActividad: number
}

export type MotivoParaActualizar = 'recien-abierta' | 'cambio-el-dia' | 'oculta' | 'volvio-despues-de-un-rato' | 'sin-turno-y-sin-uso'

/** Por qué se actualiza sola ahora, o null si hay que esperar. */
export function motivoParaActualizarSola(m: MomentoDeLaApp): MotivoParaActualizar | null {
  if (!m.hayVersionNueva || m.sinGuardar.length > 0) return null
  if (m.ahora - m.abiertaEn < RECIEN_ABIERTA_MS) return 'recien-abierta'
  if (m.hoy !== m.diaDeApertura) return 'cambio-el-dia'
  if (m.oculta) return 'oculta'
  if (m.volvioDespuesDe >= OCULTA_UN_RATO_MS) return 'volvio-despues-de-un-rato'
  if (!m.hayTurnoAbiertoHoy && m.ahora - m.ultimaActividad >= SIN_USO_MS) return 'sin-turno-y-sin-uso'
  return null
}
