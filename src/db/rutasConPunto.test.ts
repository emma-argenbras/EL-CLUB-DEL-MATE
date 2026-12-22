import { describe, expect, it } from 'vitest'
import { subirRutasConPunto } from './rutasConPunto'

describe('subirRutasConPunto', () => {
  it('sin rutas con punto devuelve los mismos cambios', () => {
    const cambios = { stock: 2, actualizadoEn: 1 }
    expect(subirRutasConPunto({ stock: 3 }, cambios)).toBe(cambios)
  })

  it('una ruta pasa a su campo de arriba, con el resto del objeto como estaba', () => {
    expect(
      subirRutasConPunto({ id: 'x', porMedio: { EFECTIVO: 12, QR: null } }, { 'porMedio.QR': 7, actualizadoEn: 1 }),
    ).toEqual({ porMedio: { EFECTIVO: 12, QR: 7 }, actualizadoEn: 1 })
  })

  it('varias rutas del mismo campo quedan juntas', () => {
    expect(subirRutasConPunto({ a: { x: 1, y: 2, z: 3 } }, { 'a.x': 10, 'a.y': 20 })).toEqual({
      a: { x: 10, y: 20, z: 3 },
    })
  })

  it('una ruta en undefined saca ese campo del objeto', () => {
    expect(subirRutasConPunto({ a: { x: 1, y: 2 } }, { 'a.y': undefined })).toEqual({ a: { x: 1 } })
  })

  it('rutas de mas de un nivel', () => {
    expect(
      subirRutasConPunto(
        { arqueo: { billetes: { '1000': 2, '500': 1 }, monedas: 0 } },
        { 'arqueo.billetes.1000': 3, 'arqueo.billetes.500': undefined },
      ),
    ).toEqual({ arqueo: { billetes: { '1000': 3 }, monedas: 0 } })
  })

  it('una ruta adentro de un campo que no estaba lo crea', () => {
    expect(subirRutasConPunto({ id: 'x' }, { 'porMedio.QR': 7 })).toEqual({ porMedio: { QR: 7 } })
  })

  it('los campos sin punto siguen como vienen, al lado de los que tenian', () => {
    expect(subirRutasConPunto({ a: { x: 1 }, b: 1 }, { 'a.x': 2, b: 5, c: null })).toEqual({
      a: { x: 2 },
      b: 5,
      c: null,
    })
  })

  it('no toca el registro de antes', () => {
    const antes = { a: { x: 1, y: { z: 1 } } }
    subirRutasConPunto(antes, { 'a.x': 2, 'a.y.z': 2 })
    expect(antes).toEqual({ a: { x: 1, y: { z: 1 } } })
  })
})
