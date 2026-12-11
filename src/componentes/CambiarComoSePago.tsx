import { useState } from 'react'
import { MEDIOS_PAGO, type MedioPago, type Venta } from '../db/db'
import { cambiarComoSePago } from '../db/cambiarPago'
import {
  avisoDelCierre,
  cobrosActuales,
  describirCobros,
  efectivoDe,
  motivoDelCambioDePago,
  problemaDelCambio,
  tieneRecargo,
  totalDeLaVenta,
  type CobroEditable,
} from '../lib/cambiarPago'
import { cuentaDelCobro, cuentaParaGuardar, preguntaLaCuenta } from '../lib/cuentaDelCobro'
import { leerNumero, plata } from '../lib/formato'
import { nombreDelPlan, planAlElegirMedio, planesDe } from '../lib/tarjetas'
import { usePlanesDeTarjeta } from '../lib/usePlanesDeTarjeta'
import type { Cuentas } from '../lib/useCuentas'
import CampoPlata from './CampoPlata'
import { ElegirCuenta } from './CuentaDelCobro'

interface Linea {
  clave: number
  medio: MedioPago
  monto: string
  planId: string | null
  cuenta: string | null
}

let siguiente = 1

/**
 * Cambiar cómo se pagó una venta o un ticket ya cargados (11/12, COD-028).
 * Solo quien está al mando. Los medios, los montos, la cuenta de un QR o
 * una transferencia y el plan de una tarjeta; el total no cambia.
 */
export default function CambiarComoSePago({
  filas,
  cuentas,
  diferenciaDelCierre,
  onListo,
  onCancelar,
}: {
  filas: Venta[]
  cuentas: Cuentas
  /** Con el turno cerrado y contado: lo que dio el cierre (contado menos esperado). null si no. */
  diferenciaDelCierre: number | null
  onListo: (texto: string) => void
  onCancelar: () => void
}) {
  usePlanesDeTarjeta()
  const [lineas, setLineas] = useState<Linea[]>(() =>
    cobrosActuales(filas).map((c) => ({ clave: siguiente++, medio: c.medio, monto: String(c.monto), planId: c.planId, cuenta: c.cuenta })),
  )
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const total = totalDeLaVenta(filas)

  if (tieneRecargo(filas)) {
    return (
      <div className="aviso aviso-ojo" style={{ marginTop: 8 }} role="group" aria-label="Cambiar cómo se pagó">
        Tiene recargo de tarjeta: el recargo cambia el total, así que para cambiar cómo se pagó hay que borrarla y
        cargarla de nuevo.{' '}
        <button className="boton-chico" onClick={onCancelar}>
          Entendido
        </button>
      </div>
    )
  }

  const nuevos: CobroEditable[] = lineas.map((l) => ({
    medio: l.medio,
    monto: leerNumero(l.monto) ?? 0,
    planId: planesDe(l.medio).length > 0 ? l.planId : null,
    cuenta: cuentaParaGuardar(l.medio, l.cuenta, cuentas.acreditaEn),
  }))
  const suman = Math.round(nuevos.reduce((s, c) => s + c.monto, 0) * 100) / 100
  const cambiar = (clave: number, cambios: Partial<Linea>) => {
    setError('')
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)))
  }

  async function guardar() {
    const problema = problemaDelCambio(filas, nuevos)
    if (problema) {
      setError(problema)
      return
    }
    const antes = cobrosActuales(filas).map((c) => ({
      ...c,
      cuenta: preguntaLaCuenta(c.medio) ? cuentaDelCobro(c, cuentas.acreditaEn) || null : null,
    }))
    const aviso = avisoDelCierre(efectivoDe(antes), efectivoDe(nuevos), diferenciaDelCierre)
    if (aviso && !confirm(aviso)) return
    const de = describirCobros(antes, cuentas.nombre)
    const a = describirCobros(nuevos, cuentas.nombre)
    setGuardando(true)
    try {
      await cambiarComoSePago(filas, nuevos, motivoDelCambioDePago(de, a))
      onListo(`Cómo se pagó: de ${de} a ${a}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setGuardando(false)
    }
  }

  return (
    <div className="cambiar-pago" role="group" aria-label="Cambiar cómo se pagó">
      <p className="tarjeta-titulo" style={{ marginBottom: 6 }}>
        Cambiar cómo se pagó · {plata(total)}
      </p>
      {lineas.map((l, i) => {
        const planes = planesDe(l.medio)
        return (
          <div key={l.clave} className="cambiar-pago-linea">
            <div className="grilla grilla-2">
              <div className="campo">
                <label htmlFor={`cp-medio-${l.clave}`}>{lineas.length > 1 ? `Medio ${i + 1}` : 'Medio de pago'}</label>
                <select
                  id={`cp-medio-${l.clave}`}
                  value={l.medio}
                  onChange={(e) => {
                    const medio = e.target.value as MedioPago
                    cambiar(l.clave, { medio, planId: planAlElegirMedio(medio), cuenta: null })
                  }}
                >
                  {MEDIOS_PAGO.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor={`cp-monto-${l.clave}`}>Monto</label>
                <CampoPlata id={`cp-monto-${l.clave}`} value={l.monto} onChange={(t) => cambiar(l.clave, { monto: t })} placeholder="0" />
              </div>
            </div>
            <ElegirCuenta
              id={`cp-cuenta-${l.clave}`}
              medio={l.medio}
              elegida={l.cuenta}
              cuentas={cuentas}
              onElegir={(cuenta) => cambiar(l.clave, { cuenta })}
            />
            {planes.length > 1 && (
              <div className="campo">
                <label htmlFor={`cp-plan-${l.clave}`}>Tarjeta y plan</label>
                <select id={`cp-plan-${l.clave}`} value={l.planId ?? ''} onChange={(e) => cambiar(l.clave, { planId: e.target.value || null })}>
                  <option value="">Elegí la tarjeta…</option>
                  {planes.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {nombreDelPlan(pl)}
                      {pl.recargoPct > 0 ? ` · recargo ${pl.recargoPct} %` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {lineas.length > 1 && (
              <button className="boton-chico" style={{ marginBottom: 8 }} onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}>
                Sacar este medio
              </button>
            )}
          </div>
        )
      })}
      <div className="botonera" style={{ marginTop: 0 }}>
        <button
          className="boton-chico"
          onClick={() =>
            setLineas((ls) => [
              ...ls,
              { clave: siguiente++, medio: 'EFECTIVO', monto: String(Math.max(0, Math.round((total - suman) * 100) / 100)), planId: null, cuenta: null },
            ])
          }
        >
          + Otro medio
        </button>
      </div>
      <p className="silencio" style={{ margin: '6px 0' }}>
        Suman {plata(suman)} de {plata(total)}. El total no cambia; queda en el historial.
      </p>
      {error && <div className="aviso aviso-error">{error}</div>}
      <div className="botonera">
        <button className="boton-principal boton-chico" disabled={guardando} onClick={() => void guardar()}>
          {guardando ? 'Guardando…' : 'Guardar cómo se pagó'}
        </button>
        <button className="boton-chico" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
