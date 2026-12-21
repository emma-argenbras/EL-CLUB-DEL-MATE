import { cobrosDe, type ArqueoCuenta, type MedioPago, type Movimiento, type Venta } from '../db/db'
import { efectoEnCuenta } from './cajaGrande'
import { cuentaDelCobro } from './cuentaDelCobro'
import type { PlanTarjeta } from './tarjetas'
import { sumarDias } from './tablero'

/**
 * El saldo de cada cuenta que no es efectivo (21/12, COD-064: la etapa 1
 * de docs/propuestas/administracion-financiera.md).
 *
 * Hasta acá solo la caja grande tenía saldo. Un banco o Mercado Pago se
 * «cuenta» anotando el saldo que muestra el home banking, y desde ahí la
 * app calcula lo que debería haber:
 *
 *  - lo que mueven los gastos, los pases y los ingresos de esa cuenta
 *    (`efectoEnCuenta`, lo mismo que en la caja grande);
 *  - lo cobrado con QR o transferencia en esa cuenta;
 *  - lo cobrado con tarjeta que, según los días de su plan, ya acreditó
 *    ahí, menos lo que se queda la procesadora según su plan.
 *
 * Lo que la app no sabe (comisiones del banco o de Mercado Pago, impuestos,
 * retenciones, débitos automáticos, algo sin cargar) queda como diferencia
 * la próxima vez que se anota el saldo. No se escribe nada en las ventas ni
 * en los gastos: es solo una cuenta.
 *
 * Cuándo algo es «después del saldo anotado»: para un banco vale la fecha
 * de lo que pasó, no cuándo se cargó. Un gasto del 15 cargado el 22 ya
 * estaba en el saldo que se anotó el 21. Del mismo día, cuenta si se cargó
 * después de anotarlo. La caja grande sigue con su regla de siempre
 * (lib/cajaGrande.ts).
 */

/** Los días para atrás del saldo anotado en los que se buscan tarjetas que acreditan después. */
export const DIAS_DE_TARJETAS_PARA_ATRAS = 90

/** Si lo que pasó en esa fecha (y se cargó en ese momento) es posterior al saldo anotado. */
export function esDespuesDelSaldo(
  fecha: string,
  creadoEn: number | null | undefined,
  saldo: Pick<ArqueoCuenta, 'fecha' | 'cuando'>,
): boolean {
  if (fecha > saldo.fecha) return true
  if (fecha < saldo.fecha) return false
  // Del mismo día: solo lo que se cargó después de anotarlo. Sin el
  // momento de la carga no se sabe, y se toma como que ya estaba.
  return typeof creadoEn === 'number' && creadoEn > saldo.cuando
}

export interface Cuenta {
  cobros: number
  total: number
}

export interface TarjetasAcreditadas {
  cobros: number
  bruto: number
  comision: number
  neto: number
}

export interface SaldoDeUnaCuenta {
  /** null mientras nunca se anotó el saldo: no hay de dónde partir. */
  saldo: number | null
  ultimo: ArqueoCuenta | null
  /** Gastos, pases e ingresos posteriores, con su efecto, lo más nuevo primero. */
  movimientos: { movimiento: Movimiento; efecto: number }[]
  deMovimientos: number
  /** Lo cobrado con QR o transferencia en esta cuenta. */
  alContado: Cuenta
  /** Lo de tarjeta que acreditó, según su plan, después del saldo anotado y hasta hoy. */
  tarjetas: TarjetasAcreditadas
  /** De esas tarjetas, las que no guardaron el % de la procesadora: entran enteras. */
  sinPorcentaje: Cuenta
  /** De esas tarjetas, las que vienen acá porque su plan no dice la cuenta (la de Ajustes). */
  sinCuentaEnElPlan: Cuenta
  /** Cobradas con tarjeta después del saldo anotado sin los días de acreditación: no entran. */
  sinDias: Cuenta
}

type VentaParaSaldo = Pick<Venta, 'fecha' | 'creadoEn' | 'medioPago' | 'total' | 'pagos'>

const redondear = (n: number) => Math.round(n * 100) / 100

function sumar(c: Cuenta, monto: number): void {
  c.cobros++
  c.total = redondear(c.total + monto)
}

const esTarjeta = (medio: MedioPago) => medio === 'DEBITO' || medio === 'CREDITO'

