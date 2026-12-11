import { conMotivo, db, nuevoId } from './db'
import { MOTIVO_DESHACER_PASE, MOTIVO_PASAR_A_CUENTA, pagoDesdeGasto } from '../lib/pagosComoGasto'

/**
 * Pasa un gasto de PROVEEDORES a la cuenta corriente del proveedor como
 * pago, enganchado a ese mismo gasto (11/12, COD-029). No crea otro gasto
 * ni toca ninguna caja. Devuelve el id del pago, o null si ese gasto ya
 * estaba en una cuenta corriente.
 */
export async function pasarACuentaCorriente(gastoId: string, proveedorId: string, creadoPor: string | null): Promise<string | null> {
  return conMotivo(MOTIVO_PASAR_A_CUENTA, () =>
    db.transaction('rw', db.movimientos, db.movimientosProveedor, db.proveedores, async () => {
      const gasto = await db.movimientos.get(gastoId)
      if (!gasto) throw new Error('Ese gasto ya no está.')
      if (!(await db.proveedores.get(proveedorId))) throw new Error('Ese proveedor ya no está.')
      // Se mira al momento: otro aparato pudo haberlo pasado mientras tanto.
      const ya = await db.movimientosProveedor.filter((m) => m.tipo === 'pago' && m.movimientoGastoId === gastoId).count()
      if (ya > 0) return null
      const id = nuevoId()
      await db.movimientosProveedor.add({ id, ...pagoDesdeGasto(gasto, proveedorId, creadoPor) })
      return id
    }),
  )
}

/** Deshace el pase: saca el pago de la cuenta corriente y deja el gasto como estaba. */
export async function deshacerPase(pagoId: string): Promise<void> {
  await conMotivo(MOTIVO_DESHACER_PASE, async () => {
    const pago = await db.movimientosProveedor.get(pagoId)
    if (!pago?.pasadoDesdeGasto) throw new Error('Ese pago no se pasó desde Gastos: se borra desde la cuenta del proveedor.')
    await db.movimientosProveedor.delete(pagoId)
  })
}
