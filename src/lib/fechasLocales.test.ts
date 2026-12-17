import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { esCierreTardio } from './calculos'
import { fechaLocalISO, hoyISO } from './formato'

/**
 * «Hoy» en la hora del local, no en UTC (16/12, COD-036). Desde las 21:00
 * de Argentina en UTC ya es el día siguiente: un cierre de la tarde hecho
 * por una empleada a las 21:05 salía como cierre tardío y le pedía permiso.
 */
describe('a las 21:30 de Argentina sigue siendo hoy (COD-036)', () => {
  let antes: string | undefined
  beforeEach(() => {
    antes = process.env.TZ
    process.env.TZ = 'America/Argentina/Cordoba'
    vi.useFakeTimers()
    // 17/12 00:30 en UTC = 16/12 21:30 en Argentina.
    vi.setSystemTime(new Date('2026-12-17T00:30:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    process.env.TZ = antes
  })

  it('hoy y la fecha de un instante salen de la hora del aparato', () => {
    expect(hoyISO()).toBe('2026-12-16')
    expect(fechaLocalISO(new Date())).toBe('2026-12-16')
    expect(fechaLocalISO(Date.now())).toBe('2026-12-16')
    expect(fechaLocalISO(new Date('2026-12-16T03:10:00Z'))).toBe('2026-12-16')
    expect(fechaLocalISO(new Date('2026-12-16T02:59:00Z'))).toBe('2026-12-15')
  })

  it('la empleada que cierra la tarde a las 21:30 no tiene que pedir permiso', () => {
    expect(esCierreTardio({ fecha: '2026-12-16', turno: 'T' }, [{ turno: 'M' }, { turno: 'T' }])).toBe(false)
    // El de ayer, sí.
    expect(esCierreTardio({ fecha: '2026-12-15', turno: 'T' }, [])).toBe(true)
  })
})

/** Los archivos del código (sin las pruebas). */
function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n)
    if (statSync(ruta).isDirectory()) return archivos(ruta)
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [ruta] : []
  })
}

describe('ninguna fecha en UTC en el código (COD-036)', () => {
  it('no hay «toISOString().slice(0, …)» salvo los marcados «UTC a propósito»', () => {
    const raiz = join(__dirname, '..')
    const encontrados: string[] = []
    for (const ruta of archivos(raiz)) {
      readFileSync(ruta, 'utf8')
        .split('\n')
        .forEach((linea, i) => {
          const esComentario = /^\s*(\*|\/\/)/.test(linea)
          if (/toISOString\(\)\s*\.slice\(0/.test(linea) && !esComentario && !linea.includes('UTC a propósito')) {
            encontrados.push(`${ruta.slice(raiz.length + 1)}:${i + 1}`)
          }
        })
    }
    expect(encontrados).toEqual([])
  })
})
