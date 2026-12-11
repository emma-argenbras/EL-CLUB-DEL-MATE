import { describe, expect, it } from 'vitest'
import type { Movimiento } from '../db/db'
import { esPagoSinCuenta, gastosEnlazados, medioDelGasto, pagoDesdeGasto, proveedorSugerido } from './pagosComoGasto'

// Montos y nombres inventados.
const gasto = (id: string, extra: Partial<Movimiento> = {}): Movimiento => ({
  id, tipo: 'GASTO_CAJA_GRANDE', fecha: '2026-12-02', concepto: 'PAGO', monto: 100, categoria: 'PROVEEDORES',
  jornadaId: null, esVariable: true, cuenta: 'cajaGrande', ...extra,
}) as Movimiento
const proveedores = [
  { id: 'tito', nombre: 'Tito Mates', activo: true, alias: [] },
  { id: 'estrella', nombre: 'La Estrella', activo: true, alias: ['ESTRELLA BOMBILLAS'] },
  { id: 'viejo', nombre: 'Mates Viejos', activo: false, alias: [] },
]

describe('pagos a proveedores cargados como gasto (COD-029)', () => {
  it('son los gastos de PROVEEDORES que no están en ninguna cuenta corriente', () => {
    const enlazados = gastosEnlazados([
      { tipo: 'pago', movimientoGastoId: 'g1' },
      { tipo: 'compra', movimientoGastoId: 'g2' },
    ])
    expect(esPagoSinCuenta(gasto('g1'), enlazados)).toBe(false)
    expect(esPagoSinCuenta(gasto('g2'), enlazados)).toBe(true)
    expect(esPagoSinCuenta(gasto('g3', { tipo: 'EGRESO_CAJA', cuenta: 'cajon' }), enlazados)).toBe(true)
    expect(esPagoSinCuenta(gasto('g4', { categoria: 'SERVICIOS' }), enlazados)).toBe(false)
    expect(esPagoSinCuenta(gasto('g5', { tipo: 'PASE_ENTRE_CUENTAS' }), enlazados)).toBe(false)
  })

  it('sugiere el proveedor por el concepto: nombre o alias entero, si no por palabras', () => {
    expect(proveedorSugerido('TITO MATES', proveedores)).toBe('tito')
    expect(proveedorSugerido('Pago a la estrella, saldo', proveedores)).toBe('estrella')
    expect(proveedorSugerido('estrella bombillas noviembre', proveedores)).toBe('estrella')
    expect(proveedorSugerido('pago tito', proveedores)).toBe('tito')
    // Uno inactivo no se sugiere, y sin parecido no hay sugerencia.
    expect(proveedorSugerido('mates viejos', proveedores)).toBe('tito')
    expect(proveedorSugerido('luz y gas', proveedores)).toBeNull()
    // El nombre entero le gana a compartir más palabras sueltas.
    const parecidos = [
      { id: 'largo', nombre: 'Sur Mates Norte', activo: true, alias: [] },
      { id: 'corto', nombre: 'Mates', activo: true, alias: [] },
    ]
    expect(proveedorSugerido('pago mates sur', parecidos)).toBe('corto')
    // Un alias que no se parece al nombre también cuenta.
    expect(proveedorSugerido('distribuidora norte', [{ id: 'e', nombre: 'La Estrella', activo: true, alias: ['DISTRIBUIDORA NORTE'] }])).toBe('e')
  })

  it('el pago queda enganchado al mismo gasto, con su fecha, su monto y el medio según la caja', () => {
    expect(medioDelGasto({ cuenta: 'cajon' })).toBe('EFECTIVO')
    expect(medioDelGasto({ cuenta: null })).toBe('EFECTIVO')
    expect(medioDelGasto({ cuenta: 'mercadoPago' })).toBe('TRANSFERENCIA')
    expect(pagoDesdeGasto(gasto('g9', { monto: 250, cuenta: 'banco' }), 'estrella', 'sandra@x')).toEqual({
      proveedorId: 'estrella', tipo: 'pago', fecha: '2026-12-02', monto: 250, medioPago: 'TRANSFERENCIA', items: null,
      notas: 'Pasado desde Gastos', movimientoGastoId: 'g9', pasadoDesdeGasto: true, creadoPor: 'sandra@x',
    })
  })
})
