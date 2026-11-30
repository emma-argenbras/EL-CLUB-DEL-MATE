import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { CUENTAS_DE_SIEMPRE, cuentasDelNegocio, dondeAcredita, nombreDeCuenta, ID_CUENTAS, type CuentaDelNegocio } from './cuentas'

export interface Cuentas {
  todas: CuentaDelNegocio[]
  nombre: (id: string | null | undefined) => string
  acreditaEn: ReturnType<typeof dondeAcredita>
}

/** Las cuentas del negocio, al día (ver lib/cuentas.ts). Mientras carga, las de siempre. */
export function useCuentas(): Cuentas {
  const config = useLiveQuery(() => db.configuracion.get(ID_CUENTAS), [])
  const todas = config === undefined ? CUENTAS_DE_SIEMPRE.map((c) => ({ ...c })) : cuentasDelNegocio(config)
  return { todas, nombre: (id) => nombreDeCuenta(id, todas), acreditaEn: dondeAcredita(config, todas) }
}
