import { describe, expect, it } from 'vitest'
import { mismoValorDelCampo } from './valorEquivalente'

describe('lo que se lee igual no es un cambio para el historial (COD-040)', () => {
  it('en los de sí o no que de entrada son «no», sin dato y false son lo mismo', () => {
    expect(mismoValorDelCampo('descontinuado', undefined, false)).toBe(true)
    expect(mismoValorDelCampo('descontinuado', null, false)).toBe(true)
    expect(mismoValorDelCampo('archivado', false, undefined)).toBe(true)
    expect(mismoValorDelCampo('generico', undefined, false)).toBe(true)
    expect(mismoValorDelCampo('descontinuado', undefined, true)).toBe(false)
    expect(mismoValorDelCampo('descontinuado', false, true)).toBe(false)
  })

  it('en «activo», sin dato es activo: igual a true, distinto de false', () => {
    expect(mismoValorDelCampo('activo', undefined, true)).toBe(true)
    expect(mismoValorDelCampo('activo', undefined, false)).toBe(false)
    expect(mismoValorDelCampo('activo', true, false)).toBe(false)
  })

  it('en cualquier campo, sin dato y texto vacío son lo mismo; el cero no', () => {
    expect(mismoValorDelCampo('notas', null, '')).toBe(true)
    expect(mismoValorDelCampo('notas', undefined, null)).toBe(true)
    expect(mismoValorDelCampo('stock', null, 0)).toBe(false)
    expect(mismoValorDelCampo('stock', 0, 0)).toBe(true)
    expect(mismoValorDelCampo('notas', 'a', 'b')).toBe(false)
    // En un campo que no es de sí o no, false no es «sin dato».
    expect(mismoValorDelCampo('otro', null, false)).toBe(false)
  })

  it('los objetos que se escriben igual son lo mismo', () => {
    expect(mismoValorDelCampo('arqueoCierre', { billetes: { 1000: 2 } }, { billetes: { 1000: 2 } })).toBe(true)
    expect(mismoValorDelCampo('arqueoCierre', { billetes: { 1000: 2 } }, { billetes: { 1000: 3 } })).toBe(false)
    expect(mismoValorDelCampo('arqueoCierre', null, { billetes: {} })).toBe(false)
  })
})
