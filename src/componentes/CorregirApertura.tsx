import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Arqueo, type Jornada } from '../db/db'
import { corregirApertura } from '../db/corregirApertura'
import { totalArqueo } from '../lib/calculos'
import { arqueoParaCorregir, motivoDeLaApertura, turnoAnteriorCerrado } from '../lib/corregirApertura'
import { fechaLinda, plata } from '../lib/formato'
import ArqueoCaja from './ArqueoCaja'

/**
 * «✎ Corregir la apertura» de un turno abierto (12/12, COD-030): se vuelve
 * a contar la caja con la que se abrió, con motivo, y queda en el
 * historial. Quién lo ve lo decide puedeCorregirApertura.
 */
export default function CorregirApertura({ jornada }: { jornada: Jornada }) {
  const [abierto, setAbierto] = useState(false)
  const [arqueo, setArqueo] = useState<Arqueo>(() => arqueoParaCorregir(jornada))
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const anterior = useLiveQuery(
    async () => turnoAnteriorCerrado(await db.jornadas.where('fecha').belowOrEqual(jornada.fecha).toArray(), jornada),
    [jornada.id, jornada.fecha, jornada.turno],
  )

  async function guardar() {
    setError('')
    setGuardando(true)
    try {
      const r = await corregirApertura(jornada.id, arqueo, motivo, (a, d) => motivoDeLaApertura(motivo, a, d, plata))
      setHecho(`Apertura corregida: de ${plata(r.antes)} a ${plata(r.despues)}. El efectivo esperado ya está al día.`)
      setAbierto(false)
      setMotivo('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGuardando(false)
    }
  }

  const nueva = totalArqueo(arqueo)
  return (
    <>
      {hecho && (
        <div className="aviso aviso-ok" style={{ marginTop: 8, marginBottom: 0 }} role="status">
          {hecho}
        </div>
      )}
      {!abierto ? (
        <button
          className="boton-chico"
          style={{ marginTop: 8, marginLeft: 0 }}
          onClick={() => {
            setArqueo(arqueoParaCorregir(jornada))
            setHecho(null)
            setAbierto(true)
          }}
        >
          ✎ Corregir la apertura
        </button>
      ) : (
        <div className="cambiar-pago" role="group" aria-label="Corregir la apertura">
          <p className="tarjeta-titulo" style={{ marginBottom: 6 }}>
            Corregir la apertura · ahora {plata(jornada.cajaInicial)}
          </p>
          {anterior && (
            <p className="silencio" style={{ marginTop: 0 }} aria-label="Turno anterior">
              El turno anterior ({fechaLinda(anterior.jornada.fecha)} {anterior.jornada.turno === 'M' ? 'mañana' : 'tarde'}) cerró con{' '}
              <strong>{plata(anterior.cerroCon)}</strong>.
              {Math.abs(anterior.cerroCon - jornada.cajaInicial) >= 1 &&
                ` La apertura de ahora tiene ${plata(Math.abs(jornada.cajaInicial - anterior.cerroCon))} ${jornada.cajaInicial > anterior.cerroCon ? 'de más' : 'de menos'} que eso.`}
            </p>
          )}
          <ArqueoCaja arqueo={arqueo} onCambiar={setArqueo} titulo="Conteo de la apertura" />
          <div className="campo">
            <label htmlFor="apertura-motivo">¿Por qué se corrige?</label>
            <input
              id="apertura-motivo"
              value={motivo}
              onChange={(e) => {
                setError('')
                setMotivo(e.target.value)
              }}
              placeholder="Por ejemplo: se contó mal un billete al abrir"
            />
          </div>
          {error && <div className="aviso aviso-error">{error}</div>}
          <div className="botonera">
            <button className="boton-principal boton-chico" disabled={guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : `Guardar la apertura con ${plata(nueva)}`}
            </button>
            <button className="boton-chico" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </>
  )
}
