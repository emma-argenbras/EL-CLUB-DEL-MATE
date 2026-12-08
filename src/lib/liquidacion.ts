import type { Producto, Venta } from '../db/db'

/**
 * El precio de liquidación de un producto (7/12, COD-012).
 *
 * Quien está al mando le pone a un producto un precio de liquidación y,
 * si quiere, hasta qué día vale. Mientras está vigente, la Caja cobra ese
 * precio y muestra el de lista tachado; la venta queda marcada, con el
 * precio de lista de ese día, para que el margen del reporte se entienda;
 * y el producto no cuenta como «precio atrasado». Al pasar la fecha, vuelve
 * solo al precio de lista: no hay que acordarse de sacarlo.
 *
 * Lo pone, lo cambia y lo saca solo quien está al mando: lo controla la
 * regla de productos en firestore.rules, no solo la pantalla.
 */

type ConLiquidacion = Pick<Producto, 'precioLiquidacion' | 'liquidacionHasta'>

/** El precio de liquidación si vale ese día (yyyy-mm-dd); si no, null. */
export function precioDeLiquidacion(p: ConLiquidacion, dia: string): number | null {
  const precio = p.precioLiquidacion
  if (typeof precio !== 'number' || !(precio > 0)) return null
  if (p.liquidacionHasta && dia > p.liquidacionHasta) return null
  return precio
}

/** Tiene un precio de liquidación cargado que ya terminó. */
export function liquidacionTerminada(p: ConLiquidacion, dia: string): boolean {
  return typeof p.precioLiquidacion === 'number' && p.precioLiquidacion > 0 && precioDeLiquidacion(p, dia) === null
}

/** Lo que se cobra ese día: la liquidación si vale, si no el precio de lista. */
export function precioParaCobrar(p: ConLiquidacion & Pick<Producto, 'precioVenta'>, dia: string): number | null {
  return precioDeLiquidacion(p, dia) ?? (p.precioVenta || null)
}

/** El precio para poner en el campo de la Caja al elegir el producto. */
export function precioParaElCampo(p: ConLiquidacion & Pick<Producto, 'precioVenta'>, dia: string): string {
  const precio = precioParaCobrar(p, dia)
  return precio ? String(precio) : ''
}

/** Lo que se le agrega a un renglón de venta nuevo: la marca, si el producto estaba en liquidación. */
export function marcaDeLiquidacion(
  p: ConLiquidacion & Pick<Producto, 'precioVenta'>,
  dia: string,
): Pick<Venta, 'liquidacion' | 'precioLista'> {
  if (precioDeLiquidacion(p, dia) === null) return {}
  return { liquidacion: true, precioLista: p.precioVenta ?? null }
}

/** Por qué no se puede guardar esa liquidación, o null si se puede. */
export function problemaDeLaLiquidacion(
  precio: number | null,
  hasta: string | null,
  precioVenta: number | null,
  hoy: string,
): string | null {
  if (precio === null || !Number.isFinite(precio) || precio <= 0) return 'El precio de liquidación tiene que ser mayor que cero.'
  if (precioVenta && precio >= precioVenta) return 'El precio de liquidación tiene que ser menor que el precio de lista.'
  if (hasta && hasta < hoy) return 'La fecha de fin de la liquidación ya pasó.'
  return null
}

export interface VendidoEnLiquidacion {
  /** Lo que se cobró de los renglones vendidos en liquidación. */
  total: number
  /** Unidades vendidas en liquidación (las que vuelven en un cambio restan). */
  unidades: number
  /** Lo que se dejó de cobrar contra el precio de lista de ese día. */
  rebaja: number
}

/** Lo vendido en liquidación en esas ventas, para que el margen del reporte se entienda. */
export function vendidoEnLiquidacion(ventas: Pick<Venta, 'liquidacion' | 'precioLista' | 'precioUnitario' | 'cantidad' | 'total'>[]): VendidoEnLiquidacion {
  const r = { total: 0, unidades: 0, rebaja: 0 }
  for (const v of ventas) {
    if (v.liquidacion !== true) continue
    r.total += v.total
    r.unidades += v.cantidad
    if (typeof v.precioLista === 'number') r.rebaja += (v.precioLista - v.precioUnitario) * v.cantidad
  }
  return r
}
