import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cobrosDe, db, engancharAutor, historialAlDia, type Producto } from './db'
import { registrarCobro, type RenglonTicket } from './ticket'
import { corregirCuentaDelCobro } from './corregirCuenta'

function prod(codigo: string, precioVenta: number): Producto {
  return {
    codigo, descripcion: `PRODUCTO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
    precioCompra: null, rentabilidad: null, precioVenta, fechaPrecioVenta: null,
    busqueda: codigo.toLowerCase(), stock: null, activo: true,
  }
}
const renglon = (p: Producto): RenglonTicket => ({ producto: p, descripcion: p.descripcion, cantidad: 1, precioUnitario: p.precioVenta ?? 0 })
const JORNADA = { id: 'j1', fecha: '2026-12-09', vendedor: 'Sandra' }

beforeEach(async () => {
  await Promise.all([db.ventas.clear(), db.productos.clear(), db.jornadas.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'ventas@elclubdelmate.com', nombre: 'Sandra', rol: 'encargado' }))
})

describe('corregir la cuenta de un cobro ya cargado (COD-025)', () => {
  it('en un ticket mixto cambia el QR en todos sus renglones, sin tocar el efectivo ni los montos, y queda en el historial', async () => {
    const a = prod('A', 300)
    const b = prod('B', 200)
    await db.productos.bulkAdd([a, b])
    const r = await registrarCobro(
      JORNADA,
      [renglon(a), renglon(b)],
      [{ medio: 'EFECTIVO', monto: 100 }, { medio: 'QR', monto: 400, cuenta: 'mercadoPago' }],
      '11:00',
    )
    const filas = await db.ventas.filter((v) => v.ticketId === r.ticketId).toArray()
    const antes = filas.flatMap(cobrosDe).map((c) => [c.medio, c.monto])

    const cuantos = await corregirCuentaDelCobro(filas, 'QR', 'mercadoPago', 'macro', 'Cuenta del cobro con QR: de Mercado Pago a Macro')

    const despues = await db.ventas.filter((v) => v.ticketId === r.ticketId).toArray()
    const cobros = despues.flatMap(cobrosDe)
    expect(cuantos).toBe(2)
    expect(cobros.map((c) => [c.medio, c.monto])).toEqual(antes)
    expect(cobros.filter((c) => c.medio === 'QR').every((c) => c.cuenta === 'macro')).toBe(true)
    expect(cobros.filter((c) => c.medio === 'EFECTIVO').every((c) => !c.cuenta)).toBe(true)
    const historial = await db.historial.filter((h) => h.tabla === 'ventas' && h.accion === 'edito').toArray()
    expect(historial.length).toBe(2)
    expect(historial.every((h) => h.campo === 'pagos' && h.motivo === 'Cuenta del cobro con QR: de Mercado Pago a Macro')).toBe(true)
  })

  it('una venta de antes, sin cuenta guardada, pasa a tener la elegida', async () => {
    await db.ventas.add({
      id: 'vieja', jornadaId: 'j1', fecha: '2026-12-01', hora: '10:00', codigo: 'A', descripcion: 'PRODUCTO A',
      cantidad: 1, precioUnitario: 300, costoUnitario: null, medioPago: 'TRANSFERENCIA', total: 300, vendedor: 'Sandra',
    })
    expect(await corregirCuentaDelCobro([{ id: 'vieja' }], 'TRANSFERENCIA', null, 'macro', 'm')).toBe(1)
    expect((await db.ventas.get('vieja'))?.pagos).toEqual([{ medio: 'TRANSFERENCIA', monto: 300, cuenta: 'macro' }])
  })

  it('si la cuenta no cambia, o el cobro ya no está en la cuenta vieja, no escribe nada', async () => {
    const a = prod('A', 300)
    await db.productos.add(a)
    await registrarCobro(JORNADA, [renglon(a)], [{ medio: 'QR', monto: 300, cuenta: 'banco' }], '11:00')
    const [v] = await db.ventas.toArray()
    expect(await corregirCuentaDelCobro([v], 'QR', 'banco', 'banco', 'm')).toBe(0)
    // Sin cuenta nueva (un selector vacío) tampoco: no deja un cobro con cuenta ''.
    expect(await corregirCuentaDelCobro([v], 'QR', 'banco', '', 'm')).toBe(0)
    expect(await corregirCuentaDelCobro([v], 'QR', 'mercadoPago', 'macro', 'm')).toBe(0)
    expect((await db.ventas.get(v.id))?.pagos?.[0].cuenta).toBe('banco')
    expect(await db.historial.filter((h) => h.accion === 'edito').count()).toBe(0)
  })
})
