import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CODIGO_RECARGO, db, engancharAutor, historialAlDia, type Producto } from '../db/db'
import { armarTicket, type RenglonTicket } from '../db/ticket'
import { armarCambio } from '../db/cambioProducto'
import { guardarCostoDeBolsa, leerBolsa } from '../db/configuracion'
import { cambiosDeCosto } from '../db/ingresoMercaderia'
import { preciosParaPoner } from '../db/revisarCostos'
import { auditar, type DatosAuditoria } from './auditoria'
import { bolsaDe, conBolsa, cuantosSinBolsa, llevaLaBolsa, reglaDeLaBolsa, type ReglaDeBolsa } from './bolsa'
import { perdidaPorUnidad, precioAtrasado, precioBajoCosto, precioSugerido } from './calculos'
import { comoSeLee, ETIQUETA_CAMPO } from './historialLegible'
import { planDePrecios } from './preciosPorRentabilidad'

// COD-069 (24/12): los productos baratos van sin bolsa de regalo. Montos
// inventados: la bolsa cuesta 300 y no la llevan los de menos de 1.500.
const REGLA: ReglaDeBolsa = { costo: 300, sinBolsaDebajoDe: 1500 }
const producto = (p: Partial<Producto>): Producto => ({
  codigo: 'M1', descripcion: 'MATE', proveedor: null, proveedorId: null, fechaCompra: '2026-12-20',
  precioCompra: 1000, rentabilidad: 1, precioVenta: 2300, fechaPrecioVenta: '2026-12-20', busqueda: 'm1 mate',
  stock: null, activo: true, ...p,
})
// Una bombilla barata: con la bolsa pierde plata (800 + 300 > 1.000); sin la bolsa, no.
const BARATO = producto({ codigo: 'B1', descripcion: 'BOMBILLA', precioCompra: 800, rentabilidad: 0.25, precioVenta: 1000 })
const CARO = producto({})
const renglon = (p: Producto, cantidad = 1): RenglonTicket => ({ producto: p, descripcion: p.descripcion, cantidad, precioUnitario: p.precioVenta! })

describe('qué productos llevan la bolsa (COD-069)', () => {
  it('por el monto de Ajustes, contra el precio de lista; la ficha manda', () => {
    expect(llevaLaBolsa(BARATO, REGLA)).toEqual({ lleva: false, porque: 'monto' })
    expect(llevaLaBolsa(CARO, REGLA)).toEqual({ lleva: true, porque: 'monto' })
    // «De menos de»: el que vale justo eso la lleva.
    expect(bolsaDe(producto({ precioVenta: 1500 }), REGLA)).toBe(300)
    expect(bolsaDe(producto({ precioVenta: 1499 }), REGLA)).toBe(0)
    // Sin precio, la lleva (como antes).
    expect(bolsaDe(producto({ precioVenta: null }), REGLA)).toBe(300)
    // La ficha: «no» en uno caro, «sí» en uno barato.
    expect(bolsaDe({ ...CARO, llevaBolsa: 'no' }, REGLA)).toBe(0)
    expect(llevaLaBolsa({ ...CARO, llevaBolsa: 'no' }, REGLA)).toEqual({ lleva: false, porque: 'ficha' })
    expect(bolsaDe({ ...BARATO, llevaBolsa: 'si' }, REGLA)).toBe(300)
    // Sin monto cargado, todos la llevan; sin costo, ninguno suma.
    expect(bolsaDe(BARATO, { costo: 300, sinBolsaDebajoDe: 0 })).toBe(300)
    expect(llevaLaBolsa(BARATO, { costo: 300, sinBolsaDebajoDe: 0 })).toEqual({ lleva: true, porque: null })
    expect(bolsaDe(CARO, { costo: 0, sinBolsaDebajoDe: 1500 })).toBe(0)
    // Con solo el costo (como antes del 24/12), la ficha igual manda.
    expect(bolsaDe(BARATO, 300)).toBe(300)
    expect(bolsaDe({ ...CARO, llevaBolsa: 'no' }, 300)).toBe(0)
  })

  it('se lee de Ajustes; vacío, cero o negativo es «todos la llevan»', () => {
    expect(reglaDeLaBolsa({ costoPorArticulo: 300, sinBolsaDebajoDe: 1500 })).toEqual(REGLA)
    expect(reglaDeLaBolsa({ costoPorArticulo: 300, sinBolsaDebajoDe: null })).toEqual({ costo: 300, sinBolsaDebajoDe: 0 })
    expect(reglaDeLaBolsa({ costoPorArticulo: 300, sinBolsaDebajoDe: -5 })).toEqual({ costo: 300, sinBolsaDebajoDe: 0 })
    expect(reglaDeLaBolsa(undefined)).toEqual({ costo: 0, sinBolsaDebajoDe: 0 })
  })

  it('Ajustes cuenta cuántos quedan sin bolsa, por el monto y por la ficha; los archivados no', () => {
    const lista = [BARATO, CARO, { ...CARO, codigo: 'M2', llevaBolsa: 'no' as const }, { ...BARATO, codigo: 'B2', llevaBolsa: 'si' as const }, { ...BARATO, codigo: 'B3', archivado: true }]
    expect(cuantosSinBolsa(lista, REGLA)).toEqual({ porMonto: 1, porFicha: 1, total: 2 })
    expect(cuantosSinBolsa(lista, { costo: 300, sinBolsaDebajoDe: 0 })).toEqual({ porMonto: 0, porFicha: 1, total: 1 })
  })
})

