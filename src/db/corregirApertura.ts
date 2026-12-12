import { conMotivo, db, type Arqueo } from './db'
import { totalArqueo } from '../lib/calculos'
import { problemaDeLaCorreccion } from '../lib/corregirApertura'

/**
 * Guarda la apertura corregida de un turno abierto (12/12, COD-030): el
 * conteo nuevo y la caja inicial que sale de él. Queda en el historial con
 * el antes y el después de cada uno y el motivo. Con el turno ya cerrado no
 * se puede. Devuelve la caja inicial de antes y la nueva.
 */
export async function corregirApertura(
  jornadaId: string,
  arqueo: Arqueo,
  motivoEscrito: string,
  motivoDelHistorial: (antes: number, despues: number) => string,
): Promise<{ antes: number; despues: number }> {
  const jornada = await db.jornadas.get(jornadaId)
  if (!jornada) throw new Error('Ese turno ya no está.')
  const problema = problemaDeLaCorreccion(motivoEscrito, jornada.arqueoApertura, arqueo)
  if (problema) throw new Error(problema)
  const antes = jornada.cajaInicial
  const despues = totalArqueo(arqueo)
  await conMotivo(motivoDelHistorial(antes, despues), () =>
    db.transaction('rw', db.jornadas, async () => {
      // Se mira de nuevo adentro: otro aparato pudo haberlo cerrado.
      const ahora = await db.jornadas.get(jornadaId)
      if (!ahora || ahora.estado !== 'abierto') throw new Error('El turno ya está cerrado: la apertura no se corrige desde acá.')
      await db.jornadas.update(jornadaId, { arqueoApertura: arqueo, cajaInicial: despues })
    }),
  )
  return { antes, despues }
}
