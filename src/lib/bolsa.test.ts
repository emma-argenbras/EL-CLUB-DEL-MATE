import { describe, expect, it } from 'vitest'
import { CODIGO_RECARGO, type Movimiento, type Producto, type Venta } from '../db/db'
import { CATEGORIA_BOLSAS, conBolsa, costoConBolsa, costoDeLaBolsa, costoDeLaVenta, restaEnElResultado } from './bolsa'
import { desglosarGastos, precioAtrasado, precioSugerido, resumirJornada, resumirMes } from './calculos'
import { rentabilidadDelPrecio } from './rentabilidadDelPrecio'
import { auditar, type DatosAuditoria } from './auditoria'
import { cambiosDeCosto } from '../db/ingresoMercaderia'
import { preciosParaPoner } from '../db/revisarCostos'

// Montos inventados. La bolsa cuesta 300 por artículo.
const BOLSA = 300
const producto = (p: Partial<Producto>): Producto => ({
  codigo: 'M1', descripcion: 'MATE', proveedor: null, proveedorId: null, fechaCompra: '2026-11-20',
  precioCompra: 1000, rentabilidad: 1, precioVenta: 2300, fechaPrecioVenta: '2026-11-20', busqueda: 'm1 mate',
  stock: null, activo: true, ...p,
})
const venta = (v: Partial<Venta>): Venta => ({
  id: 'v', jornadaId: 'j', fecha: '2026-11-30', hora: '10:00', codigo: 'M1', descripcion: 'MATE', cantidad: 1,
  precioUnitario: 2300, costoUnitario: 1000, medioPago: 'EFECTIVO', total: 2300, vendedor: null, ...v,
})
const gasto = (m: Partial<Movimiento>): Movimiento => ({
  id: 'g', fecha: '2026-11-30', tipo: 'GASTO_CAJA_GRANDE', concepto: 'Algo', monto: 1000, categoria: 'OTROS',
  jornadaId: null, esVariable: true, ...m,
})

describe('el costo de la bolsa (COD-001)', () => {
  it('sin cargar, negativo o roto cuenta cero', () => {
    expect(costoDeLaBolsa(undefined)).toBe(0)
    expect(costoDeLaBolsa({ costoPorArticulo: null })).toBe(0)
    expect(costoDeLaBolsa({ costoPorArticulo: -5 })).toBe(0)
    expect(costoDeLaBolsa({ costoPorArticulo: Number.NaN })).toBe(0)
    expect(costoDeLaBolsa({ costoPorArticulo: BOLSA })).toBe(BOLSA)
  })

  it('cada renglón de venta guarda su bolsa; el recargo de tarjeta no, y sin bolsa cargada el renglón queda como siempre', () => {
    expect(conBolsa({ codigo: 'M1' }, BOLSA)).toEqual({ costoBolsa: BOLSA })
    expect(conBolsa({ codigo: CODIGO_RECARGO }, BOLSA)).toEqual({})
    expect(conBolsa({ codigo: 'M1' }, 0)).toEqual({})
  })

  it('lo que costó una venta es la mercadería más su bolsa, por unidad; sin costo no se sabe', () => {
    expect(costoDeLaVenta(venta({ cantidad: 2, costoBolsa: BOLSA }))).toBe(2 * (1000 + BOLSA))
    expect(costoDeLaVenta(venta({ cantidad: 2 }))).toBe(2000)
    expect(costoDeLaVenta(venta({ costoUnitario: null, costoBolsa: BOLSA }))).toBeNull()
    // La que vuelve en un cambio devuelve también su bolsa.
    expect(costoDeLaVenta(venta({ cantidad: -1, costoBolsa: BOLSA }))).toBe(-(1000 + BOLSA))
    expect(costoConBolsa(1000, BOLSA)).toBe(1300)
    expect(costoConBolsa(null, BOLSA)).toBeNull()
  })
})

