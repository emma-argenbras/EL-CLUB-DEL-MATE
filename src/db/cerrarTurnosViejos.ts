import { conMotivo, db } from './db'
import { MOTIVO_CIERRE_SIN_CONTEO } from '../lib/turnosViejos'

/**
 * Cierra sin conteo los turnos viejos elegidos (16/12, COD-042; la lógica
 * en lib/turnosViejos.ts). Escribe en varios turnos de una: la pantalla
 * pregunta antes diciendo cuántos, y queda en el historial con el motivo.
 * Cada turno se vuelve a mirar adentro de la transacción: el que ya no
 * está abierto, o tiene un pedido de cierre esperando, se saltea.
 */
export async function cerrarTurnosSinConteo(
  ids: string[],
  quien: { email: string | null; nombre: string | null },
): Promise<number> {
  let cerrados = 0
  const cuando = Date.now()
  await conMotivo(MOTIVO_CIERRE_SIN_CONTEO, () =>
    db.transaction('rw', db.jornadas, async () => {
      cerrados = 0
      for (const id of ids) {
        const j = await db.jornadas.get(id)
        if (!j || j.estado !== 'abierto' || j.solicitudCierre?.estado === 'pendiente') continue
        await db.jornadas.update(id, {
          estado: 'cerrado',
          arqueoCierre: null,
          horaCierre: null,
          cerradoSinConteo: { por: quien.email, porNombre: quien.nombre, cuando, motivo: MOTIVO_CIERRE_SIN_CONTEO },
        })
        cerrados++
      }
    }),
  )
  return cerrados
}
