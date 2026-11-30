import { db } from './db'
import { costoDeLaBolsa, ID_BOLSA } from '../lib/bolsa'

/** El costo de la bolsa de regalo que rige hoy; 0 si no está cargado. */
export async function leerCostoDeBolsa(): Promise<number> {
  return costoDeLaBolsa(await db.configuracion.get(ID_BOLSA))
}

/**
 * Guarda el costo de la bolsa (30/11, COD-001). Lo cambia quien está al
 * mando, desde Ajustes. Queda en el historial con el de antes y el nuevo.
 * Rige para las ventas que se carguen desde ahora: las de antes guardaron
 * el suyo.
 */
export async function guardarCostoDeBolsa(monto: number | null, hoy: string): Promise<void> {
  if (monto !== null && (!Number.isFinite(monto) || monto < 0)) throw new Error('El costo de la bolsa tiene que ser un número, cero o más.')
  const valor = monto
  await db.transaction('rw', db.configuracion, async () => {
    const actual = await db.configuracion.get(ID_BOLSA)
    if (!actual) {
      await db.configuracion.add({ id: ID_BOLSA, costoPorArticulo: valor, desde: hoy })
      return
    }
    if ((actual.costoPorArticulo ?? null) === valor) return
    await db.configuracion.update(ID_BOLSA, { costoPorArticulo: valor, desde: hoy })
  })
}
