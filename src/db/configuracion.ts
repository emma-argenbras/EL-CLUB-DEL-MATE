import { db } from './db'
import { costoDeLaBolsa, ID_BOLSA } from '../lib/bolsa'
import type { MedioPago } from './db'
import { descuentoDeLaConfiguracion, ID_DESCUENTO_EFECTIVO, type DescuentoPorMedio } from '../lib/descuentoEfectivo'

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

/** El descuento por pago en efectivo que rige hoy (COD-050). */
export async function leerDescuentoEfectivo(): Promise<DescuentoPorMedio> {
  return descuentoDeLaConfiguracion(await db.configuracion.get(ID_DESCUENTO_EFECTIVO))
}

/**
 * Guarda el descuento por pago en efectivo (17/12, COD-050). Lo cambia quien
 * está al mando, desde Ajustes; queda en el historial con el de antes y el
 * nuevo. Rige para lo que se cobre desde ahora: lo ya cobrado no cambia.
 */
export async function guardarDescuentoEfectivo(porcentaje: number | null, medios: MedioPago[]): Promise<void> {
  const pct = porcentaje === null || porcentaje === 0 ? null : porcentaje
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct >= 100)) {
    throw new Error('El descuento tiene que ser un porcentaje entre 0 y 99.')
  }
  if (pct !== null && medios.length === 0) throw new Error('Elegí al menos un medio de pago.')
  const lista = medios.length > 0 ? medios : (['EFECTIVO'] as MedioPago[])
  await db.transaction('rw', db.configuracion, async () => {
    const actual = await db.configuracion.get(ID_DESCUENTO_EFECTIVO)
    if (!actual) {
      await db.configuracion.add({ id: ID_DESCUENTO_EFECTIVO, porcentaje: pct, medios: lista })
      return
    }
    const igual = (actual.porcentaje ?? null) === pct && JSON.stringify(actual.medios ?? []) === JSON.stringify(lista)
    if (igual) return
    await db.configuracion.update(ID_DESCUENTO_EFECTIVO, { porcentaje: pct, medios: lista })
  })
}
