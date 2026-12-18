import { timingSafeEqual } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  alLlegarUnMensaje,
  alPasarElReloj,
  claveValida,
  ESPERA_ENTRE_DISPAROS_MS,
  ESTADO_INICIAL,
  LARGO_MAXIMO,
  respuestaValida,
  siFalloElDisparo,
  textoDelDisparo,
} from './logica'

const T0 = Date.parse('2026-11-30T15:00:00Z')
const MIN = 60 * 1000

describe('el timbre del asistente (30/11, COD-018)', () => {
  it('el primer mensaje despierta al asistente enseguida', () => {
    const d = alLlegarUnMensaje(ESTADO_INICIAL, T0)
    expect(d).toEqual({ disparar: true, mensajes: 1, estado: { ultimoDisparo: T0, pendientes: 0 } })
  })

  it('los que llegan antes de los 10 minutos se juntan, y salen todos juntos en la pasada del reloj', () => {
    let estado = alLlegarUnMensaje(ESTADO_INICIAL, T0).estado
    const d2 = alLlegarUnMensaje(estado, T0 + 2 * MIN)
    expect(d2.disparar).toBe(false)
    estado = d2.estado
    estado = alLlegarUnMensaje(estado, T0 + 5 * MIN).estado
    expect(estado.pendientes).toBe(2)
    expect(alPasarElReloj(estado, T0 + 9 * MIN).disparar).toBe(false)
    const d = alPasarElReloj(estado, T0 + ESPERA_ENTRE_DISPAROS_MS)
    expect(d).toEqual({ disparar: true, mensajes: 2, estado: { ultimoDisparo: T0 + ESPERA_ENTRE_DISPAROS_MS, pendientes: 0 } })
    // Sin nada esperando, el reloj no dispara.
    expect(alPasarElReloj(d.estado, T0 + 60 * MIN).disparar).toBe(false)
  })

  it('pasados los 10 minutos, un mensaje nuevo dispara con lo que había esperando', () => {
    const estado = { ultimoDisparo: T0, pendientes: 3 }
    expect(alLlegarUnMensaje(estado, T0 + 11 * MIN)).toMatchObject({ disparar: true, mensajes: 4 })
  })

  it('si el disparo falla, los mensajes vuelven a quedar esperando y el reloj no cuenta', () => {
    const antes = { ultimoDisparo: T0, pendientes: 2 }
    const d = alPasarElReloj(antes, T0 + 20 * MIN)
    expect(siFalloElDisparo(antes, d)).toEqual({ ultimoDisparo: T0, pendientes: 2 })
    const d2 = alLlegarUnMensaje(ESTADO_INICIAL, T0)
    expect(siFalloElDisparo(ESTADO_INICIAL, d2)).toEqual({ ultimoDisparo: 0, pendientes: 1 })
  })

  it('el disparo dice cuántos mensajes hay, no qué dicen', () => {
    expect(textoDelDisparo(1)).toMatch(/^Hay 1 mensaje nuevo /)
    expect(textoDelDisparo(3)).toMatch(/^Hay 3 mensajes nuevos /)
  })

  it('la puerta de la tarea solo se abre con la clave, completa y exacta', () => {
    const clave = 'clave-de-prueba-123'
    expect(claveValida(`Bearer ${clave}`, clave, timingSafeEqual)).toBe(true)
    expect(claveValida(`Bearer ${clave}x`, clave, timingSafeEqual)).toBe(false)
    expect(claveValida(`Bearer clave-de-prueba-124`, clave, timingSafeEqual)).toBe(false)
    expect(claveValida(clave, clave, timingSafeEqual)).toBe(false)
    expect(claveValida(undefined, clave, timingSafeEqual)).toBe(false)
    // Sin clave configurada no entra nadie, ni siquiera con «Bearer » vacío.
    expect(claveValida('Bearer ', '', timingSafeEqual)).toBe(false)
  })

  it('una respuesta tiene texto, no demasiado, y si dice a qué contesta es un id', () => {
    expect(respuestaValida({ texto: '  Hola Sandra  ' })).toEqual({ texto: 'Hola Sandra', enRespuestaA: null })
    expect(respuestaValida({ texto: 'Sí', enRespuestaA: 'm1' })).toEqual({ texto: 'Sí', enRespuestaA: 'm1' })
    expect(respuestaValida({ texto: ' ' })).toBe('Falta el texto de la respuesta.')
    expect(respuestaValida(null)).toBe('Falta el texto de la respuesta.')
    expect(respuestaValida({ texto: 'x'.repeat(LARGO_MAXIMO + 1) })).toMatch(/muy larga/)
    expect(respuestaValida({ texto: 'Sí', enRespuestaA: 5 })).toMatch(/tiene que ser un id/)
  })
})
