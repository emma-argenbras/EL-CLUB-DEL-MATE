import { useCuentas } from '../lib/useCuentas'

/** El nombre que se ve de una cuenta del negocio, al día (ver lib/cuentas.ts). */
export default function NombreDeCuenta({ id }: { id: string }) {
  return <>{useCuentas().nombre(id)}</>
}
