import { describe, expect, it } from 'vitest'
import type { Venta } from '../db/db'
import {
  cajaVirtualPorCuenta,
  conCuentaCorregida,
  cuentaDelCobro,
  cuentaParaGuardar,
  cuentaPorDefecto,
  cuentasParaElCobro,
  motivoDeLaCorreccion,
  preguntaLaCuenta,
} from './cuentaDelCobro'
import { cuentasDelNegocio } from './cuentas'

// Montos inventados. «macro» es una cuenta agregada en Ajustes.
const AJUSTES = { DEBITO: 'banco', CREDITO: 'banco', TRANSFERENCIA: 'mercadoPago', QR: 'mercadoPago' } as const
const venta = (v: Partial<Venta>): Pick<Venta, 'medioPago' | 'total' | 'pagos'> => ({ medioPago: 'EFECTIVO', total: 0, pagos: null, ...v })

describe('la cuenta de cada cobro (COD-025)', () => {
  it('la Caja pregunta la cuenta solo con QR y transferencia', () => {
    expect(preguntaLaCuenta('QR')).toBe(true)
    expect(preguntaLaCuenta('TRANSFERENCIA')).toBe(true)
    expect(preguntaLaCuenta('EFECTIVO')).toBe(false)
    expect(preguntaLaCuenta('DEBITO')).toBe(false)
    expect(preguntaLaCuenta('CREDITO')).toBe(false)
  })

  it('al cobrar viene elegida la de Ajustes, y se guarda la elegida o esa', () => {
    expect(cuentaPorDefecto('QR', AJUSTES)).toBe('mercadoPago')
    expect(cuentaPorDefecto('DEBITO', AJUSTES)).toBeNull()
    expect(cuentaParaGuardar('QR', null, AJUSTES)).toBe('mercadoPago')
    expect(cuentaParaGuardar('TRANSFERENCIA', 'macro', AJUSTES)).toBe('macro')
    // Efectivo y tarjetas no guardan cuenta acá: la tarjeta la toma de su plan.
    expect(cuentaParaGuardar('EFECTIVO', 'macro', AJUSTES)).toBeNull()
    expect(cuentaParaGuardar('CREDITO', 'macro', AJUSTES)).toBeNull()
    expect(cuentaParaGuardar('QR', null, {})).toBeNull()
  })

  it('para elegir: las activas que no son efectivo, y la ya elegida aunque esté apagada', () => {
    const todas = cuentasDelNegocio({
      lista: [
        { id: 'macro', nombre: 'Banco Macro', tipo: 'banco', titular: null, activa: true },
        { id: 'vieja', nombre: 'Cuenta vieja', tipo: 'banco', titular: null, activa: false },
      ],
    })
    expect(cuentasParaElCobro(todas).map((c) => c.id)).toEqual(['banco', 'mercadoPago', 'macro'])
    expect(cuentasParaElCobro(todas, 'vieja').map((c) => c.id)).toEqual(['banco', 'mercadoPago', 'macro', 'vieja'])
  })

  it('la corrección queda en el historial con las dos cuentas por su nombre', () => {
    expect(motivoDeLaCorreccion('QR', 'Mercado Pago', 'Banco Macro')).toBe('Cuenta del cobro con QR: de Mercado Pago a Banco Macro')
    expect(motivoDeLaCorreccion('TRANSFERENCIA', '', 'Banco Macro')).toBe('Cuenta del cobro con transferencia: de sin cuenta a Banco Macro')
  })

  it('un cobro va a la cuenta que guardó; sin cuenta, a la de Ajustes', () => {
    expect(cuentaDelCobro({ medio: 'QR', cuenta: 'macro' }, AJUSTES)).toBe('macro')
    expect(cuentaDelCobro({ medio: 'QR', cuenta: null }, AJUSTES)).toBe('mercadoPago')
    expect(cuentaDelCobro({ medio: 'QR' }, {})).toBe('')
  })

  it('la Caja virtual separa por cuenta: QR al Macro y QR a Mercado Pago van en filas distintas', () => {
    const filas = cajaVirtualPorCuenta(
      [
        venta({ medioPago: 'QR', total: 1000, pagos: [{ medio: 'QR', monto: 1000, cuenta: 'macro' }] }),
        venta({ medioPago: 'QR', total: 500 }), // de antes: la de Ajustes
        venta({ medioPago: 'EFECTIVO', total: 700 }),
        venta({ medioPago: 'TRANSFERENCIA', total: 900, pagos: [{ medio: 'EFECTIVO', monto: 400 }, { medio: 'TRANSFERENCIA', monto: 500, cuenta: 'banco' }] }),
        venta({ medioPago: 'QR', total: 250, pagos: [{ medio: 'QR', monto: 250, cuenta: 'macro' }] }),
      ],
      AJUSTES,
    )
    expect(filas).toEqual([
      { medio: 'QR', cuenta: 'macro', total: 1250 },
      { medio: 'QR', cuenta: 'mercadoPago', total: 500 },
      { medio: 'TRANSFERENCIA', cuenta: 'banco', total: 500 },
    ])
  })
})

describe('corregir la cuenta de un cobro ya cargado', () => {
  it('cambia solo los cobros de ese medio que estaban en esa cuenta', () => {
    const v = venta({ medioPago: 'QR', total: 1500, pagos: [{ medio: 'EFECTIVO', monto: 500 }, { medio: 'QR', monto: 1000, cuenta: 'mercadoPago' }] })
    expect(conCuentaCorregida(v, 'QR', 'mercadoPago', 'macro')).toEqual({
      pagos: [{ medio: 'EFECTIVO', monto: 500 }, { medio: 'QR', monto: 1000, cuenta: 'macro' }],
    })
    // Otra cuenta vieja, otro medio, o la misma cuenta: nada que cambiar.
    expect(conCuentaCorregida(v, 'QR', 'banco', 'macro')).toBeNull()
    expect(conCuentaCorregida(v, 'TRANSFERENCIA', 'mercadoPago', 'macro')).toBeNull()
    expect(conCuentaCorregida(v, 'QR', 'mercadoPago', 'mercadoPago')).toBeNull()
  })

  it('un cobro sin cuenta guardada (el de Ajustes) se corrige con cuenta vieja null', () => {
    const v = venta({ medioPago: 'QR', total: 1000, pagos: [{ medio: 'QR', monto: 1000, tarjeta: null }] })
    expect(conCuentaCorregida(v, 'QR', null, 'macro')).toEqual({ pagos: [{ medio: 'QR', monto: 1000, tarjeta: null, cuenta: 'macro' }] })
  })

  it('una venta de antes, sin cobros por separado, pasa a tener uno con la cuenta', () => {
    expect(conCuentaCorregida(venta({ medioPago: 'TRANSFERENCIA', total: 800 }), 'TRANSFERENCIA', null, 'macro')).toEqual({
      pagos: [{ medio: 'TRANSFERENCIA', monto: 800, cuenta: 'macro' }],
    })
    expect(conCuentaCorregida(venta({ medioPago: 'EFECTIVO', total: 800 }), 'TRANSFERENCIA', null, 'macro')).toBeNull()
    expect(conCuentaCorregida(venta({ medioPago: 'TRANSFERENCIA', total: 800 }), 'TRANSFERENCIA', 'banco', 'macro')).toBeNull()
  })
})
