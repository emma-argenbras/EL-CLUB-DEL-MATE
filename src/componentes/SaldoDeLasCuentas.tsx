import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, nuevoId, type ArqueoCuenta, type Movimiento } from '../db/db'
import { useUnaVez } from '../lib/unaVez'
import type { Cuentas } from '../lib/useCuentas'
import type { CuentaDelNegocio } from '../lib/cuentas'
import { usePlanesDeTarjeta } from '../lib/usePlanesDeTarjeta'
import type { PlanTarjeta } from '../lib/tarjetas'
import { enLista, planesSinDatos, saldoDeUnaCuenta, ventasDesde, type Cuenta, type SaldoDeUnaCuenta } from '../lib/saldoDeLasCuentas'
import { fechaLinda, haceCuanto, horaAhora, hoyISO, leerNumero, plata } from '../lib/formato'
import { useSesion } from '../sync/useSesion'
import CampoPlata from './CampoPlata'

/**
 * El saldo de cada cuenta que no es efectivo (21/12, COD-064): ver
 * lib/saldoDeLasCuentas.ts. Va en Caja grande, abajo del saldo de la caja.
 */
export default function SaldoDeLasCuentas({ cuentas }: { cuentas: Cuentas }) {
  const hoy = hoyISO()
  const planes = usePlanesDeTarjeta()
  const deLasCuentas = cuentas.todas.filter((c) => c.tipo !== 'efectivo' && c.activa)
  const ids = deLasCuentas.map((c) => c.id).join('|')
  const datos = useLiveQuery(async () => {
    const saldos = (await db.arqueosCuenta.toArray()).filter((s) => s.cuenta !== 'cajaGrande' && s.cuenta !== 'cajon')
    const desde = ventasDesde(saldos, ids.split('|'))
    const [movimientos, ventas] = await Promise.all([
      desde === null ? Promise.resolve([] as Movimiento[]) : db.movimientos.where('fecha').aboveOrEqual(desde).toArray(),
      desde === null ? Promise.resolve([]) : db.ventas.where('fecha').aboveOrEqual(desde).toArray(),
    ])
    return { saldos, movimientos, ventas }
  }, [ids, hoy])

  if (deLasCuentas.length === 0) return null
  if (!datos) return <p className="vacio">Calculando el saldo de las cuentas…</p>

  const faltan = planesSinDatos(planes)

  return (
    <div className="tarjeta" aria-label="Saldo de las cuentas">
      <p className="tarjeta-titulo">Saldo de las cuentas</p>
      <p className="silencio" style={{ marginTop: 0 }}>
        Anotá el saldo que muestra el home banking o la app de cada cuenta. Desde ahí la app le suma lo cobrado con QR
        o transferencia en esa cuenta y lo de tarjeta que ya acreditó según su plan, menos lo que se queda la
        procesadora, y le suma o resta los gastos, pases e ingresos de esa cuenta. La próxima vez que lo anotes, la
        diferencia es lo que la app no sabe: comisiones del banco o de Mercado Pago, impuestos, retenciones, débitos
        automáticos o algo sin cargar.
      </p>
      {faltan.length > 0 && (
        <div className="aviso aviso-ojo" aria-label="Planes sin datos">
          {faltan.length === 1 ? 'A un plan de tarjeta le falta' : `A ${faltan.length} planes de tarjeta les falta`} algo
          para entrar bien en el saldo. Se carga en Ajustes → «Tarjetas y planes»:
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {faltan.map(({ plan, falta }) => (
              <li key={plan.id}>
                {nombreDelPlan(plan)}: {enLista(falta)}.
              </li>
            ))}
          </ul>
        </div>
      )}
      {deLasCuentas.map((c) => (
        <UnaCuenta
          key={c.id}
          cuenta={c}
          cuentas={cuentas}
          calculo={saldoDeUnaCuenta(c.id, datos.saldos, datos.movimientos, datos.ventas, cuentas.acreditaEn, hoy)}
          anteriores={datos.saldos.filter((s) => s.cuenta === c.id).sort((a, b) => b.cuando - a.cuando)}
        />
      ))}
    </div>
  )
}

const cobros = (n: number) => `${n} ${n === 1 ? 'cobro' : 'cobros'}`

/** «Visa 1 pago»; el de débito, que se llama igual que su tarjeta, «Débito». */
function nombreDelPlan(p: PlanTarjeta): string {
  return p.nombre.trim().toLowerCase() === p.tarjeta.trim().toLowerCase() ? p.tarjeta : `${p.tarjeta} ${p.nombre}`
}

