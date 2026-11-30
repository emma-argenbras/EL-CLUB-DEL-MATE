import type { Producto } from '../db/db'
import { precioAtrasado } from './calculos'

/**
 * La rentabilidad que da un precio de venta escrito a mano (28/11,
 * COD-009), en el mismo formato que el campo: porcentaje sobre el costo.
 *
 * Si se pone un precio a mano y la rentabilidad queda la vieja, el
 * producto aparece como «precio atrasado» por una rentabilidad que ya no
 * es la que se quiere. Con esto el campo se pone al día solo.
 *
 * Se redondea para abajo, a un entero. El precio que sugiere la app
 * redondea a la centena para arriba, así que con precios chicos ese
 * redondeo puede alcanzar para marcarlo atrasado: en ese caso se baja de
 * a un punto hasta que no. null si no se puede calcular o si el precio no
 * supera el costo (eso ya lo avisa el margen, y una rentabilidad cero o
 * negativa no es un objetivo).
 */
export function rentabilidadDelPrecio(
  precioVenta: number | null,
  costo: number | null,
  /**
   * El costo de la bolsa de regalo (30/11, COD-001): el precio la cubre sin
   * margen, así que la rentabilidad se mide sobre lo que queda sin ella.
   */
  bolsa = 0,
): number | null {
  if (!precioVenta || !costo || costo <= 0) return null
  let r = Math.floor(((precioVenta - bolsa - costo) / costo) * 100 + 1e-9)
  const atrasado = (x: number) =>
    precioAtrasado({ precioCompra: costo, precioVenta, rentabilidad: x / 100 } as Producto, bolsa) !== null
  while (r > 0 && atrasado(r)) r--
  return r > 0 ? r : null
}