export function saldoDeUnaCuenta(
  cuenta: string,
  saldos: ArqueoCuenta[],
  movimientos: Movimiento[],
  ventas: VentaParaSaldo[],
  acreditaEn: Partial<Record<MedioPago, string>>,
  hoy: string,
): SaldoDeUnaCuenta {
  const ultimo = saldos.filter((s) => s.cuenta === cuenta).sort((a, b) => b.cuando - a.cuando).at(0) ?? null
  const vacio = (): Cuenta => ({ cobros: 0, total: 0 })
  const r: SaldoDeUnaCuenta = {
    saldo: null,
    ultimo,
    movimientos: [],
    deMovimientos: 0,
    alContado: vacio(),
    tarjetas: { cobros: 0, bruto: 0, comision: 0, neto: 0 },
    sinPorcentaje: vacio(),
    sinCuentaEnElPlan: vacio(),
    sinDias: vacio(),
  }
  if (!ultimo) return r

  r.movimientos = movimientos
    .filter((m) => esDespuesDelSaldo(m.fecha, m.creadoEn, ultimo))
    .map((m) => ({ movimiento: m, efecto: efectoEnCuenta(cuenta, m) }))
    .filter((x) => x.efecto !== 0)
    .sort((a, b) => b.movimiento.fecha.localeCompare(a.movimiento.fecha) || (b.movimiento.creadoEn ?? 0) - (a.movimiento.creadoEn ?? 0))
  r.deMovimientos = redondear(r.movimientos.reduce((s, x) => s + x.efecto, 0))

  for (const v of ventas) {
    const vendidaDespues = esDespuesDelSaldo(v.fecha, v.creadoEn, ultimo)
    for (const c of cobrosDe(v)) {
      if (c.medio === 'EFECTIVO') continue
      if (cuentaDelCobro(c, acreditaEn) !== cuenta) continue
      if (!esTarjeta(c.medio)) {
        if (vendidaDespues) sumar(r.alContado, c.monto)
        continue
      }
      const dias = c.diasAcreditacion
      if (dias === null || dias === undefined || !Number.isFinite(dias) || dias < 0) {
        if (vendidaDespues) sumar(r.sinDias, c.monto)
        continue
      }
      const acredita = sumarDias(v.fecha, dias)
      if (acredita > hoy) continue
      // En el día: como un QR, cuenta si se cobró después de anotar el
      // saldo. Con días: lo que acredita el mismo día del saldo anotado
      // se toma como que ya estaba (el banco acredita a la mañana).
      const entraDespues = dias === 0 ? vendidaDespues : acredita > ultimo.fecha
      if (!entraDespues) continue
      const pct = c.comisionPct
      const tienePct = typeof pct === 'number' && Number.isFinite(pct)
      const comision = tienePct ? Math.round((c.monto * pct) / 100) : 0
      r.tarjetas.cobros++
      r.tarjetas.bruto = redondear(r.tarjetas.bruto + c.monto)
      r.tarjetas.comision = redondear(r.tarjetas.comision + comision)
      r.tarjetas.neto = redondear(r.tarjetas.neto + c.monto - comision)
      if (!tienePct) sumar(r.sinPorcentaje, c.monto)
      if (!c.cuenta) sumar(r.sinCuentaEnElPlan, c.monto)
    }
  }

  r.saldo = redondear(ultimo.contado + r.deMovimientos + r.alContado.total + r.tarjetas.neto)
  return r
}

/** Desde qué fecha hacen falta las ventas para calcular esas cuentas. null si ninguna tiene saldo anotado. */
export function ventasDesde(saldos: ArqueoCuenta[], cuentas: string[]): string | null {
  const ultimos = cuentas
    .map((id) => saldos.filter((s) => s.cuenta === id).sort((a, b) => b.cuando - a.cuando).at(0))
    .filter((s): s is ArqueoCuenta => !!s)
  if (ultimos.length === 0) return null
  const masViejo = ultimos.map((s) => s.fecha).sort()[0]
  return sumarDias(masViejo, -DIAS_DE_TARJETAS_PARA_ATRAS)
}

export interface PlanSinDatos {
  plan: PlanTarjeta
  /** Lo que le falta, dicho para la pantalla: «los días», «el %», «la cuenta». */
  falta: string[]
}

/** Los planes activos a los que les falta algo para que su tarjeta entre bien en el saldo. */
export function planesSinDatos(planes: PlanTarjeta[]): PlanSinDatos[] {
  return planes
    .filter((p) => p.activo !== false)
    .map((plan) => {
      const falta: string[] = []
      if (plan.diasAcreditacion === null || plan.diasAcreditacion === undefined) falta.push('los días de acreditación')
      if (plan.comisionPct === null || plan.comisionPct === undefined) falta.push('el % de la procesadora')
      if (!plan.cuenta) falta.push('la cuenta')
      return { plan, falta }
    })
    .filter((x) => x.falta.length > 0)
}

/** «a, b y c». */
export function enLista(cosas: string[]): string {
  if (cosas.length <= 1) return cosas.join('')
  return `${cosas.slice(0, -1).join(', ')} y ${cosas.at(-1)}`
}
