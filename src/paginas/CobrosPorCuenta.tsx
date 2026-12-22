import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { cobrosDeLaCuenta, listadoCsv } from '../lib/cobrosPorCuenta'
import { fechaLinda, mesActualISO, plata } from '../lib/formato'
import { useCuentas } from '../lib/useCuentas'

/** Desde el 9/12 (COD-025) cada QR o transferencia guarda la cuenta elegida al cobrar. */
const DESDE_QUE_SE_ELIGE = '2026-12-09'

function rangoDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(a, m, 0).getDate()
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, '0')}` }
}

/**
 * Cobro por cobro, lo que entró en una cuenta en un período (22/12,
 * COD-067): para saber qué facturar con cada titular. Solo lectura. La
 * cuenta de cada cobro, en lib/cobrosPorCuenta.ts.
 */
export default function CobrosPorCuenta() {
  const cuentas = useCuentas()
  const conCuenta = cuentas.todas.filter((c) => c.tipo !== 'efectivo')
  const [elegida, setElegida] = useState<string>('')
  const cuenta = elegida || conCuenta.find((c) => c.activa)?.id || conCuenta[0]?.id || ''
  const [mes, setMes] = useState(mesActualISO())
  const [rango, setRango] = useState(() => rangoDelMes(mesActualISO()))

  const datos = useLiveQuery(async () => {
    if (!rango.desde || !rango.hasta || rango.desde > rango.hasta) return { ventas: [], turnos: new Map() }
    const [ventas, jornadas] = await Promise.all([
      db.ventas.where('fecha').between(rango.desde, rango.hasta, true, true).toArray(),
      db.jornadas.where('fecha').between(rango.desde, rango.hasta, true, true).toArray(),
    ])
    return { ventas, turnos: new Map(jornadas.map((j) => [j.id, j])) }
  }, [rango.desde, rango.hasta])

  const listado = datos && cuenta ? cobrosDeLaCuenta(datos.ventas, cuenta, cuentas.acreditaEn, datos.turnos) : null
  const laCuenta = cuentas.todas.find((c) => c.id === cuenta)
  const nombre = cuentas.nombre(cuenta)
  const titular = laCuenta?.titular?.trim() || null
  const cuentaDeAjustes = (['QR', 'TRANSFERENCIA'] as const).map((m) => cuentas.acreditaEn[m]).filter(Boolean)
  const incluyeAntes = rango.desde < DESDE_QUE_SE_ELIGE

  function elegirMes(valor: string) {
    setMes(valor)
    if (/^\d{4}-\d{2}$/.test(valor)) setRango(rangoDelMes(valor))
  }

  function bajar() {
    if (!listado) return
    const csv = listadoCsv(listado, nombre, titular)
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cobros-${nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${rango.desde}-a-${rango.hasta}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <h2>Cobros por cuenta</h2>
      <p className="silencio" style={{ marginTop: 0 }}>
        Cobro por cobro, lo que entró en una cuenta: para saber qué facturar con cada titular. No cambia nada.{' '}
        <Link to="/caja-grande">Volver a la caja grande</Link>
      </p>

      <div className="tarjeta" aria-label="Qué cobros">
        <div className="campo">
          <label htmlFor="cobros-cuenta">Cuenta</label>
          <select id="cobros-cuenta" value={cuenta} onChange={(e) => setElegida(e.target.value)}>
            {conCuenta.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
                {c.activa ? '' : ' (apagada)'}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="cobros-mes">Mes</label>
          <input id="cobros-mes" type="month" value={mes} onChange={(e) => elegirMes(e.target.value)} />
        </div>
        <div className="botonera">
          <div className="campo" style={{ flex: 1 }}>
            <label htmlFor="cobros-desde">Desde</label>
            <input id="cobros-desde" type="date" value={rango.desde} onChange={(e) => { setMes(''); setRango((r) => ({ ...r, desde: e.target.value })) }} />
          </div>
          <div className="campo" style={{ flex: 1 }}>
            <label htmlFor="cobros-hasta">Hasta</label>
            <input id="cobros-hasta" type="date" value={rango.hasta} onChange={(e) => { setMes(''); setRango((r) => ({ ...r, hasta: e.target.value })) }} />
          </div>
        </div>
        <p className="silencio" aria-label="Titular" style={{ marginBottom: 0 }}>
          {titular ? (
            <>
              Titular de {nombre}: <strong>{titular}</strong>
            </>
          ) : (
            <>{nombre} no tiene el titular cargado: se carga en Ajustes → «Cuentas del negocio».</>
          )}
        </p>
      </div>

      {incluyeAntes && (
        <div className="aviso aviso-ojo" aria-label="Antes del 9/12">
          Lo cobrado con QR o transferencia antes del 9/12 no guardó la cuenta: la app lo pone todo en la de Ajustes
          {cuentaDeAjustes.length > 0 ? ` (${[...new Set(cuentaDeAjustes)].map((id) => cuentas.nombre(id)).join(' y ')})` : ''}.
          Si algo de eso entró en otra cuenta, no se puede saber desde acá.
        </div>
      )}
      {listado && listado.sinCuentaElegida > 0 && (
        <div className="aviso aviso-ojo" aria-label="Sin cuenta elegida">
          {listado.sinCuentaElegida === 1
            ? '1 cobro de esta lista no guardó la cuenta'
            : `${listado.sinCuentaElegida} cobros de esta lista no guardaron la cuenta`}{' '}
          (de antes del 9/12, un cambio de producto o un plan de tarjeta sin cuenta): están acá porque {nombre} es la de
          Ajustes. Van marcados «sin cuenta elegida»: revisalos antes de facturar.
        </div>
      )}

      <div className="tarjeta" aria-label={`Cobros en ${nombre}`}>
        {!listado ? (
          <p className="silencio">Cargando…</p>
        ) : rango.desde > rango.hasta ? (
          <p className="silencio">«Desde» es después de «Hasta».</p>
        ) : listado.filas.length === 0 ? (
          <p className="silencio">
            No hay cobros en {nombre} del {fechaLinda(rango.desde)} al {fechaLinda(rango.hasta)}.
          </p>
        ) : (
          <>
            {listado.filas.map((f) => (
              <div className="fila" key={f.clave} aria-label="Cobro" style={{ alignItems: 'flex-start' }}>
                <span className="fila-etiqueta">
                  <strong>
                    {fechaLinda(f.fecha)} {f.hora}
                    {f.turno ? ` · ${f.turno === 'M' ? 'mañana' : 'tarde'}` : ''}
                  </strong>
                  {f.esCambio && <span className="chip chip-ticket" style={{ marginLeft: 6 }}>CAMBIO</span>}
                  {f.sinCuentaElegida && <span className="chip chip-alerta" style={{ marginLeft: 6 }}>SIN CUENTA ELEGIDA</span>}
                  <span className="item-sub" style={{ display: 'block' }}>{f.productos.join(' · ') || '—'}</span>
                  <span className="silencio" style={{ display: 'block' }}>
                    {f.medios.join(' + ')}
                    {f.conOtrosMedios ? ` · del ticket de ${plata(f.totalDelTicket)}, el resto con otro medio u otra cuenta` : ''}
                  </span>
                </span>
                <span className="fila-valor">{plata(f.monto)}</span>
              </div>
            ))}
            <div className="fila destacada" aria-label="Total">
              <span className="fila-etiqueta">
                Total en {nombre} ({listado.filas.length === 1 ? '1 cobro' : `${listado.filas.length} cobros`})
              </span>
              <span className="fila-valor">{plata(listado.total)}</span>
            </div>
            <button className="boton-chico" id="cobros-csv" style={{ marginTop: 10 }} onClick={bajar}>
              Bajar la lista (para Excel)
            </button>
          </>
        )}
      </div>
    </>
  )
}
