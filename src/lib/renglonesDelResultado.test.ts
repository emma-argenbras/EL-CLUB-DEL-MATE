import { describe, expect, it } from 'vitest'
import type { Movimiento, Venta } from '../db/db'
import { porcentajeParaEstimar, resumirAnio, resumirMes, type OpcionesDelMes } from './calculos'
import { loQueCubreElMargen, renglonesDelResultado } from './renglonesDelResultado'
import type { PlanTarjeta } from './tarjetas'

// Montos y porcentajes inventados.
const venta = (id: string, fecha: string, total: number, costo: number, pagos: Venta['pagos']): Venta => ({
  id, jornadaId: 'j', fecha, hora: '10:00', codigo: id, descripcion: 'MATE', cantidad: 1, precioUnitario: total,
  costoUnitario: costo, medioPago: pagos![0].medio, total, vendedor: null, pagos,
})
const gasto = (id: string, fecha: string, categoria: string, monto: number, esVariable: boolean): Movimiento => ({
  id, fecha, tipo: 'GASTO_CAJA_GRANDE', concepto: categoria, monto, categoria: categoria as Movimiento['categoria'], jornadaId: null, esVariable,
})
const plan = (id: string, tarjeta: string, nombre: string, cuotas: number, comisionPct: number | null, medio: PlanTarjeta['medio'] = 'CREDITO'): PlanTarjeta => ({
  id, tarjeta, nombre, medio, cuotas, recargoPct: 0, comisionPct,
})
const PLANES = [
  plan('d', 'Débito', 'débito', 1, 2, 'DEBITO'),
  plan('c1', 'Consumax', '1 pago', 1, 5),
  plan('c3', 'Consumax', '3 pagos', 3, 15),
  // Una promo con las mismas cuotas y otro %: el plan exacto es el que vale.
  plan('c3p', 'Consumax', '3 pagos promo', 3, 12),
  plan('e1', 'Club del Este', '1 pago', 1, 6),
  plan('e3', 'Club del Este', '3 pagos', 3, null),
]

/** Partiendo de las ventas, cada «resta» baja: tiene que dar el subtotal y el total que se ven. */
function cierra(r: ReturnType<typeof resumirMes>, periodo: 'mes' | 'año') {
  let corrido = r.ventasTotales
  for (const x of renglonesDelResultado(r, periodo)) {
    if (x.tipo === 'resta') corrido -= x.monto
    else expect(x.monto).toBe(corrido)
  }
  return corrido
}

describe('Por mes y Por año muestran lo mismo, y los renglones suman el resultado (COD-057)', () => {
  const ventas = [
    venta('a', '2026-11-10', 10000, 4000, [{ medio: 'EFECTIVO', monto: 10000 }]),
    venta('b', '2026-11-12', 6000, 2000, [{ medio: 'CREDITO', monto: 6000, tarjeta: 'Consumax', plan: '3 pagos', cuotas: 3, comisionPct: 15 }]),
    venta('c', '2026-12-02', 4000, 1000, [{ medio: 'CREDITO', monto: 4000, tarjeta: 'Consumax', plan: '1 pago', cuotas: 1 }]),
    venta('d', '2026-12-03', 2000, 500, [{ medio: 'QR', monto: 2000, cuenta: 'banco' }]),
    venta('e', '2026-12-04', 3000, 1000, [{ medio: 'CREDITO', monto: 3000, tarjeta: 'Club del Este', plan: '3 pagos', cuotas: 3 }]),
  ]
  const movimientos = [
    gasto('g1', '2026-11-05', 'ALQUILER', 3000, false),
    gasto('g2', '2026-12-05', 'OTROS', 500, true),
    gasto('g3', '2026-12-06', 'RETIRO SOCIOS', 1000, false),
    gasto('g4', '2026-12-07', 'PROVEEDORES', 2000, true),
  ]
  const opciones: OpcionesDelMes = { planes: PLANES, cuentasConImpuesto: new Set(['banco']) }

  it('en cada mes y en el año, lo que se ve suma el resultado', () => {
    const dic = resumirMes(ventas.filter((v) => v.fecha.startsWith('2026-12')), movimientos.filter((m) => m.fecha.startsWith('2026-12')), opciones)
    expect(cierra(dic, 'mes')).toBe(dic.resultado)
    // Las estimadas se ven y restan: sin ese renglón no cerraría.
    expect(renglonesDelResultado(dic, 'mes').map((x) => x.clave)).toContain('estimadas')
    const anual = resumirAnio('2026', ventas, movimientos, '2026-12-18', opciones)
    expect(cierra(anual.total, 'año')).toBe(anual.total.resultado)
    for (const m of anual.meses) expect(cierra(m, 'año')).toBe(m.resultado)
  })

  it('el resultado de cada mes en Por año es el mismo número que da Por mes', () => {
    const anual = resumirAnio('2026', ventas, movimientos, '2026-12-18', opciones)
    for (const m of anual.meses) {
      const porMes = resumirMes(ventas.filter((v) => v.fecha.startsWith(m.mes)), movimientos.filter((x) => x.fecha.startsWith(m.mes)), opciones)
      expect(m.resultado).toBe(porMes.resultado)
      expect(m.despuesDeRetiros).toBe(porMes.despuesDeRetiros)
    }
  })

  it('un renglón que no resta no se ve; las comisiones sí, si hubo cobros con tarjeta aunque den cero', () => {
    const soloEfectivo = resumirMes([ventas[0]], [])
    expect(renglonesDelResultado(soloEfectivo, 'mes').map((x) => x.clave)).toEqual(['costo', 'variables', 'margen', 'fijos', 'resultado'])
    const sinPct = resumirMes([ventas[4]], [], { planes: PLANES })
    expect(renglonesDelResultado(sinPct, 'mes').map((x) => x.clave)).toContain('comisiones')
    expect(loQueCubreElMargen(soloEfectivo)).toBe('los gastos fijos')
    expect(loQueCubreElMargen(resumirMes(ventas, [], opciones))).toBe('las comisiones de tarjeta, el impuesto y los gastos fijos')
  })
})

