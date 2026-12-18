import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Jornada } from '../db/db'
import { borrarJornada, resumenJornada } from '../db/borrarJornada'
import { contarOperaciones } from '../db/cambioProducto'
import { claveFechaHora, fechaLinda, hoyISO, plata } from '../lib/formato'
import { useSesion } from '../sync/useSesion'
import TurnosQueNoLlegaron, { PasesHechos } from './TurnosQueNoLlegaron'
import { copiasDeMas, esDeLaImportacion, turnosRepetidos } from '../lib/turnosRepetidos'
import LimpiezaImportacion from '../componentes/LimpiezaImportacion'
import CerrarTurnosViejos from '../componentes/CerrarTurnosViejos'
import { esDueno, soloMira } from '../sync/permisos'

interface Fila {
  jornada: Jornada
  ventas: number
  totalVendido: number
  movimientos: number
  /** Hay otro turno cargado para la misma fecha y el mismo turno. */
  duplicado: boolean
}

/** Los dias con turnos repetidos de un mes: para resolver, y aparte los de la importacion (COD-026). */
interface RepetidosDelMes {
  dias: { dia: string; demas: number }[]
  deLaImportacion: number
}

/**
 * Los turnos de un dia, todos, con la posibilidad de borrar uno.
 *
 * Existe por dos motivos que van juntos.
 *
 * El primero: un turno se creaba y no se sacaba nunca. Para la
 * operacion de todos los dias esta bien --un turno trabajado se
 * corrige, no se borra-- pero deja sin salida el caso del mismo dia
 * cargado dos veces desde dos dispositivos.
 *
 * El segundo: cuando eso pasa, Caja no alcanza para arreglarlo. Caja
 * busca el turno con `.first()`, asi que de dos turnos "19/10 Tarde"
 * muestra uno solo y el otro queda invisible --pero sigue sumando,
 * porque los reportes cuentan las ventas por FECHA y no por turno--.
 * Esta pantalla los muestra a los dos y deja elegir cual se borra.
 */
