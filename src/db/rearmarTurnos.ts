import { conMotivo, db, type Borrado } from './db'
import {
  esTurnoCompleto,
  motivoDeCopias,
  motivoDeDeshacer,
  pasesHechos,
  type PaseHecho,
  jornadaRearmada,
  MOTIVO_REARMADO,
  turnosParaRearmar,
  type DatosParaRearmar,
  type TurnoParaRearmar,
  motivoDelPase,
} from '../lib/rearmarTurnos'
import { hoyISO } from '../lib/formato'
import { nubeConfigurada } from '../sync/config'

/**
 * Lo mismo, leído de este aparato. Solo para cuando no hay servidor (la app
 * sin nube, las pruebas): con servidor, lo que le falta al servidor se le
 * pregunta a él (ver sync/rearmarDelServidor.ts).
 */
export async function datosDeEsteAparato(): Promise<DatosParaRearmar> {
  const [jornadas, ventas] = await Promise.all([db.jornadas.toArray(), db.ventas.toArray()])
  const completos = new Set(jornadas.filter(esTurnoCompleto).map((j) => j.id))
  const faltan = [...new Set(ventas.filter((v) => v.jornadaId && !completos.has(v.jornadaId)).map((v) => v.jornadaId))]
  if (faltan.length === 0) return { jornadas, ventas, movimientos: [], historial: [] }
  const [movimientos, historial, constancias] = await Promise.all([
    db.movimientos.where('jornadaId').anyOf(faltan).toArray(),
    db.historial.where('tabla').equals('jornadas').toArray(),
    db.borrados.where('tabla').equals('jornadas').toArray(),
  ])
  return { jornadas, ventas, movimientos, historial, borrados: new Set(constancias.map((b) => b.clave)) }
}

/**
 * Los turnos con ventas que no están en el servidor, o que están a medias
 * (30/11, COD-003). Ver lib/rearmarTurnos.ts.
 */
export async function leerTurnosParaRearmar(hoy = hoyISO()): Promise<TurnoParaRearmar[]> {
  if (!nubeConfigurada) return turnosParaRearmar(await datosDeEsteAparato())
  const { leerDelServidorParaRearmar } = await import('../sync/rearmarDelServidor')
  const datos = await leerDelServidorParaRearmar(hoy)
  if (!datos) throw new Error('Hace falta tener la sesión abierta: lo que le falta al servidor se le pregunta al servidor.')
  return turnosParaRearmar(datos)
}

export interface ResultadoRearmado {
  creados: string[]
  /** Los que ya estaban cuando se tocó el botón (llegaron de otro aparato). */
  yaEstaban: string[]
}

/**
 * Crea los turnos que se pueden rearmar, con su mismo id, de una vez y con
 * su motivo en el historial. Lo que tiene un problema no se toca. Uno que
 * está a medias se completa sobre ese mismo documento.
 */
export async function rearmarTurnos(turnos: TurnoParaRearmar[], hoy: string): Promise<ResultadoRearmado> {
  const listos = turnos.filter((t) => !t.problema)
  return conMotivo(MOTIVO_REARMADO, () =>
    db.transaction('rw', db.jornadas, async () => {
      const resultado: ResultadoRearmado = { creados: [], yaEstaban: [] }
      for (const t of listos) {
        // Se vuelve a mirar adentro: entre que se dibujó la lista y que se
        // tocó el botón, el aparato que lo tenía pudo haberlo subido.
        const elMismo = await db.jornadas.get(t.id)
        const otro = await db.jornadas.where('[fecha+turno]').equals([t.fecha, t.turno]).first()
        if ((elMismo && esTurnoCompleto(elMismo)) || otro) {
          resultado.yaEstaban.push(t.id)
          continue
        }
        // A medias en este aparato: se completa ese mismo.
        if (elMismo) await db.jornadas.put(jornadaRearmada(t, hoy))
        else await db.jornadas.add(jornadaRearmada(t, hoy))
        resultado.creados.push(t.id)
      }
      return resultado
    }),
  )
}

/**
 * Pasa las ventas y los egresos de un turno que no llegó al turno de esa
 * misma fecha y horario que ya está en el servidor (17/12, COD-049). No se
 * crea ningún turno: sus ventas quedan en el que ya existe. Escribe en
 * varias ventas: la pantalla pregunta antes con cuántas, y queda en el
 * historial con el motivo. Si ese turno está cerrado, su cierre se vuelve a
 * calcular con estas ventas.
 */
