import type { MedioPago, Movimiento, MovimientoProveedor, Proveedor } from '../db/db'
import { normalizar } from './formato'

/**
 * Pagos a proveedores cargados como gasto (11/12, COD-029).
 *
 * Hasta ahora muchos pagos a proveedores se cargaron en Gastos, o como
 * egreso del turno, con categoría PROVEEDORES, y no desde «Registrar pago»
 * del proveedor. La plata salió bien, pero la cuenta corriente no se
 * enteró: «Cuentas corrientes» muestra como deuda lo que ya se pagó.
 * Quien está al mando elige de qué proveedor era cada uno y queda como
 * pago en su cuenta corriente, enganchado a ese mismo gasto: no se crea
 * otro gasto ni se toca ninguna caja.
 */

/** Los gastos que ya tienen su pago en una cuenta corriente. */
export function gastosEnlazados(cuentaCorriente: Pick<MovimientoProveedor, 'tipo' | 'movimientoGastoId'>[]): Set<string> {
  return new Set(
    cuentaCorriente.filter((m) => m.tipo === 'pago' && m.movimientoGastoId).map((m) => m.movimientoGastoId as string),
  )
}

/** Un gasto de PROVEEDORES que no está en ninguna cuenta corriente. */
export function esPagoSinCuenta(m: Pick<Movimiento, 'id' | 'tipo' | 'categoria'>, enlazados: Set<string>): boolean {
  return (
    m.categoria === 'PROVEEDORES' &&
    (m.tipo === 'GASTO_CAJA_GRANDE' || m.tipo === 'EGRESO_CAJA') &&
    !enlazados.has(m.id)
  )
}

/**
 * El proveedor que parece por el concepto del gasto («TITO MATES», «Pago
 * La Estrella»): el que tiene su nombre o un alias entero adentro, y si no,
 * el que comparte más palabras de su nombre. null si no se parece a ninguno.
 */
export function proveedorSugerido(concepto: string, proveedores: Pick<Proveedor, 'id' | 'nombre' | 'activo' | 'alias'>[]): string | null {
  const texto = ` ${normalizar(concepto).replace(/[^a-z0-9ñ]+/g, ' ')} `
  let mejor: { id: string; puntos: number } | null = null
  for (const p of proveedores) {
    if (!p.activo) continue
    const nombres = [p.nombre, ...(p.alias ?? [])].map((n) => normalizar(n).replace(/[^a-z0-9ñ]+/g, ' ').trim()).filter(Boolean)
    let puntos = 0
    for (const n of nombres) {
      if (texto.includes(` ${n} `)) puntos = Math.max(puntos, 100 + n.length)
      else {
        const palabras = n.split(' ').filter((w) => w.length >= 3)
        const enComun = palabras.filter((w) => texto.includes(` ${w} `)).length
        puntos = Math.max(puntos, enComun)
      }
    }
    if (puntos > 0 && (!mejor || puntos > mejor.puntos)) mejor = { id: p.id, puntos }
  }
  return mejor?.id ?? null
}

/** Con qué medio salió: de una caja, efectivo; de un banco o una billetera, transferencia. */
export function medioDelGasto(m: Pick<Movimiento, 'cuenta'>): MedioPago {
  return !m.cuenta || m.cuenta === 'cajon' || m.cuenta === 'cajaGrande' ? 'EFECTIVO' : 'TRANSFERENCIA'
}

export const NOTA_PASADO_DESDE_GASTOS = 'Pasado desde Gastos'
export const MOTIVO_PASAR_A_CUENTA = 'Pago a proveedor cargado como gasto, pasado a su cuenta corriente'
export const MOTIVO_DESHACER_PASE = 'Pase de un gasto a la cuenta corriente deshecho'

/** El pago que queda en la cuenta corriente, enganchado al gasto. */
export function pagoDesdeGasto(
  m: Pick<Movimiento, 'id' | 'fecha' | 'monto' | 'cuenta'>,
  proveedorId: string,
  creadoPor: string | null,
): Omit<MovimientoProveedor, 'id'> {
  return {
    proveedorId,
    tipo: 'pago',
    fecha: m.fecha,
    monto: m.monto,
    medioPago: medioDelGasto(m),
    items: null,
    notas: NOTA_PASADO_DESDE_GASTOS,
    movimientoGastoId: m.id,
    pasadoDesdeGasto: true,
    creadoPor,
  }
}
