/**
 * El timbre del asistente (30/11, COD-018): la pantalla «Asistente», donde
 * Sandra le escribe al asistente y ve la respuesta. Ver
 * docs/propuestas/timbre-del-asistente.md y functions/src.
 *
 * Está APAGADA: la colección de mensajes todavía no tiene sus reglas (hoy la
 * podría leer cualquiera con usuario) y las funciones no están desplegadas.
 * Se prende armando la app con VITE_ASISTENTE=1, recién cuando Emmanuel haya
 * pegado las reglas y desplegado las funciones (README, «El timbre del
 * asistente»).
 */
export const ASISTENTE_PRENDIDO = import.meta.env.VITE_ASISTENTE === '1'

export interface MensajeAsistente {
  id: string
  /** Quién lo escribió: una persona del local o el asistente. */
  de: 'persona' | 'asistente'
  texto: string
  cuando: number
  quien?: string | null
  quienNombre?: string | null
  /** Para los del asistente: si la persona ya lo vio. */
  leido?: boolean
  /** Para los de una persona: si el asistente ya lo contestó. */
  contestado?: boolean
  enRespuestaA?: string | null
}

/** El tope de un mensaje: lo mismo que acepta la función para una respuesta. */
export const LARGO_MAXIMO_MENSAJE = 4000

/** Por qué no se puede mandar ese texto, o null si se puede. */
export function problemaDelMensaje(texto: string): string | null {
  if (!texto.trim()) return 'Escribí algo para mandar.'
  if (texto.length > LARGO_MAXIMO_MENSAJE) return `Es muy largo: hasta ${LARGO_MAXIMO_MENSAJE} letras.`
  return null
}

/** La conversación en orden, de lo más viejo a lo más nuevo. */
export function enOrden(mensajes: MensajeAsistente[]): MensajeAsistente[] {
  return [...mensajes].sort((a, b) => a.cuando - b.cuando || a.id.localeCompare(b.id))
}

/** Las respuestas que todavía no se vieron. */
export function sinLeer(mensajes: MensajeAsistente[]): MensajeAsistente[] {
  return mensajes.filter((m) => m.de === 'asistente' && m.leido === false)
}
