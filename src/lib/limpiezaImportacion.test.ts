import { describe, expect, it } from 'vitest'
import type { Jornada, Movimiento, Venta } from '../db/db'
import { decidirGrupo, planDeLimpieza, preguntaDeLaLimpieza, resumenDelPlan, type CopiaDelTurno } from './limpiezaImportacion'
import { NOTA_DE_LA_IMPORTACION } from './turnosRepetidos'

// Montos inventados.
const jornada = (id: string, extra: Partial<Jornada> = {}): Jornada => ({
  id, fecha: '2026-08-10', turno: 'T', estado: 'cerrado', vendedor: null, cajaInicial: 1000, horaApertura: null, horaCierre: null,
  arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 2 }, monedas: 0 },
  notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: NOTA_DE_LA_IMPORTACION, ...extra,
}) as Jornada
const venta = (id: string, jornadaId: string, extra: Partial<Venta> = {}): Venta => ({
  id, jornadaId, fecha: '2026-08-10', hora: '', codigo: 'A', descripcion: 'MATE A', cantidad: 1, precioUnitario: 500,
  costoUnitario: 200, medioPago: 'EFECTIVO', total: 500, vendedor: null, ...extra,
}) as Venta
const egreso = (id: string, jornadaId: string, extra: Partial<Movimiento> = {}): Movimiento => ({
  id, jornadaId, tipo: 'EGRESO_CAJA', fecha: '2026-08-10', concepto: 'LIMPIEZA', monto: 100, categoria: 'OTROS', esVariable: true, ...extra,
}) as Movimiento
const copia = (id: string, ventas: Partial<Venta>[] = [{}, { codigo: 'B', total: 300, precioUnitario: 300 }], extra: Partial<Jornada> = {}, movimientos: Partial<Movimiento>[] = [{}]): CopiaDelTurno => ({
  jornada: jornada(id, extra),
  ventas: ventas.map((v, i) => venta(`${id}-v${i}`, id, v)),
  movimientos: movimientos.map((m, i) => egreso(`${id}-m${i}`, id, m)),
})

describe('limpieza de los turnos repetidos de la importación (COD-027)', () => {
  it('copias iguales: queda la de id más chico y se borran las otras', () => {
    const d = decidirGrupo([copia('c'), copia('a'), copia('b')])
    expect(d.tipo).toBe('iguales')
    if (d.tipo !== 'iguales') return
    expect(d.queda.jornada.id).toBe('a')
    expect(d.seBorran.map((c) => c.jornada.id)).toEqual(['c', 'b'])
  })

  it('el orden de las ventas y de las claves del conteo no importa', () => {
    const otra = copia('b', [{ codigo: 'B', total: 300, precioUnitario: 300 }, {}], { arqueoCierre: { monedas: 0, billetes: { 1000: 2 } } as Jornada['arqueoCierre'] })
    expect(decidirGrupo([copia('a'), otra]).tipo).toBe('iguales')
  })

  it('si no son iguales no se toca: otras ventas, otros movimientos u otro conteo', () => {
    expect(decidirGrupo([copia('a'), copia('b', [{}])])).toEqual({ tipo: 'distintas', porque: 'no tienen las mismas ventas' })
    expect(decidirGrupo([copia('a'), copia('b', [{}, { codigo: 'B', total: 350, precioUnitario: 350 }])])).toEqual({
      tipo: 'distintas',
      porque: 'tienen la misma cantidad de ventas, pero no son las mismas',
    })
    expect(decidirGrupo([copia('a'), copia('b', undefined, {}, [{ monto: 150 }])])).toEqual({ tipo: 'distintas', porque: 'no tienen los mismos movimientos de caja' })
    expect(decidirGrupo([copia('a'), copia('b', undefined, { cajaInicial: 2000 })])).toEqual({ tipo: 'distintas', porque: 'la caja inicial o el conteo no son los mismos' })
    expect(decidirGrupo([copia('a'), copia('b', [{}, { codigo: 'B', total: 300, precioUnitario: 300, medioPago: 'DEBITO' }])]).tipo).toBe('distintas')
  })

  it('si una se cargó desde la app, esa es la que queda', () => {
    const d = decidirGrupo([copia('a'), copia('z', undefined, { notas: null })])
    expect(d.tipo === 'iguales' && d.queda.jornada.id).toBe('z')
  })

  it('la lista: en orden de fecha, con cuánto se borra y la pregunta con los números', () => {
    const plan = planDeLimpieza([
      [copia('b', undefined, { fecha: '2026-08-11' }), copia('a', undefined, { fecha: '2026-08-11' })],
      [copia('x'), copia('y'), copia('w')],
      [copia('p'), copia('q', [{}])],
      [copia('solo')],
    ])
    expect(plan.map((g) => `${g.fecha} ${g.decision.tipo}`)).toEqual(['2026-08-10 iguales', '2026-08-10 distintas', '2026-08-11 iguales'])
    const r = resumenDelPlan(plan)
    expect(r).toEqual({ grupos: 2, turnos: 3, ventas: 6, movimientos: 3, plata: 2400, distintos: 1 })
    const pregunta = preguntaDeLaLimpieza(r, (n) => `$${n}`)
    expect(pregunta).toContain('Vas a borrar 3 turnos copia de la importación, con 6 ventas y 3 movimientos de caja ($2400')
    expect(pregunta).toContain('El que no es igual no se toca.')
    expect(preguntaDeLaLimpieza({ ...r, distintos: 2 }, (n) => `$${n}`)).toContain('Los 2 que no son iguales no se tocan.')
    expect(preguntaDeLaLimpieza({ ...r, distintos: 0 }, (n) => `$${n}`)).not.toContain('no se toca')
    expect(pregunta).toContain('«Limpieza de turnos repetidos de la importación»')
  })
})
