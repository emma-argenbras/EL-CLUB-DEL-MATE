import type { Arqueo, Jornada } from '../db/db'
import { arqueoVacio, totalArqueo } from './calculos'

/**
 * Corregir la apertura de un turno abierto (12/12, COD-030). Gabi abrió la
 * caja con un conteo equivocado y no había cómo arreglarlo: había que
 * borrar el turno y abrirlo de nuevo, y con ventas el error quedaba como
 * diferencia del cierre. Ahora se vuelve a contar la apertura, con motivo,
 * y el efectivo esperado se acomoda solo.
 */

/**
 * Quién puede: con el turno abierto, quien está al mando siempre; los
 * demás, mientras el turno no tenga ventas ni egresos (lo mismo que borrarlo
 * y abrirlo de nuevo). Con el turno cerrado, nadie desde acá: eso va por el
 * pedido de cierre.
 */
export function puedeCorregirApertura(
  jornada: Pick<Jornada, 'estado'>,
  alMando: boolean,
  conMovimientos: boolean,
): boolean {
  if (jornada.estado !== 'abierto') return false
  return alMando || !conMovimientos
}

/** El conteo para arrancar a corregir: el de la apertura, o vacío si no se guardó. */
export function arqueoParaCorregir(jornada: Pick<Jornada, 'arqueoApertura'>): Arqueo {
  const base = arqueoVacio()
  const a = jornada.arqueoApertura
  if (!a) return base
  return { billetes: { ...base.billetes, ...a.billetes }, monedas: a.monedas || 0 }
}

/**
 * El turno cerrado que viene justo antes (el de la mañana para la tarde, o
 * el último de los días anteriores), para ver si la apertura engancha con
 * lo que se contó al cerrar. null si no hay uno con conteo.
 */
export function turnoAnteriorCerrado<T extends Pick<Jornada, 'id' | 'fecha' | 'turno' | 'estado' | 'arqueoCierre'>>(
  jornadas: T[],
  actual: Pick<Jornada, 'id' | 'fecha' | 'turno'>,
): { jornada: T; cerroCon: number } | null {
  const clave = (j: Pick<Jornada, 'fecha' | 'turno'>) => `${j.fecha}|${j.turno === 'M' ? 0 : 1}`
  const antes = jornadas
    .filter((j) => j.id !== actual.id && j.estado === 'cerrado' && j.arqueoCierre && clave(j) < clave(actual))
    .sort((a, b) => clave(b).localeCompare(clave(a)))
  const j = antes[0]
  return j ? { jornada: j, cerroCon: totalArqueo(j.arqueoCierre) } : null
}

/** Dos conteos iguales billete por billete. */
function mismoConteo(a: Arqueo | null, b: Arqueo | null): boolean {
  const x = arqueoParaCorregir({ arqueoApertura: a })
  const y = arqueoParaCorregir({ arqueoApertura: b })
  if (x.monedas !== y.monedas) return false
  const claves = new Set([...Object.keys(x.billetes), ...Object.keys(y.billetes)])
  return [...claves].every((k) => (x.billetes[k] || 0) === (y.billetes[k] || 0))
}

/** Por qué no se puede guardar la corrección, o null si se puede. */
export function problemaDeLaCorreccion(motivo: string, antes: Arqueo | null, despues: Arqueo): string | null {
  if (motivo.trim().length < 3) return 'Escribí el motivo: queda en el historial.'
  if (mismoConteo(antes, despues)) return 'El conteo es el mismo que estaba: no hay nada para corregir.'
  return null
}

/** Lo que queda en el historial. */
export function motivoDeLaApertura(motivo: string, antes: number, despues: number, plata: (n: number) => string): string {
  return `Apertura corregida: de ${plata(antes)} a ${plata(despues)}. Motivo: ${motivo.trim()}`
}
