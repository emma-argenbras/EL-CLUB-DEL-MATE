import { useState } from 'react'
import { listaDeLaLimpieza, limpiarTurnosDeLaImportacion, type ResultadoDeLaLimpieza } from '../db/limpiezaImportacion'
import { fechaLinda, plata } from '../lib/formato'
import {
  preguntaDeLaLimpieza,
  resumenDelPlan,
  totalDeLaCopia,
  type CopiaDelTurno,
  type GrupoParaLimpiar,
} from '../lib/limpiezaImportacion'
import { obtenerEstadoNube } from '../sync/estado'

type Revision = { pedidas: number; siguenEnElServidor: string[]; sinConstancia: string[] } | null

const nombreTurno = (g: Pick<GrupoParaLimpiar, 'fecha' | 'turno'>) => `${fechaLinda(g.fecha)} ${g.turno === 'M' ? 'mañana' : 'tarde'}`
const deUna = (c: CopiaDelTurno) => `${c.ventas.length} ${c.ventas.length === 1 ? 'venta' : 'ventas'}, ${plata(totalDeLaCopia(c))}`

/**
 * Limpiar los turnos repetidos de la importación (11/12, COD-027, con el
 * OK de Emmanuel en Code). Solo un dueño. Primero la lista, después el
 * botón; al final se confirma con el servidor. Ver lib/limpiezaImportacion.ts.
 */
