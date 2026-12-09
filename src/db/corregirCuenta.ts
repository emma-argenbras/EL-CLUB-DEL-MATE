import { conMotivo, db, type MedioPago, type Venta } from './db'
import { conCuentaCorregida } from '../lib/cuentaDelCobro'

/**
 * Corrige a qué cuenta entró un cobro ya cargado (9/12, COD-025). Lo hace
 * quien está al mando, desde «Ventas del turno».
 *
 * En una venta sola es un renglón; en un ticket, el cobro está repartido
 * entre sus renglones (ver repartirPagos en ticket.ts) y se corrige en
 * todos. Solo cambian los cobros de ese medio que estaban en `cuentaVieja`
 * (null: los que no guardaron cuenta y usaban la de Ajustes); el efectivo,
 * las tarjetas y los montos no se tocan. Queda en el historial con su
 * motivo. Devuelve cuántos renglones cambió.
 */
export async function corregirCuentaDelCobro(
  filas: Pick<Venta, 'id'>[],
  medio: MedioPago,
  cuentaVieja: string | null,
  cuentaNueva: string,
  motivo: string,
): Promise<number> {
  if (!cuentaNueva || cuentaNueva === cuentaVieja) return 0
  return conMotivo(motivo, () =>
    db.transaction('rw', db.ventas, async () => {
      // Se leen al momento: lo que muestra la pantalla puede estar atrasado.
      const actuales = await db.ventas.bulkGet(filas.map((f) => f.id))
      let cuantos = 0
      for (const v of actuales) {
        if (!v) continue
        const cambio = conCuentaCorregida(v, medio, cuentaVieja, cuentaNueva)
        if (!cambio) continue
        await db.ventas.update(v.id, cambio)
        cuantos++
      }
      return cuantos
    }),
  )
}
