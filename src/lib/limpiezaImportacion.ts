import type { Jornada, Movimiento, Venta } from '../db/db'
import { esDeLaImportacion } from './turnosRepetidos'

/**
 * Limpieza de los turnos repetidos de la importación (11/12, COD-027, con
 * el OK de Emmanuel en Code).
 *
 * Hasta el 06/11 cada aparato que abría la app traía los meses de la
 * planilla vieja con sus propios ids, y quedaron turnos repetidos de
 * enero a agosto: los reportes de esos meses suman las ventas de las
 * copias. Esto arma, antes de tocar nada, la lista de lo que se haría:
 *
 * - Si las copias son iguales (las mismas ventas, los mismos movimientos
 *   de caja y el mismo conteo), queda una y se borran las otras con sus
 *   ventas y movimientos, con constancia en `borrados`.
 * - Si no son iguales, no se toca: puede ser que un aparato tenga la
 *   versión corregida de la importación y otro la vieja, y juntarlas
 *   contaría dos veces lo corregido. Se listan para mirarlas a mano en
 *   Turnos del día.
 *
 * Solo grupos de la importación (ver turnosRepetidos.ts): los repetidos de
 * verdad se siguen resolviendo de a uno.
 */

export const MOTIVO_LIMPIEZA_IMPORTACION = 'Limpieza de turnos repetidos de la importación'

export interface CopiaDelTurno {
  jornada: Jornada
  ventas: Venta[]
  movimientos: Movimiento[]
}

export type DecisionDelGrupo =
  | { tipo: 'iguales'; queda: CopiaDelTurno; seBorran: CopiaDelTurno[] }
  | { tipo: 'distintas'; porque: string }

export interface GrupoParaLimpiar {
  fecha: string
  turno: Jornada['turno']
  copias: CopiaDelTurno[]
  decision: DecisionDelGrupo
}

/** JSON con las claves ordenadas: dos copias del mismo conteo pueden venir con otro orden. */
function json(x: unknown): string {
  const ordenar = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(ordenar)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, w]) => [k, ordenar(w)]))
        : v
  return JSON.stringify(ordenar(x ?? null))
}

/** Una venta sin lo que cambia de copia a copia (el id y el turno). */
function firmaDeVenta(v: Venta): string {
  return [v.fecha, v.hora ?? '', v.codigo, v.descripcion, v.cantidad, v.precioUnitario, v.costoUnitario ?? '', v.total, v.medioPago, json(v.pagos)].join('|')
}

function firmaDeMovimiento(m: Movimiento): string {
  return [m.fecha, m.tipo, m.concepto, m.monto, m.categoria ?? '', m.cuenta ?? ''].join('|')
}

const ordenadas = (lista: string[]) => [...lista].sort().join('\n')

/** Lo que tiene que coincidir para que dos copias sean la misma. */
export function firmaDeLaCopia(c: CopiaDelTurno): { ventas: string; movimientos: string; caja: string } {
  const j = c.jornada
  return {
    ventas: ordenadas(c.ventas.map(firmaDeVenta)),
    movimientos: ordenadas(c.movimientos.map(firmaDeMovimiento)),
    caja: [j.estado, j.cajaInicial, json(j.arqueoApertura), json(j.arqueoCierre)].join('|'),
  }
}

export function totalDeLaCopia(c: CopiaDelTurno): number {
  return Math.round(c.ventas.reduce((s, v) => s + v.total, 0) * 100) / 100
}

/**
 * La que queda: la cargada desde la app si hay una (no tiene la nota de la
 * importación); si no, la de id más chico, para que la lista no cambie de
 * una vez a otra.
 */
function laQueQueda(copias: CopiaDelTurno[]): CopiaDelTurno {
  const aMano = copias.find((c) => !esDeLaImportacion(c.jornada))
  return aMano ?? [...copias].sort((a, b) => a.jornada.id.localeCompare(b.jornada.id))[0]
}

/** Qué se haría con un grupo de copias del mismo turno. */
export function decidirGrupo(copias: CopiaDelTurno[]): DecisionDelGrupo {
  const queda = laQueQueda(copias)
  const base = firmaDeLaCopia(queda)
  for (const c of copias) {
    if (c === queda) continue
    const f = firmaDeLaCopia(c)
    if (f.ventas !== base.ventas) {
      return {
        tipo: 'distintas',
        porque:
          c.ventas.length === queda.ventas.length
            ? 'tienen la misma cantidad de ventas, pero no son las mismas'
            : 'no tienen las mismas ventas',
      }
    }
    if (f.movimientos !== base.movimientos) return { tipo: 'distintas', porque: 'no tienen los mismos movimientos de caja' }
    if (f.caja !== base.caja) return { tipo: 'distintas', porque: 'la caja inicial o el conteo no son los mismos' }
  }
  return { tipo: 'iguales', queda, seBorran: copias.filter((c) => c !== queda) }
}

export function planDeLimpieza(grupos: CopiaDelTurno[][]): GrupoParaLimpiar[] {
  return grupos
    .filter((g) => g.length > 1)
    .map((copias) => ({ fecha: copias[0].jornada.fecha, turno: copias[0].jornada.turno, copias, decision: decidirGrupo(copias) }))
    .sort((a, b) => (a.fecha + a.turno).localeCompare(b.fecha + b.turno))
}

export interface ResumenDelPlan {
  /** Grupos con copias iguales: quedan con un solo turno. */
  grupos: number
  turnos: number
  ventas: number
  movimientos: number
  /** Lo que dejan de sumar los reportes. */
  plata: number
  /** Grupos que no se tocan. */
  distintos: number
}

export function resumenDelPlan(plan: GrupoParaLimpiar[]): ResumenDelPlan {
  const r: ResumenDelPlan = { grupos: 0, turnos: 0, ventas: 0, movimientos: 0, plata: 0, distintos: 0 }
  for (const g of plan) {
    if (g.decision.tipo !== 'iguales') {
      r.distintos++
      continue
    }
    r.grupos++
    for (const c of g.decision.seBorran) {
      r.turnos++
      r.ventas += c.ventas.length
      r.movimientos += c.movimientos.length
      r.plata += totalDeLaCopia(c)
    }
  }
  r.plata = Math.round(r.plata * 100) / 100
  return r
}

/** Lo que pregunta antes de borrar: cuántos registros toca (CLAUDE.md). */
export function preguntaDeLaLimpieza(r: ResumenDelPlan, plata: (n: number) => string): string {
  return (
    `Vas a borrar ${r.turnos} ${r.turnos === 1 ? 'turno copia' : 'turnos copia'} de la importación, con ${r.ventas} ` +
    `${r.ventas === 1 ? 'venta' : 'ventas'} y ${r.movimientos} ${r.movimientos === 1 ? 'movimiento' : 'movimientos'} de caja ` +
    `(${plata(r.plata)} que los reportes estaban sumando de más). Queda un turno por fecha y horario. ` +
    `${r.distintos === 0 ? '' : r.distintos === 1 ? 'El que no es igual no se toca. ' : `Los ${r.distintos} que no son iguales no se tocan. `}` +
    `Queda en el historial con el motivo «${MOTIVO_LIMPIEZA_IMPORTACION}». ¿Seguir?`
  )
}
