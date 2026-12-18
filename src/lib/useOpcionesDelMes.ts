import { useMemo } from 'react'
import type { OpcionesDelMes } from './calculos'
import { cuentasConImpuesto } from './cuentas'
import { useCuentas } from './useCuentas'
import { usePlanesDeTarjeta } from './usePlanesDeTarjeta'

/**
 * Lo que el resultado del mes necesita de Ajustes (18/12, COD-047): dónde
 * acredita cada medio y qué cuentas pagan el impuesto a los débitos y
 * créditos.
 */
export function useOpcionesDelMes(): OpcionesDelMes {
  const { todas, acreditaEn } = useCuentas()
  // Los planes de hoy, para estimar la comisión de los cobros viejos (COD-058).
  const planes = usePlanesDeTarjeta()
  // useCuentas arma objetos nuevos en cada dibujo: lo que cambia se mira por su contenido.
  const clave = JSON.stringify([todas, acreditaEn, planes])
  return useMemo(() => {
    const [cuentas, acredita, losPlanes] = JSON.parse(clave) as [typeof todas, typeof acreditaEn, typeof planes]
    return { acreditaEn: acredita, cuentasConImpuesto: cuentasConImpuesto(cuentas), planes: losPlanes }
  }, [clave])
}
