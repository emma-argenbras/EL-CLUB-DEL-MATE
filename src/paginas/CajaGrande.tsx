import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useUnaVez } from '../lib/unaVez'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, nuevoId, type Arqueo, type CuentaDePago } from '../db/db'
import { CUENTAS_FIJAS, cuentasParaElegir } from '../lib/cuentas'
import { useCuentas } from '../lib/useCuentas'
import { tarjetasACobrar } from '../lib/tarjetasACobrar'
import { sumarDias } from '../lib/tablero'
import { arqueoVacio, totalArqueo } from '../lib/calculos'
import { fechaLinda, haceCuanto, hoyISO, horaAhora, leerNumero, mesActualISO, plata } from '../lib/formato'
import { saldoDeCuenta } from '../lib/cajaGrande'
import { cajaVirtualPorCuenta } from '../lib/cuentaDelCobro'
import ArqueoCaja from '../componentes/ArqueoCaja'
import { useSesion } from '../sync/useSesion'
import CampoPlata from '../componentes/CampoPlata'
import SaldoDeLasCuentas from '../componentes/SaldoDeLasCuentas'

/**
 * La caja grande, con su saldo (punto 13 del pedido del 06/11).
 *
 * El saldo sale del ultimo conteo mas lo que entro y menos lo que salio
 * despues: pases desde el cajon, gastos pagados con ella, ingresos y
 * depositos. Contarla de vez en cuando es lo que la mantiene al dia: la
 * diferencia entre lo contado y lo esperado dice si falta anotar algo.
 */
