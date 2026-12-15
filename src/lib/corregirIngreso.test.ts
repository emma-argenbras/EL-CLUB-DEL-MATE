import { describe, expect, it } from 'vitest'
import type { ItemCompra, MovimientoProveedor } from '../db/db'
import { plata } from './formato'
import {
  compraAnterior,
  diferenciasDelIngreso,
  esLaCompraMasNueva,
  hayCambios,
  itemsDelIngreso,
  montoDeLaCompra,
  motivoDeLaCorreccion,
  preguntaDeLaCorreccion,
  problemaDeLaCorreccion,
  renglonEnPalabras,
  stockDespues,
  stockQueQuedaNegativo,
} from './corregirIngreso'

// Productos y montos inventados.
const item = (codigo: string, cantidad: number, costoUnitario: number, costoConFlete: number | null = null): ItemCompra => ({
  codigo, descripcion: `MATE ${codigo}`, cantidad, costoUnitario, costoConFlete,
})
const compra = (id: string, fecha: string, items: ItemCompra[], creadoEn = 0): MovimientoProveedor => ({
  id, proveedorId: 'prov', tipo: 'compra', fecha, monto: montoDeLaCompra(items), medioPago: null, items,
  notas: null, creadoEn,
})

describe('corregir un ingreso: qué cambia en cada producto (COD-033)', () => {
  it('solo los que cambian: cantidad, costo, los que se agregan y los que se sacan', () => {
    const viejos = [item('A', 10, 100), item('B', 5, 200), item('C', 3, 300), item('D', 1, 50)]
    const nuevos = [item('A', 12, 100), item('B', 5, 220), item('C', 3, 300), item('E', 4, 70)]
    expect(diferenciasDelIngreso(viejos, nuevos)).toEqual([
      { codigo: 'A', descripcion: 'MATE A', antes: { cantidad: 10, costo: 100 }, despues: { cantidad: 12, costo: 100 }, stock: 2 },
      { codigo: 'B', descripcion: 'MATE B', antes: { cantidad: 5, costo: 200 }, despues: { cantidad: 5, costo: 220 }, stock: 0 },
      { codigo: 'E', descripcion: 'MATE E', antes: null, despues: { cantidad: 4, costo: 70 }, stock: 4 },
      { codigo: 'D', descripcion: 'MATE D', antes: { cantidad: 1, costo: 50 }, despues: null, stock: -1 },
    ])
  })

  it('el costo que cuenta es el que queda en el producto: con flete, si vino con flete', () => {
    const d = diferenciasDelIngreso([item('A', 2, 100, 110)], [item('A', 2, 100, 120)])
    expect(d).toHaveLength(1)
    expect(d[0].antes!.costo).toBe(110)
    expect(d[0].despues!.costo).toBe(120)
  })

  it('un código repetido en la compra se suma', () => {
    const d = diferenciasDelIngreso([item('A', 2, 100), item('A', 3, 100)], [item('A', 4, 100)])
    expect(d[0].stock).toBe(-1)
  })

  it('arma los renglones como el ingreso: el costo con flete solo si hubo flete, y el monto sin flete', () => {
    const r = [{ codigo: 'A', descripcion: 'MATE A', cantidad: 2, costoUnitario: 100 }]
    expect(itemsDelIngreso(r, [15.555], 31.11)).toEqual([{ ...item('A', 2, 100), costoConFlete: 115.56 }])
    expect(itemsDelIngreso(r, [0], 0)[0].costoConFlete).toBeNull()
    expect(montoDeLaCompra([item('A', 3, 100.1), item('B', 1, 50)])).toBe(350.3)
  })

  it('cambia algo aunque los productos sean los mismos: fecha, comprobante, notas o flete', () => {
    const viejo = { fecha: '2026-12-10', comprobante: 'R-1', notas: null, flete: null }
    const igual = { fecha: '2026-12-10', comprobante: ' R-1 ', notas: '', flete: null }
    expect(hayCambios(viejo, igual, [])).toBe(false)
    expect(hayCambios(viejo, { ...igual, fecha: '2026-12-11' }, [])).toBe(true)
    expect(hayCambios(viejo, { ...igual, comprobante: 'R-2' }, [])).toBe(true)
    expect(hayCambios(viejo, { ...igual, notas: 'faltó una caja' }, [])).toBe(true)
    expect(hayCambios(viejo, { ...igual, flete: { monto: 500, criterio: 'costo', transportista: null } }, [])).toBe(true)
    expect(hayCambios(viejo, igual, diferenciasDelIngreso([item('A', 1, 1)], [item('A', 2, 1)]))).toBe(true)
  })

  it('el stock suma o resta la diferencia; sin stock cargado, solo una suma lo pone', () => {
    expect(stockDespues(8, 2)).toBe(10)
    expect(stockDespues(1, -3)).toBe(-2)
    expect(stockDespues(null, 4)).toBe(4)
    expect(stockDespues(null, -4)).toBeNull()
  })

  it('avisa los que quedarían negativos porque ya se vendió parte', () => {
    const d = diferenciasDelIngreso([item('A', 10, 100), item('B', 5, 100)], [item('A', 4, 100), item('B', 3, 100)])
    const stock = new Map([['A', 2], ['B', 9]])
    expect(stockQueQuedaNegativo(d, (c) => stock.get(c))).toEqual([{ codigo: 'A', descripcion: 'MATE A', queda: -4 }])
    expect(stockQueQuedaNegativo(d, () => null)).toEqual([])
  })
})