describe('el que no la lleva cuenta 0 en todo (COD-069)', () => {
  const JORNADA = { id: 'j', fecha: '2026-12-24', vendedor: 'Gabriela' }

  it('la venta guarda la bolsa solo del que la lleva; el recargo tampoco', () => {
    expect(conBolsa(BARATO, REGLA)).toEqual({})
    expect(conBolsa(CARO, REGLA)).toEqual({ costoBolsa: 300 })
    expect(conBolsa({ codigo: CODIGO_RECARGO }, REGLA)).toEqual({})
    const filas = armarTicket(JORNADA, [renglon(BARATO, 2), renglon(CARO)], [{ medio: 'EFECTIVO', monto: 4300, planId: null, cuenta: null }], '10:00', { ticketId: 't', renglones: ['r0', 'r1'], recargos: [] }, REGLA)
    expect(filas.map((f) => [f.codigo, f.costoBolsa ?? null])).toEqual([['B1', null], ['M1', 300]])
  })

  it('en un cambio, igual: el barato que vuelve no devuelve bolsa', () => {
    const filas = armarCambio(JORNADA, { producto: BARATO, cantidad: 1, precioUnitario: 1000 }, { producto: CARO, cantidad: 1, precioUnitario: 2300 }, 'EFECTIVO', '10:00', { cambioId: 'c', vuelve: 'v', lleva: 'l' }, REGLA)
    expect(filas.map((f) => [f.codigo, f.cantidad, f.costoBolsa ?? null])).toEqual([['B1', -1, null], ['M1', 1, 300]])
  })

  it('el aviso de bajo costo, la pérdida, el sugerido y el precio atrasado', () => {
    expect(precioBajoCosto(BARATO, 300)).toBe(true)
    expect(precioBajoCosto(BARATO, REGLA)).toBe(false)
    expect(precioBajoCosto({ ...BARATO, llevaBolsa: 'si' }, REGLA)).toBe(true)
    expect(perdidaPorUnidad({ ...BARATO, llevaBolsa: 'si' }, REGLA)).toBe(100)
    expect(perdidaPorUnidad(BARATO, REGLA)).toBe(0)
    // El sugerido del barato va sin bolsa: 800 × 1,25 = 1.000.
    expect(precioSugerido(BARATO, REGLA)).toBe(1000)
    expect(precioSugerido(BARATO, 300)).toBe(1300)
    expect(precioSugerido(CARO, REGLA)).toBe(2300)
    expect(precioAtrasado(BARATO, REGLA)).toBeNull()
    expect(precioAtrasado(BARATO, 300)).toEqual({ actual: 1000, sugerido: 1300, falta: 300 })
  })

  it('el Panel no avisa al barato sin bolsa, y el texto lo dice', () => {
    const datos = {
      productos: [BARATO], proveedores: [], jornadas: [], ventas: [], movimientos: [],
      movimientosMesAnterior: [], ventasPorJornada: new Map(), movimientosPorJornada: new Map(), cuentaCorriente: [],
      estadoNube: 'sin-configurar', errorNube: null, ultimaSync: null, hoy: '2026-12-24', mes: '2026-12',
    } as unknown as DatosAuditoria
    const bajo = (d: DatosAuditoria) => auditar(d).find((h) => h.id === 'productos-bajo-costo')
    expect(bajo({ ...datos, bolsa: 300 })?.cantidad).toBe(1)
    expect(bajo({ ...datos, bolsa: REGLA })).toBeUndefined()
    const conFicha = bajo({ ...datos, productos: [{ ...BARATO, llevaBolsa: 'si' }], bolsa: REGLA })
    expect(conFicha?.cantidad).toBe(1)
    expect(conFicha?.detalle).toMatch(/contando la bolsa de regalo de \$\s?300 en los que la llevan/)
  })

  it('el ingreso de mercadería, la revisión de costos y los precios por rentabilidad', () => {
    const { todos } = cambiosDeCosto([{ producto: BARATO, cantidad: 1, costoUnitario: 800 }], [0], REGLA)
    expect([todos[0].sugerido, todos[0].atrasado]).toEqual([1000, false])
    expect(preciosParaPoner([{ producto: BARATO, estado: 'al-dia' }], REGLA)).toEqual([])
    expect(preciosParaPoner([{ producto: BARATO, estado: 'al-dia' }], 300)).toHaveLength(1)
    const plan = planDePrecios([BARATO, CARO], 1, REGLA)
    // Con rentabilidad 100 %: el barato 1.600 (sin bolsa), el caro 2.300 (con).
    expect([...plan.suben, ...plan.bajarian].map((c) => [c.codigo, c.nuevo])).toEqual([['B1', 1600]])
    expect(plan.iguales).toBe(1)
  })
})

