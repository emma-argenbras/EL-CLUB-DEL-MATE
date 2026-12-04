import { describe, expect, it } from 'vitest'
import { plata } from './formato'
import { avisoDelRecargo, cuantoEntraDeCada100, nombreDelPlan, planAlElegirMedio, planesDe, planPorId, PLANES_DE_ENTRADA, recargoDe, recargoMinimo, type PlanTarjeta } from './tarjetas'

describe('las tarjetas y sus planes', () => {
  it('Consumax y Club del Este: 5 % en un pago y 15 % en tres (lo que dijo Emmanuel el 06/11)', () => {
    for (const tarjeta of ['Consumax', 'Club del Este']) {
      const planes = PLANES_DE_ENTRADA.filter((p) => p.tarjeta === tarjeta)
      expect(planes.map((p) => [p.cuotas, p.recargoPct])).toEqual([
        [1, 5],
        [3, 15],
      ])
    }
  })

  it('el recargo se redondea al peso y sin plan no hay recargo', () => {
    expect(recargoDe(10000, planPorId('consumax-3'))).toBe(1500)
    expect(recargoDe(12345, planPorId('club-del-este-1'))).toBe(617)
    expect(recargoDe(10000, planPorId('credito-1'))).toBe(0)
    expect(recargoDe(10000, null)).toBe(0)
  })

  it('al elegir débito queda puesto el débito; con crédito hay que elegir la tarjeta cada vez', () => {
    expect(planAlElegirMedio('DEBITO')).toBe('debito')
    expect(planAlElegirMedio('CREDITO')).toBeNull()
    expect(planAlElegirMedio('EFECTIVO')).toBeNull()
    expect(planesDe('CREDITO')).toHaveLength(5)
    expect(planesDe('TRANSFERENCIA')).toHaveLength(0)
  })

  it('el nombre que se ve al elegir', () => {
    expect(nombreDelPlan(planPorId('consumax-3')!)).toBe('Consumax 3 pagos')
    expect(nombreDelPlan(planPorId('debito')!)).toBe('Débito')
  })
})

// Porcentajes inventados: los del negocio los carga Sandra en la app.
describe('el recargo mínimo para no perder (COD-021)', () => {
  const plan = (recargoPct: number, comisionPct: number | null = null): PlanTarjeta => ({
    id: 'x', tarjeta: 'Tarjeta X', nombre: '3 pagos', medio: 'CREDITO', cuotas: 3, recargoPct, comisionPct,
  })

  it('es lo de la procesadora sobre lo que queda: c / (100 − c) × 100', () => {
    expect(recargoMinimo(20)).toBe(25)
    expect(recargoMinimo(50)).toBe(100)
    expect(recargoMinimo(0)).toBe(0)
  })

  it('se redondea para arriba al décimo: con un décimo menos ya no alcanza', () => {
    expect(recargoMinimo(10)).toBe(11.2) // 11,11…
    expect(recargoMinimo(12.5)).toBe(14.3) // 14,285…
    expect(cuantoEntraDeCada100(plan(11.1, 10))).toBeLessThan(100)
    expect(cuantoEntraDeCada100(plan(11.2, 10))).toBeGreaterThanOrEqual(100)
    // Un mínimo justo no salta al décimo siguiente por la coma flotante (220 da 220,00…05).
    expect(recargoMinimo(68.75)).toBe(220)
  })

  it('sin lo de la procesadora cargado (o con un número roto) no hay mínimo ni aviso', () => {
    for (const c of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1, 100]) {
      expect(recargoMinimo(c)).toBeNull()
      expect(cuantoEntraDeCada100({ recargoPct: 10, comisionPct: c })).toBeNull()
    }
    expect(avisoDelRecargo(plan(10))).toBeNull()
  })

  it('cuánto entra de cada $ 100: la procesadora se queda su parte del total, recargo incluido', () => {
    expect(cuantoEntraDeCada100(plan(10, 10))).toBeCloseTo(99)
    expect(cuantoEntraDeCada100(plan(25, 20))).toBeCloseTo(100)
    expect(cuantoEntraDeCada100(plan(0, 5))).toBeCloseTo(95)
  })

  it('avisa si el recargo no alcanza, con cuánto entra y el mínimo', () => {
    expect(avisoDelRecargo(plan(10, 10))).toEqual({
      tipo: 'pierde',
      texto:
        `«Tarjeta X 3 pagos»: con 10,0 % de recargo el local cobra menos que el precio de lista (de cada $ 100 del precio de lista le entran ${plata(99, true)}). Para no perder, el recargo tiene que ser por lo menos 11,2 %.`,
    })
  })

  it('justo en el mínimo, o arriba, no avisa', () => {
    expect(avisoDelRecargo(plan(25, 20))).toBeNull()
    expect(avisoDelRecargo(plan(11.2, 10))).toBeNull()
    expect(avisoDelRecargo(plan(30, 20))).toBeNull()
  })

  it('un plan sin recargo no es un error: dice que lo de la procesadora lo pone el local', () => {
    expect(avisoDelRecargo({ ...plan(0, 5), tarjeta: 'Débito', nombre: 'débito', medio: 'DEBITO', cuotas: 1 })).toEqual({
      tipo: 'sin-recargo',
      texto: `«Débito» no tiene recargo: lo de la procesadora lo pone el local (de cada $ 100 del precio de lista le entran ${plata(95, true)}).`,
    })
    expect(avisoDelRecargo(plan(0, 0))).toBeNull()
  })
})
