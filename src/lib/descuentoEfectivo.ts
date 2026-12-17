import type { Configuracion, MedioPago } from '../db/db'

/**
 * El descuento por pago en efectivo (17/12, COD-050).
 *
 * Es la otra mitad del esquema de precios del 15/12: el precio de lista
 * cubre 3 cuotas sin interés, y quien paga en efectivo tiene un descuento
 * fijo. El porcentaje NO va en el código (el repo es público): lo carga
 * quien está al mando en Ajustes, en el documento `descuento-efectivo` de
 * `configuracion`. Vacío o 0, no hay descuento. Se elige a qué medios
 * aplica; de entrada, solo EFECTIVO.
 *
 * Reglas, para que no se preste a error en la caja:
 * - Va si TODO el cobro se paga con medios que tienen descuento. Con pago
 *   mixto (efectivo y tarjeta, por ejemplo) no hay descuento, y la
 *   pantalla lo dice. Repartirlo solo sobre la parte en efectivo hace que
 *   el total cambie según cuánto se pone en cada medio: fácil de cobrar mal.
 * - Se puede sacar en un cobro puntual («sin descuento»), pero no se puede
 *   poner otro porcentaje desde la Caja.
 * - Lo cobrado es lo que vale (precioUnitario con descuento) para la caja,
 *   el cierre, el margen y los reportes. Cada renglón guarda además el
 *   precio sin el descuento (precioSinDescuento) y el porcentaje, para
 *   ver cuánto se descontó.
 */

export const ID_DESCUENTO_EFECTIVO = 'descuento-efectivo'

export interface DescuentoPorMedio {
  /** null: sin descuento. */
  porcentaje: number | null
  medios: MedioPago[]
}

export function descuentoDeLaConfiguracion(c: Configuracion | null | undefined): DescuentoPorMedio {
  const pct = c?.porcentaje
  return {
    porcentaje: typeof pct === 'number' && pct > 0 && pct < 100 ? pct : null,
    medios: c?.medios && c.medios.length > 0 ? c.medios : ['EFECTIVO'],
  }
}

export type SinDescuentoPorque = 'sin-configurar' | 'otro-medio' | 'mixto' | 'sacado'

/** El porcentaje que corresponde a este cobro, o 0 y por qué. */
export function descuentoDelCobro(
  d: DescuentoPorMedio,
  medios: MedioPago[],
  sinDescuento: boolean,
): { pct: number; porque: SinDescuentoPorque | null } {
  if (!d.porcentaje) return { pct: 0, porque: 'sin-configurar' }
  const distintos = [...new Set(medios)]
  const conDescuento = distintos.filter((m) => d.medios.includes(m))
  if (conDescuento.length === 0) return { pct: 0, porque: 'otro-medio' }
  if (conDescuento.length < distintos.length) return { pct: 0, porque: 'mixto' }
  if (sinDescuento) return { pct: 0, porque: 'sacado' }
  return { pct: d.porcentaje, porque: null }
}

/**
 * El porcentaje de ESTE cobro (18/12, COD-051): Sandra pidió poder ponerlo
 * a mano, porque a veces se hace menos. El de Ajustes es el que viene
 * puesto y el tope: quien cobra lo puede bajar, hasta 0 (sin descuento);
 * pasarlo, solo quien está al mando. `texto` es lo escrito en el campo, o
 * null si no se tocó (vale el de Ajustes).
 */
export function porcentajeDelCobro(
  d: DescuentoPorMedio,
  medios: MedioPago[],
  texto: string | null,
  alMando: boolean,
): { pct: number; porque: SinDescuentoPorque | null; problema: string | null } {
  const base = descuentoDelCobro(d, medios, false)
  if (base.porque) return { ...base, problema: null }
  if (texto === null) return { pct: base.pct, porque: null, problema: null }
  const limpio = texto.trim().replace(',', '.')
  const pct = Number(limpio)
  if (!Number.isFinite(pct) || pct < 0 || pct >= 100) {
    return { pct: 0, porque: null, problema: 'El descuento tiene que ser un porcentaje entre 0 y 99.' }
  }
  // Vacío también es 0: Number('') da 0.
  if (pct === 0) return { pct: 0, porque: 'sacado', problema: null }
  if (pct > base.pct && !alMando) {
    return { pct: 0, porque: null, problema: `El descuento llega hasta ${base.pct} %: más, solo quien está al mando.` }
  }
  return { pct, porque: null, problema: null }
}

/** El precio por unidad con el descuento, redondeado al peso. */
export function precioConDescuento(precio: number, pct: number): number {
  if (!(pct > 0)) return precio
  return Math.round((precio * (100 - pct)) / 100)
}

/**
 * Los renglones con el descuento aplicado: el precio por unidad baja, y
 * cada uno guarda el precio sin descuento y el porcentaje. Sin descuento, igual
 * que antes y sin los campos nuevos.
 */
export function conDescuento<T extends { precioUnitario: number }>(
  renglones: T[],
  pct: number,
  /** Por renglón, si lleva el descuento (COD-051); sin esto, todos. */
  cuales?: boolean[],
): (T & { precioSinDescuento?: number; descuentoPct?: number })[] {
  if (!(pct > 0)) return renglones
  return renglones.map((r, i) =>
    cuales && cuales[i] === false
      ? r
      : {
          ...r,
          precioUnitario: precioConDescuento(r.precioUnitario, pct),
          precioSinDescuento: r.precioUnitario,
          descuentoPct: pct,
        },
  )
}

/** Cómo se llama el descuento en pantalla. */
export function nombreDelDescuento(d: DescuentoPorMedio): string {
  return d.medios.length === 1 && d.medios[0] === 'EFECTIVO' ? 'Descuento efectivo' : 'Descuento por medio de pago'
}

/** Lo que se descontó en un conjunto de ventas: (sin descuento − cobrado) × cantidad, solo de las que tienen descuento. */
export function descontadoEn(ventas: { precioSinDescuento?: number | null; precioUnitario: number; cantidad: number; descuentoPct?: number | null }[]): {
  monto: number
  ventas: number
} {
  let monto = 0
  let cuantas = 0
  for (const v of ventas) {
    if (!v.descuentoPct || v.precioSinDescuento == null) continue
    monto += (v.precioSinDescuento - v.precioUnitario) * v.cantidad
    cuantas++
  }
  return { monto: Math.round(monto * 100) / 100, ventas: cuantas }
}