export default function TurnosDelDia() {
  const sesion = useSesion()
  const [fecha, setFecha] = useState(hoyISO())
  const [mes, setMes] = useState(hoyISO().slice(0, 7))
  const [trabajando, setTrabajando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)
  const puedeLimpiar = esDueno(sesion.perfil) && !soloMira(sesion.perfil)
  const hayDeLaImportacion = useLiveQuery(
    async () => (puedeLimpiar ? turnosRepetidos(await db.jornadas.toArray()).deLaImportacion.length > 0 : false),
    [puedeLimpiar],
  )

  /**
   * Los dias del mes que tienen mas de un turno cargado para el mismo
   * momento. Sin esto, encontrar los duplicados de agosto era entrar
   * dia por dia a ciegas, 31 veces.
   */
  const diasConRepetidos = useLiveQuery(async (): Promise<RepetidosDelMes> => {
    const jornadas = await db.jornadas
      .where('fecha')
      .between(`${mes}-00`, `${mes}-32`)
      .toArray()
    // Los de la importacion de la planilla vieja no se resuelven de a
    // uno: los limpia un dueño de una vez (COD-026 y COD-027). Se cuentan aparte.
    const { deVerdad, deLaImportacion } = turnosRepetidos(jornadas)
    const porDia = new Map<string, number>()
    for (const g of deVerdad) porDia.set(g[0].fecha, (porDia.get(g[0].fecha) ?? 0) + g.length - 1)
    return {
      dias: [...porDia.entries()].map(([dia, demas]) => ({ dia, demas })).sort((a, b) => a.dia.localeCompare(b.dia)),
      deLaImportacion: copiasDeMas(deLaImportacion),
    }
  }, [mes])

  const filas = useLiveQuery(async (): Promise<Fila[]> => {
    const jornadas = await db.jornadas.where('fecha').equals(fecha).toArray()
    const cuantos = new Map<string, number>()
    for (const j of jornadas) cuantos.set(j.turno, (cuantos.get(j.turno) ?? 0) + 1)

    const filas: Fila[] = []
    for (const jornada of jornadas) {
      const resumen = await resumenJornada(jornada.id)
      filas.push({
        jornada,
        // Un cambio cuenta como una operacion, no como dos renglones.
        ventas: resumen ? contarOperaciones(resumen.ventas) : 0,
        totalVendido: resumen?.totalVendido ?? 0,
        movimientos: resumen?.movimientos.length ?? 0,
        duplicado: (cuantos.get(jornada.turno) ?? 0) > 1,
      })
    }
    return filas.sort(
      (a, b) =>
        a.jornada.turno.localeCompare(b.jornada.turno) ||
        claveFechaHora('', a.jornada.horaApertura).localeCompare(claveFechaHora('', b.jornada.horaApertura)),
    )
  }, [fecha])

  async function borrar(fila: Fila) {
    const { jornada } = fila
    const detalle = [
      `Vas a borrar el turno del ${fechaLinda(jornada.fecha)} ${jornada.turno === 'M' ? 'a la mañana' : 'a la tarde'}.`,
      ``,
      `· Caja inicial: ${plata(jornada.cajaInicial)}`,
      `· ${fila.ventas} ${fila.ventas === 1 ? 'venta' : 'ventas'} por ${plata(fila.totalVendido)}`,
      fila.movimientos > 0
        ? `· ${fila.movimientos} ${fila.movimientos === 1 ? 'movimiento de caja' : 'movimientos de caja'}`
        : null,
      jornada.horaApertura ? `· Abierto a las ${jornada.horaApertura}` : null,
      jornada.horaCierre ? `· Cerrado a las ${jornada.horaCierre}` : null,
      ``,
      `Se borra el turno y todo lo que tiene adentro. No se puede deshacer.`,
      ``,
      `El stock NO se devuelve: se descontó en el dispositivo donde se cargó la venta, así que devolverlo acá lo dejaría inflado.`,
    ]
      .filter((l) => l !== null)
      .join('\n')

    if (!confirm(detalle)) return

    const motivo = prompt(
      '¿Por qué se borra este turno? Queda escrito en el historial y no se puede editar después.',
      '',
    )
    if (motivo === null) return
    if (!motivo.trim()) {
      alert('Hace falta el motivo: sin eso, dentro de seis meses nadie va a saber por qué faltaba este turno.')
      return
    }

    setTrabajando(true)
    setMensaje(null)
    try {
      const r = await borrarJornada(jornada.id, motivo, sesion.email ?? null)
      setMensaje(
        `Turno borrado, con ${r.ventas} ${r.ventas === 1 ? 'venta' : 'ventas'}${
          r.movimientos > 0 ? ` y ${r.movimientos} ${r.movimientos === 1 ? 'movimiento' : 'movimientos'}` : ''
        }. Queda en el historial con el motivo.`,
      )
    } catch (e) {
      setMensaje(`No se pudo borrar: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setTrabajando(false)
    }
  }

  const hayDuplicados = (filas ?? []).some((f) => f.duplicado)
  // Los repetidos de ese dia son copias de la importacion (COD-026).
  const sonDeLaImportacion =
    hayDuplicados && turnosRepetidos((filas ?? []).map((f) => f.jornada)).deVerdad.length === 0

  return (
    <>
      <h2>Turnos del día</h2>

      <TurnosQueNoLlegaron />
      <PasesHechos />

      {/* La limpieza de las copias de la importacion (COD-027): solo un dueño, y solo si hay. */}
      {puedeLimpiar && hayDeLaImportacion && (
        <LimpiezaImportacion
          quien={sesion.email ?? null}
          onVerDia={(dia) => {
            setFecha(dia)
            setMes(dia.slice(0, 7))
            window.scrollTo({ top: 0 })
          }}
        />
      )}

      {/* Cerrar sin conteo los turnos viejos que quedaron abiertos (COD-042): solo un dueño, y solo si hay. */}
      {puedeLimpiar && <CerrarTurnosViejos quien={{ email: sesion.email ?? null, nombre: sesion.perfil?.nombre ?? null }} />}

      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="t-fecha">Día</label>
          <input id="t-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
        <p className="silencio" style={{ marginBottom: 0 }}>
          Acá se ven <strong>todos</strong> los turnos de ese día, incluso si quedaron dos para el
          mismo. En Caja se ve uno solo.
        </p>
      </div>

      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="t-mes">Buscar días con turnos repetidos</label>
          <input id="t-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
        </div>
        {diasConRepetidos === undefined ? (
          <p className="silencio" style={{ marginBottom: 0 }}>Revisando…</p>
        ) : diasConRepetidos.dias.length === 0 ? (
          <p className="silencio" style={{ marginBottom: 0 }}>
            Ningún día de ese mes tiene turnos repetidos.
          </p>
        ) : (
          <>
            <p className="silencio" style={{ marginTop: 0 }}>
              {diasConRepetidos.dias.length === 1
                ? 'Un día tiene turnos repetidos:'
                : `${diasConRepetidos.dias.length} días tienen turnos repetidos:`}{' '}
              tocá uno para verlo acá abajo.
            </p>
            <div className="botonera" style={{ flexWrap: 'wrap' }}>
              {diasConRepetidos.dias.map((d) => (
                <button
                  key={d.dia}
                  className={d.dia === fecha ? 'boton-chico boton-principal' : 'boton-chico'}
                  onClick={() => setFecha(d.dia)}
                >
                  {fechaLinda(d.dia)} (+{d.demas})
                </button>
              ))}
            </div>
          </>
        )}
        {diasConRepetidos && diasConRepetidos.deLaImportacion > 0 && (
          <p className="silencio" style={{ marginBottom: 0 }} aria-label="Repetidos de la importación">
            Aparte, {diasConRepetidos.deLaImportacion}{' '}
            {diasConRepetidos.deLaImportacion === 1 ? 'turno repetido' : 'turnos repetidos'} de la importación de la
            planilla vieja: no hace falta tocarlos de a uno, un dueño los limpia de una vez desde «Limpiar los turnos repetidos de la importación».
          </p>
        )}
      </div>

      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}

      {sonDeLaImportacion && (
        <div className="aviso aviso-ojo">
          Los turnos repetidos de este día son copias de la importación de la planilla vieja (dicen «Importado desde la
          planilla de Google Sheets.»). No hace falta borrarlos a mano: un dueño los limpia de una vez desde «Limpiar los turnos repetidos de la importación».
        </div>
      )}
      {hayDuplicados && !sonDeLaImportacion && (
        <div className="aviso aviso-error">
          Hay más de un turno cargado para el mismo momento del día. Casi siempre es el mismo día
          cargado desde dos dispositivos. Mirá cuál tiene las ventas que corresponden y borrá el
          otro.
        </div>
      )}

      {filas && filas.length === 0 && (
        <p className="vacio">No hay ningún turno cargado para ese día.</p>
      )}

      {(filas ?? []).map((f) => (
        <div className="tarjeta" key={f.jornada.id}>
          <p className="tarjeta-titulo">
            {f.jornada.turno === 'M' ? 'Mañana' : 'Tarde'}
            {f.duplicado && <span className="chip chip-alerta"> duplicado</span>}
            {esDeLaImportacion(f.jornada) && <span className="chip"> de la importación</span>}
          </p>
          <div className="fila">
            <span className="fila-etiqueta">Estado</span>
            <span className="fila-valor">
              {f.jornada.estado !== 'cerrado'
                ? 'Abierto'
                : f.jornada.cerradoSinConteo
                  ? 'Cerrado sin conteo (turno viejo)'
                  : `Cerrado ${f.jornada.horaCierre ?? ''}`}
            </span>
          </div>
          <div className="fila">
            <span className="fila-etiqueta">Caja inicial</span>
            <span className="fila-valor">{plata(f.jornada.cajaInicial)}</span>
          </div>
          <div className="fila">
            <span className="fila-etiqueta">Ventas</span>
            <span className="fila-valor">
              {f.ventas} por {plata(f.totalVendido)}
            </span>
          </div>
          {f.movimientos > 0 && (
            <div className="fila">
              <span className="fila-etiqueta">Movimientos de caja</span>
              <span className="fila-valor">{f.movimientos}</span>
            </div>
          )}
          {f.jornada.vendedor && (
            <div className="fila">
              <span className="fila-etiqueta">Quien atendió</span>
              <span className="fila-valor">{f.jornada.vendedor}</span>
            </div>
          )}
          <button
            className="boton-peligro"
            style={{ width: '100%', marginTop: 10 }}
            disabled={trabajando}
            onClick={() => borrar(f)}
          >
            {trabajando ? 'Borrando…' : 'Borrar este turno'}
          </button>
        </div>
      ))}
    </>
  )
}
