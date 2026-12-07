import { describe, expect, it } from 'vitest'
import type { Movimiento } from '../db/db'
import { efectoEnCuenta, saldoDeCuenta } from './cajaGrande'
import {
  corregirDeDonde,
  cuentaEquivocada,
  cuentasDeOrigen,
  deDondeVino,
  esIngresoACajaGrande,
  movimientoDeIngreso,
} from './ingresosCajaGrande'

// Montos inventados.
const nombres: Record<string, string> = { banco: 'Banco Santander', mercadoPago: 'Mercado Pago', cajaGrande: 'Caja grande' }
const nombreDe = (c: string) => nombres[c] ?? c
const ingreso = (deDonde: string, concepto = 'Extracción del cajero') =>
  movimientoDeIngreso({ id: 'i1', fecha: '2026-12-07', concepto, monto: 50000, deDonde }, nombreDe)

describe('el ingreso a la caja grande (COD-024)', () => {
  it('si la plata vino del banco, es un pase del banco a la caja grande: la caja grande lo suma y el banco lo resta', () => {
    const m = ingreso('banco')
    expect(m).toMatchObject({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'banco', cuentaDestino: 'cajaGrande', concepto: 'Extracción del cajero', monto: 50000 })
    expect(efectoEnCuenta('cajaGrande', m)).toBe(50000)
    expect(efectoEnCuenta('banco', m)).toBe(-50000)
  })

  it('si vino de afuera, es un ingreso a la caja grande, que no sale de ninguna cuenta del negocio', () => {
    const m = ingreso('afuera', 'Aporte de un socio')
    expect(m).toMatchObject({ tipo: 'INGRESO_CAJA_GRANDE', cuenta: 'cajaGrande', concepto: 'Aporte de un socio' })
    expect(efectoEnCuenta('cajaGrande', m)).toBe(50000)
    expect(efectoEnCuenta('banco', m)).toBe(0)
  })

  it('no es un gasto: ni variable ni categoría; sin concepto escrito, uno que diga qué fue', () => {
    expect(ingreso('banco')).toMatchObject({ esVariable: false, categoria: null, jornadaId: null })
    expect(ingreso('mercadoPago', '  ').concepto).toBe('De Mercado Pago a Caja grande')
    expect(ingreso('afuera', '').concepto).toBe('Ingreso a caja grande')
  })

  it('como origen se ofrecen las cuentas del negocio, menos la caja grande y el cajón', () => {
    const cuentas = [{ id: 'cajon' }, { id: 'cajaGrande' }, { id: 'banco' }, { id: 'mercadoPago' }, { id: 'cuenta-x' }]
    expect(cuentasDeOrigen(cuentas).map((c) => c.id)).toEqual(['banco', 'mercadoPago', 'cuenta-x'])
  })
})

describe('los ingresos ya cargados, en la lista de Gastos', () => {
  const mov = (m: Partial<Movimiento>): Movimiento => ({
    id: 'm', fecha: '2026-12-02', tipo: 'INGRESO_CAJA_GRANDE', concepto: 'Del cajero', monto: 50000, categoria: 'PROVEEDORES',
    jornadaId: null, esVariable: false, ...m,
  })
  // El caso de Sandra: ingreso con el banco como cuenta (la caja grande no lo suma).
  const delCajero = mov({ cuenta: 'banco' })

  it('aparecen los ingresos de afuera, los pases que entran en la caja grande y los que quedaron en otra cuenta', () => {
    expect(esIngresoACajaGrande(delCajero)).toBe(true)
    expect(esIngresoACajaGrande(mov({ cuenta: null }))).toBe(true)
    expect(esIngresoACajaGrande(mov({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'banco', cuentaDestino: 'cajaGrande' }))).toBe(true)
    // Un depósito de la caja grande al banco no es un ingreso a ella; un gasto tampoco.
    expect(esIngresoACajaGrande(mov({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'cajaGrande', cuentaDestino: 'banco' }))).toBe(false)
    expect(esIngresoACajaGrande(mov({ tipo: 'GASTO_CAJA_GRANDE' }))).toBe(false)
    expect(esIngresoACajaGrande(mov({ tipo: 'A_CAJA_GRANDE' }))).toBe(false)
  })

  it('de dónde vino cada uno; el que quedó en otra cuenta no tiene respuesta y lleva el aviso', () => {
    expect(deDondeVino(mov({ cuenta: null }))).toBe('afuera')
    expect(deDondeVino(mov({ cuenta: 'cajaGrande' }))).toBe('afuera')
    expect(deDondeVino(mov({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'mercadoPago', cuentaDestino: 'cajaGrande' }))).toBe('mercadoPago')
    expect(deDondeVino(delCajero)).toBeNull()
    expect(cuentaEquivocada(delCajero)).toBe('banco')
    expect(cuentaEquivocada(mov({ cuenta: null }))).toBeNull()
    expect(cuentaEquivocada(mov({ cuenta: 'cajaGrande' }))).toBeNull()
    expect(cuentaEquivocada(mov({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'banco', cuentaDestino: 'cajaGrande' }))).toBeNull()
  })

  it('corregirlo diciendo que vino del banco lo vuelve un pase: la caja grande pasa a dar lo contado', () => {
    const conteo = { id: 'c', cuenta: 'cajaGrande', fecha: '2026-12-01', hora: '20:00', cuando: 1, contado: 100000, esperado: null, quien: null, quienNombre: null, nota: null }
    const antes = saldoDeCuenta('cajaGrande', [conteo], [{ ...delCajero, creadoEn: 2 }])
    expect(antes.saldo).toBe(100000) // no lo sumaba
    const corregido = { ...delCajero, creadoEn: 2, ...corregirDeDonde('banco') }
    expect(corregido).toMatchObject({ tipo: 'PASE_ENTRE_CUENTAS', cuenta: 'banco', cuentaDestino: 'cajaGrande', concepto: 'Del cajero', monto: 50000 })
    expect(saldoDeCuenta('cajaGrande', [conteo], [corregido]).saldo).toBe(150000)
    expect(deDondeVino(corregido)).toBe('banco')
  })

  it('y diciendo que vino de afuera, queda como ingreso a la caja grande', () => {
    const corregido = { ...delCajero, ...corregirDeDonde('afuera') }
    expect(corregido).toMatchObject({ tipo: 'INGRESO_CAJA_GRANDE', cuenta: 'cajaGrande', cuentaDestino: null })
    expect(efectoEnCuenta('cajaGrande', corregido)).toBe(50000)
    expect(efectoEnCuenta('banco', corregido)).toBe(0)
  })
})
