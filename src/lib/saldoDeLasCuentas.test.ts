import { describe, expect, it } from 'vitest'
import type { ArqueoCuenta, Movimiento, PagoDeVenta, Venta } from '../db/db'
import { enLista, esDespuesDelSaldo, planesSinDatos, saldoDeUnaCuenta, ventasDesde } from './saldoDeLasCuentas'
import type { PlanTarjeta } from './tarjetas'

// Números inventados: no son del negocio.
const ANOTADO = { fecha: '2026-12-10', cuando: 5000 }
const saldo = (contado: number, extra: Partial<ArqueoCuenta> = {}): ArqueoCuenta => ({
  id: `s${extra.cuando ?? ANOTADO.cuando}`, cuenta: 'banco', fecha: ANOTADO.fecha, hora: '20:00', cuando: ANOTADO.cuando,
  contado, esperado: null, quien: null, quienNombre: null, nota: null, ...extra,
})
const mov = (id: string, tipo: Movimiento['tipo'], monto: number, extra: Partial<Movimiento> = {}): Movimiento => ({
  id, fecha: '2026-12-11', tipo, concepto: id, monto, categoria: null, jornadaId: null, esVariable: false,
  creadoEn: 9000, ...extra,
})
type V = Pick<Venta, 'fecha' | 'creadoEn' | 'medioPago' | 'total' | 'pagos'>
const venta = (fecha: string, pagos: PagoDeVenta[], creadoEn = 9000): V => ({
  fecha, creadoEn, medioPago: pagos[0].medio, total: pagos.reduce((s, p) => s + p.monto, 0), pagos,
})
const ACREDITA = { DEBITO: 'banco', CREDITO: 'banco', QR: 'mercadoPago', TRANSFERENCIA: 'mercadoPago' } as const
const HOY = '2026-12-20'
const calcular = (cuenta: string, saldos: ArqueoCuenta[], movs: Movimiento[], ventas: V[]) =>
  saldoDeUnaCuenta(cuenta, saldos, movs, ventas, ACREDITA, HOY)

describe('cuándo algo es después del saldo anotado', () => {
  it('vale la fecha de lo que pasó, no cuándo se cargó', () => {
    expect(esDespuesDelSaldo('2026-12-11', 1, ANOTADO)).toBe(true)
    // Un gasto del 9 cargado el 12: ya estaba en el saldo del home banking del 10.
    expect(esDespuesDelSaldo('2026-12-09', 99999, ANOTADO)).toBe(false)
  })
  it('del mismo día, solo lo que se cargó después de anotarlo', () => {
    expect(esDespuesDelSaldo('2026-12-10', 6000, ANOTADO)).toBe(true)
    expect(esDespuesDelSaldo('2026-12-10', 4000, ANOTADO)).toBe(false)
    expect(esDespuesDelSaldo('2026-12-10', undefined, ANOTADO)).toBe(false)
  })
})

