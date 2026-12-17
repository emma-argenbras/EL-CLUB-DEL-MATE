import { useCallback, useRef, useState } from 'react'

/**
 * Que un formulario guarde una sola vez (17/12, COD-046).
 *
 * En la PC lenta del local un doble clic entraba dos veces: el formulario
 * espera algo (await) antes de limpiarse, y el estado de React («guardando»)
 * recién cambia en el próximo dibujo, así que el segundo clic llega antes.
 * Dos toques eran dos ventas, dos egresos o dos pases a caja grande. La
 * traba es una referencia que se marca en el mismo momento del primer
 * toque, antes de esperar nada: el segundo la encuentra ocupada y no hace
 * nada.
 */
export interface Traba {
  ocupada: boolean
}

/** Corre `hacer` si la traba está libre, y la libera al terminar (aunque falle). Si estaba ocupada, no hace nada. */
export async function unaSolaVez<T>(traba: Traba, hacer: () => Promise<T> | T): Promise<T | undefined> {
  if (traba.ocupada) return undefined
  traba.ocupada = true
  try {
    return await hacer()
  } finally {
    traba.ocupada = false
  }
}

/**
 * Para un botón que guarda: `correr` deja pasar un toque por vez, y
 * `guardando` sirve para deshabilitar el botón y decir «Guardando…».
 */
export function useUnaVez(): {
  guardando: boolean
  correr: <T>(hacer: () => Promise<T> | T) => Promise<T | undefined>
} {
  const traba = useRef<Traba>({ ocupada: false })
  const [guardando, setGuardando] = useState(false)
  const correr = useCallback(async <T,>(hacer: () => Promise<T> | T): Promise<T | undefined> => {
    if (traba.current.ocupada) return undefined
    setGuardando(true)
    try {
      return await unaSolaVez(traba.current, hacer)
    } finally {
      setGuardando(false)
    }
  }, [])
  return { guardando, correr }
}
