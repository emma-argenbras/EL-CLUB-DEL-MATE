import { cobrosDe, type MedioPago, type PagoDeVenta, type Venta } from '../db/db'
import { cuentasParaElegir, type CuentaDelNegocio } from './cuentas'

/**
 * A qué cuenta entra cada cobro (9/12, COD-025).
 *
 * El local cobra QR y transferencias en más de una cuenta (Banco Santander,
 * Mercado Pago y, desde el 9/12, un posnet de Banco Macro). Hasta ahora la
 * app mandaba todo lo de un medio a una sola cuenta, la de Ajustes →
 * «Cuentas del negocio» → «Dónde acredita cada cobro», y la Caja virtual no
 * podía separarlas. Ahora, al cobrar con QR o transferencia, se elige la
 * cuenta (la de Ajustes viene elegida), y el cobro la guarda. Los cobros de
 * antes siguen con la de Ajustes.
 */

/** Los medios en los que la Caja pregunta a qué cuenta entra. Las tarjetas la toman de su plan. */
export const MEDIOS_CON_CUENTA: readonly MedioPago[] = ['QR', 'TRANSFERENCIA']

export function preguntaLaCuenta(medio: MedioPago): boolean {
  return MEDIOS_CON_CUENTA.includes(medio)
}

type DondeAcredita = Partial<Record<MedioPago, string>>

/** La que viene elegida al cobrar con ese medio: la de Ajustes. null si el medio no pregunta. */
export function cuentaPorDefecto(medio: MedioPago, acreditaEn: DondeAcredita): string | null {
  return preguntaLaCuenta(medio) ? acreditaEn[medio] || null : null
}

/**
 * La que se guarda con el cobro: la elegida o, si nadie tocó el selector,
 * la de Ajustes. Se guarda igual aunque sea la de Ajustes: si mañana se
 * cambia «Dónde acredita», lo cobrado hoy sigue en la cuenta donde entró.
 */
export function cuentaParaGuardar(medio: MedioPago, elegida: string | null | undefined, acreditaEn: DondeAcredita): string | null {
  if (!preguntaLaCuenta(medio)) return null
  return elegida || cuentaPorDefecto(medio, acreditaEn)
}

/** Las que se ofrecen al cobrar: las activas que no son efectivo, y la ya elegida aunque se haya apagado. */
export function cuentasParaElCobro(todas: CuentaDelNegocio[], yaElegida?: string | null): CuentaDelNegocio[] {
  return cuentasParaElegir(todas, yaElegida).filter((c) => c.tipo !== 'efectivo')
}

/** Lo que queda escrito en el historial al corregir la cuenta de un cobro. */
export function motivoDeLaCorreccion(medio: MedioPago, deCuenta: string, aCuenta: string): string {
  return `Cuenta del cobro con ${medio === 'QR' ? 'QR' : 'transferencia'}: de ${deCuenta || 'sin cuenta'} a ${aCuenta}`
}

/** La cuenta de un cobro: la que guardó, o la de Ajustes para ese medio. '' si no hay ninguna. */
export function cuentaDelCobro(c: Pick<PagoDeVenta, 'medio' | 'cuenta'>, acreditaEn: DondeAcredita): string {
  return c.cuenta || acreditaEn[c.medio] || ''
}

export interface FilaCajaVirtual {
  medio: MedioPago
  cuenta: string
  total: number
}

/** La caja virtual: lo cobrado que no es efectivo, por medio y por la cuenta donde entró. */
export function cajaVirtualPorCuenta(
  ventas: Pick<Venta, 'medioPago' | 'total' | 'pagos'>[],
  acreditaEn: DondeAcredita,
): FilaCajaVirtual[] {
  const grupos = new Map<string, FilaCajaVirtual>()
  for (const v of ventas) {
    for (const c of cobrosDe(v)) {
      if (c.medio === 'EFECTIVO') continue
      const cuenta = cuentaDelCobro(c, acreditaEn)
      const clave = `${c.medio}|${cuenta}`
      const g = grupos.get(clave) ?? { medio: c.medio, cuenta, total: 0 }
      g.total = Math.round((g.total + c.monto) * 100) / 100
      grupos.set(clave, g)
    }
  }
  return [...grupos.values()].sort((a, b) => a.medio.localeCompare(b.medio) || a.cuenta.localeCompare(b.cuenta))
}

/**
 * Lo que cambia en un renglón de venta al corregir la cuenta de sus cobros
 * de ese medio que estaban en `cuentaVieja` (null: sin cuenta guardada, o
 * sea la de Ajustes). null si el renglón no tiene un cobro así.
 */
export function conCuentaCorregida(
  v: Pick<Venta, 'medioPago' | 'total' | 'pagos'>,
  medio: MedioPago,
  cuentaVieja: string | null,
  cuentaNueva: string,
): Pick<Venta, 'pagos'> | null {
  if (v.pagos && v.pagos.length > 0) {
    let cambio = false
    const pagos = v.pagos.map((p) => {
      if (p.medio !== medio || (p.cuenta ?? null) !== cuentaVieja || p.cuenta === cuentaNueva) return p
      cambio = true
      return { ...p, cuenta: cuentaNueva }
    })
    return cambio ? { pagos } : null
  }
  // Una venta de antes, sin `pagos`: se paga entera con su medio.
  if (v.medioPago !== medio || cuentaVieja !== null) return null
  return { pagos: [{ medio, monto: v.total, cuenta: cuentaNueva }] }
}
