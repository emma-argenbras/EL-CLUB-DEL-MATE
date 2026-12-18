import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { comoRemoto, db, engancharAutor, engancharSync, moverStock, type ExtraDelCambio, type Producto } from './db'
import { registrarTicket } from './ticket'
import { borrarVenta } from './borrarVenta'

// El stock como diferencia (18/12, COD-054). Montos inventados.
const prod = (codigo: string, stock: number | null): Producto => ({
  codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
  precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: null, busqueda: codigo.toLowerCase(), stock, activo: true,
})
const JORNADA = { id: 'j', fecha: '2026-12-18', vendedor: 'Gabriela' }

interface Enviado { tabla: string; clave: string; doc: Record<string, unknown>; extra?: ExtraDelCambio }
let enviados: Enviado[] = []
const delStock = () => enviados.filter((e) => e.tabla === 'productos' && 'stock' in e.doc)

beforeEach(async () => {
  await Promise.all([db.productos.clear(), db.ventas.clear(), db.borrados.clear()])
  engancharAutor(() => ({ email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado' }))
  enviados = []
  engancharSync((tabla, _accion, clave, doc, extra) => enviados.push({ tabla, clave, doc: doc as Record<string, unknown>, extra }))
})

describe('el stock como diferencia (COD-054)', () => {
  it('lee el stock de la base en el momento, no el de una copia vieja, y lo manda como diferencia', async () => {
    await db.productos.put(prod('A', 5))
    enviados = []
    const elegidoHaceRato = await db.productos.get('A')
    // Mientras tanto, otra venta en este aparato.
    await moverStock('A', -1)
    expect(elegidoHaceRato?.stock).toBe(5)
    expect(await moverStock('A', -2)).toBe(2)
    expect((await db.productos.get('A'))?.stock).toBe(2)
    expect(delStock().map((e) => [e.doc.stock, e.extra?.stockDiferencia])).toEqual([
      [4, -1],
      [2, -2],
    ])
  })

  it('un producto sin stock no se toca; un stock escrito a mano va como número', async () => {
    await db.productos.bulkPut([prod('SIN', null), prod('A', 5)])
    enviados = []
    expect(await moverStock('SIN', -1)).toBeNull()
    expect((await db.productos.get('SIN'))?.stock).toBeNull()
    await db.productos.update('A', { stock: 10 })
    expect(delStock()).toHaveLength(1)
    expect(delStock()[0].extra).toBeUndefined()
  })

  it('un ticket descuenta cada producto como diferencia; borrar la venta la devuelve igual', async () => {
    await db.productos.bulkPut([prod('A', 5), prod('B', 3)])
    enviados = []
    const renglon = (codigo: string, cantidad: number) => ({ producto: prod(codigo, null), descripcion: `MATE TITO ${codigo}`, cantidad, precioUnitario: 2000 })
    const { filas } = await registrarTicket(JORNADA, [renglon('A', 2), renglon('B', 1)], [{ medio: 'EFECTIVO', monto: 6000 }], '10:00')
    expect(delStock().map((e) => [e.clave, e.extra?.stockDiferencia]).sort()).toEqual([
      ['A', -2],
      ['B', -1],
    ])
    enviados = []
    await borrarVenta(filas.find((f) => f.codigo === 'A')!.id, 'prueba', null)
    expect((await db.productos.get('A'))?.stock).toBe(5)
    expect(delStock().map((e) => [e.clave, e.extra?.stockDiferencia])).toEqual([['A', 2]])
  })

  it('lo que baja del servidor no viaja de vuelta, ni como diferencia', async () => {
    await db.productos.put(prod('A', 5))
    enviados = []
    await comoRemoto(db.productos, () => db.productos.update('A', { stock: 7 }))
    expect(delStock()).toHaveLength(0)
    // Y una diferencia anotada no se le pega a la escritura que sigue, ni
    // adentro de la misma transacción.
    await db.transaction('rw', db.productos, async () => {
      await moverStock('A', -1)
      await db.productos.update('A', { stock: 20 })
    })
    expect(delStock().map((e) => e.extra?.stockDiferencia)).toEqual([-1, undefined])
  })
})
