import { Component, type ReactNode } from 'react'

/**
 * Las pantallas que no se usan al vender se cargan aparte (16/12, COD-039):
 * la primera vez que se abre una, el navegador trae su archivo, que el
 * service worker ya guardó para andar sin conexión. Mientras llega se ve
 * «Abriendo…».
 *
 * Si no llega (pasa si se publicó una versión nueva y este aparato todavía
 * tiene la vieja sin su service worker, o si algo de la pantalla falla), en
 * vez de quedar la app en blanco se avisa, con «Recargar» y el camino de
 * vuelta al Panel. `key` con la dirección: al ir a otra pantalla, se vuelve
 * a intentar.
 */
export class PantallaQueNoCarga extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }

  static getDerivedStateFromError() {
    return { fallo: true }
  }

  componentDidCatch(error: unknown) {
    console.warn('No se pudo abrir la pantalla:', error)
  }

  render() {
    if (!this.state.fallo) return this.props.children
    return (
      <div className="tarjeta" role="alert">
        <p className="tarjeta-titulo">No se pudo abrir esta pantalla</p>
        <p className="silencio">
          Puede ser que la app se haya actualizado mientras estaba abierta. Recargala y probá de nuevo: lo que ya
          estaba guardado no se pierde.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="boton-principal" style={{ flex: 1 }} onClick={() => window.location.reload()}>
            Recargar
          </button>
          <button
            style={{ flex: 1 }}
            onClick={() => {
              window.location.hash = '#/'
            }}
          >
            Ir al Panel
          </button>
        </div>
      </div>
    )
  }
}

export function AbriendoPantalla() {
  return (
    <p className="silencio" aria-live="polite" style={{ padding: 16 }}>
      Abriendo…
    </p>
  )
}
