import { describe, expect, it } from 'vitest'
import { cuentasDelNegocio } from './cuentas'
import { cuentasParaElPago, problemaDelPago, queDescuenta } from './pagoProveedor'

const todas = cuentasDelNegocio(null)
const nombre = (id: string) => todas.find((c) => c.id === id)?.nombre ?? id

describe('de dónde sale la plata de un pago a un proveedor (COD-029)', () => {
  it('con un turno abierto, el cajón primero; sin turno, al final', () => {
    expect(cuentasParaElPago(todas, true).map((c) => c.id)).toEqual(['cajon', 'cajaGrande', 'banco', 'mercadoPago'])
    expect(cuentasParaElPago(todas, false).map((c) => c.id)).toEqual(['cajaGrande', 'banco', 'mercadoPago', 'cajon'])
  })

  it('no viene ninguna elegida: sin elegir no se guarda', () => {
    expect(problemaDelPago(100, '', true)).toBe('Elegí de dónde salió la plata.')
    expect(problemaDelPago(0, 'cajon', true)).toBe('Cargá un monto válido.')
    expect(problemaDelPago(100, 'cajon', false)).toMatch(/no puede salir del cajón/)
    expect(problemaDelPago(100, 'cajon', true)).toBeNull()
    expect(problemaDelPago(100, 'cajaGrande', false)).toBeNull()
  })

  it('el texto de abajo dice qué caja descuenta', () => {
    expect(queDescuenta('', nombre)).toMatch(/^Elegí de dónde salió/)
    expect(queDescuenta('cajon', nombre)).toMatch(/cajón del turno abierto/)
    expect(queDescuenta('cajaGrande', nombre)).toMatch(/^Se descuenta de la caja grande/)
    expect(queDescuenta('banco', nombre)).toBe(`No toca ninguna caja: queda con la cuenta de ${nombre('banco')}, para conciliarla con su resumen.`)
  })
})
