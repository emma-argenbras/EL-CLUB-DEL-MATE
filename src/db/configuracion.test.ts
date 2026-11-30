import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CODIGO_RECARGO, db, engancharAutor, historialAlDia, type Producto } from './db'
import { guardarCostoDeBolsa, leerCostoDeBolsa } from './configuracion'
import { registrarCobro, registrarTicket } from './ticket'
import { registrarCambio } from './cambioProducto'
import { ID_BOLSA } from '../lib/bolsa'

// Montos inventados.
const prod = (codigo: string): Producto => ({
  codigo, descripcion: `PRODUCTO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
  precioCompra: 1000, rentabilidad: null, precioVenta: 2500, fechaPrecioVenta: null,
  busqueda: codigo.toLowerCase(), stock: null, activo: true,
})
const JORNADA = { id: 'j1', fecha: '2026-11-30', vendedor: 'Gabriela' }

beforeEach(async () => {
  await Promise.all([db.ventas.clear(), db.productos.clear(), db.configuracion.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'ventas@elclubdelmate.com', nombre: 'Sandra', rol: 'encargado' }))
})

describe('el costo de la bolsa en la base (30/11, COD-001)', () => {
  it('se guarda una vez, se cambia, y queda en el historial con el de antes y el nuevo', async () => {
    expect(await leerCostoDeBolsa()).toBe(0)
    await guardarCostoDeBolsa(300, '2026-11-30')
    expect(await leerCostoDeBolsa()).toBe(300)
    await guardarCostoDeBolsa(300, '2026-12-01') // lo mismo: no cambia nada
    expect((await db.configuracion.get(ID_BOLSA))?.desde).toBe('2026-11-30')
    await guardarCostoDeBolsa(350, '2026-12-02')
    expect(await db.configuracion.get(ID_BOLSA)).toMatchObject({ costoPorArticulo: 350, desde: '2026-12-02' })
    await historialAlDia()
    const renglones = await db.historial.where('[tabla+clave]').equals(['configuracion', ID_BOLSA]).toArray()
    expect(renglones.map((h) => [h.accion, h.campo, h.valorAnterior, h.valorNuevo])).toContainEqual(['edito', 'costoPorArticulo', 300, 350])
    await expect(guardarCostoDeBolsa(-1, '2026-12-02')).rejects.toThrow(/cero o más/)
    await guardarCostoDeBolsa(null, '2026-12-03')
    expect(await leerCostoDeBolsa()).toBe(0)
  })

  it('cada venta guarda lo que costaba su bolsa ese día; el recargo no; las de antes no cambian', async () => {
    await registrarCobro(JORNADA, [{ producto: prod('A'), descripcion: 'A', cantidad: 1, precioUnitario: 2500 }], [{ medio: 'EFECTIVO', monto: 2500 }], '10:00')
    await guardarCostoDeBolsa(300, '2026-11-30')
    await registrarTicket(
      JORNADA,
      [{ producto: prod('B'), descripcion: 'B', cantidad: 2, precioUnitario: 2500 }],
      [{ medio: 'CREDITO', monto: 5000, planId: 'consumax-3' }],
      '10:05',
    )
    const ventas = await db.ventas.toArray()
    const de = (codigo: string) => ventas.find((v) => v.codigo === codigo)
    expect(de('A')?.costoBolsa).toBeUndefined()
    expect(de('B')?.costoBolsa).toBe(300)
    expect(de(CODIGO_RECARGO)?.costoBolsa).toBeUndefined()
  })

  it('en un cambio, la bolsa va con el signo de cada renglón', async () => {
    await guardarCostoDeBolsa(300, '2026-11-30')
    await registrarCambio(
      JORNADA,
      { producto: prod('A'), cantidad: 1, precioUnitario: 2500 },
      { producto: prod('B'), cantidad: 1, precioUnitario: 2500 },
      'EFECTIVO',
      '11:00',
    )
    const ventas = await db.ventas.toArray()
    expect(ventas.map((v) => [v.codigo, v.cantidad, v.costoBolsa]).sort()).toEqual([['A', -1, 300], ['B', 1, 300]])
  })
})
