import { describe, expect, it } from 'vitest'
import type { Venta } from '../db/db'
import { cobrosDeLaCuenta, listadoCsv, nombreDelCobro } from './cobrosPorCuenta'

// Todo inventado: productos, montos y cuentas.
let n = 0
function venta(extra: Partial<Venta>): Venta {
  n++
  return {
    id: `v${n}`, jornadaId: 'j1', fecha: '2026-12-10', hora: '10:00', codigo: `P${n}`, descripcion: `MATE ${n}`,
    cantidad: 1, precioUnitario: 1000, costoUnitario: null, medioPago: 'QR', total: 1000, vendedor: null, ...extra,
  }
}
// En Ajustes, el QR y la transferencia acreditan en «banco»; las tarjetas sin cuenta en su plan, también.
const AJUSTES = { QR: 'banco', TRANSFERENCIA: 'banco', DEBITO: 'banco', CREDITO: 'banco' } as const

describe('cobrosDeLaCuenta', () => {
  it('un QR elegido en la cuenta entra; el mismo en otra cuenta no', () => {
    const r = cobrosDeLaCuenta(
      [
        venta({ pagos: [{ medio: 'QR', monto: 1000, cuenta: 'macro' }] }),
        venta({ pagos: [{ medio: 'QR', monto: 2000, cuenta: 'mercadoPago' }], total: 2000 }),
      ],
      'macro', AJUSTES,
    )
    expect(r.filas).toHaveLength(1)
    expect(r.filas[0].monto).toBe(1000)
    expect(r.filas[0].medios).toEqual(['QR'])
    expect(r.filas[0].sinCuentaElegida).toBe(false)
    expect(r.total).toBe(1000)
  })

  it('el efectivo nunca entra, aunque guarde una cuenta', () => {
    const r = cobrosDeLaCuenta([venta({ medioPago: 'EFECTIVO', pagos: [{ medio: 'EFECTIVO', monto: 1000, cuenta: 'macro' }] })], 'macro', AJUSTES)
    expect(r.filas).toEqual([])
  })

  it('un ticket es una fila: con dos medios, solo la parte de esta cuenta', () => {
    const r = cobrosDeLaCuenta(
      [
        venta({ ticketId: 't1', total: 3000, pagos: [{ medio: 'EFECTIVO', monto: 1000 }, { medio: 'TRANSFERENCIA', monto: 2000, cuenta: 'macro' }] }),
        venta({ ticketId: 't1', descripcion: 'BOMBILLA', cantidad: 2, total: 500, pagos: [{ medio: 'TRANSFERENCIA', monto: 500, cuenta: 'macro' }] }),
      ],
      'macro', AJUSTES,
    )
    expect(r.filas).toHaveLength(1)
    expect(r.filas[0].monto).toBe(2500)
    expect(r.filas[0].totalDelTicket).toBe(3500)
    expect(r.filas[0].conOtrosMedios).toBe(true)
    expect(r.filas[0].productos).toEqual([expect.stringMatching(/^1 × MATE/), '2 × BOMBILLA'])
  })

  it('una tarjeta entra en la cuenta de su plan, con el nombre del plan, y el recargo suma pero no es un producto', () => {
    const pago = { medio: 'CREDITO' as const, tarjeta: 'Tarjeta Uno', plan: '3 pagos', cuotas: 3, cuenta: 'macro' }
    const r = cobrosDeLaCuenta(
      [
        venta({ ticketId: 't2', medioPago: 'CREDITO', total: 1000, pagos: [{ ...pago, monto: 1000 }] }),
        venta({ ticketId: 't2', codigo: 'REC-TARJETA', descripcion: 'Recargo', medioPago: 'CREDITO', total: 150, pagos: [{ ...pago, monto: 150 }] }),
      ],
      'macro', AJUSTES,
    )
    expect(r.filas[0].monto).toBe(1150)
    expect(r.filas[0].medios).toEqual(['Tarjeta Uno 3 pagos'])
    expect(r.filas[0].productos).toHaveLength(1)
  })

  it('lo que no guardó cuenta va a la de Ajustes, y queda marcado', () => {
    // Una venta de antes del 9/12: sin pagos, con QR.
    const r = cobrosDeLaCuenta([venta({ fecha: '2026-12-05' }), venta({ pagos: [{ medio: 'QR', monto: 1000, cuenta: 'banco' }] })], 'banco', AJUSTES)
    expect(r.filas).toHaveLength(2)
    expect(r.filas.map((f) => f.sinCuentaElegida)).toEqual([true, false])
    expect(r.sinCuentaElegida).toBe(1)
    expect(cobrosDeLaCuenta([venta({})], 'macro', AJUSTES).filas).toEqual([])
  })

  it('un cambio es una fila con la diferencia que entró por esta cuenta', () => {
    const r = cobrosDeLaCuenta(
      [
        venta({ cambioId: 'c1', cambio: 'vuelve', cantidad: -1, total: -1000, medioPago: 'TRANSFERENCIA' }),
        venta({ cambioId: 'c1', cambio: 'lleva', total: 1600, medioPago: 'TRANSFERENCIA' }),
      ],
      'banco', AJUSTES,
    )
    expect(r.filas).toHaveLength(1)
    expect(r.filas[0].monto).toBe(600)
    expect(r.filas[0].esCambio).toBe(true)
    expect(r.filas[0].productos[0]).toMatch(/^Vuelve: 1 × /)
  })

  it('el turno sale de la jornada, y van por fecha y hora', () => {
    const r = cobrosDeLaCuenta(
      [
        venta({ fecha: '2026-12-11', hora: '17:00', jornadaId: 'jT', pagos: [{ medio: 'QR', monto: 1, cuenta: 'macro' }] }),
        venta({ fecha: '2026-12-11', hora: '09:30', jornadaId: 'jM', pagos: [{ medio: 'QR', monto: 1, cuenta: 'macro' }] }),
        venta({ fecha: '2026-12-02', hora: '18:00', jornadaId: 'otro', pagos: [{ medio: 'QR', monto: 1, cuenta: 'macro' }] }),
      ],
      'macro', AJUSTES, new Map([['jT', { turno: 'T' }], ['jM', { turno: 'M' }]]),
    )
    expect(r.filas.map((f) => `${f.fecha} ${f.hora} ${f.turno}`)).toEqual(['2026-12-02 18:00 null', '2026-12-11 09:30 M', '2026-12-11 17:00 T'])
  })

  it('el total con centavos no arrastra decimales de más', () => {
    const r = cobrosDeLaCuenta(
      [venta({ pagos: [{ medio: 'QR', monto: 0.1, cuenta: 'macro' }] }), venta({ pagos: [{ medio: 'QR', monto: 0.2, cuenta: 'macro' }] })],
      'macro', AJUSTES,
    )
    expect(r.total).toBe(0.3)
  })
})

