import type { CuentaDePago, Movimiento } from '../db/db'

/**
 * Los ingresos a la caja grande (7/12, COD-024).
 *
 * Sandra sacó plata del cajero del banco para la caja grande y la cargó en
 * Gastos como «Ingreso a caja grande», eligiendo el banco en «¿De qué
 * cuenta salió?». La app lo guardaba como un ingreso A ESA cuenta (ver
 * efectoEnCuenta en lib/cajaGrande.ts), así que la caja grande no lo
 * sumaba y daba menos de lo contado.
 *
 * Ahora la pregunta es «¿De dónde vino la plata?»:
 * - de afuera (un aporte, algo que no es plata del negocio): ingreso a la
 *   caja grande;
 * - de una cuenta del negocio (el banco, Mercado Pago): es un pase entre
 *   cuentas hacia la caja grande, igual que «Depositar o pasar plata» en
 *   Caja grande. Sale de esa cuenta y entra en la caja grande.
 *
 * Los que ya quedaron cargados con otra cuenta no se cambian solos: en
 * Gastos aparecen uno por uno con el aviso, y los corrige quien está al
 * mando eligiendo de dónde vino.
 */

/** «afuera», o el id de la cuenta del negocio de donde vino la plata. */
export type DeDonde = 'afuera' | CuentaDePago

export const CAJA_GRANDE = 'cajaGrande'

/** Las cuentas que se ofrecen como origen: no la caja grande misma, ni el cajón (eso se pasa desde Caja). */
export function cuentasDeOrigen<T extends { id: string }>(cuentas: T[]): T[] {
  return cuentas.filter((c) => c.id !== CAJA_GRANDE && c.id !== 'cajon')
}

export interface DatosDelIngreso {
  id: string
  fecha: string
  concepto: string
  monto: number
  deDonde: DeDonde
}

/** El movimiento que se guarda al cargar un ingreso a la caja grande. */
export function movimientoDeIngreso(d: DatosDelIngreso, nombreDe: (cuenta: CuentaDePago) => string): Movimiento {
  const comun = { id: d.id, fecha: d.fecha, monto: d.monto, jornadaId: null, esVariable: false, categoria: null }
  if (d.deDonde === 'afuera') {
    return { ...comun, tipo: 'INGRESO_CAJA_GRANDE', cuenta: CAJA_GRANDE, concepto: d.concepto.trim() || 'Ingreso a caja grande' }
  }
  return {
    ...comun,
    tipo: 'PASE_ENTRE_CUENTAS',
    cuenta: d.deDonde,
    cuentaDestino: CAJA_GRANDE,
    concepto: d.concepto.trim() || `De ${nombreDe(d.deDonde)} a ${nombreDe(CAJA_GRANDE)}`,
  }
}

/**
 * Si es un ingreso a la caja grande para la lista de Gastos: los ingresos
 * de afuera, los pases que entran en ella desde otra cuenta, y los
 * ingresos que quedaron cargados en otra cuenta (para poder corregirlos).
 */
export function esIngresoACajaGrande(m: Pick<Movimiento, 'tipo' | 'cuentaDestino'>): boolean {
  return m.tipo === 'INGRESO_CAJA_GRANDE' || (m.tipo === 'PASE_ENTRE_CUENTAS' && m.cuentaDestino === CAJA_GRANDE)
}

/**
 * De dónde vino la plata de un ingreso ya cargado. null: quedó como
 * ingreso a otra cuenta, así que la caja grande no lo suma (ver
 * cuentaEquivocada).
 */
export function deDondeVino(m: Pick<Movimiento, 'tipo' | 'cuenta' | 'cuentaDestino'>): DeDonde | null {
  if (m.tipo === 'PASE_ENTRE_CUENTAS') return m.cuenta ?? null
  if (m.tipo === 'INGRESO_CAJA_GRANDE' && (m.cuenta ?? CAJA_GRANDE) === CAJA_GRANDE) return 'afuera'
  return null
}

/** La cuenta donde quedó un ingreso que la caja grande no suma, o null si no es el caso. */
export function cuentaEquivocada(m: Pick<Movimiento, 'tipo' | 'cuenta'>): CuentaDePago | null {
  if (m.tipo !== 'INGRESO_CAJA_GRANDE') return null
  const cuenta = m.cuenta ?? CAJA_GRANDE
  return cuenta === CAJA_GRANDE ? null : cuenta
}

/** Lo que cambia en un ingreso cuando se corrige de dónde vino la plata. Siempre entra en la caja grande. */
export function corregirDeDonde(deDonde: DeDonde): Pick<Movimiento, 'tipo' | 'cuenta' | 'cuentaDestino'> {
  if (deDonde === 'afuera') return { tipo: 'INGRESO_CAJA_GRANDE', cuenta: CAJA_GRANDE, cuentaDestino: null }
  return { tipo: 'PASE_ENTRE_CUENTAS', cuenta: deDonde, cuentaDestino: CAJA_GRANDE }
}
