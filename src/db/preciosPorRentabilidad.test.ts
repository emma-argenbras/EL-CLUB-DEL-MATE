import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Producto } from './db'
import { aplicarPreciosPorRentabilidad } from './preciosPorRentabilidad'
import { hoyISO } from '../lib/formato'

// Costos, precios y porcentajes inventados.
const prod = (codigo: string, precioCompra: number | null, precioVenta: number | null, extra: Partial<Producto> = {}): Producto => ({
  codigo, descripcion: `MATE ${codigo}`, proveedor: null, proveedorId: 'p1', fechaCompra: hoyISO(),
  precioCompra, rentabilidad: 0.5, precioVenta, fechaPrecioVenta: '2026-01-01',
  busqueda: codigo.toLowerCase(), stock: 3, activo: true, ...extra,
})

const aplicar = (codigos: string[], tambienBajar = false) =>
  aplicarPreciosPorRentabilidad({ codigos, rentabilidad: 1.2, bolsa: 0, tambienBajar, motivo: 'Rentabilidad 120%: 3 productos' })

beforeEach(async () => {
  await db.productos.clear()
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'dueno@prueba.test', nombre: 'Dueño', rol: 'owner' }))
  await db.productos.bulkAdd([
    prod('A', 1000, 1500),
    prod('B', 1000, 5000),
    prod('DESC', 1000, 1000, { descontinuado: true }),
    prod('VIEJO', 1000, 1000, { fechaCompra: '2020-01-01' }),
  ])
})

describe('aplicar precios por rentabilidad (COD-035)', () => {
  it('pone la rentabilidad y el precio nuevo, con la fecha de hoy, y queda en el historial con un solo motivo', async () => {
    await historialAlDia()
    await db.historial.clear()
    expect(await aplicar(['A'])).toBe(1)
    const a = (await db.productos.get('A'))!
    expect([a.rentabilidad, a.precioVenta, a.fechaPrecioVenta]).toEqual([1.2, 2200, hoyISO()])
    await historialAlDia()
    const h = await db.historial.toArray()
    expect(h.map((x) => x.campo).sort()).toEqual(['fechaPrecioVenta', 'precioVenta', 'rentabilidad'])
    expect(h.every((x) => x.motivo === 'Rentabilidad 120%: 3 productos')).toBe(true)
  })

  it('sin «también bajar» no baja; con, sí', async () => {
    expect(await aplicar(['B'])).toBe(0)
    expect((await db.productos.get('B'))!.precioVenta).toBe(5000)
    expect(await aplicar(['B'], true)).toBe(1)
    expect((await db.productos.get('B'))!.precioVenta).toBe(2200)
  })

  it('vuelve a mirar cada producto al aplicar: descontinuados, costo viejo o un costo que cambió', async () => {
    await db.productos.update('A', { precioCompra: 2000 })
    expect(await aplicar(['A', 'DESC', 'VIEJO', 'NO-ESTA'])).toBe(1)
    expect((await db.productos.get('A'))!.precioVenta).toBe(4400)
    expect((await db.productos.get('DESC'))!.precioVenta).toBe(1000)
    expect((await db.productos.get('VIEJO'))!.precioVenta).toBe(1000)
  })

  it('sin rentabilidad no hace nada', async () => {
    await expect(aplicarPreciosPorRentabilidad({ codigos: ['A'], rentabilidad: 0, bolsa: 0, tambienBajar: false, motivo: 'x' })).rejects.toThrow(/rentabilidad/)
    expect((await db.productos.get('A'))!.precioVenta).toBe(1500)
  })
})
