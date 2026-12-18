/**
 * El timbre del asistente (30/11, COD-018): lo que deciden las funciones,
 * sin Firebase adentro, para poder probarlo. Ver index.ts y
 * docs/propuestas/timbre-del-asistente.md.
 *
 * Cada mensaje que Sandra escribe en la pantalla «Asistente» despierta a la
 * tarea del asistente en claude.ai/code, pero como mucho una vez cada 10
 * minutos: si llegan varios seguidos, se juntan y salen en un solo disparo.
 * El texto del disparo dice cuántos mensajes hay, nunca qué dicen.
 */

/** Cada cuánto se puede despertar al asistente, como mucho. */
export const ESPERA_ENTRE_DISPAROS_MS = 10 * 60 * 1000

/** Lo que se guarda para saber cuándo se disparó y qué quedó esperando. */
export interface EstadoDelTimbre {
  /** Cuándo fue el último disparo (ms); 0 si nunca. */
  ultimoDisparo: number
  /** Mensajes que llegaron después del último disparo y todavía no salieron. */
  pendientes: number
}

export const ESTADO_INICIAL: EstadoDelTimbre = { ultimoDisparo: 0, pendientes: 0 }

export interface Decision {
  /** Si hay que despertar al asistente ahora. */
  disparar: boolean
  /** Cuántos mensajes van en este disparo (0 si no se dispara). */
  mensajes: number
  estado: EstadoDelTimbre
}

/** Llegó un mensaje nuevo de una persona. */
export function alLlegarUnMensaje(antes: EstadoDelTimbre, ahora: number): Decision {
  const pendientes = antes.pendientes + 1
  if (ahora - antes.ultimoDisparo >= ESPERA_ENTRE_DISPAROS_MS) {
    return { disparar: true, mensajes: pendientes, estado: { ultimoDisparo: ahora, pendientes: 0 } }
  }
  return { disparar: false, mensajes: 0, estado: { ...antes, pendientes } }
}

/** La pasada de cada 10 minutos: si quedó algo esperando y ya se puede, sale. */
export function alPasarElReloj(antes: EstadoDelTimbre, ahora: number): Decision {
  if (antes.pendientes > 0 && ahora - antes.ultimoDisparo >= ESPERA_ENTRE_DISPAROS_MS) {
    return { disparar: true, mensajes: antes.pendientes, estado: { ultimoDisparo: ahora, pendientes: 0 } }
  }
  return { disparar: false, mensajes: 0, estado: antes }
}

/**
 * Si el disparo falló, los mensajes vuelven a quedar esperando y el reloj
 * no cuenta: así salen en la pasada siguiente.
 */
export function siFalloElDisparo(antes: EstadoDelTimbre, decision: Decision): EstadoDelTimbre {
  return { ultimoDisparo: antes.ultimoDisparo, pendientes: decision.disparar ? decision.mensajes : decision.estado.pendientes }
}

/** Lo que recibe la tarea del asistente: cuántos, no qué dicen. */
export function textoDelDisparo(mensajes: number): string {
  return mensajes === 1
    ? 'Hay 1 mensaje nuevo para el asistente en la app de El Club del Mate. Leelo con la función de mensajes y contestá por la misma función.'
    : `Hay ${mensajes} mensajes nuevos para el asistente en la app de El Club del Mate. Leelos con la función de mensajes y contestá por la misma función.`
}

/** Compara la clave recibida con la esperada sin dar pistas por el tiempo que tarda. */
export function claveValida(encabezado: string | undefined, esperada: string, iguales: (a: Buffer, b: Buffer) => boolean): boolean {
  if (!esperada || !encabezado?.startsWith('Bearer ')) return false
  const recibida = Buffer.from(encabezado.slice('Bearer '.length).trim())
  const buena = Buffer.from(esperada)
  return recibida.length === buena.length && iguales(recibida, buena)
}

/** El tope de una respuesta: una respuesta del asistente no es un libro. */
export const LARGO_MAXIMO = 4000

/** Lo que manda la tarea para contestar; un texto con el problema si no sirve. */
export function respuestaValida(cuerpo: unknown): { texto: string; enRespuestaA: string | null } | string {
  const c = cuerpo as { texto?: unknown; enRespuestaA?: unknown } | null
  if (!c || typeof c.texto !== 'string' || !c.texto.trim()) return 'Falta el texto de la respuesta.'
  if (c.texto.length > LARGO_MAXIMO) return `La respuesta es muy larga (más de ${LARGO_MAXIMO} letras).`
  if (c.enRespuestaA !== undefined && c.enRespuestaA !== null && typeof c.enRespuestaA !== 'string') return 'enRespuestaA tiene que ser un id.'
  return { texto: c.texto.trim(), enRespuestaA: (c.enRespuestaA as string | undefined) ?? null }
}
