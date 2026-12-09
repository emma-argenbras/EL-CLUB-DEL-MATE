import { cobrosDe, type MedioPago, type Venta } from '../db/db'
import { sumarDias } from './tablero'
import { cuentaDelCobro } from './cuentaDelCobro'

/**
 * Tarjetas a cobrar (30/11, COD-007): lo cobrado con tarjeta que todavía no
 * acreditó, por día y por cuenta, con lo que se queda la procesadora.
 *
 * Sale de lo que guardó cada cobro en el momento (días de acreditación,
 * comisión y cuenta del plan, ver lib/tarjetas.ts). Los cobros de antes, o
 * de planes sin esos datos cargados, no entran: no se sabe cuándo acreditan.
 */
export interface ACobrar {
  /** El día en que acredita (yyyy-mm-dd). */
  fecha: string
  cuenta: string
  bruto: number
  comision: number
  neto: number
  cobros: number
}

export function tarjetasACobrar(
  ventas: Pick<Venta, 'fecha' | 'medioPago' | 'total' | 'pagos'>[],
  acreditaEn: Partial<Record<MedioPago, string>>,
  hoy: string,
): ACobrar[] {
  const grupos = new Map<string, ACobrar>()
  for (const v of ventas) {
    for (const c of cobrosDe(v)) {
      if (c.medio !== 'DEBITO' && c.medio !== 'CREDITO') continue
      if (c.diasAcreditacion === null || c.diasAcreditacion === undefined) continue
      const fecha = sumarDias(v.fecha, c.diasAcreditacion)
      if (fecha < hoy) continue
      const cuenta = cuentaDelCobro(c, acreditaEn)
      const clave = `${fecha}|${cuenta}`
      const g = grupos.get(clave) ?? { fecha, cuenta, bruto: 0, comision: 0, neto: 0, cobros: 0 }
      const comision = Math.round((c.monto * (c.comisionPct ?? 0)) / 100)
      g.bruto += c.monto
      g.comision += comision
      g.neto += c.monto - comision
      g.cobros++
      grupos.set(clave, g)
    }
  }
  return [...grupos.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.cuenta.localeCompare(b.cuenta))
}