describe('el saldo de un banco o de Mercado Pago', () => {
  it('sin saldo anotado no hay de dónde partir', () => {
    const r = calcular('banco', [], [mov('g', 'GASTO_CAJA_GRANDE', 100, { cuenta: 'banco' })], [])
    expect(r.saldo).toBeNull()
    expect(r.ultimo).toBeNull()
  })

  it('parte del último saldo anotado de esa cuenta', () => {
    const r = calcular('banco', [saldo(1000), saldo(3000, { id: 'nuevo', cuando: 6000 }), saldo(7000, { cuenta: 'mercadoPago', cuando: 7000 })], [], [])
    expect(r.saldo).toBe(3000)
    expect(r.ultimo?.id).toBe('nuevo')
  })

  it('resta los gastos de esa cuenta y suma o resta los pases', () => {
    const r = calcular('banco', [saldo(10000)], [
      mov('alquiler', 'GASTO_CAJA_GRANDE', 4000, { cuenta: 'banco' }),
      mov('deposito', 'PASE_ENTRE_CUENTAS', 2500, { cuenta: 'cajaGrande', cuentaDestino: 'banco' }),
      mov('cajero', 'PASE_ENTRE_CUENTAS', 500, { cuenta: 'banco', cuentaDestino: 'cajaGrande' }),
      mov('de mp', 'GASTO_CAJA_GRANDE', 900, { cuenta: 'mercadoPago' }),
      mov('del cajon', 'EGRESO_CAJA', 300),
    ], [])
    expect(r.deMovimientos).toBe(-2000)
    expect(r.saldo).toBe(8000)
    expect(r.movimientos.map((x) => x.movimiento.id).sort()).toEqual(['alquiler', 'cajero', 'deposito'])
  })

  it('un gasto de antes del saldo, cargado después, no se resta otra vez', () => {
    const r = calcular('banco', [saldo(10000)], [mov('viejo', 'GASTO_CAJA_GRANDE', 4000, { cuenta: 'banco', fecha: '2026-12-08', creadoEn: 99999 })], [])
    expect(r.saldo).toBe(10000)
  })

  it('suma lo cobrado con QR o transferencia en esa cuenta después del saldo', () => {
    const r = calcular('mercadoPago', [saldo(1000, { cuenta: 'mercadoPago' })], [], [
      venta('2026-12-12', [{ medio: 'QR', monto: 700, cuenta: 'mercadoPago' }]),
      // Sin cuenta guardada: la de Ajustes para ese medio.
      venta('2026-12-13', [{ medio: 'TRANSFERENCIA', monto: 300 }]),
      venta('2026-12-13', [{ medio: 'QR', monto: 5000, cuenta: 'macro' }]),
      venta('2026-12-09', [{ medio: 'QR', monto: 5000, cuenta: 'mercadoPago' }]),
      venta('2026-12-12', [{ medio: 'EFECTIVO', monto: 5000 }]),
      // La diferencia que se devuelve en un cambio resta.
      venta('2026-12-14', [{ medio: 'QR', monto: -100, cuenta: 'mercadoPago' }]),
    ])
    expect(r.alContado).toEqual({ cobros: 3, total: 900 })
    expect(r.saldo).toBe(1900)
  })

  it('el efectivo nunca entra, aunque diga una cuenta', () => {
    const r = calcular('mercadoPago', [saldo(0, { cuenta: 'mercadoPago' })], [], [venta('2026-12-12', [{ medio: 'EFECTIVO', monto: 800, cuenta: 'mercadoPago' }])])
    expect(r.saldo).toBe(0)
  })

  it('un ticket pagado con dos medios: cada parte va a su cuenta', () => {
    const t = venta('2026-12-12', [{ medio: 'EFECTIVO', monto: 400 }, { medio: 'QR', monto: 600, cuenta: 'mercadoPago' }])
    expect(calcular('mercadoPago', [saldo(0, { cuenta: 'mercadoPago' })], [], [t]).saldo).toBe(600)
    expect(calcular('banco', [saldo(0)], [], [t]).saldo).toBe(0)
  })
})

