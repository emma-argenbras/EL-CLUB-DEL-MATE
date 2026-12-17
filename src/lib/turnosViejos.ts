import type { Jornada } from '../db/db'
import { fechaLinda } from './formato'
import { nombreTurno } from './turnoSegunHora'
import { diasEntre } from './vencimientos'

/**
 * Cerrar de una los turnos viejos que quedaron abiertos (16/12, COD-042).
 *
 * El Panel marcaba todos los días «13 turnos quedaron abiertos sin cerrar»
 * (el más viejo, del 18/08). Nadie los va a contar ya: la plata de esos
 * días no está en el cajón. Con el Panel siempre en rojo, los avisos nuevos
 * se pierden.
 *
 * Quedan cerrados con una marca clara («cerrado sin conteo: turno viejo»),
 * sin inventar un arqueo ni una diferencia: sin arqueo de cierre no cuentan
 * como cierre con diferencia (diferenciasDeLosCierres) ni piden visto bueno
 * (CierresPendientes). Los que tienen un pedido de cierre esperando no se
 * tocan: tienen un conteo de verdad, y se autorizan desde la Caja.
 */

/** Desde cuántos días de viejo se ofrece cerrarlo (se puede cambiar en la pantalla). */
export const DIAS_PARA_SER_VIEJO = 3

export const MOTIVO_CIERRE_SIN_CONTEO = 'Cerrado sin conteo: turno viejo'

type TurnoParaCerrar = Pick<Jornada, 'id' | 'fecha' | 'turno' | 'estado' | 'solicitudCierre'>

/** Los abiertos de hace `dias` días o más, el más viejo primero, separando los que tienen un pedido de cierre. */
export function turnosViejosAbiertos<T extends TurnoParaCerrar>(
  jornadas: T[],
  hoy: string,
  dias = DIAS_PARA_SER_VIEJO,
): { paraCerrar: T[]; conPedido: T[] } {
  const viejos = jornadas
    .filter((j) => j.estado === 'abierto' && diasEntre(j.fecha, hoy) >= dias)
    .sort((a, b) => (a.fecha === b.fecha ? a.turno.localeCompare(b.turno) : a.fecha.localeCompare(b.fecha)))
  return {
    paraCerrar: viejos.filter((j) => j.solicitudCierre?.estado !== 'pendiente'),
    conPedido: viejos.filter((j) => j.solicitudCierre?.estado === 'pendiente'),
  }
}

/** Cómo se lee un turno en la lista: «MAÑANA del 18/08/2026». */
export function cualTurno(j: Pick<Jornada, 'fecha' | 'turno'>): string {
  return `${nombreTurno(j.turno)} del ${fechaLinda(j.fecha)}`
}

/** La pregunta antes de cerrar: cuántos, del más viejo al más nuevo, y qué queda. */
export function preguntaDelCierreSinConteo(elegidos: Pick<Jornada, 'fecha' | 'turno'>[]): string {
  const n = elegidos.length
  const desde = elegidos[0]
  const hasta = elegidos[n - 1]
  const cuales = n === 1 ? `el turno ${cualTurno(desde)}` : `${n} turnos, del ${fechaLinda(desde.fecha)} al ${fechaLinda(hasta.fecha)}`
  return (
    `Vas a cerrar ${cuales} sin conteo.\n\n` +
    'Quedan cerrados con la marca «cerrado sin conteo: turno viejo», sin arqueo ni diferencia, y no piden visto bueno. ' +
    'Sus ventas y egresos quedan como están.\n\n' +
    `Queda en el historial con el motivo «${MOTIVO_CIERRE_SIN_CONTEO}». ¿Cerrarlos?`
  )
}

/** Lo que dice la Caja de un turno cerrado así. */
export function textoDelCierreSinConteo(m: NonNullable<Jornada['cerradoSinConteo']>): string {
  const quien = m.porNombre ? ` por ${m.porNombre}` : ''
  const cuando = new Date(m.cuando)
  const dia = `${String(cuando.getDate()).padStart(2, '0')}/${String(cuando.getMonth() + 1).padStart(2, '0')}/${cuando.getFullYear()}`
  return `Cerrado sin conteo (turno viejo)${quien} el ${dia}. No tiene arqueo de cierre ni diferencia.`
}
