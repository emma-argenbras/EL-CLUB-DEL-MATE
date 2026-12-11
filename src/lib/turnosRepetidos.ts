import type { Jornada } from '../db/db'

/**
 * Turnos cargados más de una vez (10/12, COD-026).
 *
 * Los meses de la planilla vieja se importaron con un script que dejaba
 * esta nota en cada turno (scripts/importar-historico.py). Hasta el 06/11
 * cada aparato que abría la app por primera vez traía esos meses con sus
 * propios ids, y así quedaron cientos de turnos repetidos, todos de la
 * importación. No los cargó nadie a mano ni se resuelven de a uno desde
 * la Caja: un dueño los limpia de una vez desde Turnos del día (COD-027). Los que avisan para
 * resolver son los otros, los de dos aparatos que cargaron el mismo turno.
 */
export const NOTA_DE_LA_IMPORTACION = 'Importado desde la planilla de Google Sheets.'

export function esDeLaImportacion(j: Pick<Jornada, 'notas'>): boolean {
  return j.notas === NOTA_DE_LA_IMPORTACION
}

export interface TurnosRepetidos<T> {
  /** Dos o más cargados a mano para el mismo momento: hay que resolverlos. */
  deVerdad: T[][]
  /** Las copias de más son todas de la importación: se limpian de una vez (COD-027). */
  deLaImportacion: T[][]
}

/**
 * Los grupos de turnos con la misma fecha y horario, ordenados por fecha.
 * Un grupo es de la importación si a lo sumo uno de sus turnos no lo es:
 * las copias de más salieron todas del script.
 */
export function turnosRepetidos<T extends Pick<Jornada, 'fecha' | 'turno' | 'notas'>>(jornadas: T[]): TurnosRepetidos<T> {
  const porMomento = new Map<string, T[]>()
  for (const j of jornadas) {
    const clave = `${j.fecha}|${j.turno}`
    const lista = porMomento.get(clave)
    if (lista) lista.push(j)
    else porMomento.set(clave, [j])
  }
  const grupos = [...porMomento.values()]
    .filter((lista) => lista.length > 1)
    .sort((a, b) => (a[0].fecha + a[0].turno).localeCompare(b[0].fecha + b[0].turno))
  const r: TurnosRepetidos<T> = { deVerdad: [], deLaImportacion: [] }
  for (const g of grupos) {
    const aMano = g.filter((j) => !esDeLaImportacion(j)).length
    ;(aMano <= 1 ? r.deLaImportacion : r.deVerdad).push(g)
  }
  return r
}

/** Las copias de más de una lista de grupos (un par es una copia de más). */
export function copiasDeMas(grupos: unknown[][]): number {
  return grupos.reduce((suma, g) => suma + g.length - 1, 0)
}
