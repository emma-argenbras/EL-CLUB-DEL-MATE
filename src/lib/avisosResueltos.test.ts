import { describe, expect, it } from 'vitest'
import type { Jornada } from '../db/db'
import type { Hallazgo } from './auditoria'
import {
  cuandoSeResolvio,
  DIAS_DE_RESUELTOS,
  juntarResueltos,
  losQueSeFueron,
  MAXIMO_DE_RESUELTOS,
  seguirLosResueltos,
  vistosBuenosDelMes,
  type AvisoResuelto,
} from './avisosResueltos'

const aviso = (id: string, extra: Partial<Hallazgo> = {}): Hallazgo => ({
  id,
  modulo: 'productos',
  nivel: 'importante',
  titulo: `Aviso ${id}`,
  detalle: 'detalle con $ 1.000',
  comoSeResuelve: 'algo',
  ruta: '/productos',
  ...extra,
})

const AHORA = Date.parse('2026-11-28T15:00:00')

/** Un almacén como el del navegador, en memoria. */
function almacen() {
  const datos = new Map<string, string>()
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
  }
}

describe('los avisos que se fueron', () => {
  it('lo que estaba y ya no está se anota resuelto, con la hora en que se vio y sin saber quién', () => {
    const r = losQueSeFueron([{ id: 'a', titulo: 'Aviso a', modulo: 'caja', ruta: '/caja' }], [aviso('b')], AHORA)
    expect(r).toEqual([
      { id: 'a', titulo: 'Aviso a', modulo: 'caja', ruta: '/caja', cuando: AHORA, quien: null, como: 'Dejó de aparecer' },
    ])
  })

  it('si sigue (aunque con otra cantidad), no se resolvió', () => {
    const r = losQueSeFueron([{ id: 'a', titulo: '5 sin stock', modulo: 'productos', ruta: '/' }], [aviso('a', { titulo: '3 sin stock' })], AHORA)
    expect(r).toEqual([])
  })

  it('conserva para quién es: lo de un dueño no lo ve un empleado tampoco en Resueltas', () => {
    const [r] = losQueSeFueron([{ id: 'a', titulo: 't', modulo: 'gastos', ruta: '/', soloOwner: true, requiereSeccion: 'gastos' }], [], AHORA)
    expect([r.soloOwner, r.requiereSeccion]).toEqual([true, 'gastos'])
  })
})

describe('juntar lo resuelto', () => {
  const r = (id: string, cuando: number): AvisoResuelto => ({ id, titulo: id, modulo: 'caja', cuando, quien: null, como: 'x', ruta: '/' })

  it('lo que volvió a aparecer sale de Resueltas', () => {
    expect(juntarResueltos([r('a', AHORA - 1000)], [], [aviso('a')], AHORA)).toEqual([])
  })

  it('sin repetidos: queda el más reciente, y los más nuevos primero', () => {
    const lista = juntarResueltos([r('a', AHORA - 5000), r('b', AHORA - 3000)], [r('a', AHORA - 1000)], [], AHORA)
    expect(lista.map((x) => [x.id, x.cuando])).toEqual([['a', AHORA - 1000], ['b', AHORA - 3000]])
    // Aunque el más nuevo sea el que se leyó primero.
    expect(juntarResueltos([r('a', AHORA - 1000)], [r('a', AHORA - 5000)], [], AHORA).map((x) => x.cuando)).toEqual([AHORA - 1000])
  })

  it(`solo los últimos ${DIAS_DE_RESUELTOS} días, y ${MAXIMO_DE_RESUELTOS} como mucho`, () => {
    const viejo = r('viejo', AHORA - (DIAS_DE_RESUELTOS + 1) * 86_400_000)
    expect(juntarResueltos([viejo], [], [], AHORA)).toEqual([])
    const muchos = Array.from({ length: MAXIMO_DE_RESUELTOS + 5 }, (_, i) => r(`x${i}`, AHORA - i))
    expect(juntarResueltos(muchos, [], [], AHORA)).toHaveLength(MAXIMO_DE_RESUELTOS)
  })
})

describe('seguir lo resuelto en este aparato', () => {
  it('la primera vez no hay con qué comparar: no anota nada', () => {
    const a = almacen()
    expect(seguirLosResueltos([aviso('a')], AHORA, a)).toEqual([])
  })

  it('la vez siguiente, lo que se fue queda en Resueltas, y no se guarda el detalle (con plata) de ningún aviso', () => {
    const a = almacen()
    seguirLosResueltos([aviso('a'), aviso('b')], AHORA - 60_000, a)
    const resueltos = seguirLosResueltos([aviso('b')], AHORA, a)
    expect(resueltos.map((x) => x.id)).toEqual(['a'])
    expect([...a.datos.values()].join(' ')).not.toContain('$')
    // Y al abrir la app de nuevo sigue ahí.
    expect(seguirLosResueltos([aviso('b')], AHORA + 60_000, a).map((x) => x.id)).toEqual(['a'])
  })

  it('sin dónde guardar, o con algo roto guardado, la app sigue igual', () => {
    expect(seguirLosResueltos([aviso('a')], AHORA, null)).toEqual([])
    const roto = { getItem: () => '{no es json', setItem: () => { throw new Error('lleno') } }
    expect(seguirLosResueltos([aviso('a')], AHORA, roto)).toEqual([])
  })
})

describe('los vistos buenos de las diferencias de caja', () => {
  const turno = (extra: Partial<Jornada>): Jornada => ({
    id: 'j1', fecha: '2026-11-05', turno: 'M', estado: 'cerrado', cajaInicial: 0, arqueoApertura: null, arqueoCierre: null,
    notas: null, vendedor: null, horaApertura: null, horaCierre: null, ...extra,
  })

  it('con quién y cuándo, y en criollo cuánto sobró o faltó', () => {
    const vb = { por: 'e@x.com', porNombre: 'Emma', cuando: AHORA - 3600_000, comentario: null }
    const [r] = vistosBuenosDelMes([{ jornada: turno({ cierreAutorizado: vb }), diferencia: -1500 }])
    expect([r.id, r.quien, r.cuando, r.como, r.requiereSeccion]).toEqual(['visto-bueno-j1', 'Emma', AHORA - 3600_000, 'Visto bueno', 'caja'])
    expect(r.titulo).toMatch(/^Diferencia de caja del .+ a la mañana: faltaron \$/)
  })

  it('sin visto bueno, o sin diferencia, no es un resuelto', () => {
    const vb = { por: 'e@x.com', porNombre: 'Emma', cuando: AHORA, comentario: null }
    expect(vistosBuenosDelMes([{ jornada: turno({}), diferencia: 500 }])).toEqual([])
    expect(vistosBuenosDelMes([{ jornada: turno({ cierreAutorizado: vb }), diferencia: 0 }])).toEqual([])
  })
})

describe('cuándo se resolvió', () => {
  it('hoy y ayer con la hora; antes, el día', () => {
    expect(cuandoSeResolvio(Date.parse('2026-11-28T09:05:00'), AHORA)).toBe('hoy 9:05')
    expect(cuandoSeResolvio(Date.parse('2026-11-27T20:30:00'), AHORA)).toBe('ayer 20:30')
    expect(cuandoSeResolvio(Date.parse('2026-11-25T10:00:00'), AHORA)).toBe('25/11')
  })
})
