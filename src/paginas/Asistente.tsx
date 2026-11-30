import { useEffect, useRef, useState } from 'react'
import { enOrden, problemaDelMensaje, sinLeer, type MensajeAsistente } from '../lib/asistente'
import { haceCuanto } from '../lib/formato'
import { useSesion } from '../sync/useSesion'

/** Cada cuánto se pregunta si llegó la respuesta, con la pantalla abierta. */
const CADA = 20_000

/**
 * La pantalla «Asistente» (30/11, COD-018): Sandra le escribe al asistente
 * y ve la respuesta acá mismo. Cada mensaje despierta al asistente (como
 * mucho una vez cada 10 minutos, ver functions/src). Está apagada hasta que
 * estén las reglas y las funciones (lib/asistente.ts).
 */
export default function Asistente() {
  const sesion = useSesion()
  const [mensajes, setMensajes] = useState<MensajeAsistente[] | null>(null)
  const [texto, setTexto] = useState('')
  const [mandando, setMandando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abajo = useRef<HTMLDivElement>(null)

  async function cargar() {
    try {
      const { leerMensajes, marcarLeidas } = await import('../sync/asistenteNube')
      const leidos = enOrden(await leerMensajes())
      setMensajes(leidos)
      const nuevos = sinLeer(leidos).map((m) => m.id)
      if (nuevos.length > 0) await marcarLeidas(nuevos)
    } catch (e) {
      setError(`No se pudo leer: ${e instanceof Error ? e.message : String(e)}. Hace falta conexión.`)
    }
  }

  useEffect(() => {
    void cargar()
    const reloj = setInterval(() => void cargar(), CADA)
    return () => clearInterval(reloj)
  }, [])

  useEffect(() => {
    abajo.current?.scrollIntoView({ block: 'end' })
  }, [mensajes?.length])

  async function mandar() {
    const problema = problemaDelMensaje(texto)
    if (problema) return setError(problema)
    setMandando(true)
    setError(null)
    try {
      const { mandarMensaje } = await import('../sync/asistenteNube')
      await mandarMensaje(texto, { email: sesion.email, nombre: sesion.perfil?.nombre ?? null })
      setTexto('')
      await cargar()
    } catch (e) {
      setError(`No se mandó: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setMandando(false)
    }
  }

  return (
    <>
      <h2>Asistente</h2>
      <p className="silencio">
        Escribile lo que necesites. Lo lee el asistente (como mucho cada 10 minutos, si mandás varios juntos) y la
        respuesta aparece acá. Los mensajes no quedan guardados en este aparato.
      </p>
      <div className="tarjeta" aria-label="Conversación con el asistente">
        {mensajes === null ? (
          <p className="vacio">Cargando…</p>
        ) : mensajes.length === 0 ? (
          <p className="vacio">Todavía no hay mensajes.</p>
        ) : (
          <ul className="lista conversacion">
            {mensajes.map((m) => (
              <li key={m.id} className={m.de === 'asistente' ? 'mensaje mensaje-asistente' : 'mensaje mensaje-persona'}>
                <div className="item-sub silencio">
                  {m.de === 'asistente' ? 'Asistente' : m.quienNombre || 'Vos'} · {haceCuanto(m.cuando)}
                  {m.de === 'persona' && (m.contestado ? ' · contestado' : ' · esperando respuesta')}
                </div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</div>
              </li>
            ))}
          </ul>
        )}
        <div ref={abajo} />
      </div>
      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="asistente-texto">Tu mensaje</label>
          <textarea id="asistente-texto" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
        {error && <div className="aviso aviso-error">{error}</div>}
        <button className="boton-principal" style={{ width: '100%' }} disabled={mandando || !texto.trim()} onClick={() => void mandar()}>
          {mandando ? 'Mandando…' : 'Mandar'}
        </button>
      </div>
    </>
  )
}
