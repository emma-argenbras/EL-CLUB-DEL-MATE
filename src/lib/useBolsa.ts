import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ID_BOLSA, reglaDeLaBolsa, type ReglaDeBolsa } from './bolsa'

const SIN_CARGAR: ReglaDeBolsa = { costo: 0, sinBolsaDebajoDe: 0 }

/**
 * La bolsa de regalo, al día: su costo y qué productos la llevan (COD-069).
 * Si alguien lo cambia, se recalcula solo. El de cada producto, con
 * bolsaDe(producto, bolsa).
 */
export function useBolsa(): ReglaDeBolsa {
  return useLiveQuery(async () => reglaDeLaBolsa(await db.configuracion.get(ID_BOLSA)), [], SIN_CARGAR) ?? SIN_CARGAR
}
