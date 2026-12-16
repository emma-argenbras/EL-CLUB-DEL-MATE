import type { Producto } from '../db/db'
import { plata } from './formato'

/**
 * El aumento de costos de un proveedor, con los productos elegidos (28/11).
 *
 * Antes se aplicaba a todos los productos del proveedor con costo cargado.
 * A veces el proveedor no aumenta todo (pedido de Sandra, 25/11): ahora se
 * eligen con casillas, todos marcados de entrada, y la pregunta y el
 * historial dicen cuántos se tocan de cuántos.
 */

/**
 * Desde qué porcentaje el aumento se avisa fuerte (16/12, COD-035). Sandra
 * puso +165% acá creyendo que subía los precios de venta, y subió el COSTO
 * de 13 productos. Un aumento de lista de un proveedor rara vez pasa del 50%.
 */
export const AUMENTO_GRANDE = 50

export function esAumentoGrande(porcentaje: number | null | undefined): boolean {
  return porcentaje != null && Math.abs(porcentaje) > AUMENTO_GRANDE
}

/** Lo que se avisa con un porcentaje grande: es el costo, no el precio de venta. */
export function avisoDeAumentoGrande(porcentaje: number): string {
  return (
    `Ojo: un ${Math.abs(porcentaje)}% cambia el COSTO que te cobra el proveedor, no el precio de venta. ` +
    'Para subir los precios de venta, usá «Actualizar precios de venta por rentabilidad», en Productos.'
  )
}

/** El costo nuevo, redondeado a centavos. */
export function costoAumentado(costo: number, porcentaje: number): number {
  return Math.round(costo * (1 + porcentaje / 100) * 100) / 100
}

/** Los que se tocan: los que tienen costo y no se destildaron. */
export function productosElegidos<T extends Pick<Producto, 'codigo' | 'precioCompra'>>(conCosto: T[], destildados: ReadonlySet<string>): T[] {
  return conCosto.filter((p) => p.precioCompra != null && !destildados.has(p.codigo))
}

/** La pregunta antes de tocar nada: cuántos, de cuántos, y un ejemplo con el más caro. */
export function textoDeConfirmacionAumento(
  proveedor: string,
  porcentaje: number,
  elegidos: Pick<Producto, 'descripcion' | 'precioCompra'>[],
  conCosto: number,
): string {
  const caro = elegidos.reduce((a, b) => ((b.precioCompra ?? 0) > (a.precioCompra ?? 0) ? b : a))
  const verbo = porcentaje > 0 ? 'aumentar' : 'bajar'
  const cuantos =
    elegidos.length === conCosto
      ? elegidos.length === 1
        ? 'el costo de 1 producto'
        : `el costo de los ${elegidos.length} productos`
      : `el costo de ${elegidos.length} de los ${conCosto} productos (los que dejaste marcados)`
  return [
    ...(esAumentoGrande(porcentaje) ? [`⚠ ${avisoDeAumentoGrande(porcentaje)}`, '', '¿Seguro que es el costo lo que querés cambiar?', ''] : []),
    `Vas a ${verbo} ${cuantos} de "${proveedor}" un ${Math.abs(porcentaje)}%.`,
    '',
    `Por ejemplo, ${caro.descripcion}: de ${plata(caro.precioCompra!)} a ${plata(costoAumentado(caro.precioCompra!, porcentaje))}.`,
    '',
    'No se puede deshacer de una: habría que corregir cada producto a mano.',
  ].join('\n')
}

/** Con qué motivo queda en el historial: un aumento, no muchas ediciones sueltas. */
export function motivoDelAumento(proveedor: string, porcentaje: number, elegidos: number, conCosto: number): string {
  const base = `Aumento ${porcentaje > 0 ? '+' : ''}${porcentaje}% a ${proveedor}`
  return elegidos === conCosto ? base : `${base} (${elegidos} de ${conCosto} productos)`
}

/** Lo que se dice al terminar. */
export function textoDelAumentoHecho(porcentaje: number, tocados: number, destildados: number, sinCosto: number): string {
  const quedaron = [
    destildados === 1 ? 'el que no marcaste' : destildados > 1 ? `los ${destildados} que no marcaste` : null,
    sinCosto === 1
      ? 'el que no tiene costo cargado (hay que cargarlo a mano)'
      : sinCosto > 1
        ? `los ${sinCosto} sin costo cargado (hay que cargarlos a mano)`
        : null,
  ].filter(Boolean)
  return (
    `Se actualizó el costo de ${tocados} ${tocados === 1 ? 'producto' : 'productos'} (${porcentaje > 0 ? '+' : ''}${porcentaje}%).` +
    (quedaron.length > 0 ? ` Quedaron igual ${quedaron.join(' y ')}.` : '')
  )
}
