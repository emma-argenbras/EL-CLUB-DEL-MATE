import { describe, expect, it } from 'vitest'
import { precioAtrasado, redondearPrecio } from './calculos'
import { rentabilidadDelPrecio } from './rentabilidadDelPrecio'
import type { Producto } from '../db/db'

describe('la rentabilidad que da un precio puesto a mano (COD-009)', () => {
  it('es el porcentaje sobre el costo, redondeado para abajo', () => {
    expect(rentabilidadDelPrecio(2500, 1000)).toBe(150)
    expect(rentabilidadDelPrecio(2599, 1000)).toBe(159)
  })

  it('con esa rentabilidad el producto nunca queda marcado como precio atrasado, ni con precios chicos', () => {
    for (const [venta, costo] of [[2550, 1001], [12345, 4321], [990, 700], [4100, 1999], [650, 500]]) {
      const r = rentabilidadDelPrecio(venta, costo)!
      expect(precioAtrasado({ precioCompra: costo, precioVenta: venta, rentabilidad: r / 100 } as Producto)).toBeNull()
    }
    // Con un precio chico el redondeo a la centena pesa: baja lo justo.
    expect(rentabilidadDelPrecio(650, 500)).toBeLessThan(30)
    expect(redondearPrecio(500 * (1 + rentabilidadDelPrecio(650, 500)! / 100)) * 0.95).toBeLessThanOrEqual(650)
  })

  it('y el producto deja de figurar como precio atrasado', () => {
    const p = { precioCompra: 4321, precioVenta: 9000, rentabilidad: 1.6 } as Producto
    expect(precioAtrasado(p)).not.toBeNull()
    expect(precioAtrasado({ ...p, rentabilidad: rentabilidadDelPrecio(9000, 4321)! / 100 })).toBeNull()
  })

  it('sin costo, sin precio, o con un precio que no supera el costo, no hay rentabilidad que poner', () => {
    expect(rentabilidadDelPrecio(2500, null)).toBeNull()
    expect(rentabilidadDelPrecio(null, 1000)).toBeNull()
    expect(rentabilidadDelPrecio(1000, 1000)).toBeNull()
    expect(rentabilidadDelPrecio(800, 1000)).toBeNull()
  })

  it('con un precio tan chico que el redondeo a la centena lo marcaría atrasado con cualquier porcentaje, no la toca', () => {
    expect(rentabilidadDelPrecio(120, 100)).toBeNull()
  })
})