describe('nombreDelCobro', () => {
  it('el medio, o la tarjeta y el plan', () => {
    expect(nombreDelCobro({ medio: 'TRANSFERENCIA' })).toBe('Transferencia')
    expect(nombreDelCobro({ medio: 'CREDITO', tarjeta: 'Tarjeta Uno', plan: '1 pago' })).toBe('Tarjeta Uno 1 pago')
    expect(nombreDelCobro({ medio: 'DEBITO', tarjeta: 'Débito', plan: 'débito' })).toBe('Débito')
  })
})

describe('listadoCsv', () => {
  it('punto y coma, coma decimal, comillas cuando hace falta, y el total al final', () => {
    const r = cobrosDeLaCuenta(
      [
        venta({ jornadaId: 'jM', descripcion: 'MATE "CHICO"; LISO', pagos: [{ medio: 'QR', monto: 1000.5, cuenta: 'macro' }], total: 1000.5 }),
        venta({ fecha: '2026-12-05', jornadaId: 'x', medioPago: 'QR', pagos: null }),
      ],
      'macro', { QR: 'macro' }, new Map([['jM', { turno: 'M' }]]),
    )
    const lineas = listadoCsv(r, 'Banco Uno', 'Titular Uno').split('\n')
    expect(lineas[0]).toBe('fecha;hora;turno;productos;como_se_cobro;en_esta_cuenta;total_del_ticket;otros_medios;cuenta_elegida')
    expect(lineas[1]).toBe('2026-12-05;10:00;;1 × MATE ' + (n) + ';QR;1000;1000;no;no: la de Ajustes')
    expect(lineas[2]).toBe('2026-12-10;10:00;mañana;"1 × MATE ""CHICO""; LISO";QR;1000,5;1000,5;no;sí')
    expect(lineas[3]).toBe(';;;Total en Banco Uno (Titular Uno);;2000,5;;;')
  })
})
