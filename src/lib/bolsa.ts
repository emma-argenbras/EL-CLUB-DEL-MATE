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
 * Qué productos la llevan (24/12, COD-069, decisión de Emmanuel: los muy
 * baratos van sin bolsa). En Ajustes, «No llevan bolsa los productos de
 * menos de $…» (`sinBolsaDebajoDe`, contra el precio de lista de hoy), y en
 * la ficha de cada producto, «Lleva bolsa de regalo» (`llevaBolsa`): según
 * el monto (de entrada), sí o no, para las excepciones. El que no la lleva
 * cuenta 0 de bolsa en todo: lo que guarda la venta, el precio sugerido, el
 * aviso de bajo costo y el margen. Lo ya vendido no cambia: cada venta
 * guardó la suya.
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

/** Lo de Ajustes: el costo de la bolsa y desde qué precio la llevan los productos. */
export interface ReglaDeBolsa {
  costo: number
  /** Los productos de lista por debajo de esto no la llevan; 0 = todos la llevan. */
  sinBolsaDebajoDe: number
}

/**
 * La bolsa: lo de Ajustes, o solo el costo (como antes del 24/12, cuando
 * todos los productos la llevaban).
 */
export type Bolsa = number | ReglaDeBolsa

/** Lo de Ajustes; sin cargar, costo 0 y todos la llevan. */
export function reglaDeLaBolsa(config: Pick<Configuracion, 'costoPorArticulo' | 'sinBolsaDebajoDe'> | null | undefined): ReglaDeBolsa {
  const debajo = config?.sinBolsaDebajoDe
  return {
    costo: costoDeLaBolsa(config),
    sinBolsaDebajoDe: typeof debajo === 'number' && Number.isFinite(debajo) && debajo > 0 ? debajo : 0,
  }
}

/** Lo que dice la ficha: «según el monto» (de entrada), «sí» o «no». */
export type LlevaBolsa = 'si' | 'no'

/** Lo de un producto que decide si lleva la bolsa. */
export type ProductoDeBolsa = { precioVenta?: number | null; llevaBolsa?: LlevaBolsa | null }

/** Si el producto lleva la bolsa, y por qué. */
export function llevaLaBolsa(
  producto: ProductoDeBolsa | null | undefined,
  bolsa: Bolsa,
): { lleva: boolean; porque: 'ficha' | 'monto' | null } {
  if (producto?.llevaBolsa === 'no') return { lleva: false, porque: 'ficha' }
  if (producto?.llevaBolsa === 'si') return { lleva: true, porque: 'ficha' }
  const debajo = typeof bolsa === 'number' ? 0 : bolsa.sinBolsaDebajoDe
  const precio = producto?.precioVenta
  if (debajo > 0 && typeof precio === 'number' && precio > 0 && precio < debajo) return { lleva: false, porque: 'monto' }
  return { lleva: true, porque: debajo > 0 ? 'monto' : null }
}

/** El costo de la bolsa de ESE producto: el de Ajustes, o 0 si no la lleva. */
export function bolsaDe(producto: ProductoDeBolsa | null | undefined, bolsa: Bolsa): number {
  const costo = typeof bolsa === 'number' ? bolsa : bolsa.costo
  if (!(costo > 0)) return 0
  return llevaLaBolsa(producto, bolsa).lleva ? costo : 0
}

/**
 * Cuántos productos no llevan la bolsa con esa regla (los archivados no
 * cuentan): por el monto de Ajustes, y por lo elegido en su ficha.
 */
export function cuantosSinBolsa(
  productos: (ProductoDeBolsa & { archivado?: boolean })[],
  bolsa: ReglaDeBolsa,
): { porMonto: number; porFicha: number; total: number } {
  let porMonto = 0
  let porFicha = 0
  for (const p of productos) {
    if (p.archivado) continue
    const { lleva, porque } = llevaLaBolsa(p, bolsa)
    if (lleva) continue
    if (porque === 'ficha') porFicha++
    else porMonto++
  }
  return { porMonto, porFicha, total: porMonto + porFicha }
}

/**
 * El costo de la bolsa que se guarda en un renglón nuevo de venta. El
 * recargo de tarjeta no lleva bolsa, ni un producto que no la lleva
 * (COD-069); sin bolsa, el renglón queda como siempre: sin el campo.
 */
export function conBolsa(
  producto: { codigo: string } & ProductoDeBolsa,
  bolsa: Bolsa,
): Pick<Venta, 'costoBolsa'> {
  const suya = bolsaDe(producto, bolsa)
  if (esRecargo({ codigo: producto.codigo }) || !(suya > 0)) return {}
  return { costoBolsa: suya }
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

/** Los pagos de mercadería a los proveedores (18/12, COD-034). */
export const CATEGORIA_PROVEEDORES = 'PROVEEDORES'
/** Lo que se llevan los dueños (18/12, COD-034). */
export const CATEGORIA_RETIROS = 'RETIRO SOCIOS'

/**
 * Por qué un gasto no resta en el resultado del mes; null si resta.
 * - Las compras de bolsas: cada bolsa ya restó al venderse (COD-001).
 * - Los pagos a proveedores: la mercadería ya resta como costo de lo
 *   vendido; restar también el pago la contaba dos veces (COD-034).
 * - Los retiros de los dueños: no son un costo del negocio, es plata que
 *   se llevan. Van aparte, abajo del resultado (COD-034).
 */
export function porQueNoResta(m: { categoria?: string | null }): 'bolsas' | 'mercaderia' | 'retiro' | null {
  if (m.categoria === CATEGORIA_BOLSAS) return 'bolsas'
  if (m.categoria === CATEGORIA_PROVEEDORES) return 'mercaderia'
  if (m.categoria === CATEGORIA_RETIROS) return 'retiro'
  return null
}

/** Si un gasto resta en el resultado del mes (ver porQueNoResta). */
export function restaEnElResultado(m: { categoria?: string | null }): boolean {
  return porQueNoResta(m) === null
}
