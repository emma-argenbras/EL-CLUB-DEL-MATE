import { describe, expect, it } from 'vitest'
import {
  costoAumentado,
  motivoDelAumento,
  productosElegidos,
  textoDeConfirmacionAumento,
  textoDelAumentoHecho,
} from './aumentoCostos'
import { plata } from './formato'

// Montos inventados.
const p = (codigo: string, precioCompra: number | null, descripcion = `MATE ${codigo}`) => ({ codigo, precioCompra, descripcion })

describe('aumentar los costos solo a los productos elegidos (28/11)', () => {
  const conCosto = [p('A', 100), p('B', 250), p('C', 80)]

  it('el costo nuevo, redondeado a centavos; también para bajar', () => {
    expect(costoAumentado(100, 8)).toBe(108)
    expect(costoAumentado(333, 7)).toBe(356.31)
    expect(costoAumentado(200, -10)).toBe(180)
  })

  it('se tocan los marcados que tienen costo: todos de entrada, menos los destildados', () => {
    expect(productosElegidos(conCosto, new Set()).map((x) => x.codigo)).toEqual(['A', 'B', 'C'])
    expect(productosElegidos(conCosto, new Set(['B'])).map((x) => x.codigo)).toEqual(['A', 'C'])
    expect(productosElegidos([...conCosto, p('D', null)], new Set()).map((x) => x.codigo)).toEqual(['A', 'B', 'C'])
    expect(productosElegidos(conCosto, new Set(['A', 'B', 'C']))).toEqual([])
  })

  it('la pregunta dice cuántos de cuántos, con un ejemplo del más caro de los elegidos', () => {
    const parte = textoDeConfirmacionAumento('PROVEEDOR X', 10, [p('A', 100), p('C', 80)], 3)
    expect(parte).toMatch(/^Vas a aumentar el costo de 2 de los 3 productos \(los que dejaste marcados\) de "PROVEEDOR X" un 10%\./)
    expect(parte).toContain(`Por ejemplo, MATE A: de ${plata(100)} a ${plata(110)}.`)
    expect(parte).toContain('No se puede deshacer de una')
    expect(textoDeConfirmacionAumento('PROVEEDOR X', 10, conCosto, 3)).toMatch(/^Vas a aumentar el costo de los 3 productos de/)
    expect(textoDeConfirmacionAumento('PROVEEDOR X', 10, [p('A', 100)], 1)).toMatch(/^Vas a aumentar el costo de 1 producto de/)
    expect(textoDeConfirmacionAumento('PROVEEDOR X', -5, conCosto, 3)).toMatch(/^Vas a bajar el costo de los 3 productos de "PROVEEDOR X" un 5%/)
  })

  it('en el historial queda como un aumento, y si fue a una parte dice a cuántos', () => {
    expect(motivoDelAumento('PROVEEDOR X', 8, 3, 3)).toBe('Aumento +8% a PROVEEDOR X')
    expect(motivoDelAumento('PROVEEDOR X', 8, 2, 3)).toBe('Aumento +8% a PROVEEDOR X (2 de 3 productos)')
    expect(motivoDelAumento('PROVEEDOR X', -5, 3, 3)).toBe('Aumento -5% a PROVEEDOR X')
  })

  it('al terminar dice qué quedó igual', () => {
    expect(textoDelAumentoHecho(8, 3, 0, 0)).toBe('Se actualizó el costo de 3 productos (+8%).')
    expect(textoDelAumentoHecho(8, 1, 2, 4)).toBe('Se actualizó el costo de 1 producto (+8%). Quedaron igual los 2 que no marcaste y los 4 sin costo cargado (hay que cargarlos a mano).')
    expect(textoDelAumentoHecho(-5, 2, 1, 1)).toBe('Se actualizó el costo de 2 productos (-5%). Quedaron igual el que no marcaste y el que no tiene costo cargado (hay que cargarlo a mano).')
  })
})
