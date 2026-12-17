import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Jornada, type Movimiento, type Venta } from '../db/db'
import { cerrarTurnosSinConteo } from '../db/cerrarTurnosViejos'
import { resumirJornada } from '../lib/calculos'
import { hoyISO, plata } from '../lib/formato'
import { cualTurno, DIAS_PARA_SER_VIEJO, preguntaDelCierreSinConteo, turnosViejosAbiertos } from '../lib/turnosViejos'

/**
 * «Turnos viejos que quedaron abiertos» (16/12, COD-042): la lista, con
 * casillas, y «Cerrar los elegidos sin conteo». Solo un dueño (la pantalla
 * que la muestra lo decide). La lógica en lib/turnosViejos.ts.
 */
export default function CerrarTurnosViejos({ quien }: { quien: { email: string | null; nombre: string | null } }) {
  const [dias, setDias] = useState(String(DIAS_PARA_SER_VIEJO))
  const [destildados, setDestildados] = useState<Set<string>>(new Set())
  const [mensaje, setMensaje] = useState('')
  const [cerrando, setCerrando] = useState(false)
  const datos = useLiveQuery(async () => {
    const abiertos = (await db.jornadas.toArray()).filter((j) => j.estado === 'abierto')
    const ids = abiertos.map((j) => j.id)
    const [ventas, movimientos] = await Promise.all([
      db.ventas.where('jornadaId').anyOf(ids).toArray(),
      db.movimientos.where('jornadaId').anyOf(ids).toArray(),
    ])
    return { abiertos, ventas, movimientos }
  }, [])

  const n = Math.max(1, Math.floor(Number(dias) || DIAS_PARA_SER_VIEJO))
  const { paraCerrar, conPedido } = useMemo(
    () => turnosViejosAbiertos(datos?.abiertos ?? [], hoyISO(), n),
    [datos, n],
  )
  const detalle = useMemo(() => {
    const ventasDe = new Map<string, Venta[]>()
    const movimientosDe = new Map<string, Movimiento[]>()
    for (const v of datos?.ventas ?? []) ventasDe.set(v.jornadaId, [...(ventasDe.get(v.jornadaId) ?? []), v])
    for (const m of datos?.movimientos ?? []) if (m.jornadaId) movimientosDe.set(m.jornadaId, [...(movimientosDe.get(m.jornadaId) ?? []), m])
    return (j: Jornada) => {
      const ventas = ventasDe.get(j.id) ?? []
      return { ventas: ventas.length, esperado: resumirJornada(j.cajaInicial, ventas, movimientosDe.get(j.id) ?? []).cierreEsperado }
    }
  }, [datos])

  if (!datos || (paraCerrar.length === 0 && conPedido.length === 0 && !mensaje)) return null
  const elegidos = paraCerrar.filter((j) => !destildados.has(j.id))

  async function cerrar() {
    if (elegidos.length === 0) return
    if (!confirm(preguntaDelCierreSinConteo(elegidos))) return
    setCerrando(true)
    try {
      const hechos = await cerrarTurnosSinConteo(elegidos.map((j) => j.id), quien)
      setMensaje(`Listo: ${hechos === 1 ? 'se cerró 1 turno' : `se cerraron ${hechos} turnos`} sin conteo.`)
      setDestildados(new Set())
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : String(e))
    } finally {
      setCerrando(false)
    }
  }

  return (
    <div className="tarjeta" aria-label="Turnos viejos que quedaron abiertos">
      <p className="tarjeta-titulo">Turnos viejos que quedaron abiertos</p>
      <p className="silencio" style={{ marginTop: 0 }}>
        Los que nadie va a contar ya. Se cierran con la marca «cerrado sin conteo: turno viejo», sin arqueo ni
        diferencia y sin pedir visto bueno. Sus ventas y egresos quedan como están.
      </p>
      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}
      <div className="campo" style={{ maxWidth: 220 }}>
        <label htmlFor="tv-dias">De hace (días) o más</label>
        <input id="tv-dias" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value)} />
      </div>
      {paraCerrar.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="silencio" style={{ flex: 1 }}>
              Se cierran {elegidos.length} de {paraCerrar.length}
            </span>
            <button className="boton-chico" style={{ width: 'auto', flex: 'none' }} onClick={() => setDestildados(new Set())}>
              Todos
            </button>
            <button
              className="boton-chico"
              style={{ width: 'auto', flex: 'none' }}
              onClick={() => setDestildados(new Set(paraCerrar.map((j) => j.id)))}
            >
              Ninguno
            </button>
          </div>
          <ul className="lista" aria-label="Turnos para cerrar" style={{ maxHeight: 320, overflowY: 'auto' }}>
            {paraCerrar.map((j) => {
              const d = detalle(j)
              return (
                <li className="item" key={j.id} style={{ padding: '6px 0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, fontWeight: 400, margin: 0 }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={!destildados.has(j.id)}
                      onChange={() =>
                        setDestildados((s) => {
                          const nuevo = new Set(s)
                          if (nuevo.has(j.id)) nuevo.delete(j.id)
                          else nuevo.add(j.id)
                          return nuevo
                        })
                      }
                    />
                    <span style={{ minWidth: 0 }}>
                      <span className="item-titulo">{cualTurno(j)}</span>
                      <span className="item-sub" style={{ display: 'block' }}>
                        {j.vendedor ? `${j.vendedor} · ` : ''}
                        {d.ventas} {d.ventas === 1 ? 'venta' : 'ventas'} · efectivo esperado {plata(d.esperado)}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <button className="boton-principal" style={{ marginTop: 10, width: '100%' }} disabled={cerrando || elegidos.length === 0} onClick={() => void cerrar()}>
            {cerrando ? 'Cerrando…' : `Cerrar ${elegidos.length === 1 ? 'el elegido' : `los ${elegidos.length} elegidos`} sin conteo`}
          </button>
        </>
      )}
      {conPedido.length > 0 && (
        <p className="silencio" style={{ marginBottom: 0 }}>
          {conPedido.length === 1 ? 'Hay 1 turno viejo' : `Hay ${conPedido.length} turnos viejos`} con un pedido de cierre
          esperando ({conPedido.map(cualTurno).join(', ')}): esos tienen un conteo de verdad y se autorizan desde la Caja.
        </p>
      )}
    </div>
  )
}