export default function LimpiezaImportacion({ quien, onVerDia }: { quien: string | null; onVerDia: (fecha: string) => void }) {
  const [plan, setPlan] = useState<GrupoParaLimpiar[] | null>(null)
  const [armando, setArmando] = useState(false)
  const [avance, setAvance] = useState<string | null>(null)
  const [resultado, setResultado] = useState<ResultadoDeLaLimpieza | null>(null)
  const [revision, setRevision] = useState<Revision | 'revisando'>(null)
  const [error, setError] = useState('')

  async function armar() {
    setError('')
    setArmando(true)
    try {
      setPlan(await listaDeLaLimpieza(new Set(obtenerEstadoNube().retenidos.map((t) => t.id))))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setArmando(false)
    }
  }

  async function revisar(ids: string[]) {
    setRevision('revisando')
    const { revisarLimpiezaEnElServidor } = await import('../sync/motor')
    setRevision(await revisarLimpiezaEnElServidor(ids))
  }

  async function limpiar() {
    if (!plan) return
    const r = resumenDelPlan(plan)
    if (!confirm(preguntaDeLaLimpieza(r, plata))) return
    setError('')
    try {
      const hecho = await limpiarTurnosDeLaImportacion(plan, quien, (i, n) => setAvance(`Borrando… ${i} de ${n}`))
      setAvance(null)
      setResultado(hecho)
      setPlan(null)
      if (hecho.borrados.length > 0) await revisar(hecho.borrados)
    } catch (e) {
      setAvance(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const resumen = plan ? resumenDelPlan(plan) : null
  const iguales = plan?.filter((g) => g.decision.tipo === 'iguales') ?? []
  const distintas = plan?.filter((g) => g.decision.tipo === 'distintas') ?? []

  return (
    <div className="tarjeta" aria-label="Limpiar los turnos repetidos de la importación">
      <p className="tarjeta-titulo">Limpiar los turnos repetidos de la importación</p>
      <p className="silencio" style={{ marginTop: 0 }}>
        Las copias de los meses de la planilla vieja que trajo cada aparato. Los reportes de esos meses suman sus ventas de
        más. Primero se arma la lista y no se toca nada; se borran solo las copias iguales, con sus ventas, y queda un turno
        por fecha y horario. Solo para un dueño.
      </p>
      {error && <div className="aviso aviso-error">{error}</div>}

      {!plan && !resultado && (
        <button className="boton-chico" disabled={armando} onClick={() => void armar()}>
          {armando ? 'Armando la lista…' : 'Armar la lista (no borra nada)'}
        </button>
      )}

      {plan && resumen && (
        <>
          {plan.length === 0 ? (
            <p className="vacio">No hay turnos repetidos de la importación.</p>
          ) : (
            <div aria-label="Lo que se haría">
              <div className="fila">
                <span className="fila-etiqueta">Se borran (copias iguales)</span>
                <span className="fila-valor">
                  {resumen.turnos} {resumen.turnos === 1 ? 'turno' : 'turnos'} · {resumen.ventas}{' '}
                  {resumen.ventas === 1 ? 'venta' : 'ventas'} · {resumen.movimientos}{' '}
                  {resumen.movimientos === 1 ? 'movimiento' : 'movimientos'}
                </span>
              </div>
              <div className="fila">
                <span className="fila-etiqueta">Lo que los reportes dejan de sumar de más</span>
                <span className="fila-valor">{plata(resumen.plata)}</span>
              </div>
              <div className="fila">
                <span className="fila-etiqueta">No se tocan (no son iguales)</span>
                <span className="fila-valor">{resumen.distintos}</span>
              </div>

              {iguales.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary>Ver las {iguales.length} fechas y horarios que se limpian</summary>
                  <ul className="lista" aria-label="Se limpian">
                    {iguales.map((g) =>
                      g.decision.tipo === 'iguales' ? (
                        <li className="item" key={g.fecha + g.turno}>
                          <div style={{ minWidth: 0 }}>
                            <div className="item-titulo">{nombreTurno(g)}</div>
                            <div className="item-sub">
                              Queda una ({deUna(g.decision.queda)}) · se {g.decision.seBorran.length === 1 ? 'borra' : 'borran'}{' '}
                              {g.decision.seBorran.length} igual{g.decision.seBorran.length === 1 ? '' : 'es'}
                            </div>
                          </div>
                        </li>
                      ) : null,
                    )}
                  </ul>
                </details>
              )}

              {distintas.length > 0 && (
                <details style={{ marginTop: 8 }} open>
                  <summary>Los {distintas.length} que no se tocan: miralos en Turnos del día</summary>
                  <ul className="lista" aria-label="No se tocan">
                    {distintas.map((g) => (
                      <li className="item" key={g.fecha + g.turno}>
                        <div style={{ minWidth: 0 }}>
                          <div className="item-titulo">{nombreTurno(g)}</div>
                          <div className="item-sub">
                            {g.copias.map(deUna).join(' / ')} · {g.decision.tipo === 'distintas' ? g.decision.porque : ''}
                          </div>
                        </div>
                        <button className="boton-chico" onClick={() => onVerDia(g.fecha)}>
                          Ver el día
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="botonera">
                {resumen.turnos > 0 && (
                  <button className="boton-principal" disabled={avance !== null} onClick={() => void limpiar()}>
                    {avance ?? `Borrar las ${resumen.turnos} copias iguales`}
                  </button>
                )}
                <button className="boton-chico" disabled={avance !== null} onClick={() => setPlan(null)}>
                  Cerrar la lista
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {resultado && (
        <div aria-label="Resultado de la limpieza">
          <div className="aviso aviso-ok">
            Se borraron {resultado.borrados.length} {resultado.borrados.length === 1 ? 'turno copia' : 'turnos copia'}, con{' '}
            {resultado.ventas} {resultado.ventas === 1 ? 'venta' : 'ventas'} y {resultado.movimientos}{' '}
            {resultado.movimientos === 1 ? 'movimiento' : 'movimientos'}. Queda en el historial.
            {resultado.salteados.length > 0 &&
              ` No se tocaron ${resultado.salteados.length} porque cambiaron desde que se armó la lista: ${resultado.salteados.join(', ')}.`}
          </div>
          {revision === 'revisando' ? (
            <p className="silencio">Confirmando con el servidor…</p>
          ) : revision === null ? (
            <div className="aviso aviso-ojo">
              No se pudo confirmar con el servidor: fijate que haya internet y tocá «Revisar de nuevo».
            </div>
          ) : revision.siguenEnElServidor.length === 0 && revision.sinConstancia.length === 0 ? (
            <div className="aviso aviso-ok">
              Confirmado con el servidor: los {revision.pedidas} turnos ya no están y cada uno tiene su constancia, así que ningún
              aparato atrasado los vuelve a subir.
            </div>
          ) : (
            <div className="aviso aviso-error">
              En el servidor: {revision.siguenEnElServidor.length} siguen estando y {revision.sinConstancia.length} no tienen
              constancia. No repitas la limpieza: sacale una foto a este aviso y mandásela a Emmanuel.
            </div>
          )}
          {revision !== 'revisando' && (
            <button className="boton-chico" onClick={() => void revisar(resultado.borrados)}>
              Revisar de nuevo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
