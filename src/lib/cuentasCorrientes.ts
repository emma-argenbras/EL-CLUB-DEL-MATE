import type { MovimientoProveedor, Proveedor } from '../db/db'

/**
 * Las cuentas corrientes de todos los proveedores juntas (7/12, COD-023).
 *
 * Hasta ahora la cuenta corriente de cada proveedor estaba solo adentro de
 * su ficha, y para corregir un ingreso de mercadería había que saber de
 * qué proveedor era. Esta pantalla junta lo que ya existe: no cambia cómo
 * se calcula el saldo (cada compra suma a lo que se le debe, cada pago lo
 * descuenta, igual que en la ficha) ni toca ningún dato.
 */

/** Por debajo de esto el saldo es cero: restos de centavos de sumar y restar. */
const CASI_CERO = 0.005

export interface CuentaDeProveedor {
  proveedorId: string
  nombre: string
  /** false: hay movimientos de un proveedor que ya no tiene ficha. */
  tieneFicha: boolean
  /** Positivo: le debemos. Negativo: a favor nuestro. */
  saldo: number
  /** La fecha del último movimiento (yyyy-mm-dd). */
  ultimoMovimiento: string
}

export interface ResumenDeCuentas {
  /** Lo que se les debe, sumando solo los saldos a favor de ellos. */
  debemos: number
  /** Lo que nos deben (pagos de más), en positivo. */
  aFavor: number
  /** Primero a quién le debemos, de mayor a menor; después los saldos a favor nuestro, de mayor a menor. */
  conSaldo: CuentaDeProveedor[]
}

export function saldoDeMovimientos(movimientos: Pick<MovimientoProveedor, 'tipo' | 'monto'>[]): number {
  return movimientos.reduce((s, m) => s + (m.tipo === 'compra' ? m.monto : -m.monto), 0)
}

export function resumenDeCuentas(
  movimientos: MovimientoProveedor[],
  proveedores: Pick<Proveedor, 'id' | 'nombre'>[],
): ResumenDeCuentas {
  const nombres = new Map(proveedores.map((p) => [p.id, p.nombre]))
  const porProveedor = new Map<string, MovimientoProveedor[]>()
  for (const m of movimientos) {
    const lista = porProveedor.get(m.proveedorId)
    if (lista) lista.push(m)
    else porProveedor.set(m.proveedorId, [m])
  }

  const cuentas: CuentaDeProveedor[] = []
  for (const [proveedorId, lista] of porProveedor) {
    const saldo = saldoDeMovimientos(lista)
    if (Math.abs(saldo) < CASI_CERO) continue
    const nombre = nombres.get(proveedorId)
    cuentas.push({
      proveedorId,
      nombre: nombre ?? 'Proveedor sin ficha',
      tieneFicha: nombre !== undefined,
      saldo,
      ultimoMovimiento: lista.reduce((u, m) => (m.fecha > u ? m.fecha : u), ''),
    })
  }

  const debemos = cuentas.filter((c) => c.saldo > 0).sort((a, b) => b.saldo - a.saldo)
  const aFavor = cuentas.filter((c) => c.saldo < 0).sort((a, b) => a.saldo - b.saldo)
  return {
    debemos: debemos.reduce((s, c) => s + c.saldo, 0),
    aFavor: aFavor.reduce((s, c) => s - c.saldo, 0),
    conSaldo: [...debemos, ...aFavor],
  }
}

export interface IngresoReciente {
  id: string
  fecha: string
  proveedorId: string
  nombre: string
  tieneFicha: boolean
  comprobante: string | null
  monto: number
  productos: number
}

/** Cuántos ingresos se muestran de entrada. */
export const INGRESOS_A_MOSTRAR = 20

/**
 * Las últimas compras de todos los proveedores: la más nueva primero (por
 * fecha y, el mismo día, por cuándo se cargó).
 */
export function ingresosRecientes(
  movimientos: MovimientoProveedor[],
  proveedores: Pick<Proveedor, 'id' | 'nombre'>[],
  cuantos = INGRESOS_A_MOSTRAR,
): IngresoReciente[] {
  const nombres = new Map(proveedores.map((p) => [p.id, p.nombre]))
  return movimientos
    .filter((m) => m.tipo === 'compra')
    .sort((a, b) => (a.fecha === b.fecha ? (b.creadoEn ?? 0) - (a.creadoEn ?? 0) : a.fecha < b.fecha ? 1 : -1))
    .slice(0, cuantos)
    .map((m) => ({
      id: m.id,
      fecha: m.fecha,
      proveedorId: m.proveedorId,
      nombre: nombres.get(m.proveedorId) ?? 'Proveedor sin ficha',
      tieneFicha: nombres.has(m.proveedorId),
      comprobante: m.comprobante?.trim() || null,
      monto: m.monto,
      productos: m.items?.length ?? 0,
    }))
}
