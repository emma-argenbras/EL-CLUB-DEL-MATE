import { useCallback, useRef, useSyncExternalStore } from 'react'
import { obtenerEstadoNube, suscribirseAEstadoNube, type EstadoSync } from './estado'

/**
 * Solo esos campos del estado, y el mismo objeto de antes si ninguno
 * cambió: así quien lo usa no se vuelve a dibujar por un cambio que no
 * mira.
 */
export function elegirCampos<K extends keyof EstadoSync>(
  estado: EstadoSync,
  campos: readonly K[],
  anterior: Pick<EstadoSync, K> | null,
): Pick<EstadoSync, K> {
  if (anterior && campos.every((c) => anterior[c] === estado[c])) return anterior
  const elegido = {} as Pick<EstadoSync, K>
  for (const c of campos) elegido[c] = estado[c]
  return elegido
}

/** Estado reactivo de la sincronizacion con la nube, para usar en cualquier pantalla. */
export function useEstadoNube(): EstadoSync
/**
 * Solo esos campos (28/11, COD-011). Cada tanda que baja del servidor
 * anota la hora en `ultimaRecepcion`, y con el estado entero la app se
 * volvía a dibujar completa cada vez —con una venta en otro aparato
 * bajan varias tandas—, aunque en pantalla no cambiara nada. `campos`
 * tiene que ser siempre la misma lista (una constante).
 */
export function useEstadoNube<K extends keyof EstadoSync>(campos: readonly K[]): Pick<EstadoSync, K>
export function useEstadoNube<K extends keyof EstadoSync>(campos?: readonly K[]) {
  const anterior = useRef<Pick<EstadoSync, K> | null>(null)
  const obtener = useCallback(() => {
    if (!campos) return obtenerEstadoNube()
    anterior.current = elegirCampos(obtenerEstadoNube(), campos, anterior.current)
    return anterior.current
  }, [campos])
  return useSyncExternalStore(suscribirseAEstadoNube, obtener)
}
