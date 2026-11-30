import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { fijarPlanes, ID_TARJETAS, planesVigentes, type PlanTarjeta } from './tarjetas'

/**
 * Los planes de tarjeta al día (COD-007): si alguien los cambia en Ajustes,
 * la Caja los toma sin recargar. Deja la lista vigente para las funciones
 * de lib/tarjetas.ts y redibuja a quien la usa.
 */
export function usePlanesDeTarjeta(): PlanTarjeta[] {
  return (
    useLiveQuery(async () => {
      fijarPlanes((await db.configuracion.get(ID_TARJETAS))?.planes)
      return planesVigentes()
    }, []) ?? planesVigentes()
  )
}
