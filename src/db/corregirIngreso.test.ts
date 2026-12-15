import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Producto } from './db'
import { registrarIngreso, type RenglonIngreso } from './ingresoMercaderia'
import { corregirIngreso } from './corregirIngreso'
import { saldoDeMovimientos } from '../lib/cuentasCorrientes'

// Productos, proveedor y montos inventados.
function prod(codigo: string, precioCompra: number | null, stock: number | null): Producto {
  return {
    codigo, descripcion: `PRODUCTO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
    precioCompra, rentabilidad: 1, precioVenta: null, fechaPrecioVenta: null,
    busqueda: codigo.toLowerCase(), stock, activo: true,
  }
}
const PROVEEDOR = { id: 'tito', nombre: 'TITO MATES' }

async function renglon(codigo: string, cantidad: number, costoUnitario: number): Promise<RenglonIngreso> {
  return { producto: (await db.productos.get(codigo))!, cantidad, costoUnitario }
}

async function ingresar(fecha: string, renglones: RenglonIngreso[], flete: number | null = null) {
  const { id } = await registrarIngreso({
    proveedor: PROVEEDOR, fecha, comprobante: 'R-1', notas: null, renglones,
    flete: flete ? { monto: flete, criterio: 'unidades', transportista: null } : null, quien: null,
  })
  return id
}

const corregir = async (id: string, renglones: RenglonIngreso[], extra: Partial<Parameters<typeof corregirIngreso>[0]> = {}) =>
  corregirIngreso({
    id, proveedor: PROVEEDOR.nombre, fecha: '2026-12-10', comprobante: 'R-1', notas: null, renglones,
    flete: null, motivo: 'el remito venía mal', ...extra,
  })

const stock = async (c: string) => (await db.productos.get(c))!.stock
const costo = async (c: string) => (await db.productos.get(c))!.precioCompra
const saldo = async () => saldoDeMovimientos(await db.movimientosProveedor.where('proveedorId').equals('tito').toArray())

beforeEach(async () => {
  await Promise.all([db.productos.clear(), db.movimientosProveedor.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'ventas@elclubdelmate.com', nombre: 'Sandra', rol: 'encargado' }))
  await db.productos.bulkAdd([prod('A', 80, 0), prod('B', 150, 2), prod('C', null, null)])
})

describe('corregir un ingreso de mercadería (COD-033)', () => {
  it('ajusta solo la diferencia: stock, costo y lo que suma a la cuenta del proveedor', async () => {
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100), await renglon('B', 5, 200)])
    expect(await saldo()).toBe(2000)
    // Se vendieron 3 de A mientras tanto.
    await db.productos.update('A', { stock: 7 })

    const r = await corregir(id, [await renglon('A', 12, 100), await renglon('B', 5, 220), await renglon('C', 3, 50)])

    expect(await stock('A')).toBe(9)
    expect(await stock('B')).toBe(7)
    expect(await stock('C')).toBe(3)
    expect(await costo('A')).toBe(100)
    expect(await costo('B')).toBe(220)
    expect(await costo('C')).toBe(50)
    expect(await saldo()).toBe(12 * 100 + 5 * 220 + 3 * 50)
    expect(r.costoSinTocar).toEqual([])
    const compra = (await db.movimientosProveedor.get(id))!
    expect(compra.items!.map((it) => [it.codigo, it.cantidad, it.costoUnitario])).toEqual([['A', 12, 100], ['B', 5, 220], ['C', 3, 50]])
  })

  it('queda en el historial con el motivo y lo que cambió', async () => {
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100)])
    await historialAlDia()
    await db.historial.clear()
    await corregir(id, [await renglon('A', 8, 100)])
    await historialAlDia()
    const h = await db.historial.toArray()
    const delStock = h.find((x) => x.tabla === 'productos' && x.campo === 'stock')!
    expect([delStock.valorAnterior, delStock.valorNuevo]).toEqual([10, 8])
    expect(h.find((x) => x.tabla === 'movimientosProveedor' && x.campo === 'monto')).toMatchObject({ valorAnterior: 1000, valorNuevo: 800 })
    expect(h.every((x) => x.motivo?.startsWith('Corrección del ingreso de TITO MATES del 10/12/2026 (R-1): el remito venía mal. PRODUCTO A: 10 → 8 unidades'))).toBe(true)
  })

  it('sacar un producto le resta lo que había sumado aunque quede negativo, y su costo vuelve al de la compra anterior', async () => {
    await ingresar('2026-12-01', [await renglon('B', 1, 120)])
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100), await renglon('B', 5, 200)])
    expect(await costo('B')).toBe(200)
    await db.productos.update('B', { stock: 1 })
    await corregir(id, [await renglon('A', 10, 100)])
    expect(await stock('B')).toBe(-4)
    expect(await costo('B')).toBe(120)
    expect((await db.productos.get('B'))!.fechaCompra).toBe('2026-12-01')
    expect(await stock('A')).toBe(10)
  })

  it('si el producto tiene una compra más nueva, su costo no se pisa', async () => {
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100)])
    await ingresar('2026-12-12', [await renglon('A', 2, 130)])
    const r = await corregir(id, [await renglon('A', 10, 90)])
    expect(await costo('A')).toBe(130)
    expect(r.costoSinTocar).toEqual(['PRODUCTO A'])
    expect(await stock('A')).toBe(12)
  })

  it('con flete, el costo del producto es el corregido más su parte del flete', async () => {
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100)], 200)
    expect(await costo('A')).toBe(120)
    await corregir(id, [await renglon('A', 10, 100)], { flete: { monto: 500, criterio: 'unidades', transportista: null } })
    expect(await costo('A')).toBe(150)
    expect(await saldo()).toBe(1000)
  })

  it('sin motivo, sin cambios, o si la compra cambió mientras tanto, no toca nada', async () => {
    const id = await ingresar('2026-12-10', [await renglon('A', 10, 100)])
    await expect(corregir(id, [await renglon('A', 8, 100)], { motivo: ' ' })).rejects.toThrow(/motivo/)
    await expect(corregir(id, [await renglon('A', 10, 100)])).rejects.toThrow('No cambiaste nada del ingreso.')
    await expect(corregir('no-esta', [await renglon('A', 8, 100)])).rejects.toThrow(/ya no está/)
    // Otro aparato la corrigió mientras tanto: el monto ya no es el que se leyó.
    const original = (await db.movimientosProveedor.get(id))!
    const leer = db.movimientosProveedor.get.bind(db.movimientosProveedor)
    let lecturas = 0
    db.movimientosProveedor.get = ((k: string) => (lecturas++ === 0 ? Promise.resolve(original) : leer(k))) as typeof db.movimientosProveedor.get
    await db.movimientosProveedor.update(id, { monto: 999 })
    try {
      await expect(corregir(id, [await renglon('A', 8, 100)])).rejects.toThrow(/cambió mientras/)
    } finally {
      db.movimientosProveedor.get = leer
    }
    expect(await stock('A')).toBe(10)
    expect((await db.movimientosProveedor.get(id))!.items![0].cantidad).toBe(10)
  })
})
