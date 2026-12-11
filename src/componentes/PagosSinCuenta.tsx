import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Movimiento } from '../db/db'
import { deshacerPase, pasarACuentaCorriente } from '../db/pagosComoGasto'
import { fechaLinda, plata } from '../lib/formato'
import { esPagoSinCuenta, gastosEnlazados, proveedorSugerido } from '../lib/pagosComoGasto'
import { useSesion } from '../sync/useSesion'

/**
 * En Gastos, para quien está al mando (11/12, COD-029): los pagos a
 * proveedores del mes cargados como gasto que todavía no están en ninguna
 * cuenta corriente. De a uno: se elige el proveedor (viene sugerido por el
 * concepto) y queda como pago en su cuenta, enganchado al mismo gasto.
 * También los que se pasaron, para deshacerlo.
 */
export default function PagosSinCuenta({ gastos }: { gastos: Movimiento[] }) {
  const sesion = useSesion()
  const cuentaCorriente = useLiveQuery(() => db.movimientosProveedor.where('tipo').equals('pago').toArray(), [])
  const proveedores = useLiveQuery(() => db.proveedores.toArray(), [])
  const [error, setError] = useState('')
  if (!cuentaCorriente || !proveedores) return null

  const enlazados = gastosEnlazados(cuentaCorriente)
  const sinPasar = gastos.filter((m) => esPagoSinCuenta(m, enlazados))
  const ids = new Set(gastos.map((m) => m.id))
  const pasados = cuentaCorriente.filter((p) => p.pasadoDesdeGasto && p.movimientoGastoId && ids.has(p.movimientoGastoId))
  if (sinPasar.length === 0 && pasados.length === 0) return null

  const activos = proveedores.filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre))
  const nombreDe = new Map(proveedores.map((p) => [p.id, p.nombre]))
  const conceptoDe = new Map(gastos.map((m) => [m.id, m]))

  return (
    <div className="tarjeta" style={{ marginTop: 12 }} id="pagos-a-proveedores" aria-label="Pagos a proveedores sin pasar a la cuenta corriente">
      <p className="tarjeta-titulo">Pagos a proveedores sin pasar a la cuenta corriente ({sinPasar.length})</p>
      <p className="silencio" style={{ marginTop: 0 }}>
        Se cargaron como gasto de PROVEEDORES y no desde «Registrar pago», así que la cuenta corriente los sigue mostrando
        como deuda. Elegí de qué proveedor era cada uno: queda como pago en su cuenta, enganchado a este mismo gasto. No se
        carga otro gasto ni se toca ninguna caja.
      </p>
      {error && <div className="aviso aviso-error">{error}</div>}
      <ul className="lista">
        {sinPasar.map((m) => (
          <FilaSinPasar
            key={m.id}
            gasto={m}
            proveedores={activos}
            sugerido={proveedorSugerido(m.concepto, proveedores)}
            onPasar={async (proveedorId) => {
              setError('')
              try {
                await pasarACuentaCorriente(m.id, proveedorId, sesion.email)
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e))
              }
            }}
          />
        ))}
      </ul>
      {pasados.length > 0 && (
        <>
          <p className="item-sub" style={{ fontWeight: 600, marginTop: 10 }}>
            Pasados a una cuenta corriente
          </p>
          <ul className="lista">
            {pasados.map((p) => {
              const g = conceptoDe.get(p.movimientoGastoId ?? '')
              return (
                <li className="item" key={p.id}>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{g?.concepto ?? 'Pago'}</div>
                    <div className="item-sub">
                      {fechaLinda(p.fecha)} · en la cuenta de{' '}
                      <Link to={`/proveedores?ver=${encodeURIComponent(p.proveedorId)}&cuenta=1`}>
                        {nombreDe.get(p.proveedorId) ?? p.proveedorId}
                      </Link>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="item-monto">{plata(p.monto)}</div>
                    <button
                      className="boton-chico"
                      style={{ marginTop: 4 }}
                      onClick={() => {
                        if (!confirm(`¿Sacar este pago de la cuenta de ${nombreDe.get(p.proveedorId) ?? 'el proveedor'}? El gasto queda en Gastos como estaba.`)) return
                        void deshacerPase(p.id).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
                      }}
                    >
                      Deshacer
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function FilaSinPasar({
  gasto,
  proveedores,
  sugerido,
  onPasar,
}: {
  gasto: Movimiento
  proveedores: { id: string; nombre: string }[]
  sugerido: string | null
  onPasar: (proveedorId: string) => Promise<void>
}) {
  const [elegido, setElegido] = useState(sugerido ?? '')
  const [guardando, setGuardando] = useState(false)
  return (
    <li className="item">
      <div style={{ minWidth: 0 }}>
        <div className="item-titulo">{gasto.concepto}</div>
        <div className="item-sub">
          {fechaLinda(gasto.fecha)} · {gasto.tipo === 'EGRESO_CAJA' ? 'egreso del turno' : 'gasto'}
        </div>
        <div className="item-sub" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            aria-label={`Proveedor de ${gasto.concepto}`}
            value={elegido}
            onChange={(e) => setElegido(e.target.value)}
            style={{ padding: '2px 6px', fontSize: '0.78rem', width: 'auto' }}
          >
            <option value="">¿De qué proveedor?</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.id === sugerido ? ' (parece este)' : ''}
              </option>
            ))}
          </select>
          <button
            className="boton-chico"
            disabled={!elegido || guardando}
            onClick={() => {
              setGuardando(true)
              void onPasar(elegido).finally(() => setGuardando(false))
            }}
          >
            Es un pago a este proveedor
          </button>
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="item-monto">{plata(gasto.monto)}</div>
      </div>
    </li>
  )
}
