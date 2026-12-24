import { db } from './db'
import { costoDeLaBolsa, ID_BOLSA } from '../lib/bolsa'
import { MEDIOS_PAGO, type MedioPago } from './db'
import { descuentoDeLaConfiguracion, ID_DESCUENTO_EFECTIVO, NOMBRE_DEL_MEDIO, type DescuentoPorMedio } from '../lib/descuentoEfectivo'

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

/** El descuento por medio de pago que rige hoy (COD-050, COD-062). */
export async function leerDescuentoEfectivo(): Promise<DescuentoPorMedio> {
  return descuentoDeLaConfiguracion(await db.configuracion.get(ID_DESCUENTO_EFECTIVO))
}

/**
 * Guarda el descuento de cada medio de pago (17/12, COD-050; uno por medio
 * desde el 19/12, COD-062). Lo cambia quien está al mando, desde Ajustes;
 * queda en el historial con el de antes y el nuevo. Rige para lo que se
 * cobre desde ahora: lo ya cobrado no cambia. Un medio vacío o en 0, sin
 * descuento.
 *
 * Además escribe `porcentaje` y `medios` como hasta el 19/12, para que un
 * aparato que todavía no se actualizó no cobre de más ni de menos: el %
 * del efectivo (o el del primer medio que tenga) y los medios que tienen
 * justo ese. Los otros, en ese aparato, van sin descuento hasta que se
 * actualice.
 */
export async function guardarDescuentoPorMedio(
  porMedio: Partial<Record<MedioPago, number | null>>,
  /** El redondeo permitido, en pesos (COD-068); undefined: no se toca. 0 o null: sin redondeo. */
  redondeo?: number | null,
): Promise<void> {
  if (redondeo != null && (!Number.isFinite(redondeo) || redondeo < 0)) {
    throw new Error('El redondeo permitido tiene que ser un monto en pesos, 0 o más.')
  }
  const conRedondeo = redondeo === undefined ? {} : { redondeo: redondeo ? redondeo : null }
  const limpio: Partial<Record<MedioPago, number | null>> = {}
  for (const m of MEDIOS_PAGO) {
    const p = porMedio[m]
    if (p === undefined || p === null || p === 0) {
      limpio[m] = null
      continue
    }
    if (!Number.isFinite(p) || p < 0 || p >= 100) {
      throw new Error(`El descuento de ${NOMBRE_DEL_MEDIO[m]} tiene que ser un porcentaje entre 0 y 99.`)
    }
    limpio[m] = p
  }
  const conPct = MEDIOS_PAGO.filter((m) => limpio[m] != null)
  // El primero que tenga: efectivo, si tiene (es el primero de MEDIOS_PAGO).
  const comoAntes = conPct.length > 0 ? limpio[conPct[0]]! : null
  const porcentaje = comoAntes
  const medios: MedioPago[] = comoAntes === null ? ['EFECTIVO'] : conPct.filter((m) => limpio[m] === comoAntes)
  await db.transaction('rw', db.configuracion, async () => {
    const actual = await db.configuracion.get(ID_DESCUENTO_EFECTIVO)
    if (!actual) {
      await db.configuracion.add({ id: ID_DESCUENTO_EFECTIVO, porMedio: limpio, porcentaje, medios, ...conRedondeo })
      return
    }
    const igual =
      JSON.stringify(actual.porMedio ?? null) === JSON.stringify(limpio) &&
      (actual.porcentaje ?? null) === porcentaje &&
      JSON.stringify(actual.medios ?? []) === JSON.stringify(medios) &&
      (redondeo === undefined || (actual.redondeo ?? null) === conRedondeo.redondeo)
    if (igual) return
    await db.configuracion.update(ID_DESCUENTO_EFECTIVO, { porMedio: limpio, porcentaje, medios, ...conRedondeo })
  })
}