describe('el monto de los productos sin bolsa, en Ajustes (COD-069)', () => {
  beforeEach(async () => {
    await db.configuracion.clear()
    await historialAlDia()
    await db.historial.clear()
    engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  })

  it('se guarda con el costo; sin decirlo queda; 0 lo saca; queda en el historial', async () => {
    await guardarCostoDeBolsa(300, '2026-12-20', 1500)
    expect(await leerBolsa()).toEqual(REGLA)
    await guardarCostoDeBolsa(300, '2026-12-21')
    expect(await leerBolsa()).toEqual(REGLA)
    // Cambiar solo el monto no mueve «Rige desde», que es del costo.
    await guardarCostoDeBolsa(300, '2026-12-24', 1200)
    const doc = await db.configuracion.get('bolsa-de-regalo')
    expect([doc?.sinBolsaDebajoDe, doc?.desde]).toEqual([1200, '2026-12-20'])
    const cambio = await db.historial.filter((h) => h.tabla === 'configuracion' && h.campo === 'sinBolsaDebajoDe').toArray()
    expect(cambio.map((h) => [h.valorAnterior, h.valorNuevo])).toEqual([[1500, 1200]])
    expect(ETIQUETA_CAMPO.sinBolsaDebajoDe).toMatch(/sin bolsa/)
    expect(comoSeLee(1200, 'sinBolsaDebajoDe')).toMatch(/^\$\s?1\.200$/)
    await guardarCostoDeBolsa(300, '2026-12-24', 0)
    expect(await leerBolsa()).toEqual({ costo: 300, sinBolsaDebajoDe: 0 })
    // Se guarda vacío, como un campo sin cargar.
    expect((await db.configuracion.get('bolsa-de-regalo'))?.sinBolsaDebajoDe).toBeNull()
    await expect(guardarCostoDeBolsa(300, '2026-12-24', -1)).rejects.toThrow(/sin bolsa/)
  })

  it('lo de la ficha se lee en el historial', () => {
    expect(ETIQUETA_CAMPO.llevaBolsa).toBe('lleva bolsa de regalo')
    expect([comoSeLee('si', 'llevaBolsa'), comoSeLee('no', 'llevaBolsa'), comoSeLee(null, 'llevaBolsa')]).toEqual(['sí', 'no', 'según el monto'])
  })
})