function UnaCuenta({
  cuenta,
  cuentas,
  calculo,
  anteriores,
}: {
  cuenta: CuentaDelNegocio
  cuentas: Cuentas
  calculo: SaldoDeUnaCuenta
  anteriores: ArqueoCuenta[]
}) {
  const unaVez = useUnaVez()
  const sesion = useSesion()
  const [anotando, setAnotando] = useState(false)
  const [texto, setTexto] = useState('')
  const [nota, setNota] = useState('')
  const [mensaje, setMensaje] = useState('')
  const { saldo, ultimo } = calculo
  const valor = leerNumero(texto)
  const valido = valor !== null && Number.isFinite(valor) && valor >= 0
  const diferencia = valido && saldo !== null ? Math.round((valor - saldo) * 100) / 100 : null

  async function guardar() {
    if (!valido) return
    if (
      !confirm(
        saldo === null
          ? `¿Guardar ${plata(valor)} como el saldo de ${cuenta.nombre}? Desde acá la app lleva la cuenta.`
          : `${cuenta.nombre} muestra ${plata(valor)} y debería haber ${plata(saldo)}${diferencia ? ` (diferencia de ${plata(diferencia)})` : ''}. ¿Guardar el saldo?`,
      )
    ) {
      return
    }
    await db.arqueosCuenta.add({
      id: nuevoId(),
      cuenta: cuenta.id,
      fecha: hoyISO(),
      hora: horaAhora(),
      cuando: Date.now(),
      contado: valor,
      esperado: saldo,
      quien: sesion.email ?? null,
      quienNombre: sesion.perfil?.nombre ?? null,
      nota: nota.trim() || null,
    })
    setAnotando(false)
    setTexto('')
    setNota('')
    setMensaje(`Saldo de ${cuenta.nombre} guardado: ${plata(valor)}.`)
  }

  const aviso = (c: Cuenta, uno: string, varios: string) =>
    c.cobros > 0 && (
      <div className="aviso aviso-ojo" style={{ marginTop: 6 }}>
        {cobros(c.cobros)} con tarjeta por {plata(c.total)} {c.cobros === 1 ? uno : varios}
      </div>
    )

  return (
    <section aria-label={`Saldo de ${cuenta.nombre}`} style={{ marginTop: 14 }}>
      <div className="item-titulo">
        {cuenta.nombre}
        {cuenta.titular ? <span className="silencio"> ({cuenta.titular})</span> : null}
      </div>
      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}
      {saldo === null || !ultimo ? (
        <p className="silencio" style={{ margin: '4px 0' }}>
          Sin saldo anotado. Anotá el que muestra hoy y desde ahí la app lleva la cuenta.
        </p>
      ) : (
        <>
          <div className="fila destacada">
            <span className="fila-etiqueta">Debería haber</span>
            <span className="fila-valor" aria-label={`Debería haber en ${cuenta.nombre}`}>
              {plata(saldo)}
            </span>
          </div>
          <p className="silencio" style={{ margin: '2px 0' }}>
            Desde el saldo anotado el {fechaLinda(ultimo.fecha)} a las {ultimo.hora}
            {ultimo.quienNombre ? `, de ${ultimo.quienNombre}` : ''}: {plata(ultimo.contado)}.
          </p>
          {calculo.alContado.cobros > 0 && (
            <div className="fila">
              <span className="fila-etiqueta">
                QR y transferencias <span className="silencio">· {cobros(calculo.alContado.cobros)}</span>
              </span>
              <span className="fila-valor positivo">+{plata(calculo.alContado.total)}</span>
            </div>
          )}
          {calculo.tarjetas.cobros > 0 && (
            <div className="fila">
              <span className="fila-etiqueta">
                Tarjetas que acreditaron
                <span className="silencio">
                  {' '}
                  · {cobros(calculo.tarjetas.cobros)} por {plata(calculo.tarjetas.bruto)}
                  {calculo.tarjetas.comision > 0 ? `, menos ${plata(calculo.tarjetas.comision)} de la procesadora` : ''}
                </span>
              </span>
              <span className="fila-valor positivo">+{plata(calculo.tarjetas.neto)}</span>
            </div>
          )}
          {calculo.movimientos.length > 0 && (
            <div className="fila">
              <span className="fila-etiqueta">
                Gastos, pases e ingresos <span className="silencio">· {calculo.movimientos.length}</span>
              </span>
              <span className={calculo.deMovimientos >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'}>
                {calculo.deMovimientos > 0 ? '+' : ''}
                {plata(calculo.deMovimientos)}
              </span>
            </div>
          )}
          {aviso(
            calculo.sinDias,
            'cobrado desde el saldo anotado no dice en cuántos días acredita: no entra en lo que debería haber, porque no se sabe si ya entró.',
            'cobrados desde el saldo anotado no dicen en cuántos días acreditan: no entran en lo que debería haber, porque no se sabe si ya entraron.',
          )}
          {aviso(
            calculo.sinPorcentaje,
            'no guardó lo que se queda la procesadora: entra entero, sin restarle nada.',
            'no guardaron lo que se queda la procesadora: entran enteros, sin restarles nada.',
          )}
          {aviso(
            calculo.sinCuentaEnElPlan,
            `viene a ${cuenta.nombre} porque su plan no dice dónde acredita: es la de Ajustes → «Cuentas del negocio».`,
            `vienen a ${cuenta.nombre} porque su plan no dice dónde acredita: es la de Ajustes → «Cuentas del negocio».`,
          )}
          {calculo.movimientos.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="silencio">Ver los gastos, pases e ingresos</summary>
              <ul className="lista">
                {calculo.movimientos.map(({ movimiento: m, efecto }) => (
                  <li className="item" key={m.id}>
                    <div style={{ minWidth: 0 }}>
                      <div className="item-titulo">{m.concepto}</div>
                      <div className="item-sub">
                        {fechaLinda(m.fecha)}
                        {m.tipo === 'PASE_ENTRE_CUENTAS'
                          ? ` · ${efecto > 0 ? `desde ${cuentas.nombre(m.cuenta)}` : `a ${cuentas.nombre(m.cuentaDestino)}`}`
                          : ''}
                      </div>
                    </div>
                    <div className={efecto > 0 ? 'item-monto positivo' : 'item-monto negativo'}>
                      {efecto > 0 ? '+' : ''}
                      {plata(efecto)}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      <div className="botonera" style={{ marginTop: 6 }}>
        <button className="boton-chico" onClick={() => setAnotando((a) => !a)}>
          {anotando ? 'Cancelar' : `Anotar el saldo de ${cuenta.nombre}`}
        </button>
      </div>
      {anotando && (
        <div style={{ marginTop: 6 }}>
          <div className="campo">
            <label htmlFor={`saldo-${cuenta.id}`}>Saldo que muestra hoy {cuenta.nombre}</label>
            <CampoPlata id={`saldo-${cuenta.id}`} value={texto} onChange={setTexto} placeholder="0" />
          </div>
          {diferencia !== null && saldo !== null && (
            <>
              <div className="fila">
                <span className="fila-etiqueta">Debería haber</span>
                <span className="fila-valor">{plata(saldo)}</span>
              </div>
              <div className="fila">
                <span className="fila-etiqueta">Diferencia</span>
                <span
                  aria-label={`Diferencia de ${cuenta.nombre}`}
                  className={diferencia === 0 ? 'fila-valor' : diferencia > 0 ? 'fila-valor positivo' : 'fila-valor negativo'}
                >
                  {plata(diferencia)}
                </span>
              </div>
            </>
          )}
          <div className="campo" style={{ marginTop: 6 }}>
            <label htmlFor={`nota-saldo-${cuenta.id}`}>Nota (opcional)</label>
            <input
              id={`nota-saldo-${cuenta.id}`}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Por ejemplo: faltaba cargar una comisión del banco"
            />
          </div>
          <button className="boton-principal" onClick={() => void unaVez.correr(guardar)} disabled={unaVez.guardando || !valido}>
            {unaVez.guardando ? 'Guardando…' : 'Guardar el saldo'}
          </button>
        </div>
      )}

      {anteriores.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="silencio">Saldos anotados antes</summary>
          <ul className="lista">
            {anteriores.slice(0, 6).map((s) => (
              <li className="item" key={s.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">
                    {fechaLinda(s.fecha)} {s.hora}
                    {s.quienNombre ? ` · ${s.quienNombre}` : ''}
                  </div>
                  <div className="item-sub">
                    {s.esperado === null
                      ? 'El primero'
                      : s.contado - s.esperado === 0
                        ? 'Dio justo'
                        : `Diferencia ${plata(Math.round((s.contado - s.esperado) * 100) / 100)}`}
                    {s.nota ? ` · «${s.nota}»` : ''} · {haceCuanto(s.cuando)}
                  </div>
                </div>
                <div className="item-monto">{plata(s.contado)}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
