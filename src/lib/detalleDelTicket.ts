import { CODIGO_RECARGO, type Venta } from '../db/db'

/**
 * Lo que se ve de un ticket en «Ventas del turno» (30/11, COD-017).
 *
 * Hasta ahora un ticket era una línea con los productos pegados y el
 * total, y no se sabía a cuánto se había vendido cada uno. Ahora va un
 * renglón por producto, con su código, cuántos, a cuánto y el subtotal, y
 * el recargo de la tarjeta aparte.
 */
export interface ProductoDelTicket {
  id: string
  codigo: string
  descripcion: string
  cantidad: number
  precioUnitario: number
  subtotal: number
  /** Se vendió en liquidación (COD-012), y a cuánto estaba de lista. */
  liquidacion: boolean
  precioLista: number | null
}

export function detalleDelTicket(filas: Venta[]): { productos: ProductoDelTicket[]; recargos: { id: string; descripcion: string; total: number }[] } {
  return {
    productos: filas
      .filter((f) => f.codigo !== CODIGO_RECARGO)
      .map((f) => ({
        id: f.id,
        codigo: f.codigo,
        descripcion: f.descripcion,
        cantidad: f.cantidad,
        precioUnitario: f.precioUnitario,
        subtotal: f.total,
        liquidacion: f.liquidacion === true,
        precioLista: f.precioLista ?? null,
      })),
    recargos: filas.filter((f) => f.codigo === CODIGO_RECARGO).map((f) => ({ id: f.id, descripcion: f.descripcion, total: f.total })),
  }
}

/** Cómo se nombra lo que se cobró con un plan de tarjeta: «Débito», «Consumax 3 pagos». null sin plan. */
export function detalleDelCobro(c: { medio: string; tarjeta?: string | null; plan?: string | null }): string | null {
  if (!c.tarjeta || !c.plan) return null
  // El débito tiene un solo plan, que se llama como la tarjeta: decía «Débito débito».
  return c.medio === 'DEBITO' ? 'Débito' : `${c.tarjeta} ${c.plan}`
}
