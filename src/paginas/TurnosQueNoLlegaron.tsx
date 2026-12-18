import { useEffect, useState } from 'react'
import {
  deshacerPase,
  leerPasesHechos,
  leerTurnosParaRearmar,
  marcarComoCopias,
  pasarAlTurnoDelServidor,
  rearmarTurnos,
} from '../db/rearmarTurnos'
import { db } from '../db/db'
import { useSesion } from '../sync/useSesion'
import { esDueno, soloMira } from '../sync/permisos'
import { totalArqueo } from '../lib/calculos'
import { fechaLinda, fechaLocalISO, hoyISO, plata } from '../lib/formato'
import {
  MOTIVO_REARMADO,
  horaDelMomento,
  motivoDeCopias,
  motivoDeDeshacer,
  motivoDelPase,
  nombreDelTurno,
  preguntaDeCopias,
  preguntaDeDeshacer,
  preguntaDelPase,
  saleDe,
  textoDeConfirmacion,
  type PaseHecho,
  type TurnoParaRearmar,
} from '../lib/rearmarTurnos'

/**
 * Los turnos que tienen ventas pero no están en el servidor, con todo lo
 * que se puede rearmar de cada uno a la vista, y un botón para crearlos
 * de una vez (20/11). Ver lib/rearmarTurnos.ts.
 *
 * Primero la lista: de dónde sale cada número, si engancha con el turno
 * que sigue y qué no se puede rearmar. Recién abajo el botón, que pregunta
 * cuántos va a crear.
 *
 * Desde el 30/11 (COD-003) se le pregunta al servidor, una vez al abrir la
 * pantalla: no a este aparato, que puede tener copias viejas.
 */
/** Avisa a «Pases hechos» que vuelva a mirar (COD-052). */
const HUBO_UN_PASE = 'ecdm:hubo-un-pase'

