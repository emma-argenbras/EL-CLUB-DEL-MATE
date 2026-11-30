import { describe, expect, it } from 'vitest'
import { ASISTENTE_PRENDIDO, enOrden, LARGO_MAXIMO_MENSAJE, problemaDelMensaje, sinLeer, type MensajeAsistente } from './asistente'

const m = (id: string, de: MensajeAsistente['de'], cuando: number, extra: Partial<MensajeAsistente> = {}): MensajeAsistente => ({
  id, de, texto: id, cuando, ...extra,
})

describe('la pantalla del asistente (30/11, COD-018)', () => {
  it('está apagada si no se arma la app con VITE_ASISTENTE=1 (hasta que estén las reglas)', () => {
    expect(ASISTENTE_PRENDIDO).toBe(false)
  })

  it('un mensaje tiene que decir algo y no ser un libro', () => {
    expect(problemaDelMensaje('  ')).toBe('Escribí algo para mandar.')
    expect(problemaDelMensaje('x'.repeat(LARGO_MAXIMO_MENSAJE + 1))).toMatch(/muy largo/)
    expect(problemaDelMensaje('¿Cuánto vendimos ayer?')).toBeNull()
  })

  it('la conversación va de lo más viejo a lo más nuevo, y las respuestas sin ver se cuentan', () => {
    const lista = [m('b', 'asistente', 20, { leido: false }), m('a', 'persona', 10), m('c', 'asistente', 30, { leido: true })]
    expect(enOrden(lista).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(sinLeer(lista).map((x) => x.id)).toEqual(['b'])
  })
})
