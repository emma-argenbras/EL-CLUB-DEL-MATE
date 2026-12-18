import { describe, expect, it } from 'vitest'
import type { Movimiento, Venta } from '../db/db'
import { resumirJornada } from './calculos'
import { efectoEnCuenta } from './cajaGrande'
import { CUENTAS_DE_SIEMPRE, type CuentaDelNegocio } from './cuentas'
import { plata } from './formato'
import {
  comoSalio,
  cuentasParaTransferir,
  pagoPorTransferencia,
  preguntaTransferenciaRepetida,
  problemaDelPago,
  separarEgresos,
  transferenciaIgual,
} from './pagoPorTransferencia'

// Montos y nombres inventados.
const macro: CuentaDelNegocio = { id: 'c-macro', nombre: 'Banco Macro', tipo: 'banco', titular: null, activa: true }
const vieja: CuentaDelNegocio = { id: 'c-vieja', nombre: 'Billetera vieja', tipo: 'billetera', titular: null, activa: false }
const cuentas = [...CUENTAS_DE_SIEMPRE, macro, vieja]
const jornada = { id: 'j1', fecha: '2026-12-13' }

const egreso = (id: string, monto: number, extra: Partial<Movimiento> = {}): Movimiento => ({
  id, fecha: jornada.fecha, tipo: 'EGRESO_CAJA', concepto: 'Bolsas', monto, categoria: 'OTROS',
  jornadaId: jornada.id, esVariable: true, ...extra,
})

const pago = (extra: Partial<Parameters<typeof pagoPorTransferencia>[0]> = {}) =>
  pagoPorTransferencia({
    id: 'p1', jornada, cuenta: 'mercadoPago', concepto: 'Semana de Gabriela', monto: 7000,
    categoria: 'SUELDOS', persona: 'u-gabi', ...extra,
  })