describe('las comisiones de los cobros viejos, estimadas con el % de hoy (COD-058)', () => {
  it('el % de su plan; si el plan ya no está, el de su tarjeta con esas cuotas; sin tarjeta, el de su medio', () => {
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Consumax', plan: '3 pagos', cuotas: 3 }, PLANES)).toBe(15)
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'consumax ', plan: '3 PAGOS', cuotas: 3 }, PLANES)).toBe(15)
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Consumax', plan: '3 pagos promo', cuotas: 3 }, PLANES)).toBe(12)
    // Un plan que se renombró: el de la tarjeta con las mismas cuotas, si es uno solo.
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Club del Este', plan: '1 cuota (viejo)', cuotas: 1 }, PLANES)).toBe(6)
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Consumax', plan: '3 cuotas viejo', cuotas: 3 }, PLANES)).toBeNull()
    // Un débito de antes de los planes: el del débito.
    expect(porcentajeParaEstimar({ medio: 'DEBITO' }, PLANES)).toBe(2)
  })

  it('sin % cargado, o con dos posibles, no se estima', () => {
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Club del Este', plan: '3 pagos', cuotas: 3 }, PLANES)).toBeNull()
    // Un crédito de antes de los planes: dos tarjetas con distinto % en 1 pago.
    expect(porcentajeParaEstimar({ medio: 'CREDITO' }, PLANES)).toBeNull()
    expect(porcentajeParaEstimar({ medio: 'CREDITO', tarjeta: 'Otra', plan: '1 pago', cuotas: 1 }, PLANES)).toBeNull()
    expect(porcentajeParaEstimar({ medio: 'DEBITO' }, [])).toBeNull()
  })

  it('resta aparte, y los que no se pueden estimar se siguen contando', () => {
    const r = resumirMes(
      [
        venta('g', '2026-12-01', 10000, 0, [{ medio: 'CREDITO', monto: 10000, tarjeta: 'Consumax', plan: '1 pago', cuotas: 1, comisionPct: 4 }]),
        venta('v', '2026-12-01', 4000, 0, [{ medio: 'CREDITO', monto: 4000, tarjeta: 'Consumax', plan: '1 pago', cuotas: 1 }]),
        venta('n', '2026-12-01', 3000, 0, [{ medio: 'CREDITO', monto: 3000, tarjeta: 'Club del Este', plan: '3 pagos', cuotas: 3 }]),
      ],
      [],
      { planes: PLANES },
    )
    // La guardada (4 %) no se reemplaza por la de hoy (5 %).
    expect(r.comisionesTarjeta).toBe(400)
    expect(r.comisionesEstimadas).toBe(200)
    expect(r.cobrosEstimados).toBe(1)
    expect(r.cobrosSinComision).toBe(1)
    expect(r.montoSinComision).toBe(3000)
    expect(r.resultado).toBe(17000 - 400 - 200)
    // Sin los planes de hoy, no hay con qué estimar.
    expect(resumirMes([venta('v', '2026-12-01', 4000, 0, [{ medio: 'CREDITO', monto: 4000, tarjeta: 'Consumax', plan: '1 pago', cuotas: 1 }])], []).comisionesEstimadas).toBe(0)
  })
})
