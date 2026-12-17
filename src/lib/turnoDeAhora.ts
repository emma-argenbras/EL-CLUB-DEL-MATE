import type { Jornada } from '../db/db'
import { fechaLinda, fechaLocalISO } from './formato'
import { horaDe, nombreTurno } from './turnoSegunHora'

/**
 * Avisar cuando se está vendiendo en un turno que no es el de ahora
 * (16/12, COD-038).
 *
 * La pregunta «¿seguro que es ese día / ese turno?» salía solo al ABRIR un
 * turno. Con el turno ya abierto no avisaba nada, y la PC del local queda
 * abierta de un día para el otro: la venta se guardaba en el turno que
 * estaba en pantalla, el de ayer o la mañana que quedó sin cerrar.
 *
 * Horarios, para no dar falsas alarmas (el local atiende de 9 a 12 y de
 * 16:30 a 20:30):
 * - Un turno abierto de otro día: siempre se avisa.
 * - La mañana abierta: recién desde las 16:30, cuando abre la tarde. En la
 *   siesta alguien puede estar cerrándola sin apuro.
 */

/** Desde esta hora (minutos del día) la mañana abierta ya es un turno viejo: abre la tarde. */
export const ABRE_LA_TARDE = 16 * 60 + 30

/** Lo que dice el cartel, o null si el turno es el de ahora (o está cerrado). */
export function avisoDeTurnoQueNoEs(
  jornada: Pick<Jornada, 'fecha' | 'turno' | 'estado'>,
  ahora: Date,
): string | null {
  if (jornada.estado !== 'abierto') return null
  const hoy = fechaLocalISO(ahora)
  const cual = `${nombreTurno(jornada.turno)} del ${fechaLinda(jornada.fecha)}`
  if (jornada.fecha !== hoy) {
    return `Este turno es el de la ${cual} y sigue abierto. Hoy es ${fechaLinda(hoy)}: lo que cargues acá queda en ese día.`
  }
  const minutos = ahora.getHours() * 60 + ahora.getMinutes()
  if (jornada.turno === 'M' && minutos >= ABRE_LA_TARDE) {
    return `Son las ${horaDe(ahora)} y el turno de la MAÑANA sigue abierto: lo que vendas acá queda en la mañana.`
  }
  return null
}

/** Si antes de la primera venta hay que preguntar: el turno es de otro día. */
export function preguntaAntesDeVender(jornada: Pick<Jornada, 'fecha' | 'turno'>, ahora: Date): string | null {
  const hoy = fechaLocalISO(ahora)
  if (jornada.fecha === hoy) return null
  return `Este turno es el de la ${nombreTurno(jornada.turno)} del ${fechaLinda(jornada.fecha)}, y hoy es ${fechaLinda(hoy)}. ¿Vas a cargar ventas de ese día?`
}

export type QueHacerConElDia = 'nada' | 'esperar' | 'irAHoy'

/**
 * Cada minuto (y al volver a la pestaña), si la Caja tiene que volver a hoy.
 * Si cambió el día, vuelve aunque se haya elegido fecha o turno a mano,
 * salvo que haya algo a medio cargar: entonces espera a que se guarde.
 * Sin cambio de día, vuelve solo si nadie eligió a mano.
 */
export function queHacerAlMirarElDia(datos: {
  hoy: string
  diaVisto: string
  fechaEnPantalla: string
  automatico: boolean
  sinGuardar: readonly string[]
}): QueHacerConElDia {
  if (datos.hoy !== datos.diaVisto) return datos.sinGuardar.length > 0 ? 'esperar' : 'irAHoy'
  if (datos.automatico && datos.fechaEnPantalla !== datos.hoy) return 'irAHoy'
  return 'nada'
}