describe('corregir un ingreso: el costo, solo si es la compra más nueva', () => {
  const vieja = compra('c1', '2026-12-01', [item('A', 5, 90)], 1)
  const esta = compra('c2', '2026-12-05', [item('A', 5, 100), item('B', 1, 10)], 2)
  const mismoDiaDespues = compra('c3', '2026-12-05', [item('B', 2, 12)], 3)
  const masNueva = compra('c4', '2026-12-09', [item('A', 1, 110)], 4)

  it('otra compra posterior del producto (o del mismo día, cargada después) gana', () => {
    expect(esLaCompraMasNueva('A', esta, [vieja, esta, mismoDiaDespues])).toBe(true)
    expect(esLaCompraMasNueva('B', esta, [vieja, esta, mismoDiaDespues])).toBe(false)
    expect(esLaCompraMasNueva('A', esta, [vieja, esta, masNueva])).toBe(false)
    // Un pago o una compra sin ese producto no cuentan.
    expect(esLaCompraMasNueva('A', esta, [{ ...masNueva, tipo: 'pago' }, mismoDiaDespues])).toBe(true)
  })

  it('al sacar un producto, el costo vuelve al de su compra anterior', () => {
    expect(compraAnterior('A', 'c2', [vieja, esta])).toEqual({ fecha: '2026-12-01', costo: 90 })
    expect(compraAnterior('B', 'c2', [vieja, esta])).toBeNull()
    expect(compraAnterior('A', 'c2', [vieja, esta, masNueva])).toEqual({ fecha: '2026-12-09', costo: 110 })
  })
})

describe('corregir un ingreso: lo que se lee', () => {
  const d = diferenciasDelIngreso(
    [item('A', 10, 100), item('B', 5, 200), item('D', 1, 50)],
    [item('A', 12, 100), item('B', 5, 220), item('E', 1, 70)],
  )

  it('cada producto en criollo', () => {
    expect(d.map(renglonEnPalabras)).toEqual([
      'MATE A: 10 → 12 unidades',
      `MATE B: ${plata(200)} → ${plata(220)} c/u`,
      `MATE E: se agrega, 1 unidad a ${plata(70)}`,
      'MATE D: se saca (eran 1 unidad)',
    ])
  })

  it('pide motivo y que algo cambie', () => {
    expect(problemaDeLaCorreccion('', true)).toMatch(/motivo/)
    expect(problemaDeLaCorreccion('remito mal', false)).toBe('No cambiaste nada del ingreso.')
    expect(problemaDeLaCorreccion('remito mal', true)).toBeNull()
  })

  it('la pregunta dice cuántos productos toca, cuánto cambia la cuenta y qué queda negativo', () => {
    const p = preguntaDeLaCorreccion(d, 2050, 2370, [{ codigo: 'D', descripcion: 'MATE D', queda: -1 }])
    expect(p).toContain('Se ajustan 4 productos')
    expect(p).toContain('• MATE A: 10 → 12 unidades')
    expect(p).toContain(`La compra pasa de ${plata(2050)} a ${plata(2370)}`)
    expect(p).toContain('Queda en negativo el stock de MATE D (-1). Se guarda igual.')
    expect(p.endsWith('¿Guardar la corrección?')).toBe(true)
    const solo = preguntaDeLaCorreccion(d.slice(0, 1), 100, 100, [])
    expect(solo).toContain('Se ajusta 1 producto')
    expect(solo).not.toContain('cuenta corriente')
    expect(solo).not.toContain('negativo')
  })

  it('el motivo del historial dice qué ingreso, por qué y qué cambió', () => {
    expect(motivoDeLaCorreccion('TITO MATES', { fecha: '2026-12-05', comprobante: 'R-7' }, ' llegaron 12 ', d.slice(0, 1), 1000, 1200)).toBe(
      `Corrección del ingreso de TITO MATES del 05/12/2026 (R-7): llegaron 12. MATE A: 10 → 12 unidades; cuenta corriente ${plata(1000)} → ${plata(1200)}`,
    )
    expect(motivoDeLaCorreccion('TITO MATES', { fecha: '2026-12-05', comprobante: null }, 'fecha mal', [], 1000, 1000)).toBe(
      'Corrección del ingreso de TITO MATES del 05/12/2026: fecha mal',
    )
  })
})