export default function CajaGrande() {
  // Un toque por vez (COD-046): ver lib/unaVez.ts.
  const unaVez = useUnaVez()
  const cuentas = useCuentas()
  const titularDe = (id: string) => cuentas.todas.find((c) => c.id === id)?.titular ?? null
  const sesion = useSesion()
  const hoy = hoyISO()
  const mes = mesActualISO()
  const datos = useLiveQuery(async () => {
    const [conteos, movimientos, ventasHoy, ventasMes, ventasConTarjeta] = await Promise.all([
      db.arqueosCuenta.where('cuenta').equals('cajaGrande').toArray(),
      db.movimientos.toArray(),
      db.ventas.where('fecha').equals(hoy).toArray(),
      db.ventas.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
      // Para «Tarjetas a cobrar»: lo de los últimos 60 días alcanza.
      db.ventas.where('fecha').aboveOrEqual(sumarDias(hoy, -60)).toArray(),
    ])
    return { conteos, movimientos, ventasHoy, ventasMes, ventasConTarjeta }
  }, [hoy, mes])

  const [contando, setContando] = useState(false)
  const [arqueo, setArqueo] = useState<Arqueo>(arqueoVacio())
  const [visto, setVisto] = useState(false)
  const [nota, setNota] = useState('')
  const [pasando, setPasando] = useState(false)
  const [monto, setMonto] = useState('')
  const [destino, setDestino] = useState<CuentaDePago>('banco')
  const [haciaCajaGrande, setHaciaCajaGrande] = useState(false)
  const [mensaje, setMensaje] = useState('')

  if (!datos) return <p className="vacio">Calculando la caja grande…</p>

  const { saldo, ultimoConteo, movimientos } = saldoDeCuenta('cajaGrande', datos.conteos, datos.movimientos)
  const contado = totalArqueo(arqueo)

  async function guardarConteo() {
    const diferencia = saldo === null ? null : contado - saldo
    if (
      !confirm(
        saldo === null
          ? `¿Guardar ${plata(contado)} como el saldo de la caja grande? Desde acá la app lleva la cuenta.`
          : `Contaste ${plata(contado)} y debería haber ${plata(saldo)}${diferencia ? ` (diferencia de ${plata(diferencia)})` : ''}. ¿Guardar el conteo?`,
      )
    ) {
      return
    }
    await db.arqueosCuenta.add({
      id: nuevoId(),
      cuenta: 'cajaGrande',
      fecha: hoyISO(),
      hora: horaAhora(),
      cuando: Date.now(),
      contado,
      esperado: saldo,
      quien: sesion.email ?? null,
      quienNombre: sesion.perfil?.nombre ?? null,
      nota: nota.trim() || null,
    })
    setContando(false)
    setVisto(false)
    setArqueo(arqueoVacio())
    setNota('')
    setMensaje(`Conteo guardado: ${plata(contado)}.`)
  }

  async function guardarPase() {
    const valor = leerNumero(monto) ?? 0
    if (valor <= 0) return
    const desde: CuentaDePago = haciaCajaGrande ? destino : 'cajaGrande'
    const hacia: CuentaDePago = haciaCajaGrande ? 'cajaGrande' : destino
    if (!confirm(`¿Pasar ${plata(valor)} de ${cuentas.nombre(desde)} a ${cuentas.nombre(hacia)}?`)) return
    await db.movimientos.add({
      id: nuevoId(),
      fecha: hoyISO(),
      tipo: 'PASE_ENTRE_CUENTAS',
      cuenta: desde,
      cuentaDestino: hacia,
      concepto: `De ${cuentas.nombre(desde)} a ${cuentas.nombre(hacia)}`,
      monto: valor,
      categoria: null,
      jornadaId: null,
      esVariable: false,
    })
    setPasando(false)
    setMonto('')
    setMensaje(`Anotado: ${plata(valor)} de ${cuentas.nombre(desde)} a ${cuentas.nombre(hacia)}.`)
  }

  const conteosAnteriores = [...datos.conteos].sort((a, b) => b.cuando - a.cuando).slice(0, 6)
  const aCobrar = tarjetasACobrar(datos.ventasConTarjeta, cuentas.acreditaEn, hoy)
  // Por medio y por la cuenta donde entro cada cobro (COD-025).
  const virtualHoy = cajaVirtualPorCuenta(datos.ventasHoy, cuentas.acreditaEn)
  const virtualMes = cajaVirtualPorCuenta(datos.ventasMes, cuentas.acreditaEn)

  return (
    <>
      <h2>Caja grande</h2>
      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}

      <div className="tarjeta">
        <p className="tarjeta-titulo">Saldo</p>
        {saldo === null ? (
          <p style={{ marginTop: 0 }}>
            Todavía no se contó. Contala una vez y desde ahí la app lleva la cuenta: le suma los pases
            desde el cajón y los ingresos, y le resta los gastos pagados con ella y los depósitos.
          </p>
        ) : (
          <>
            <div className="cifra">
              <div className="cifra-valor">{plata(saldo)}</div>
              <div className="cifra-etiqueta">debería haber en la caja grande</div>
            </div>
            <p className="silencio" style={{ marginBottom: 0 }}>
              Desde el conteo del {fechaLinda(ultimoConteo!.fecha)} a las {ultimoConteo!.hora}
              {ultimoConteo!.quienNombre ? `, de ${ultimoConteo!.quienNombre}` : ''}: {plata(ultimoConteo!.contado)}.
            </p>
          </>
        )}
        <div className="botonera" style={{ marginTop: 10 }}>
          <button className="boton-chico" onClick={() => setContando((c) => !c)}>
            {contando ? 'Cancelar el conteo' : 'Contar la caja grande'}
          </button>
          <button className="boton-chico" onClick={() => setPasando((c) => !c)}>
            {pasando ? 'Cancelar' : 'Depositar o pasar plata'}
          </button>
        </div>
      </div>

      {contando && (
        <>
          <ArqueoCaja arqueo={arqueo} onCambiar={setArqueo} titulo="Conteo de la caja grande" />
          <div className="tarjeta">
            <div className="fila destacada">
              <span className="fila-etiqueta">Contado</span>
              <span className="fila-valor">{plata(contado)}</span>
            </div>
            {saldo !== null && !visto ? (
              <button className="boton-principal" style={{ marginTop: 8 }} onClick={() => setVisto(true)}>
                Ya conté: ver cómo da
              </button>
            ) : (
              <>
                {saldo !== null && (
                  <>
                    <div className="fila">
                      <span className="fila-etiqueta">Debería haber</span>
                      <span className="fila-valor">{plata(saldo)}</span>
                    </div>
                    <div className="fila">
                      <span className="fila-etiqueta">Diferencia</span>
                      <span className={contado - saldo === 0 ? 'fila-valor' : contado - saldo > 0 ? 'fila-valor positivo' : 'fila-valor negativo'}>
                        {plata(contado - saldo)}
                      </span>
                    </div>
                  </>
                )}
                <div className="campo" style={{ marginTop: 8 }}>
                  <label htmlFor="nota-cg">Nota (opcional)</label>
                  <input id="nota-cg" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Por ejemplo: faltaba anotar el pago del alquiler" />
                </div>
                <button className="boton-principal" onClick={() => void unaVez.correr(guardarConteo)} disabled={unaVez.guardando || contado <= 0}>
                  {unaVez.guardando ? 'Guardando…' : 'Guardar el conteo'}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {pasando && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Depositar o pasar plata</p>
          <div className="botonera">
            <button className={!haciaCajaGrande ? 'boton-chico boton-principal' : 'boton-chico'} onClick={() => setHaciaCajaGrande(false)}>
              Sale de la caja grande
            </button>
            <button className={haciaCajaGrande ? 'boton-chico boton-principal' : 'boton-chico'} onClick={() => setHaciaCajaGrande(true)}>
              Entra a la caja grande
            </button>
          </div>
          <div className="grilla grilla-2" style={{ marginTop: 8 }}>
            <div className="campo">
              <label htmlFor="cuenta-pase">{haciaCajaGrande ? 'Viene de' : 'Va a'}</label>
              <select id="cuenta-pase" value={destino} onChange={(e) => setDestino(e.target.value as CuentaDePago)}>
                {cuentasParaElegir(cuentas.todas, destino)
                  .filter((c) => !CUENTAS_FIJAS.has(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="monto-pase">Monto</label>
              <CampoPlata id="monto-pase" value={monto} onChange={setMonto} placeholder="0" />
            </div>
          </div>
          <button className="boton-principal" onClick={() => void unaVez.correr(guardarPase)} disabled={unaVez.guardando || (leerNumero(monto) ?? 0) <= 0}>
            {unaVez.guardando ? 'Guardando…' : 'Anotar'}
          </button>
          <p className="silencio" style={{ marginBottom: 0 }}>
            No es un gasto: la plata sigue siendo del negocio, solo cambia de lugar. Los pases desde el
            cajón del turno se cargan en Caja, en Egresos.
          </p>
        </div>
      )}

      {saldo !== null && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Lo que la movió desde el último conteo</p>
          {movimientos.length === 0 ? (
            <p className="vacio">Nada todavía.</p>
          ) : (
            <ul className="lista">
              {movimientos.map(({ movimiento: m, efecto }) => (
                <li className="item" key={m.id}>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{m.concepto}</div>
                    <div className="item-sub">{fechaLinda(m.fecha)}</div>
                  </div>
                  <div className={efecto > 0 ? 'item-monto positivo' : 'item-monto negativo'}>
                    {efecto > 0 ? '+' : ''}
                    {plata(efecto)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* El banco, Mercado Pago y las que se agreguen (COD-064). */}
      <SaldoDeLasCuentas cuentas={cuentas} />

      <div className="tarjeta">
        <p className="tarjeta-titulo">Caja virtual</p>
        <p className="silencio" style={{ marginTop: 0 }}>
          Lo cobrado sin efectivo: no va a una caja, acredita en una cuenta. Con QR o transferencia, en la que se eligió
          al cobrar; con tarjeta, en la de su plan. Lo de antes del 9/12, en la de Ajustes → «Cuentas del negocio».
        </p>
        {[
          { titulo: 'Hoy', filas: virtualHoy },
          { titulo: 'Este mes', filas: virtualMes },
        ].map(({ titulo, filas }) => (
          <div key={titulo} style={{ marginTop: 8 }}>
            <div className="item-sub" style={{ fontWeight: 600 }}>{titulo}</div>
            {filas.length === 0 ? (
              <div className="silencio">Sin cobros sin efectivo.</div>
            ) : (
              filas.map((f) => (
                <div className="fila" key={`${f.medio}|${f.cuenta}`}>
                  <span className="fila-etiqueta">
                    {f.medio}
                    {f.cuenta && (
                      <span className="silencio">
                        {' '}
                        → {cuentas.nombre(f.cuenta)}
                        {titularDe(f.cuenta) ? ` (${titularDe(f.cuenta)})` : ''}
                      </span>
                    )}
                  </span>
                  <span className="fila-valor">{plata(f.total)}</span>
                </div>
              ))
            )}
          </div>
        ))}
        <Link className="boton-chico" to="/cobros-por-cuenta" style={{ display: 'inline-block', marginTop: 10 }}>
          Ver cobro por cobro, por cuenta (para facturar)
        </Link>
      </div>

      {aCobrar.length > 0 && (
        <div className="tarjeta" aria-label="Tarjetas a cobrar">
          <p className="tarjeta-titulo">Tarjetas a cobrar</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            Lo cobrado con tarjeta que todavía no acreditó, según los días y lo que se queda la procesadora de cada plan
            (Ajustes → «Tarjetas y planes»). Los cobros de planes sin esos datos no entran.
          </p>
          {aCobrar.map((a) => (
            <div className="fila" key={`${a.fecha}|${a.cuenta}`}>
              <span className="fila-etiqueta">
                {fechaLinda(a.fecha)} · {cuentas.nombre(a.cuenta)}
                <span className="silencio">
                  {' '}
                  · {a.cobros} {a.cobros === 1 ? 'cobro' : 'cobros'} por {plata(a.bruto)}
                  {a.comision > 0 ? `, menos ${plata(a.comision)} de la procesadora` : ''}
                </span>
              </span>
              <span className="fila-valor">{plata(a.neto)}</span>
            </div>
          ))}
        </div>
      )}

      {conteosAnteriores.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Conteos anteriores</p>
          <ul className="lista">
            {conteosAnteriores.map((c) => (
              <li className="item" key={c.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">
                    {fechaLinda(c.fecha)} {c.hora}
                    {c.quienNombre ? ` · ${c.quienNombre}` : ''}
                  </div>
                  <div className="item-sub">
                    {c.esperado === null
                      ? 'Primer conteo'
                      : c.contado - c.esperado === 0
                        ? 'Dio justo'
                        : `Diferencia ${plata(c.contado - c.esperado)}`}
                    {c.nota ? ` · «${c.nota}»` : ''} · {haceCuanto(c.cuando)}
                  </div>
                </div>
                <div className="item-monto">{plata(c.contado)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