export async function pasarAlTurnoDelServidor(
  t: Pick<TurnoParaRearmar, 'id' | 'fecha' | 'turno' | 'turnoDelServidor'>,
): Promise<{ ventas: number; movimientos: number }> {
  const destino = t.turnoDelServidor
  if (!destino) throw new Error('Este turno no tiene uno igual en el servidor.')
  return conMotivo(motivoDelPase(t), () =>
    db.transaction('rw', db.ventas, db.movimientos, db.jornadas, async () => {
      const elDelServidor = await db.jornadas.get(destino)
      if (!elDelServidor) throw new Error('Este aparato todavía no tiene el turno del servidor. Esperá a que termine de sincronizar.')
      if (elDelServidor.fecha !== t.fecha || elDelServidor.turno !== t.turno) {
        throw new Error('El turno del servidor no es del mismo día y horario: no se pasa nada.')
      }
      const ventas = await db.ventas.where('jornadaId').equals(t.id).toArray()
      const movimientos = await db.movimientos.where('jornadaId').equals(t.id).toArray()
      for (const v of ventas) await db.ventas.update(v.id, { jornadaId: destino })
      for (const m of movimientos) await db.movimientos.update(m.id, { jornadaId: destino })
      return { ventas: ventas.length, movimientos: movimientos.length }
    }),
  )
}


/**
 * «Son copias: no pasarlas» (17/12, COD-052): las ventas del turno que no
 * llegó ya estaban en el turno del servidor, porque alguien las volvió a
 * cargar. No se pasa ni se borra nada: queda la constancia del turno en
 * `borrados`, con el motivo, y con eso sale de la lista (como un turno
 * borrado a propósito, que no se ofrece para rearmar).
 */
export async function marcarComoCopias(
  t: Pick<TurnoParaRearmar, 'id' | 'fecha' | 'turno' | 'turnoDelServidor'>,
  quien: string | null,
): Promise<void> {
  if (!t.turnoDelServidor) throw new Error('Este turno no tiene uno igual en el servidor.')
  const constancia: Borrado = {
    id: `jornadas/${t.id}`,
    tabla: 'jornadas',
    clave: t.id,
    cuando: Date.now(),
    quien,
    motivo: motivoDeCopias(t),
  }
  await db.borrados.put(constancia)
}

/** Los pases que se pueden deshacer, leídos de este aparato (COD-052). */
export async function leerPasesHechos(): Promise<PaseHecho[]> {
  const historial = await db.historial.where('tabla').anyOf(['ventas', 'movimientos']).filter((h) => h.campo === 'jornadaId').toArray()
  if (historial.length === 0) return []
  const ids = (tabla: string) => [...new Set(historial.filter((h) => h.tabla === tabla).map((h) => h.clave))]
  const [ventas, movimientos] = await Promise.all([db.ventas.bulkGet(ids('ventas')), db.movimientos.bulkGet(ids('movimientos'))])
  return pasesHechos(historial, {
    ventas: new Map(ventas.filter((v) => v !== undefined).map((v) => [v.id, v.jornadaId])),
    movimientos: new Map(movimientos.filter((m) => m !== undefined).map((m) => [m.id, m.jornadaId])),
  })
}

/**
 * Deshacer un pase (17/12, COD-052): lo que se pasó y sigue en el turno del
 * servidor vuelve al turno que no llegó, con su motivo en el historial. No
 * se reabre el turno ni se toca su hora de cierre: deja de contarlas y su
 * diferencia se vuelve a calcular. Lo que alguien ya movió a otro lado no
 * se toca.
 */
export async function deshacerPase(p: PaseHecho): Promise<{ ventas: number; movimientos: number }> {
  return conMotivo(motivoDeDeshacer(p), () =>
    db.transaction('rw', db.ventas, db.movimientos, async () => {
      let ventas = 0
      let movimientos = 0
      for (const id of p.ventas) {
        const v = await db.ventas.get(id)
        if (v?.jornadaId !== p.destino) continue
        await db.ventas.update(id, { jornadaId: p.origen })
        ventas++
      }
      for (const id of p.movimientos) {
        const m = await db.movimientos.get(id)
        if (m?.jornadaId !== p.destino) continue
        await db.movimientos.update(id, { jornadaId: p.origen })
        movimientos++
      }
      return { ventas, movimientos }
    }),
  )
}
