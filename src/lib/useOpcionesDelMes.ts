import { useMemo } from 'react'
import type { OpcionesDelMes } from './calculos'
import { cuentasConImpuesto } from './cuentas'
import { useCuentas } from './useCuentas'

/**
 * Lo que el resultado del mes necesita de Ajustes (18/12, COD-047): dónde
 * acredita cada medio y qué cuentas pagan el impuesto a los débitos y
 * créditos.
 */
export function useOpcionesDelMes(): OpcionesDelMes {
  const { todas, acreditaEn } = useCuentas()
  // useCuentas arma objetos nuevos en cada dibujo: lo que cambia se mira por su contenido.
  const clave = JSON.stringify([todas, acreditaEn])
  return useMemo(() => {
    const [cuentas, acredita] = JSON.parse(clave) as [typeof todas, typeof acreditaEn]
    return { acreditaEn: acredita, cuentasConImpuesto: cuentasConImpuesto(cuentas) }
  }, [clave])
}
