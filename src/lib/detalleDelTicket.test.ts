import { describe, expect, it } from 'vitest'
import { CODIGO_RECARGO, type Venta } from '../db/db'
import { detalleDelCobro, detalleDelTicket } from './detalleDelTicket'
import { agruparCambios } from '../db/cambioProducto'

// Montos inventados.
const fila = (id: string, codigo: string, cantidad: number, precio: number, extra: Partial<Venta> = {}): Venta => ({
  id, jornadaId: 'j', fecha: '2026-11-30', hora: '11:00', codigo, descripcion: `PRODUCTO ${codigo}`, cantidad,
  precioUnitario: precio, costoUnitario: null, medioPago: 'DEBITO', total: cantidad * precio, vendedor: null,
  ticketId: 't1', ...extra,
})

describe('el detalle de un ticket en Ventas del turno (30/11, COD-017)', () => {
  it('un renglón por producto con cuántos, a cuánto y el subtotal; el recargo aparte', () => {
    const { productos, recargos } = detalleDelTicket([
      fila('a', 'B1', 2, 1500),
      fila('r', CODIGO_RECARGO, 1, 450, { descripcion: 'Recargo Consumax 3 pagos (15 %)' }),
      fila('b', 'F6', 1, 3000),
    ])
    expect(productos.map((p) => [p.codigo, p.cantidad, p.precioUnitario, p.subtotal])).toEqual([
      ['B1', 2, 1500, 3000],
      ['F6', 1, 3000, 3000],
    ])
    expect(recargos).toEqual([{ id: 'r', descripcion: 'Recargo Consumax 3 pagos (15 %)', total: 450 }])
  })

  it('el pago con débito dice «Débito», no «Débito débito»; las tarjetas con plan, tarjeta y plan', () => {
    expect(detalleDelCobro({ medio: 'DEBITO', tarjeta: 'Débito', plan: 'débito' })).toBe('Débito')
    expect(detalleDelCobro({ medio: 'CREDITO', tarjeta: 'Consumax', plan: '3 pagos' })).toBe('Consumax 3 pagos')
    expect(detalleDelCobro({ medio: 'EFECTIVO' })).toBeNull()
    const pagos = [{ medio: 'DEBITO' as const, monto: 6000, tarjeta: 'Débito', plan: 'débito', cuotas: 1, recargoPct: 0 }]
    const [ticket] = agruparCambios([fila('a', 'B1', 2, 1500, { pagos: [{ ...pagos[0], monto: 3000 }] }), fila('b', 'F6', 1, 3000, { pagos: [{ ...pagos[0], monto: 3000 }] })])
    expect(ticket.tipo === 'ticket' && ticket.pagos).toEqual([{ medio: 'DEBITO', monto: 6000, detalle: 'Débito', cuenta: null }])
  })
})
