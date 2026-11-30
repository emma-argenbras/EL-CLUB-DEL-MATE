import type { Configuracion, Venta } from '../db/db'
import { esRecargo } from '../db/db'

/**
 * La bolsa de regalo (30/11, COD-001).
 *
 * Cada artículo vendido lleva una bolsa de regalo (lo decidieron los dueños
 * el 24/11). Su costo es uno solo para todo el local, lo pone quien está al
 * mando en Ajustes, y va aparte del costo del proveedor: no lo pisan la
 * planilla del proveedor, el ingreso de mercadería ni el aumento en bloque.
 *
 * Cómo entra en las cuentas (opción B, la que eligió Emmanuel el 28/11: la
 * bolsa SIN margen):
 * - Precio sugerido = costo × (1 + rentabilidad) + bolsa. La rentabilidad
 *   no se aplica sobre la bolsa: el precio sube en el costo exacto de la
 *   bolsa. El precio atrasado se mide contra ese mismo sugerido.
 * - Margen: el de un producto es precio − (costo + bolsa).
 * - Cada venta guarda lo que costaba la bolsa ese día (`costoBolsa`), y en
 *   el margen y en el resultado del mes cuenta como costo de la venta.
 * - Por eso las compras de bolsas (categoría BOLSAS DE REGALO) no restan
 *   otra vez en el resultado: ya restó cada bolsa al venderse.
 *
 * Ningún monto va en el código: el costo lo carga quien está al mando.
 */

/** El documento de `configuracion` donde vive. */
export const ID_BOLSA = 'bolsa-de-regalo'

/** La categoría de gasto de las compras de bolsas, que no resta en el resultado. */
export const CATEGORIA_BOLSAS = 'BOLSAS DE REGALO'

/** El costo de la bolsa por artículo; 0 si no está cargado (o es un disparate). */
export function costoDeLaBolsa(config: Pick<Configuracion, 'costoPorArticulo'> | null | undefined): number {
  const n = config?.costoPorArticulo
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * El costo de la bolsa que se guarda en un renglón nuevo de venta. El
 * recargo de tarjeta no lleva bolsa, y sin bolsa cargada el renglón queda
 * como siempre: sin el campo.
 */
export function conBolsa(codigo: string, bolsa: number): Pick<Venta, 'costoBolsa'> {
  if (esRecargo({ codigo }) || !(bolsa > 0)) return {}
  return { costoBolsa: bolsa }
}

/**
 * Lo que costó lo vendido en un renglón: la mercadería y su bolsa. null si
 * el renglón no tiene costo (no se sabe cuánto dejó).
 */
export function costoDeLaVenta(v: Pick<Venta, 'costoUnitario' | 'costoBolsa' | 'cantidad'>): number | null {
  if (v.costoUnitario === null || v.costoUnitario === undefined) return null
  return (v.costoUnitario + (v.costoBolsa ?? 0)) * v.cantidad
}

/** El costo de un producto con su bolsa: es contra lo que se mide el margen. null sin costo. */
export function costoConBolsa(costo: number | null | undefined, bolsa: number): number | null {
  return costo === null || costo === undefined ? null : costo + bolsa
}

/** Si un gasto resta en el resultado del mes. Las compras de bolsas, no. */
export function restaEnElResultado(m: { categoria?: string | null }): boolean {
  return m.categoria !== CATEGORIA_BOLSAS
}