export default function TurnosQueNoLlegaron() {
  const [turnos, setTurnos] = useState<TurnoParaRearmar[] | null>(null)
  const [noSePudoMirar, setNoSePudoMirar] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  // Pasar las ventas al turno que ya está en el servidor (COD-049): solo un dueño.
  const sesion = useSesion()
  const puedePasar = esDueno(sesion.perfil) && !soloMira(sesion.perfil)

  useEffect(() => {
    let vigente = true
    leerTurnosParaRearmar()
      .then((t) => vigente && setTurnos(t))
      .catch((e) => vigente && setNoSePudoMirar(e instanceof Error ? e.message : String(e)))
    return () => {
      vigente = false
    }
  }, [])

  if (noSePudoMirar) {
    return (
      <p className="silencio" role="status">
        No se pudo mirar en el servidor si falta algún turno: {noSePudoMirar}
      </p>
    )
  }
  if (!turnos || (turnos.length === 0 && !mensaje)) return null
  const listos = turnos.filter((t) => !t.problema)

  async function pasar(t: TurnoParaRearmar) {
    if (!turnos || !t.turnoDelServidor) return
    const destino = (await db.jornadas.get(t.turnoDelServidor)) ?? null
    if (!confirm(preguntaDelPase(t, destino))) return
    setTrabajando(true)
    setMensaje(null)
    try {
      const r = await pasarAlTurnoDelServidor(t)
      setTurnos(turnos.filter((x) => x.id !== t.id))
      // Que aparezca abajo, en «Ventas pasadas al turno del servidor», para poder deshacerlo.
      window.dispatchEvent(new Event(HUBO_UN_PASE))
      setMensaje({
        ok: true,
        texto: `Listo: ${r.ventas === 1 ? 'pasó 1 venta' : `pasaron ${r.ventas} ventas`}${r.movimientos > 0 ? ` y ${r.movimientos} ${r.movimientos === 1 ? 'egreso' : 'egresos'}` : ''} al turno que ya estaba en el servidor. Queda en el historial con el motivo «${motivoDelPase(t)}».`,
      })
    } catch (e) {
      setMensaje({ ok: false, texto: `No se pudo: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setTrabajando(false)
    }
  }

  async function sonCopias(t: TurnoParaRearmar) {
    if (!turnos || !t.turnoDelServidor) return
    if (!confirm(preguntaDeCopias(t))) return
    setTrabajando(true)
    setMensaje(null)
    try {
      await marcarComoCopias(t, sesion.email ?? null)
      setTurnos(turnos.filter((x) => x.id !== t.id))
      setMensaje({ ok: true, texto: `Listo: no se pasó nada y el turno salió de la lista. Queda la constancia «${motivoDeCopias(t)}».` })
    } catch (e) {
      setMensaje({ ok: false, texto: `No se pudo: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setTrabajando(false)
    }
  }

  async function rearmar() {
    if (!turnos || listos.length === 0) return
    if (!confirm(textoDeConfirmacion(turnos))) return
    setTrabajando(true)
    setMensaje(null)
    try {
      const r = await rearmarTurnos(turnos, hoyISO())
      // Lo que se hizo sale de la lista; volver a preguntarle al servidor
      // ahora daría lo de antes, porque lo nuevo todavía está viajando.
      const hechos = new Set([...r.creados, ...r.yaEstaban])
      setTurnos(turnos.filter((t) => !hechos.has(t.id)))
      const partes = [
        `${r.creados.length} ${r.creados.length === 1 ? 'turno rearmado' : 'turnos rearmados'}. Quedan en el historial con el motivo «${MOTIVO_REARMADO}».`,
        r.yaEstaban.length > 0
          ? `${r.yaEstaban.length} ya ${r.yaEstaban.length === 1 ? 'había llegado' : 'habían llegado'} mientras tanto: no se ${r.yaEstaban.length === 1 ? 'tocó' : 'tocaron'}.`
          : '',
      ]
      setMensaje({ ok: true, texto: partes.filter(Boolean).join(' ') })
    } catch (e) {
      setMensaje({ ok: false, texto: `No se pudo: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <section className="tarjeta" aria-label="Turnos que no llegaron al servidor">
      <p className="tarjeta-titulo">Turnos que no llegaron al servidor</p>
      {mensaje && <div className={mensaje.ok ? 'aviso aviso-ok' : 'aviso aviso-error'}>{mensaje.texto}</div>}
      {turnos.length > 0 && (
        <>
          <p className="silencio" style={{ marginTop: 0 }}>
            Sus ventas están, el turno no (o está a medias, sin el día ni el horario): falta con cuánto abrió, el
            conteo del cierre y la diferencia. Se rearman con lo que ya está en el servidor, el historial y la caja de
            los turnos de al lado. Las ventas y los egresos no se tocan.
          </p>
          <ul className="lista">
            {turnos.map((t) => (
              <Renglon
                key={t.id}
                t={t}
                onPasar={puedePasar && t.turnoDelServidor ? () => void pasar(t) : undefined}
                onCopias={puedePasar && t.turnoDelServidor ? () => void sonCopias(t) : undefined}
                trabajando={trabajando}
              />
            ))}
          </ul>
          {listos.length > 0 ? (
            <button className="boton-principal" style={{ width: '100%', marginTop: 10 }} disabled={trabajando} onClick={() => void rearmar()}>
              {trabajando ? 'Rearmando…' : `Rearmar ${listos.length === 1 ? 'el turno' : `los ${listos.length} turnos`}`}
            </button>
          ) : (
            <p className="silencio" style={{ marginBottom: 0 }}>
              Ninguno se puede rearmar solo
              {turnos.some((t) => t.turnoDelServidor)
                ? '. Los que ya tienen su turno en el servidor se pasan a ese con su botón; los demás hay que mirarlos con Claude.'
                : ': hace falta mirarlo con Claude.'}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function Renglon({
  t,
  onPasar,
  onCopias,
  trabajando,
}: {
  t: TurnoParaRearmar
  onPasar?: () => void
  onCopias?: () => void
  trabajando?: boolean
}) {
  return (
    <li className="item" style={{ display: 'block' }}>
      <div className="item-titulo">
        {fechaLinda(t.fecha)} a la {nombreDelTurno(t.turno)}
        {t.vendedor ? ` · ${t.vendedor}` : ''}
      </div>
      <div className="item-sub">
        {t.ventas} {t.ventas === 1 ? 'venta' : 'ventas'} por {plata(t.totalVendido)} ({plata(t.efectivo)} en efectivo)
        {t.egresos > 0 ? ` · egresos y pases ${plata(t.egresos)}` : ''}
        {t.horaApertura ? ` · abrió ${t.horaApertura}` : ''}
        {t.horaCierre ? ` · cerró ${t.horaCierre}` : ''}
      </div>
      {t.deDondeElHorario && <div className="item-sub">El horario sale {saleDe(t.deDondeElHorario)}.</div>}
      {t.incompletoEnElServidor && (
        <div className="item-sub">En el servidor está a medias: se completa ese mismo.</div>
      )}
      {t.problema ? (
        <>
          <div className="aviso aviso-error" style={{ marginTop: 6 }}>
            {t.problema} Este no se rearma.
          </div>
          {(t.copias ?? 0) > 0 && (
            <div className="aviso aviso-error" role="alert" aria-label="Parecen copias" style={{ marginTop: 6 }}>
              <strong>
                {t.copias === t.ventas
                  ? t.ventas === 1
                    ? 'Esta venta ya parece estar en ese turno'
                    : `Estas ${t.ventas} ventas ya parecen estar en ese turno`
                  : `${t.copias} de estas ventas ya parecen estar en ese turno`}
              </strong>{' '}
              (mismo producto, cantidad y precio; la hora puede ser otra): puede que sean copias. Si son copias, no las pases.
            </div>
          )}
          {(onPasar || onCopias) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {onCopias && (t.copias ?? 0) > 0 && (
                <button className="boton-chico" disabled={trabajando} onClick={onCopias}>
                  Son copias: no pasarlas
                </button>
              )}
              {onPasar && (
                <button className="boton-chico" disabled={trabajando} onClick={onPasar}>
                  Pasar {t.ventas === 1 ? 'esta venta' : `estas ${t.ventas} ventas`} al turno que ya está en el servidor
                </button>
              )}
              {onCopias && !(t.copias ?? 0) && (
                <button className="boton-chico" disabled={trabajando} onClick={onCopias}>
                  Son copias: no pasarlas
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="item-sub">
            Abrió con <strong>{plata(t.cajaInicial ?? 0)}</strong>: {t.deDondeAbre}.
          </div>
          <div className="item-sub">
            {t.estado === 'abierto' ? 'Contó en el pedido de cierre ' : 'Contó al cerrar '}
            <strong>{plata(totalArqueo(t.arqueoCierre))}</strong>: {t.deDondeCierra}.
          </div>
          <div className="item-sub">
            Tendría que haber dado {plata(t.esperado ?? 0)}:{' '}
            {t.diferencia === 0 ? (
              <strong>cierra justo</strong>
            ) : (
              <strong>
                {(t.diferencia ?? 0) > 0 ? 'sobran' : 'faltan'} {plata(Math.abs(t.diferencia ?? 0))}
              </strong>
            )}
            {t.estado === 'abierto'
              ? ' (lo ves al autorizar el pedido, en Caja)'
              : t.diferencia !== 0
                ? ' (queda esperando el visto bueno, como cualquier cierre)'
                : ''}
            .
          </div>
          {t.engancha && (
            <div className="item-sub">
              {t.engancha.igual
                ? `Engancha: el ${t.engancha.con} abrió con lo mismo.`
                : `No engancha: el ${t.engancha.con} abrió con ${plata(t.engancha.abrio)}.`}
            </div>
          )}
        </>
      )}
    </li>
  )
}

/**
 * Los pases hechos que se pueden deshacer (17/12, COD-052): el 17/12 se
 * pasaron al turno del 20/10 tarde dos ventas que ya estaban ahí, cargadas
 * de nuevo esa noche. Deshacerlo vuelve las ventas al turno que no llegó,
 * sin reabrir el del servidor ni tocar su hora de cierre. Solo un dueño.
 */
export function PasesHechos() {
  const sesion = useSesion()
  const puede = esDueno(sesion.perfil) && !soloMira(sesion.perfil)
  const [pases, setPases] = useState<PaseHecho[] | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  useEffect(() => {
    if (!puede) return
    let vigente = true
    const mirar = () => void leerPasesHechos().then((p) => vigente && setPases(p))
    mirar()
    window.addEventListener(HUBO_UN_PASE, mirar)
    return () => {
      vigente = false
      window.removeEventListener(HUBO_UN_PASE, mirar)
    }
  }, [puede])

  if (!puede || !pases || (pases.length === 0 && !mensaje)) return null

  async function deshacer(p: PaseHecho) {
    if (!pases) return
    const destino = (await db.jornadas.get(p.destino)) ?? null
    if (!confirm(preguntaDeDeshacer(p, destino))) return
    setTrabajando(true)
    setMensaje(null)
    try {
      const r = await deshacerPase(p)
      setPases(pases.filter((x) => x !== p))
      setMensaje({
        ok: true,
        texto: `Listo: ${r.ventas === 1 ? 'volvió 1 venta' : `volvieron ${r.ventas} ventas`}${r.movimientos > 0 ? ` y ${r.movimientos} ${r.movimientos === 1 ? 'egreso' : 'egresos'}` : ''} al turno que no llegó. Queda en el historial con el motivo «${motivoDeDeshacer(p)}». Vuelven a aparecer arriba, en «Turnos que no llegaron al servidor», la próxima vez que se abra esta pantalla.`,
      })
    } catch (e) {
      setMensaje({ ok: false, texto: `No se pudo: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <section className="tarjeta" aria-label="Pases de ventas hechos">
      <p className="tarjeta-titulo">Ventas pasadas al turno del servidor</p>
      {mensaje && <div className={mensaje.ok ? 'aviso aviso-ok' : 'aviso aviso-error'}>{mensaje.texto}</div>}
      {pases.length > 0 && (
        <>
          <p className="silencio" style={{ marginTop: 0 }}>
            Si un pase estuvo mal (por ejemplo, eran copias de ventas que ya estaban en ese turno), se deshace acá: las
            ventas vuelven a como estaban, sin reabrir el turno ni cambiar su hora de cierre.
          </p>
          <ul className="lista">
            {pases.map((p) => (
              <li key={`${p.origen}|${p.destino}`} className="item" style={{ display: 'block' }}>
                <div className="item-titulo">{p.motivo.replace(/ pasadas al turno que ya está en el servidor$/, '')}</div>
                <div className="item-sub">
                  {p.ventas.length === 1 ? '1 venta' : `${p.ventas.length} ventas`}
                  {p.movimientos.length > 0 ? ` y ${p.movimientos.length === 1 ? '1 egreso' : `${p.movimientos.length} egresos`}` : ''}{' '}
                  pasadas el {fechaLinda(fechaLocalISO(new Date(p.cuando))).slice(0, 5)} a las {horaDelMomento(p.cuando)}
                  {p.quien ? ` por ${p.quien}` : ''}.
                </div>
                <button className="boton-chico" style={{ marginTop: 6 }} disabled={trabajando} onClick={() => void deshacer(p)}>
                  Deshacer este pase
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
