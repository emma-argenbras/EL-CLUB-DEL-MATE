import { conMotivo, db } from './db'
import {
  esTurnoCompleto,
  jornadaRearmada,
  MOTIVO_REARMADO,
  turnosParaRearmar,
  type DatosParaRearmar,
  type TurnoParaRearmar,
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
