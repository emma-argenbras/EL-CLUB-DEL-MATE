import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { costoDeLaBolsa, ID_BOLSA } from './bolsa'

/** El costo de la bolsa de regalo, al día: si alguien lo cambia, se recalcula solo. */
export function useCostoDeBolsa(): number {
  return useLiveQuery(async () => costoDeLaBolsa(await db.configuracion.get(ID_BOLSA)), [], 0) ?? 0
}
