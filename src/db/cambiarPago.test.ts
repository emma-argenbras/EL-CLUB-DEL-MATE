import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cobrosDe, db, engancharAutor, historialAlDia, type Producto } from './db'
import { registrarCobro, type RenglonTicket } from './ticket'
import { cambiarComoSePago } from './cambiarPago'

function prod(codigo: string, precioVenta: number): Producto {
  return {
    codigo, descripcion: `PRODUCTO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
    precioCompra: null, rentabilidad: null, precioVenta, fechaPrecioVenta: null,
    busqueda: codigo.toLowerCase(), stock: null, activo: true,
  }
}
const renglon = (p: Producto): RenglonTicket => ({ producto: p, descripcion: p.descripcion, cantidad: 1, precioUnitario: p.precioVenta ?? 0 })
const JORNADA = { id: 'j1', fecha: '2026-12-11', vendedor: 'Sandra' }
const MOTIVO = 'Cómo se pagó, corregido desde Caja'

beforeEach(async () => {
  await Promise.all([db.ventas.clear(), db.productos.clear(), db.jornadas.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'ventas@elclubdelmate.com', nombre: 'Sandra', rol: 'encargado' }))
})

describe('cambiar cómo se pagó una venta ya cargada (COD-028)', () => {
  it('una venta en efectivo pasa a transferencia con su cuenta, sin tocar el total, y queda en el historial', async () => {
    const a = prod('A', 500)
    await db.productos.add(a)
    const r = await registrarCobro(JORNADA, [renglon(a)], [{ medio: 'EFECTIVO', monto: 500 }], '10:00')
    expect(await cambiarComoSePago([{ id: r.ventaId! }], [{ medio: 'TRANSFERENCIA', monto: 500, planId: null, cuenta: 'mercadoPago' }], MOTIVO)).toBe(1)
    const v = (await db.ventas.get(r.ventaId!))!
    expect(v.medioPago).toBe('TRANSFERENCIA')
    expect(v.total).toBe(500)
    expect(cobrosDe(v)).toEqual([{ medio: 'TRANSFERENCIA', monto: 500, tarjeta: null, plan: null, cuotas: null, recargoPct: null, cuenta: 'mercadoPago' }])
    const historial = await db.historial.filter((h) => h.tabla === 'ventas' && h.accion === 'edito').toArray()
    expect(historial.map((h) => h.campo).sort()).toEqual(['medioPago', 'pagos'])
    expect(historial.every((h) => h.motivo === MOTIVO)).toBe(true)
  })

  it('un ticket se reparte entre sus renglones como al cobrarlo, y vuelve a efectivo sin `pagos`', async () => {
    const a = prod('A', 300)
    const b = prod('B', 200)
    await db.productos.bulkAdd([a, b])
    const r = await registrarCobro(JORNADA, [renglon(a), renglon(b)], [{ medio: 'QR', monto: 500, cuenta: 'banco' }], '10:00')
    const filas = await db.ventas.filter((v) => v.ticketId === r.ticketId).toArray()
    await cambiarComoSePago(filas, [{ medio: 'EFECTIVO', monto: 50, planId: null, cuenta: null }, { medio: 'DEBITO', monto: 450, planId: 'debito', cuenta: null }], MOTIVO)
    const despues = await db.ventas.filter((v) => v.ticketId === r.ticketId).toArray()
    const cobros = despues.flatMap(cobrosDe)
    expect(cobros.filter((c) => c.medio === 'EFECTIVO').reduce((s, c) => s + c.monto, 0)).toBe(50)
    expect(cobros.filter((c) => c.medio === 'DEBITO').reduce((s, c) => s + c.monto, 0)).toBe(450)
    expect(cobros.filter((c) => c.medio === 'DEBITO').every((c) => c.tarjeta === 'Débito')).toBe(true)
    expect(despues.map((v) => v.total).sort()).toEqual([200, 300])
    // El medio de cada renglón es el que más pagó de él: el débito en los dos,
    // en el orden que sea (el primero lleva el efectivo y el resto con débito).
    expect(despues.map((v) => v.medioPago)).toEqual(['DEBITO', 'DEBITO'])

    await cambiarComoSePago(despues, [{ medio: 'EFECTIVO', monto: 500, planId: null, cuenta: null }], MOTIVO)
    const enEfectivo = await db.ventas.filter((v) => v.ticketId === r.ticketId).toArray()
    expect(enEfectivo.every((v) => v.medioPago === 'EFECTIVO' && !v.pagos)).toBe(true)
  })

  it('si no suma el total, o tiene recargo, no guarda nada', async () => {
    const a = prod('A', 500)
    await db.productos.add(a)
    const r = await registrarCobro(JORNADA, [renglon(a)], [{ medio: 'EFECTIVO', monto: 500 }], '10:00')
    await expect(cambiarComoSePago([{ id: r.ventaId! }], [{ medio: 'QR', monto: 400, planId: null, cuenta: null }], MOTIVO)).rejects.toThrow(/suman/)
    const conRecargo = await registrarCobro(JORNADA, [renglon(a)], [{ medio: 'CREDITO', monto: 500, planId: 'consumax-3' }], '11:00')
    const filas = await db.ventas.filter((v) => v.ticketId === conRecargo.ticketId).toArray()
    await expect(cambiarComoSePago(filas, [{ medio: 'EFECTIVO', monto: 500, planId: null, cuenta: null }], MOTIVO)).rejects.toThrow(/recargo/)
    expect((await db.ventas.get(r.ventaId!))?.medioPago).toBe('EFECTIVO')
    expect(await db.historial.filter((h) => h.accion === 'edito').count()).toBe(0)
  })
})