describe('pago por transferencia desde la Caja (COD-031)', () => {
  it('se ofrecen las cuentas activas que no son efectivo: ni el cajón ni la caja grande', () => {
    expect(cuentasParaTransferir(cuentas).map((c) => c.id)).toEqual(['banco', 'mercadoPago', 'c-macro'])
  })

  it('un aguinaldo dice qué es; un sueldo, nada; otra categoría, tampoco (COD-061)', () => {
    expect(pago({ tipoSueldo: 'aguinaldo' }).tipoSueldo).toBe('aguinaldo')
    expect(pago({ tipoSueldo: 'sueldo' })).not.toHaveProperty('tipoSueldo')
    expect(pago({ categoria: 'OTROS', persona: null, tipoSueldo: 'aguinaldo' })).not.toHaveProperty('tipoSueldo')
  })

  it('se guarda como gasto de esa cuenta, colgado del turno', () => {
    expect(pago()).toEqual({
      id: 'p1', fecha: '2026-12-13', tipo: 'GASTO_CAJA_GRANDE', cuenta: 'mercadoPago',
      concepto: 'Semana de Gabriela', monto: 7000, categoria: 'SUELDOS', jornadaId: 'j1',
      esVariable: false, persona: 'u-gabi',
    })
    const sinNada = pago({ concepto: '  ', categoria: 'OTROS', persona: null })
    expect(sinNada.concepto).toBe('Pago por transferencia')
    expect(sinNada.esVariable).toBe(true)
    expect('persona' in sinNada).toBe(false)
  })

  it('el efectivo esperado del cajón no lo cuenta; el egreso del cajón, sí', () => {
    const ventas = [{ id: 'v1', medioPago: 'EFECTIVO', total: 10000, cantidad: 1, codigo: 'X', costoUnitario: 1 } as Venta]
    const sinPago = resumirJornada(1000, ventas, [egreso('e1', 500)])
    const conPago = resumirJornada(1000, ventas, [egreso('e1', 500), pago()])
    expect(sinPago.cierreEsperado).toBe(1000 + 10000 - 500)
    expect(conPago.cierreEsperado).toBe(sinPago.cierreEsperado)
    expect(conPago.egresosCaja).toBe(500)
  })

  it('baja la cuenta de la que salió, no el cajón', () => {
    expect(efectoEnCuenta('mercadoPago', pago())).toBe(-7000)
    expect(efectoEnCuenta('cajon', pago())).toBe(0)
    expect(efectoEnCuenta('cajaGrande', pago())).toBe(0)
  })

  it('en la lista del turno va aparte, con la cuenta', () => {
    const e = egreso('e1', 500)
    const pase = egreso('e2', 2000, { tipo: 'A_CAJA_GRANDE' })
    const p = pago()
    expect(separarEgresos([p, e, pase])).toEqual({ delCajon: [e, pase], fueraDelCajon: [p] })
    const nombre = (id: string) => cuentas.find((c) => c.id === id)?.nombre ?? id
    expect(comoSalio(p, nombre)).toBe('Por transferencia · Mercado Pago')
    expect(comoSalio(pago({ cuenta: 'c-macro' }), nombre)).toBe('Por transferencia · Banco Macro')
    expect(comoSalio(e, nombre)).toBe('Gasto de caja')
    expect(comoSalio(pase, nombre)).toBe('Pase a caja grande')
    expect(comoSalio({ tipo: 'GASTO_CAJA_GRANDE', cuenta: 'cajaGrande' }, nombre)).toBe('De la caja grande · no sale del cajón')
    expect(comoSalio({ tipo: 'GASTO_CAJA_GRANDE', cuenta: null }, nombre)).toBe('No sale del cajón')
  })

  it('sin cuenta, con una que no se puede elegir o sin monto, no se guarda', () => {
    expect(problemaDelPago({ cuenta: '', monto: 7000 }, cuentas)).toBe('Falta elegir de qué cuenta salió la plata.')
    expect(problemaDelPago({ cuenta: 'cajon', monto: 7000 }, cuentas)).toContain('no está entre las activas')
    expect(problemaDelPago({ cuenta: 'c-vieja', monto: 7000 }, cuentas)).toContain('no está entre las activas')
    expect(problemaDelPago({ cuenta: 'mercadoPago', monto: null }, cuentas)).toBe('Falta el monto.')
    expect(problemaDelPago({ cuenta: 'mercadoPago', monto: 0 }, cuentas)).toBe('Falta el monto.')
    expect(problemaDelPago({ cuenta: 'mercadoPago', monto: -7000 }, cuentas)).toBe('Falta el monto.')
    expect(problemaDelPago({ cuenta: 'c-macro', monto: 7000 }, cuentas)).toBeNull()
  })

  it('pregunta si ese día ya hay un pago igual desde esa cuenta', () => {
    const desdeGastos: Movimiento = { ...pago(), id: 'g1', jornadaId: null, concepto: 'Sueldo Gabi' }
    expect(transferenciaIgual(7000, '2026-12-13', 'mercadoPago', [desdeGastos])).toBe(desdeGastos)
    expect(transferenciaIgual(7000, '2026-12-13', 'banco', [desdeGastos])).toBeNull()
    expect(transferenciaIgual(7000, '2026-12-14', 'mercadoPago', [desdeGastos])).toBeNull()
    expect(transferenciaIgual(7001, '2026-12-13', 'mercadoPago', [desdeGastos])).toBeNull()
    expect(transferenciaIgual(500, '2026-12-13', 'mercadoPago', [egreso('e1', 500, { cuenta: 'mercadoPago' })])).toBeNull()
    expect(preguntaTransferenciaRepetida(desdeGastos, 'Mercado Pago')).toBe(
      `Ese día ya hay un pago de ${plata(7000)} desde Mercado Pago: «Sueldo Gabi». Si es el mismo, no lo cargues de nuevo.\n\n¿Es otro pago distinto?`,
    )
  })
})
