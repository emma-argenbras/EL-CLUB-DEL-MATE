/**
 * Que la app busque sola si hay una versión nueva (1/12, COD-020).
 *
 * El navegador mira si cambió el service worker cuando se entra a la app
 * desde cero, y no mucho más. La PC del local deja la app abierta todo el
 * día, y en el celular la app vuelve del fondo sin entrar de nuevo: el
 * cartel «Hay una versión nueva» no aparecía hasta que alguien tocaba 🔄.
 * El 1/12 Claude lo vio en el Chrome de agentes.
 *
 * Ahora se busca:
 * - al abrir;
 * - cada `CADA_CUANTO` (media hora) mientras la app está abierta;
 * - cuando la app vuelve a verse (se cambia de pestaña o de app y se
 *   vuelve), cuando la ventana recupera el foco y cuando vuelve internet.
 *
 * Buscar no cambia nada: si hay una versión nueva, aparece el cartel y se
 * aplica cuando la persona toca «Actualizar» (nunca en el medio de una
 * venta). Para no buscar de más, entre una búsqueda y la siguiente pasa por
 * lo menos `NO_ANTES_DE`, y sin internet no se busca.
 */

export const CADA_CUANTO = 30 * 60 * 1000
export const NO_ANTES_DE = 60 * 1000

/** Lo que hace falta del navegador; en las pruebas se pasa uno de mentira. */
export interface EntornoDeBusqueda {
  ventana: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setInterval' | 'clearInterval'>
  documento: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
  conInternet: () => boolean
  ahora: () => number
}

function entornoDelNavegador(): EntornoDeBusqueda {
  return {
    ventana: window,
    documento: document,
    conInternet: () => navigator.onLine !== false,
    ahora: () => Date.now(),
  }
}

/**
 * Empieza a buscar y devuelve con qué se deja de buscar. `buscar` es el
 * `update()` del registro del service worker; si falla (sin red, el servidor
 * no contesta), se deja para la próxima.
 */
export function vigilarVersionNueva(
  buscar: () => Promise<unknown> | unknown,
  entorno: EntornoDeBusqueda = entornoDelNavegador(),
): () => void {
  const { ventana, documento, conInternet, ahora } = entorno
  let ultima: number | null = null

  const intentar = () => {
    if (!conInternet()) return
    const t = ahora()
    if (ultima !== null && t - ultima < NO_ANTES_DE) return
    ultima = t
    try {
      void Promise.resolve(buscar()).catch((error) => console.warn('No se pudo buscar una versión nueva:', error))
    } catch (error) {
      console.warn('No se pudo buscar una versión nueva:', error)
    }
  }
  const alVolverAVerse = () => {
    if (documento.visibilityState === 'visible') intentar()
  }

  intentar()
  const reloj = ventana.setInterval(intentar, CADA_CUANTO)
  documento.addEventListener('visibilitychange', alVolverAVerse)
  ventana.addEventListener('focus', intentar)
  ventana.addEventListener('online', intentar)

  return () => {
    ventana.clearInterval(reloj)
    documento.removeEventListener('visibilitychange', alVolverAVerse)
    ventana.removeEventListener('focus', intentar)
    ventana.removeEventListener('online', intentar)
  }
}
