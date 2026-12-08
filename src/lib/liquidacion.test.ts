import { describe, expect, it } from 'vitest'
import type { Producto } from '../db/db'
import { precioAtrasado } from './calculos'
import {
  liquidacionTerminada,
  marcaDeLiquidacion,
  precioDeLiquidacion,
  precioParaCobrar,
  precioParaElCampo,
  problemaDeLaLiquidacion,
  vendidoEnLiquidacion,
} from './liquidacion'

// Precios inventados.
const producto = (p: Partial<Producto> = {}): Producto => ({
  codigo: 'M1', descripcion: 'MATE', proveedor: null, proveedorId: null, fechaCompra: '2026-11-01',
  precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: '2026-11-01', busqueda: 'm1 mate',
  stock: 5, activo: true, ...p,
})
const HOY = '2026-12-08'

describe('el precio de liquidación (COD-012)', () => {
  it('vale si está cargado y no pasó su fecha de fin; el día de la fecha de fin todavía vale', () => {
    expect(precioDeLiquidacion(producto({ precioLiquidacion: 1500 }), HOY)).toBe(1500)
    expect(precioDeLiquidacion(producto({ precioLiquidacion: 1500, liquidacionHasta: HOY }), HOY)).toBe(1500)
    expect(precioDeLiquidacion(producto({ precioLiquidacion: 1500, liquidacionHasta: '2026-12-31' }), HOY)).toBe(1500)
    expect(precioDeLiquidacion(producto({ precioLiquidacion: 1500, liquidacionHasta: '2026-12-07' }), HOY)).toBeNull()
  })

  it('sin cargar, en cero o roto no hay liquidación', () => {
    expect(precioDeLiquidacion(producto(), HOY)).toBeNull()
    expect(precioDeLiquidacion(producto({ precioLiquidacion: null }), HOY)).toBeNull()
    expect(precioDeLiquidacion(producto({ precioLiquidacion: 0 }), HOY)).toBeNull()
    expect(precioDeLiquidacion(producto({ precioLiquidacion: Number.NaN }), HOY)).toBeNull()
  })

  it('la Caja cobra la liquidación mientras vale, y al pasar la fecha vuelve sola al precio de lista', () => {
    expect(precioParaCobrar(producto({ precioLiquidacion: 1500 }), HOY)).toBe(1500)
    expect(precioParaCobrar(producto({ precioLiquidacion: 1500, liquidacionHasta: '2026-12-07' }), HOY)).toBe(2000)
    expect(precioParaCobrar(producto({ precioVenta: null }), HOY)).toBeNull()
    expect(precioParaElCampo(producto({ precioLiquidacion: 1500 }), HOY)).toBe('1500')
    expect(precioParaElCampo(producto({ precioVenta: null }), HOY)).toBe('')
    expect(liquidacionTerminada(producto({ precioLiquidacion: 1500, liquidacionHasta: '2026-12-07' }), HOY)).toBe(true)
    expect(liquidacionTerminada(producto({ precioLiquidacion: 1500 }), HOY)).toBe(false)
    expect(liquidacionTerminada(producto(), HOY)).toBe(false)
  })

  it('la venta queda marcada con el precio de lista de ese día; sin liquidación, la venta queda como siempre', () => {
    expect(marcaDeLiquidacion(producto({ precioLiquidacion: 1500 }), HOY)).toEqual({ liquidacion: true, precioLista: 2000 })
    expect(marcaDeLiquidacion(producto({ precioLiquidacion: 1500, liquidacionHasta: '2026-12-01' }), HOY)).toEqual({})
    expect(marcaDeLiquidacion(producto(), HOY)).toEqual({})
  })

  it('no cuenta como precio atrasado mientras vale; terminada, vuelve a contar', () => {
    const atrasado = producto({ precioVenta: 1000 }) // el sugerido es 2000
    expect(precioAtrasado(atrasado, 0, 0.05, HOY)).not.toBeNull()
    expect(precioAtrasado({ ...atrasado, precioLiquidacion: 800 }, 0, 0.05, HOY)).toBeNull()
    expect(precioAtrasado({ ...atrasado, precioLiquidacion: 800, liquidacionHasta: '2026-12-01' }, 0, 0.05, HOY)).not.toBeNull()
  })

  it('al guardarla: mayor que cero, menor que el precio de lista, y con una fecha de fin que no pasó', () => {
    expect(problemaDeLaLiquidacion(1500, null, 2000, HOY)).toBeNull()
    expect(problemaDeLaLiquidacion(1500, HOY, 2000, HOY)).toBeNull()
    expect(problemaDeLaLiquidacion(1500, null, null, HOY)).toBeNull()
    expect(problemaDeLaLiquidacion(null, null, 2000, HOY)).toBe('El precio de liquidación tiene que ser mayor que cero.')
    expect(problemaDeLaLiquidacion(0, null, 2000, HOY)).toBe('El precio de liquidación tiene que ser mayor que cero.')
    expect(problemaDeLaLiquidacion(2000, null, 2000, HOY)).toBe('El precio de liquidación tiene que ser menor que el precio de lista.')
    expect(problemaDeLaLiquidacion(1500, '2026-12-07', 2000, HOY)).toBe('La fecha de fin de la liquidación ya pasó.')
  })

  it('en el reporte: cuánto se vendió en liquidación, cuántas unidades y cuánto se dejó de cobrar contra la lista', () => {
    const r = vendidoEnLiquidacion([
      { liquidacion: true, precioLista: 2000, precioUnitario: 1500, cantidad: 2, total: 3000 },
      { liquidacion: true, precioLista: null, precioUnitario: 800, cantidad: 1, total: 800 },
      { liquidacion: null, precioLista: null, precioUnitario: 2000, cantidad: 1, total: 2000 },
      // Un cambio: lo que vuelve resta.
      { liquidacion: true, precioLista: 2000, precioUnitario: 1500, cantidad: -1, total: -1500 },
    ])
    expect(r).toEqual({ total: 2300, unidades: 2, rebaja: 500 })
    expect(vendidoEnLiquidacion([])).toEqual({ total: 0, unidades: 0, rebaja: 0 })
  })
})
