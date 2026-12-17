import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { descuentoDeLaConfiguracion, ID_DESCUENTO_EFECTIVO, type DescuentoPorMedio } from './descuentoEfectivo'

/** El descuento por pago en efectivo de Ajustes, al día (COD-050). Mientras carga, sin descuento. */
export function useDescuentoEfectivo(): DescuentoPorMedio {
  const config = useLiveQuery(() => db.configuracion.get(ID_DESCUENTO_EFECTIVO), [])
  return descuentoDeLaConfiguracion(config)
}
