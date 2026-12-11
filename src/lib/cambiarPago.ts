import { cobrosDe, CODIGO_RECARGO, type MedioPago, type PagoDeVenta, type Venta } from '../db/db'
import { plata } from './formato'
import { planesDe, planPorId, recargoDe } from './tarjetas'

/**
 * Cambiar cómo se pagó una venta ya cargada (11/12, COD-028).
 *
 * Quien está al mando corrige el medio de pago de una venta o de un ticket
 * entero desde «Ventas del turno», sin borrarla y volverla a cargar: los
 * medios, los montos, la cuenta de un QR o una transferencia y el plan de
 * una tarjeta. El total no cambia. Lo que tiene recargo de tarjeta se sigue
 * borrando y cargando de nuevo, porque el recargo es otro renglón y cambia
 * el total (decisión de Emmanuel, 11/12).
 *
 * La caja queda bien sola: el efectivo que tiene que haber en el cajón y
 * la caja virtual salen de lo que dice cada cobro.
 */

/** Un cobro como lo edita la pantalla. */
export interface CobroEditable {
  medio: MedioPago
  monto: number
  planId: string | null
  cuenta: string | null
}

const redondear = (n: number) => Math.round(n * 100) / 100

/** Los renglones que son productos (sin el del recargo de la tarjeta). */
function productos<T extends Pick<Venta, 'codigo'>>(filas: T[]): T[] {
  return filas.filter((f) => f.codigo !== CODIGO_RECARGO)
}

export function tieneRecargo(filas: Pick<Venta, 'codigo'>[]): boolean {
  return filas.some((f) => f.codigo === CODIGO_RECARGO)
}

/** El total que tienen que sumar los medios: el de los productos. */
export function totalDeLaVenta(filas: Pick<Venta, 'codigo' | 'total'>[]): number {
  return redondear(productos(filas).reduce((s, f) => s + f.total, 0))
}

/** El plan de la lista que corresponde a un cobro guardado, por la tarjeta y el nombre. */
function planDelCobro(c: PagoDeVenta): string | null {
  if (!c.tarjeta && !c.plan) return null
  return planesDe(c.medio).find((p) => p.tarjeta === c.tarjeta && p.nombre === c.plan)?.id ?? null
}

/**
 * Cómo se pagó, para arrancar a editar: los cobros de todos los renglones
 * juntos, un renglón por medio, plan y cuenta, con el monto sumado.
 */
export function cobrosActuales(filas: Pick<Venta, 'codigo' | 'medioPago' | 'total' | 'pagos'>[]): CobroEditable[] {
  const grupos = new Map<string, CobroEditable>()
  for (const f of productos(filas)) {
    for (const c of cobrosDe(f)) {
      const planId = planDelCobro(c)
      const cuenta = planId ? null : (c.cuenta ?? null)
      const clave = `${c.medio}|${c.tarjeta ?? ''}|${c.plan ?? ''}|${cuenta ?? ''}`
      const g = grupos.get(clave) ?? { medio: c.medio, monto: 0, planId, cuenta }
      g.monto = redondear(g.monto + c.monto)
      grupos.set(clave, g)
    }
  }
  return [...grupos.values()]
}

/** Lo que va en efectivo. */
export function efectivoDe(cobros: { medio: MedioPago; monto: number }[]): number {
  return redondear(cobros.filter((c) => c.medio === 'EFECTIVO').reduce((s, c) => s + c.monto, 0))
}

/** Por qué no se puede guardar el cambio, o null si se puede. */
export function problemaDelCambio(
  filas: Pick<Venta, 'codigo' | 'total'>[],
  nuevos: Pick<CobroEditable, 'medio' | 'monto' | 'planId'>[],
): string | null {
  if (tieneRecargo(filas)) return 'Tiene recargo de tarjeta: para cambiar cómo se pagó, borrala y cargala de nuevo.'
  if (nuevos.length === 0) return 'Elegí cómo se pagó.'
  if (nuevos.some((c) => !(c.monto > 0))) return 'Cada medio tiene que tener un monto.'
  for (const c of nuevos) {
    if (planesDe(c.medio).length === 0) continue
    const plan = planPorId(c.planId)
    if (!plan) return 'Elegí la tarjeta y el plan.'
    if (recargoDe(c.monto, plan) > 0) return 'Ese plan tiene recargo y cambia el total: borrala y cargala de nuevo con ese plan.'
  }
  const total = totalDeLaVenta(filas)
  const suman = redondear(nuevos.reduce((s, c) => s + c.monto, 0))
  if (suman !== total) return `Los medios suman ${plata(suman)} y la venta es de ${plata(total)}.`
  return null
}

/** «EFECTIVO» o «EFECTIVO $ 1.000 + QR $ 2.000 (Mercado Pago)», para el historial. */
export function describirCobros(
  cobros: { medio: MedioPago; monto: number; cuenta?: string | null }[],
  nombreCuenta: (id: string) => string,
): string {
  const uno = (c: (typeof cobros)[number], conMonto: boolean) =>
    `${c.medio}${conMonto ? ` ${plata(c.monto)}` : ''}${c.cuenta ? ` (${nombreCuenta(c.cuenta)})` : ''}`
  return cobros.map((c) => uno(c, cobros.length > 1)).join(' + ')
}

export function motivoDelCambioDePago(antes: string, despues: string): string {
  return `Cómo se pagó, corregido desde Caja: de ${antes} a ${despues}`
}

/**
 * El aviso con el turno ya cerrado, si el cambio mueve efectivo: cuánto
 * cambia lo que tenía que haber en el cajón y la diferencia del cierre.
 * null si no hace falta avisar.
 */
export function avisoDelCierre(
  efectivoAntes: number,
  efectivoDespues: number,
  diferenciaDelCierre: number | null,
): string | null {
  const delta = redondear(efectivoDespues - efectivoAntes)
  if (delta === 0 || diferenciaDelCierre === null) return null
  const nueva = redondear(diferenciaDelCierre - delta)
  const como = (d: number) => (d === 0 ? 'justa' : d > 0 ? `${plata(d)} de más` : `${plata(-d)} de menos`)
  return (
    `El turno ya está cerrado. Con este cambio, lo que tenía que haber en el cajón ${delta > 0 ? 'sube' : 'baja'} ` +
    `${plata(Math.abs(delta))}, y el cierre pasa de ${como(diferenciaDelCierre)} a ${como(nueva)}. ¿Lo cambio igual?`
  )
}
