import { describe, expect, it } from 'vitest'
import type { Venta } from '../db/db'
import { claveFechaHora, horaAhora } from './formato'
import { ventasDelProducto } from './fichaProducto'
import { ventasSinCodigo } from './ventaSinCodigo'

const venta = (id: string, fecha: string, hora: string): Venta => ({
  id, jornadaId: 'j', fecha, hora, codigo: '', descripcion: 'ALGO', cantidad: 1, precioUnitario: 100,
  costoUnitario: null, medioPago: 'EFECTIVO', total: 100, vendedor: null,
})

describe('las horas, siempre en 24 horas (1/12, COD-019)', () => {
  it('la hora de ahora se escribe «18:41», no «06:41 p. m.»', () => {
    expect(horaAhora(new Date(2026, 10, 30, 18, 41))).toBe('18:41')
    expect(horaAhora(new Date(2026, 10, 30, 9, 5))).toBe('09:05')
    expect(horaAhora(new Date(2026, 10, 30, 0, 7))).toBe('00:07')
  })

  it('ordenar por fecha y hora entiende las de 12 horas que ya están guardadas', () => {
    expect(claveFechaHora('2026-11-30', '06:41 p. m.') > claveFechaHora('2026-11-30', '11:20')).toBe(true)
    expect(claveFechaHora('2026-11-30', '01:30 p. m.') > claveFechaHora('2026-11-30', '10:15 a. m.')).toBe(true)
    expect(claveFechaHora('2026-11-30', '')).toBe('2026-11-30 ')
  })

  it('la última venta de un producto y la lista de ventas sin código, con horas mezcladas', () => {
    const ventas = [venta('a', '2026-11-30', '10:15 a. m.'), venta('b', '2026-11-30', '01:30 p. m.'), venta('c', '2026-11-30', '12:10')]
    expect(ventasDelProducto(ventas, '2026-11-30').ultima).toEqual({ fecha: '2026-11-30', hora: '01:30 p. m.' })
    expect(ventasSinCodigo(ventas, '2026-11-01').map((v) => v.id)).toEqual(['b', 'c', 'a'])
  })
})
