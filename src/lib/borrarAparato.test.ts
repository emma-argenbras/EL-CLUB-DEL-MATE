import { describe, expect, it } from 'vitest'
import { pideSegundaConfirmacion, preguntaDeBorrarElAparato } from './borrarAparato'

describe('«Zona peligrosa»: lo que dice antes de borrar (COD-049)', () => {
  it('dice que borra este aparato y no el servidor', () => {
    const texto = preguntaDeBorrarElAparato(0, 0)
    expect(texto).toContain('ESTE aparato')
    expect(texto).toContain('No borra nada del servidor')
    expect(texto).not.toMatch(/borra TODO/)
    expect(texto).toContain('no tiene nada sin subir')
  })

  it('con cambios sin subir, dice cuántos y que esos sí se pierden', () => {
    expect(preguntaDeBorrarElAparato(3, 0)).toContain('tiene 3 cambios sin subir. Esos no están en el servidor: se pierden.')
    expect(preguntaDeBorrarElAparato(1, 0)).toContain('tiene 1 cambio sin subir. Ese no está en el servidor')
    expect(preguntaDeBorrarElAparato(1250, 0)).toContain('1.250 cambios')
  })

  it('si no se sabe, lo dice; y cuenta los turnos retenidos', () => {
    expect(preguntaDeBorrarElAparato(null, 0)).toContain('No se pudo saber')
    expect(preguntaDeBorrarElAparato(0, 2)).toContain('2 turnos retenidos')
  })

  it('la segunda confirmación, solo si algo se puede perder', () => {
    expect(pideSegundaConfirmacion(0, 0)).toBe(false)
    expect(pideSegundaConfirmacion(2, 0)).toBe(true)
    expect(pideSegundaConfirmacion(null, 0)).toBe(true)
    expect(pideSegundaConfirmacion(0, 1)).toBe(true)
  })
})
