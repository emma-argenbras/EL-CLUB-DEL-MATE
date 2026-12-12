import { describe, expect, it } from 'vitest'
import type { Arqueo, Jornada } from '../db/db'
import { arqueoParaCorregir, motivoDeLaApertura, problemaDeLaCorreccion, puedeCorregirApertura, turnoAnteriorCerrado } from './corregirApertura'
import { totalArqueo } from './calculos'

// Montos inventados.
const arqueo = (billetes: Record<string, number>, monedas = 0): Arqueo => ({ billetes, monedas })
const j = (id: string, fecha: string, turno: 'M' | 'T', estado: 'abierto' | 'cerrado', cierre: Arqueo | null = null) =>
  ({ id, fecha, turno, estado, arqueoCierre: cierre }) as Pick<Jornada, 'id' | 'fecha' | 'turno' | 'estado' | 'arqueoCierre'>

describe('corregir la apertura de un turno abierto (COD-030)', () => {
  it('al mando siempre con el turno abierto; los demás, mientras no tenga ventas ni egresos; cerrado, nadie', () => {
    expect(puedeCorregirApertura({ estado: 'abierto' }, true, true)).toBe(true)
    expect(puedeCorregirApertura({ estado: 'abierto' }, false, false)).toBe(true)
    expect(puedeCorregirApertura({ estado: 'abierto' }, false, true)).toBe(false)
    expect(puedeCorregirApertura({ estado: 'cerrado' }, true, false)).toBe(false)
  })

  it('arranca con el conteo de la apertura (o vacío) con todos los billetes', () => {
    const a = arqueoParaCorregir({ arqueoApertura: arqueo({ 1000: 3 }, 50) })
    expect(totalArqueo(a)).toBe(3050)
    expect(Object.keys(a.billetes).length).toBeGreaterThan(1)
    expect(totalArqueo(arqueoParaCorregir({ arqueoApertura: null }))).toBe(0)
  })

  it('el turno anterior cerrado: la mañana del mismo día para la tarde, o el último de antes', () => {
    const jornadas = [
      j('a', '2026-12-10', 'T', 'cerrado', arqueo({ 1000: 4 })),
      j('b', '2026-12-11', 'M', 'cerrado', arqueo({ 1000: 5 })),
      j('c', '2026-12-11', 'T', 'cerrado', null), // sin conteo: no sirve
      j('hoy-m', '2026-12-12', 'M', 'cerrado', arqueo({ 1000: 6 })),
      j('hoy-t', '2026-12-12', 'T', 'abierto'),
    ]
    expect(turnoAnteriorCerrado(jornadas, { id: 'hoy-t', fecha: '2026-12-12', turno: 'T' })).toMatchObject({ jornada: { id: 'hoy-m' }, cerroCon: 6000 })
    expect(turnoAnteriorCerrado(jornadas, { id: 'x', fecha: '2026-12-12', turno: 'M' })).toMatchObject({ jornada: { id: 'b' }, cerroCon: 5000 })
    expect(turnoAnteriorCerrado(jornadas, { id: 'y', fecha: '2026-12-10', turno: 'M' })).toBeNull()
  })

  it('pide motivo y que algo cambie', () => {
    const antes = arqueo({ 1000: 3 })
    expect(problemaDeLaCorreccion('', antes, arqueo({ 1000: 2 }))).toBe('Escribí el motivo: queda en el historial.')
    expect(problemaDeLaCorreccion('Gabi contó mal', antes, arqueo({ 1000: 3 }))).toBe('El conteo es el mismo que estaba: no hay nada para corregir.')
    expect(problemaDeLaCorreccion('Gabi contó mal', antes, arqueo({ 1000: 2 }))).toBeNull()
    // Mismo total con otros billetes también es una corrección.
    expect(problemaDeLaCorreccion('Gabi contó mal', antes, arqueo({ 500: 6 }))).toBeNull()
    expect(motivoDeLaApertura(' Gabi contó mal ', 3000, 2000, (n) => `$${n}`)).toBe('Apertura corregida: de $3000 a $2000. Motivo: Gabi contó mal')
  })
})
