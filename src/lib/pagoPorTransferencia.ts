import type { CategoriaGasto, Jornada, Movimiento } from '../db/db'
import { esVariablePorDefecto } from './borrarGasto'
import type { CuentaDelNegocio } from './cuentas'
import { plata } from './formato'

/**
 * Un pago por transferencia cargado desde la Caja (15/12, COD-031).
 *
 * Pedido de Sandra: el sábado Gabi no llegó con la plata del cajón para
 * cobrar su semana y se le transfirió desde Mercado Pago. En Egresos no
 * había cómo anotarlo: todo lo de ahí sale del cajón y el cierre lo
 * descuenta.
 *
 * Ahora Egresos tiene «Pago por transferencia»: se elige de qué cuenta
 * salió (Mercado Pago, el banco, otra activa) y se guarda como un gasto de
 * esa cuenta, lo mismo que cargarlo en Gastos con la cuenta. Queda
 * colgado del turno, para que se vea en su lista de egresos, pero el tipo
 * es GASTO_CAJA_GRANDE y `resumirJornada` (lib/calculos.ts) solo descuenta
 * EGRESO_CAJA y A_CAJA_GRANDE: el efectivo esperado del cajón no cambia.
 */

/** Las cuentas desde las que se transfiere: las activas que no son efectivo (ni el cajón ni la caja grande). */
export function cuentasParaTransferir(cuentas: CuentaDelNegocio[]): CuentaDelNegocio[] {
  return cuentas.filter((c) => c.activa && c.tipo !== 'efectivo')
}

/** Lo que el cierre del turno descuenta del cajón, y lo que no. */
export function separarEgresos<T extends Pick<Movimiento, 'tipo'>>(movimientos: T[]): { delCajon: T[]; fueraDelCajon: T[] } {
  const delCajon: T[] = []
  const fueraDelCajon: T[] = []
  for (const m of movimientos) {
    if (saleDelCajon(m)) delCajon.push(m)
    else fueraDelCajon.push(m)
  }
  return { delCajon, fueraDelCajon }
}

/** Lo mismo que cuenta `resumirJornada`: lo único que baja el efectivo esperado. */
export function saleDelCajon(m: Pick<Movimiento, 'tipo'>): boolean {
  return m.tipo === 'EGRESO_CAJA' || m.tipo === 'A_CAJA_GRANDE'
}

/** Lo que se lee abajo del concepto, en la lista de egresos del turno. */
export function comoSalio(m: Pick<Movimiento, 'tipo' | 'cuenta'>, nombreDeCuenta: (id: string) => string): string {
  if (m.tipo === 'A_CAJA_GRANDE') return 'Pase a caja grande'
  if (m.tipo === 'EGRESO_CAJA') return 'Gasto de caja'
  if (m.cuenta === 'cajaGrande') return 'De la caja grande · no sale del cajón'
  if (m.cuenta) return `Por transferencia · ${nombreDeCuenta(m.cuenta)}`
  return 'No sale del cajón'
}

export interface DatosDelPago {
  id: string
  jornada: Pick<Jornada, 'id' | 'fecha'>
  cuenta: string
  concepto: string
  monto: number
  categoria: CategoriaGasto
  /** De quién es, en un sueldo o un retiro de socios. */
  persona?: string | null
  /** Qué es, en un pago de sueldo (COD-061). Sin nada, sueldo. */
  tipoSueldo?: Movimiento['tipoSueldo']
}

/** Qué falta para poder guardarlo, o null. */
export function problemaDelPago(
  datos: { cuenta: string; monto: number | null },
  cuentas: CuentaDelNegocio[],
): string | null {
  if (!datos.cuenta) return 'Falta elegir de qué cuenta salió la plata.'
  if (!cuentasParaTransferir(cuentas).some((c) => c.id === datos.cuenta)) {
    return 'Esa cuenta no está entre las activas del negocio: elegí otra.'
  }
  if (!datos.monto || datos.monto <= 0) return 'Falta el monto.'
  return null
}

/** El movimiento que se guarda: un gasto de esa cuenta, colgado del turno. */
export function pagoPorTransferencia(datos: DatosDelPago): Movimiento {
  return {
    id: datos.id,
    fecha: datos.jornada.fecha,
    tipo: 'GASTO_CAJA_GRANDE',
    cuenta: datos.cuenta,
    concepto: datos.concepto.trim() || 'Pago por transferencia',
    monto: datos.monto,
    categoria: datos.categoria,
    jornadaId: datos.jornada.id,
    esVariable: esVariablePorDefecto(datos.categoria),
    ...(datos.persona ? { persona: datos.persona } : {}),
    ...(datos.categoria === 'SUELDOS' && datos.tipoSueldo && datos.tipoSueldo !== 'sueldo'
      ? { tipoSueldo: datos.tipoSueldo }
      : {}),
  }
}

/**
 * El mismo pago ya cargado: un gasto de esa cuenta, ese día y por ese
 * monto. Pasa si Sandra lo cargó en Gastos y después alguien lo carga de
 * nuevo desde la Caja. Se pregunta, no se frena.
 */
export function transferenciaIgual(
  monto: number,
  fecha: string,
  cuenta: string,
  movimientos: Movimiento[],
): Movimiento | null {
  return (
    movimientos.find(
      (m) =>
        m.tipo === 'GASTO_CAJA_GRANDE' &&
        m.fecha === fecha &&
        m.cuenta === cuenta &&
        Math.abs(m.monto - monto) < 0.005,
    ) ?? null
  )
}

export function preguntaTransferenciaRepetida(existente: Movimiento, nombreDeLaCuenta: string): string {
  return (
    `Ese día ya hay un pago de ${plata(existente.monto)} desde ${nombreDeLaCuenta}: «${existente.concepto}». ` +
    'Si es el mismo, no lo cargues de nuevo.\n\n¿Es otro pago distinto?'
  )
}
