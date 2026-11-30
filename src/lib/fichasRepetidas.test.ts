import { describe, expect, it } from 'vitest'
import type { Proveedor } from '../db/db'
import { planDeRepetidas, planDeUnionDeRepetidas, quedaEntreVacias } from './fichasRepetidas'
import { idDeProveedor } from './idProveedor'

const prov = (id: string, nombre: string): Proveedor => ({ id, nombre, contacto: null, notas: null, activo: true })
const prod = (proveedorId: string | null) => ({ proveedorId })
const mov = (proveedorId: string) => ({ proveedorId })

describe('las fichas de proveedor repetidas', () => {
  it('una ficha vacía con el mismo nombre exacto que otra que tiene datos se une a esa', () => {
    const plan = planDeRepetidas(
      [prov('hugo-1', 'HUGO'), prov('hugo-2', 'HUGO '), prov('ana', 'ANA')],
      [prod('hugo-1'), prod('hugo-1'), prod('ana')],
      [],
    )
    expect(plan.vacias.map((r) => `${r.vacia.id}→${r.gemela.proveedor.id}:${r.gemela.productos}`)).toEqual(['hugo-2→hugo-1:2'])
    expect(plan.aMano).toEqual([])
  })

  it('la gemela puede tener solo compras o pagos, sin productos', () => {
    const plan = planDeRepetidas([prov('a', 'ARANDU'), prov('b', 'ARANDU')], [], [mov('b'), mov('b')])
    expect(plan.vacias.map((r) => `${r.vacia.id}→${r.gemela.proveedor.id}:${r.gemela.movimientos}`)).toEqual(['a→b:2'])
  })

  it('si dos del mismo nombre tienen datos, el grupo entero va a mano (con la vacía también)', () => {
    const plan = planDeRepetidas(
      [prov('h1', 'HUGO-LA ENTRERRIANA'), prov('h2', 'HUGO-LA ENTRERRIANA'), prov('h3', 'HUGO-LA ENTRERRIANA')],
      [prod('h2'), prod('h1'), prod('h1')],
      [mov('h2')],
    )
    expect(plan.vacias).toEqual([])
    expect(plan.aMano).toHaveLength(1)
    expect(plan.aMano[0].fichas.map((f) => f.proveedor.id)).toEqual(['h1', 'h2', 'h3'])
  })

  it('si ninguna del nombre tiene datos (20/11), queda una y las demás se le unen en la misma pasada', () => {
    const plan = planDeRepetidas([prov('x1', 'XX'), prov('x2', 'XX'), prov('x3', 'XX')], [], [])
    expect(plan.vacias.map((r) => `${r.vacia.id}→${r.gemela.proveedor.id}:${r.todasVacias}`)).toEqual(['x2→x1:true', 'x3→x1:true'])
    // Las que tienen gemela con datos lo dicen al revés.
    const otra = planDeRepetidas([prov('a', 'ARANDU'), prov('b', 'ARANDU')], [prod('b')], [])
    expect(otra.vacias[0].todasVacias).toBe(false)
  })

  it('entre vacías queda la del id de su nombre; si no, la de más datos, la activa, la más vieja', () => {
    const id = idDeProveedor('LA YERBERA')
    const con = (p: Proveedor, extra: Partial<Proveedor>) => ({ ...p, ...extra })
    const a = prov('a-azar', 'LA YERBERA'), b = prov(id, 'LA YERBERA'), c = prov('c-azar', 'LA YERBERA')
    expect(quedaEntreVacias('LA YERBERA', [con(a, { contacto: '11 5555', ciudad: 'X' }), b, c]).id).toBe(id)
    expect(quedaEntreVacias('LA YERBERA', [a, con(c, { aliasCbu: 'la.yerbera' })]).id).toBe('c-azar')
    expect(quedaEntreVacias('LA YERBERA', [a, con(c, { alias: ['YERBERA'] })]).id).toBe('c-azar')
    expect(quedaEntreVacias('LA YERBERA', [a, con(c, { contacto: '   ' })]).id).toBe('a-azar') // un espacio no es un dato
    expect(quedaEntreVacias('LA YERBERA', [con(a, { activo: false }), c]).id).toBe('c-azar')
    expect(quedaEntreVacias('LA YERBERA', [con(a, { creadoEn: 200 }), con(c, { creadoEn: 100 })]).id).toBe('c-azar')
    expect(quedaEntreVacias('LA YERBERA', [con(a, { creadoEn: 200 }), c]).id).toBe('a-azar') // sin fecha, al final
    expect(quedaEntreVacias('LA YERBERA', [c, a]).id).toBe('a-azar')
  })

  it('los parecidos no son repetidos: SALDO y SALDOS, o con otra mayúscula', () => {
    const plan = planDeRepetidas([prov('s1', 'SALDO'), prov('s2', 'SALDOS'), prov('m1', 'Mohicano'), prov('m2', 'MOHICANO')], [prod('s1'), prod('m1')], [])
    expect(plan).toEqual({ vacias: [], aMano: [] })
  })

  it('varias vacías del mismo nombre van todas a la misma gemela, ordenadas por nombre', () => {
    const plan = planDeRepetidas(
      [prov('z2', 'ZETA'), prov('z1', 'ZETA'), prov('z3', 'ZETA'), prov('b1', 'BETA'), prov('b2', 'BETA')],
      [prod('z1'), prod('b2')],
      [],
    )
    expect(plan.vacias.map((r) => `${r.vacia.id}→${r.gemela.proveedor.id}`)).toEqual(['b1→b2', 'z2→z1', 'z3→z1'])
  })
})

