import { describe, expect, it } from 'vitest'
import type { Producto } from '../db/db'
import { hoyISO, plata } from './formato'
import {
  cambiosAAplicar,
  cuantosAfuera,
  motivoDePrecios,
  planDePrecios,
  preguntaDePrecios,
  rentabilidadDelCampo,
} from './preciosPorRentabilidad'

// Costos, precios y porcentajes inventados.
const prod = (codigo: string, precioCompra: number | null, precioVenta: number | null, extra: Partial<Producto> = {}): Producto => ({
  codigo, descripcion: `MATE ${codigo}`, proveedor: null, proveedorId: 'p1', fechaCompra: hoyISO(),
  precioCompra, rentabilidad: 0.5, precioVenta, fechaPrecioVenta: null,
  busqueda: codigo.toLowerCase(), stock: 3, activo: true, ...extra,
})

describe('precios de venta por rentabilidad (COD-035)', () => {
  it('la rentabilidad se escribe en % y se guarda como la guarda el producto', () => {
    expect(rentabilidadDelCampo(120)).toBe(1.2)
    expect(rentabilidadDelCampo(87.5)).toBe(0.875)
    expect(rentabilidadDelCampo(0)).toBeNull()
    expect(rentabilidadDelCampo(-10)).toBeNull()
    expect(rentabilidadDelCampo(null)).toBeNull()
    expect(rentabilidadDelCampo(5000)).toBeNull()
  })

  it('el precio nuevo es el sugerido de siempre: costo × (1 + rentabilidad) + la bolsa sin margen, para arriba a la centena', () => {
    const plan = planDePrecios([prod('A', 1000, 1500)], 1.2, 150)
    // 1000 × 2,2 + 150 = 2350 → 2400
    expect(plan.suben).toEqual([{ codigo: 'A', descripcion: 'MATE A', proveedorId: 'p1', costo: 1000, actual: 1500, nuevo: 2400 }])
  })

  it('de entrada solo sube: el que ya está más caro queda aparte, y el que está justo no se toca', () => {
    const plan = planDePrecios([prod('A', 1000, 1500), prod('B', 1000, 5000), prod('C', 1000, 2200), prod('D', 1000, null)], 1.2)
    expect(plan.suben.map((c) => c.codigo)).toEqual(['A', 'D'])
    expect(plan.bajarian.map((c) => c.codigo)).toEqual(['B'])
    expect(plan.iguales).toBe(1)
    expect(cambiosAAplicar(plan, false).map((c) => c.codigo)).toEqual(['A', 'D'])
    expect(cambiosAAplicar(plan, true).map((c) => c.codigo)).toEqual(['A', 'D', 'B'])
  })

  it('quedan afuera, cada uno en su lista: sin costo, costo viejo, descontinuados y archivados', () => {
    const plan = planDePrecios(
      [
        prod('SC', null, 1000),
        prod('CERO', 0, 1000),
        prod('VIEJO', 1000, 1000, { fechaCompra: '2020-01-01' }),
        prod('SINFECHA', 1000, 1000, { fechaCompra: null }),
        prod('DESC', 1000, 1000, { descontinuado: true }),
        prod('ARCH', 1000, 1000, { archivado: true }),
        prod('INACT', 1000, 1000, { activo: false }),
        prod('OK', 1000, 1000),
      ],
      1.2,
    )
    expect(plan.afuera.sinCosto.map((p) => p.codigo)).toEqual(['SC', 'CERO'])
    expect(plan.afuera.costoViejo.map((p) => p.codigo)).toEqual(['VIEJO', 'SINFECHA'])
    expect(plan.afuera.descontinuados.map((p) => p.codigo)).toEqual(['DESC'])
    expect(plan.afuera.archivados.map((p) => p.codigo)).toEqual(['ARCH', 'INACT'])
    expect(cuantosAfuera(plan)).toBe(7)
    expect(plan.suben.map((c) => c.codigo)).toEqual(['OK'])
  })

  it('el historial agrupado y la pregunta con los números', () => {
    expect(motivoDePrecios(120, 340)).toBe('Rentabilidad 120%: 340 productos')
    expect(motivoDePrecios(120, 1)).toBe('Rentabilidad 120%: 1 producto')
    const plan = planDePrecios([prod('A', 1000, 1500), prod('B', 2000, 9000), prod('SC', null, 1)], 1.2)
    const solo = preguntaDePrecios(plan, 120, false)
    expect(solo).toContain('Vas a cambiar el precio de venta de 1 producto, con rentabilidad 120% (costo × 2,2 + la bolsa).')
    expect(solo).toContain('Suben 1. Queda igual 1 que ya está más caro.')
    expect(solo).toContain(`Por ejemplo, MATE A: de ${plata(1500)} a ${plata(2200)}.`)
    expect(solo).toContain('Quedan afuera 1 producto (sin costo, con el costo viejo, descontinuados o archivados).')
    expect(solo).toContain('«Rentabilidad 120%: 1 producto»')
    const bajando = preguntaDePrecios(plan, 120, true)
    expect(bajando).toContain('de 2 productos')
    expect(bajando).toContain('Suben 1. Bajan 1 (tildaste «también bajar»).')
    // El ejemplo es el de precio nuevo más alto.
    expect(bajando).toContain(`Por ejemplo, MATE B: de ${plata(9000)} a ${plata(4400)}.`)
  })
})