describe('opción B: la bolsa sin margen', () => {
  it('el sugerido es costo × (1 + rentabilidad) + bolsa, sin rentabilidad sobre la bolsa', () => {
    expect(precioSugerido(producto({}), BOLSA)).toBe(2300) // 1000 × 2 + 300
    expect(precioSugerido(producto({}))).toBe(2000)
    // Redondea para arriba a la centena, con la bolsa adentro.
    expect(precioSugerido(producto({ precioCompra: 1010 }), BOLSA)).toBe(2400) // 2020 + 300 = 2320
  })

  it('el precio atrasado se mide contra ese mismo sugerido', () => {
    const p = producto({ precioVenta: 2000 })
    expect(precioAtrasado(p)).toBeNull()
    expect(precioAtrasado(p, BOLSA)).toEqual({ actual: 2000, sugerido: 2300, falta: 300 })
    expect(precioAtrasado(producto({ precioVenta: 2300 }), BOLSA)).toBeNull()
  })

  it('un precio escrito a mano da la rentabilidad sin contar la bolsa', () => {
    expect(rentabilidadDelPrecio(2300, 1000, BOLSA)).toBe(100)
    expect(rentabilidadDelPrecio(2300, 1000)).toBe(130)
    // Si con la bolsa el precio no supera el costo, no hay rentabilidad que poner.
    expect(rentabilidadDelPrecio(1200, 1000, BOLSA)).toBeNull()
  })

  it('el ingreso de mercadería y la planilla del proveedor proponen el precio con la bolsa', () => {
    const p = producto({ precioVenta: 2000 })
    const { todos } = cambiosDeCosto([{ producto: p, cantidad: 1, costoUnitario: 1000 }], [0], BOLSA)
    expect([todos[0].sugerido, todos[0].atrasado]).toEqual([2300, true])
    expect(cambiosDeCosto([{ producto: p, cantidad: 1, costoUnitario: 1000 }], [0])).toMatchObject({ todos: [{ sugerido: 2000, atrasado: false }] })
    expect(preciosParaPoner([{ producto: p, estado: 'al-dia' }], BOLSA)).toEqual([{ codigo: 'M1', descripcion: 'MATE', actual: 2000, sugerido: 2300 }])
    expect(preciosParaPoner([{ producto: p, estado: 'al-dia' }])).toEqual([])
  })

  it('el Panel avisa el precio atrasado contando la bolsa', () => {
    const datos = {
      productos: [producto({ precioVenta: 2000 })], proveedores: [], jornadas: [], ventas: [], movimientos: [],
      movimientosMesAnterior: [], ventasPorJornada: new Map(), movimientosPorJornada: new Map(), cuentaCorriente: [],
      estadoNube: 'sin-configurar', errorNube: null, ultimaSync: null, hoy: '2026-11-30', mes: '2026-11',
    } as unknown as DatosAuditoria
    const atrasado = (d: DatosAuditoria) => auditar(d).find((h) => h.id === 'productos-precio-atrasado')
    expect(atrasado(datos)).toBeUndefined()
    expect(atrasado({ ...datos, bolsa: BOLSA })?.cantidad).toBe(1)
  })
})

describe('en el resultado: la bolsa cuenta una sola vez', () => {
  const ventas = [venta({ id: 'a', cantidad: 2, total: 4600, costoBolsa: BOLSA }), venta({ id: 'b' })]

  it('el costo de lo vendido suma la bolsa de cada unidad, en el mes y en el turno', () => {
    expect(resumirMes(ventas, []).costoMercaderia).toBe(2 * 1300 + 1000)
    expect(resumirJornada(0, ventas, []).costoMercaderia).toBe(2 * 1300 + 1000)
  })

  it('las compras de bolsas no restan otra vez, ni en el resultado ni en el desglose de gastos', () => {
    const movs = [gasto({ id: 'g1', monto: 5000 }), gasto({ id: 'g2', monto: 9000, categoria: CATEGORIA_BOLSAS })]
    const r = resumirMes(ventas, movs)
    expect(r.gastosVariables).toBe(5000)
    expect(r.resultado).toBe(6900 - 3600 - 5000)
    expect(desglosarGastos(movs).total).toBe(5000)
    expect(restaEnElResultado({ categoria: 'OTROS' })).toBe(true)
    expect(restaEnElResultado({ categoria: CATEGORIA_BOLSAS })).toBe(false)
  })
})
