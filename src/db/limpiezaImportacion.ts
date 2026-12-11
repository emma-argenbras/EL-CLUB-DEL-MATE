import { db } from './db'
import { borrarJornada } from './borrarJornada'
import { turnosRepetidos } from '../lib/turnosRepetidos'
import {
  decidirGrupo,
  MOTIVO_LIMPIEZA_IMPORTACION,
  planDeLimpieza,
  type CopiaDelTurno,
  type GrupoParaLimpiar,
} from '../lib/limpiezaImportacion'

async function copiaDe(id: string): Promise<CopiaDelTurno | null> {
  const jornada = await db.jornadas.get(id)
  if (!jornada) return null
  const [ventas, movimientos] = await Promise.all([
    db.ventas.where('jornadaId').equals(id).toArray(),
    db.movimientos.where('jornadaId').equals(id).toArray(),
  ])
  return { jornada, ventas, movimientos }
}

/**
 * La lista de la limpieza (COD-027), sin tocar nada: los grupos de turnos
 * repetidos de la importación con sus ventas y movimientos, y qué se haría
 * con cada uno. Sin los turnos retenidos en este aparato, que no están en
 * el servidor y tienen su propio cartel.
 */
export async function listaDeLaLimpieza(retenidos: Set<string> = new Set()): Promise<GrupoParaLimpiar[]> {
  const jornadas = (await db.jornadas.toArray()).filter((j) => !retenidos.has(j.id))
  const grupos: CopiaDelTurno[][] = []
  for (const g of turnosRepetidos(jornadas).deLaImportacion) {
    const copias = (await Promise.all(g.map((j) => copiaDe(j.id)))).filter((c): c is CopiaDelTurno => c !== null)
    grupos.push(copias)
  }
  return planDeLimpieza(grupos)
}

export interface ResultadoDeLaLimpieza {
  /** Los ids de los turnos borrados, para confirmar con el servidor. */
  borrados: string[]
  ventas: number
  movimientos: number
  /** Los que cambiaron desde que se armó la lista y no se tocaron. */
  salteados: string[]
}

/**
 * Borra las copias de los grupos iguales de la lista. Cada grupo se vuelve
 * a leer y a comparar justo antes: si algo cambió desde que se armó la
 * lista (llegó una venta, alguien borró una copia a mano), ese grupo se
 * saltea. Cada turno se borra con sus ventas y movimientos, constancia en
 * `borrados` y el motivo en el historial (ver borrarJornada).
 */
export async function limpiarTurnosDeLaImportacion(
  plan: GrupoParaLimpiar[],
  quien: string | null,
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<ResultadoDeLaLimpieza> {
  const r: ResultadoDeLaLimpieza = { borrados: [], ventas: 0, movimientos: 0, salteados: [] }
  const aBorrar = plan.filter((g) => g.decision.tipo === 'iguales')
  for (const [i, g] of aBorrar.entries()) {
    if (g.decision.tipo !== 'iguales') continue
    const antes = g.copias.map((c) => c.jornada.id)
    const ahora = (await Promise.all(antes.map(copiaDe))).filter((c): c is CopiaDelTurno => c !== null)
    const decision = ahora.length === antes.length ? decidirGrupo(ahora) : null
    const mismasBorradas =
      decision?.tipo === 'iguales' &&
      decision.queda.jornada.id === g.decision.queda.jornada.id &&
      decision.seBorran.length === g.decision.seBorran.length
    if (!decision || decision.tipo !== 'iguales' || !mismasBorradas) {
      r.salteados.push(`${g.fecha} ${g.turno === 'M' ? 'mañana' : 'tarde'}`)
      alAvanzar?.(i + 1, aBorrar.length)
      continue
    }
    for (const c of decision.seBorran) {
      const hecho = await borrarJornada(c.jornada.id, MOTIVO_LIMPIEZA_IMPORTACION, quien)
      r.borrados.push(c.jornada.id)
      r.ventas += hecho.ventas
      r.movimientos += hecho.movimientos
    }
    alAvanzar?.(i + 1, aBorrar.length)
  }
  return r
}