describe('las tarjetas en el saldo', () => {
  const tarjeta = (monto: number, extra: Partial<PagoDeVenta> = {}): PagoDeVenta => ({
    medio: 'CREDITO', monto, comisionPct: 10, diasAcreditacion: 5, cuenta: 'banco', ...extra,
  })

  it('suma lo que ya acreditó según su plan, menos lo que se queda la procesadora', () => {
    // Del 8, a 5 días: acredita el 13, después del saldo del 10.
    const r = calcular('banco', [saldo(1000)], [], [venta('2026-12-08', [tarjeta(2000)], 1)])
    expect(r.tarjetas).toEqual({ cobros: 1, bruto: 2000, comision: 200, neto: 1800 })
    expect(r.saldo).toBe(2800)
  })

  it('lo que acredita después de hoy, o el mismo día del saldo o antes, no entra', () => {
    const r = calcular('banco', [saldo(1000)], [], [
      venta('2026-12-18', [tarjeta(2000)]), // acredita el 23
      venta('2026-12-05', [tarjeta(2000)], 1), // acredita el 10, el día del saldo: ya estaba
      venta('2026-12-01', [tarjeta(2000)], 1), // acredita el 6
    ])
    expect(r.tarjetas.cobros).toBe(0)
    expect(r.saldo).toBe(1000)
  })

  it('el débito en el día entra si se cobró después de anotar el saldo', () => {
    const debito = (creadoEn: number) => venta('2026-12-10', [tarjeta(500, { medio: 'DEBITO', diasAcreditacion: 0, comisionPct: 0 })], creadoEn)
    expect(calcular('banco', [saldo(0)], [], [debito(6000)]).saldo).toBe(500)
    expect(calcular('banco', [saldo(0)], [], [debito(4000)]).saldo).toBe(0)
  })

  it('sin los días de acreditación no entra, y lo dice', () => {
    const r = calcular('banco', [saldo(1000)], [], [
      venta('2026-12-12', [tarjeta(2000, { diasAcreditacion: null })]),
      // Cobrada antes del saldo: no se sabe si ya estaba, y no se avisa.
      venta('2026-12-02', [tarjeta(2000, { diasAcreditacion: undefined })], 1),
    ])
    expect(r.saldo).toBe(1000)
    expect(r.sinDias).toEqual({ cobros: 1, total: 2000 })
  })

  it('sin el % de la procesadora entra entera, y lo dice', () => {
    const r = calcular('banco', [saldo(0)], [], [venta('2026-12-08', [tarjeta(2000, { comisionPct: null })], 1)])
    expect(r.saldo).toBe(2000)
    expect(r.sinPorcentaje).toEqual({ cobros: 1, total: 2000 })
  })

  it('sin la cuenta del plan va a la de Ajustes, y lo dice', () => {
    const r = calcular('banco', [saldo(0)], [], [venta('2026-12-08', [tarjeta(2000, { cuenta: null })], 1)])
    expect(r.saldo).toBe(1800)
    expect(r.sinCuentaEnElPlan).toEqual({ cobros: 1, total: 2000 })
    expect(calcular('macro', [saldo(0, { cuenta: 'macro' })], [], [venta('2026-12-08', [tarjeta(2000, { cuenta: 'macro' })], 1)]).saldo).toBe(1800)
  })
})

describe('lo que necesita la pantalla', () => {
  it('desde qué fecha hacen falta las ventas: 90 días antes del saldo anotado más viejo', () => {
    expect(ventasDesde([], ['banco'])).toBeNull()
    expect(ventasDesde([saldo(0, { cuenta: 'otra' })], ['banco'])).toBeNull()
    const saldos = [saldo(0), saldo(0, { cuenta: 'mercadoPago', fecha: '2026-12-15', cuando: 9 }), saldo(0, { cuando: 1, fecha: '2026-11-01' })]
    expect(ventasDesde(saldos, ['banco', 'mercadoPago'])).toBe('2026-09-11')
  })

  it('los planes activos a los que les falta algo', () => {
    const plan = (id: string, extra: Partial<PlanTarjeta>): PlanTarjeta => ({
      id, tarjeta: 'Visa', nombre: id, medio: 'CREDITO', cuotas: 1, recargoPct: 0,
      comisionPct: 1, diasAcreditacion: 2, cuenta: 'banco', ...extra,
    })
    const r = planesSinDatos([
      plan('completo', {}),
      plan('sin dias', { diasAcreditacion: null }),
      plan('sin nada', { diasAcreditacion: undefined, comisionPct: undefined, cuenta: null }),
      plan('apagado', { diasAcreditacion: null, activo: false }),
    ])
    expect(r.map((x) => [x.plan.id, enLista(x.falta)])).toEqual([
      ['sin dias', 'los días de acreditación'],
      ['sin nada', 'los días de acreditación, el % de la procesadora y la cuenta'],
    ])
  })
})
