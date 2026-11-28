import { describe, expect, it } from 'vitest'
import { obtenerEstadoNube, type EstadoSync } from './estado'
import { elegirCampos } from './useEstadoNube'

const CAMPOS = ['sinSubir', 'retenidos', 'rechazos'] as const

describe('elegirCampos', () => {
  const base: EstadoSync = { ...obtenerEstadoNube(), sinSubir: 0, retenidos: [], rechazos: [] }

  it('devuelve solo los campos pedidos', () => {
    expect(elegirCampos(base, CAMPOS, null)).toEqual({ sinSubir: 0, retenidos: [], rechazos: [] })
  })

  it('si cambia algo que no se mira (la hora de la última tanda), es el mismo objeto de antes', () => {
    const antes = elegirCampos(base, CAMPOS, null)
    const despues = elegirCampos({ ...base, ultimaRecepcion: Date.now(), estado: 'sincronizado' }, CAMPOS, antes)
    expect(despues).toBe(antes)
  })

  it('si cambia uno de los campos mirados, es otro objeto con el valor nuevo', () => {
    const antes = elegirCampos(base, CAMPOS, null)
    const despues = elegirCampos({ ...base, sinSubir: 3 }, CAMPOS, antes)
    expect(despues).not.toBe(antes)
    expect(despues.sinSubir).toBe(3)
  })

  it('una lista nueva con lo mismo adentro cuenta como cambio (se compara por referencia)', () => {
    const antes = elegirCampos(base, CAMPOS, null)
    expect(elegirCampos({ ...base, rechazos: [] }, CAMPOS, antes)).not.toBe(antes)
  })
})
