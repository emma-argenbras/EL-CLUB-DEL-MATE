import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia } from '../db/db'
import { guardarCuentas } from '../db/cuentas'
import {
  cuentasConImpuesto,
  cuentasDelNegocio,
  cuentasParaElegir,
  dondeAcredita,
  ID_CUENTAS,
  nombreDeCuenta,
  problemaDeLasCuentas,
  type CuentaDelNegocio,
} from './cuentas'

// Nombres inventados.
const nueva = (id: string, nombre: string, extra: Partial<CuentaDelNegocio> = {}): CuentaDelNegocio => ({
  id, nombre, tipo: 'banco', titular: null, activa: true, ...extra,
})

describe('las cuentas del negocio (30/11, COD-008)', () => {
  it('sin nada guardado, las cuatro de siempre con «banco» como Banco Santander', () => {
    const cuentas = cuentasDelNegocio(undefined)
    expect(cuentas.map((c) => [c.id, c.nombre])).toEqual([
      ['cajon', 'Cajón del turno'], ['cajaGrande', 'Caja grande'], ['banco', 'Banco Santander'], ['mercadoPago', 'Mercado Pago'],
    ])
    // Lo cargado guarda el id: un gasto de «banco» se ve con el nombre nuevo.
    expect(nombreDeCuenta('banco', cuentas)).toBe('Banco Santander')
    expect(nombreDeCuenta('otra', cuentas)).toBe('otra')
  })

  it('lo guardado cambia nombre, titular y si está activa; el cajón y la caja grande no se renombran ni se apagan', () => {
    const cuentas = cuentasDelNegocio({
      lista: [
        nueva('banco', 'Santander Río', { titular: 'Titular A' }),
        nueva('cajon', 'Otro nombre', { activa: false, titular: 'X' }),
        nueva('mercadoPago', 'Mercado Pago', { activa: false }),
        nueva('cuenta-1', ' Banco Nuevo ', { titular: 'Titular B' }),
      ],
    })
    expect(cuentas.map((c) => [c.id, c.nombre, c.titular, c.activa])).toEqual([
      ['cajon', 'Cajón del turno', 'X', true],
      ['cajaGrande', 'Caja grande', null, true],
      ['banco', 'Santander Río', 'Titular A', true],
      ['mercadoPago', 'Mercado Pago', null, false],
      ['cuenta-1', 'Banco Nuevo', 'Titular B', true],
    ])
    // Para elegir: las activas, y la ya elegida aunque esté apagada.
    expect(cuentasParaElegir(cuentas).map((c) => c.id)).toEqual(['cajon', 'cajaGrande', 'banco', 'cuenta-1'])
    expect(cuentasParaElegir(cuentas, 'mercadoPago').map((c) => c.id)).toContain('mercadoPago')
  })

  it('dónde acredita cada medio: lo elegido si existe, está activa y no es efectivo; si no, la de siempre', () => {
    const cuentas = cuentasDelNegocio({ lista: [nueva('cuenta-1', 'Banco Nuevo'), nueva('mercadoPago', 'Mercado Pago', { activa: false })] })
    expect(dondeAcredita(undefined, cuentas)).toEqual({ DEBITO: 'banco', CREDITO: 'banco', TRANSFERENCIA: 'mercadoPago', QR: 'mercadoPago' })
    expect(
      dondeAcredita({ acreditaEn: { QR: 'cuenta-1', TRANSFERENCIA: 'mercadoPago', DEBITO: 'cajaGrande', CREDITO: 'no-existe' } }, cuentas),
    ).toEqual({ DEBITO: 'banco', CREDITO: 'banco', TRANSFERENCIA: 'mercadoPago', QR: 'cuenta-1' })
  })

  it('no se guardan dos con el mismo nombre ni una sin nombre', () => {
    expect(problemaDeLasCuentas([nueva('a', 'Banco'), nueva('b', ' banco ')])).toMatch(/dos cuentas que se llaman «banco»/)
    expect(problemaDeLasCuentas([nueva('a', '  ')])).toBe('Hay una cuenta sin nombre.')
    expect(problemaDeLasCuentas(cuentasDelNegocio(undefined))).toBeNull()
  })
})

describe('guardar las cuentas', () => {
  beforeEach(async () => {
    await db.configuracion.clear()
    await historialAlDia()
    await db.historial.clear()
    engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  })

  it('se guardan en configuración, sin tocar ningún movimiento, y quedan en el historial', async () => {
    await db.movimientos.clear()
    await db.movimientos.add({ id: 'g1', fecha: '2026-11-30', tipo: 'GASTO_CAJA_GRANDE', concepto: 'Luz', monto: 10, categoria: 'SERVICIOS', jornadaId: null, esVariable: false, cuenta: 'banco' })
    const lista = cuentasDelNegocio(undefined).map((c) => (c.id === 'banco' ? { ...c, titular: ' Titular A ' } : c))
    await guardarCuentas(lista, { QR: 'banco' })
    expect((await db.configuracion.get(ID_CUENTAS))?.lista?.find((c) => c.id === 'banco')).toMatchObject({ nombre: 'Banco Santander', titular: 'Titular A' })
    await guardarCuentas(lista.map((c) => (c.id === 'banco' ? { ...c, nombre: 'Santander' } : c)), { QR: 'banco' })
    expect((await db.movimientos.get('g1'))?.cuenta).toBe('banco')
    await historialAlDia()
    expect((await db.historial.where('[tabla+clave]').equals(['configuracion', ID_CUENTAS]).toArray()).map((h) => h.campo)).toContain('lista')
    await expect(guardarCuentas([...lista, nueva('x', 'Caja grande')], {})).rejects.toThrow(/dos cuentas/)
  })

  it('el impuesto a los débitos y créditos se marca por cuenta, se guarda y se lee; el efectivo nunca (COD-047)', async () => {
    const lista = cuentasDelNegocio(undefined).map((c) =>
      c.id === 'banco' || c.id === 'cajaGrande' ? { ...c, impuestoDebitosCreditos: true } : c,
    )
    await guardarCuentas([...lista, nueva('macro', 'Banco Macro', { impuestoDebitosCreditos: true })], {})
    const guardada = await db.configuracion.get(ID_CUENTAS)
    expect(guardada?.lista?.find((c) => c.id === 'banco')).toMatchObject({ impuestoDebitosCreditos: true })
    // En una de efectivo no se guarda, aunque llegue marcada.
    expect(guardada?.lista?.find((c) => c.id === 'cajaGrande')).not.toHaveProperty('impuestoDebitosCreditos')
    expect(guardada?.lista?.find((c) => c.id === 'mercadoPago')).not.toHaveProperty('impuestoDebitosCreditos')
    const leidas = cuentasDelNegocio(guardada)
    expect([...cuentasConImpuesto(leidas)].sort()).toEqual(['banco', 'macro'])
    expect(cuentasConImpuesto([nueva('x', 'Efectivo raro', { tipo: 'efectivo', impuestoDebitosCreditos: true })]).size).toBe(0)
  })
})