describe('los proveedores repetidos para unir de una (30/11, COD-016)', () => {
  const compra = (proveedorId: string, monto: number) => ({ proveedorId, tipo: 'compra' as const, monto })
  const pago = (proveedorId: string, monto: number) => ({ proveedorId, tipo: 'pago' as const, monto })

  it('junta mayúsculas, acentos y espacios; queda la de más productos y dice el saldo de cada una', () => {
    const grupos = planDeUnionDeRepetidas(
      [prov('j1', 'José Sarmiento'), prov('j2', 'JOSE  SARMIENTO'), prov('ana', 'ANA'), prov('saldo', 'SALDO'), prov('saldos', 'SALDOS')],
      [prod('j2'), prod('j2'), prod('j1'), prod('saldo'), prod('saldos')],
      [compra('j1', 5000), pago('j1', 2000)],
    )
    expect(grupos.map((g) => [g.queda.proveedor.id, g.seUnen.map((f) => [f.proveedor.id, f.productos, f.compras, f.pagos, f.saldo])])).toEqual([
      ['j2', [['j1', 1, 1, 1, 3000]]],
    ])
  })

  it('si empatan en productos, queda la de más compras y pagos, y después la del número de su nombre', () => {
    const [g] = planDeUnionDeRepetidas([prov('x', 'LA FAMA'), prov('y', 'La Fama')], [prod('x'), prod('y')], [compra('y', 10)])
    expect(g.queda.proveedor.id).toBe('y')
    const id = idDeProveedor('LA FAMA')
    const [h] = planDeUnionDeRepetidas([prov('otra', 'LA FAMA'), prov(id, 'La Fama')], [prod('otra'), prod(id)], [])
    expect(h.queda.proveedor.id).toBe(id)
  })

  it('las vacías de nombre exacto que ya están en su tarjeta no aparecen dos veces', () => {
    const fichas = [prov('h1', 'HUGO'), prov('h2', 'HUGO'), prov('h3', 'Hugo')]
    const productos = [prod('h1'), prod('h3')]
    const vacias = new Set(planDeRepetidas(fichas, productos, []).vacias.map((r) => r.vacia.id))
    expect([...vacias]).toEqual(['h2'])
    expect(planDeUnionDeRepetidas(fichas, productos, [], vacias)[0].seUnen.map((f) => f.proveedor.id)).toEqual(['h3'])
  })
})

