import type { MedioPago } from '../db/db'
import { plata, porcentaje } from './formato'

/**
 * Las tarjetas y sus planes (punto 7 del pedido del 06/11).
 *
 * Los recargos de Consumax y Club del Este son los que dio Emmanuel el
 * 06/11: 5 % en un pago y 15 % en tres. Las tarjetas bancarias van sin
 * recargo. Por ahora la lista vive aca; cuando Sandra junte los datos de
 * las liquidaciones (que se queda el procesador, en cuantos dias se
 * acredita), pasa a una pantalla para editarla.
 *
 * Desde el 30/11 (COD-007) la lista se edita en Ajustes → «Tarjetas y
 * planes» (quien está al mando) y vive en el documento `tarjetas` de
 * `configuracion`. Los planes de abajo son el punto de partida mientras no
 * se guarde ninguna lista: los porcentajes nuevos los carga Sandra en la
 * app, no van al repo. Cada plan dice además lo que se queda la
 * procesadora, en cuántos días acredita y en qué cuenta: cada cobro nuevo
 * lo guarda, y con eso se arma «Tarjetas a cobrar».
 *
 * Ojo legal, anotado en el plan del 06/11: la ley 25.065 pide no hacer
 * diferencias de precio entre contado y tarjeta de credito. Como se
 * presenta el recargo lo decide Emmanuel con el contador.
 */
export interface PlanTarjeta {
  id: string
  tarjeta: string
  nombre: string
  medio: Extract<MedioPago, 'CREDITO' | 'DEBITO'>
  cuotas: number
  recargoPct: number
  /** Lo que se queda la procesadora, en porcentaje de lo cobrado. */
  comisionPct?: number | null
  /** En cuántos días acredita lo cobrado. */
  diasAcreditacion?: number | null
  /** La cuenta donde acredita (lib/cuentas.ts); sin elegir, la de su medio. */
  cuenta?: string | null
  /** false: ya no se ofrece en la Caja (lo cobrado con él se sigue viendo). */
  activo?: boolean
}

/** El documento de `configuracion` donde vive la lista. */
export const ID_TARJETAS = 'tarjetas'

/** Los planes de entrada, mientras no se guarde una lista en Ajustes. */
export const PLANES_DE_ENTRADA: readonly PlanTarjeta[] = [
  { id: 'debito', tarjeta: 'Débito', nombre: 'débito', medio: 'DEBITO', cuotas: 1, recargoPct: 0 },
  { id: 'credito-1', tarjeta: 'Crédito bancaria', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 0 },
  { id: 'consumax-1', tarjeta: 'Consumax', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 5 },
  { id: 'consumax-3', tarjeta: 'Consumax', nombre: '3 pagos', medio: 'CREDITO', cuotas: 3, recargoPct: 15 },
  { id: 'club-del-este-1', tarjeta: 'Club del Este', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 5 },
  { id: 'club-del-este-3', tarjeta: 'Club del Este', nombre: '3 pagos', medio: 'CREDITO', cuotas: 3, recargoPct: 15 },
]

let vigentes: PlanTarjeta[] = PLANES_DE_ENTRADA.map((p) => ({ ...p }))

/** Los planes que valen ahora (los guardados en Ajustes, o los de entrada). */
export function planesVigentes(): PlanTarjeta[] {
  return vigentes
}

/**
 * Pone al día la lista que usan la Caja y el ticket (ver db/tarjetas.ts y
 * usePlanesDeTarjeta). Sin lista guardada, los de entrada.
 */
export function fijarPlanes(lista: PlanTarjeta[] | null | undefined): void {
  const validos = (lista ?? []).filter(esPlan)
  vigentes = validos.length > 0 ? validos.map((p) => ({ ...p })) : PLANES_DE_ENTRADA.map((p) => ({ ...p }))
}

function esPlan(p: unknown): p is PlanTarjeta {
  const x = p as PlanTarjeta | null
  return (
    !!x &&
    typeof x.id === 'string' &&
    x.id !== '' &&
    typeof x.tarjeta === 'string' &&
    typeof x.nombre === 'string' &&
    (x.medio === 'CREDITO' || x.medio === 'DEBITO') &&
    Number.isFinite(x.recargoPct)
  )
}

/** Un plan por su id, aunque esté apagado: un ticket a medio cargar no lo pierde. */
export function planPorId(id: string | null | undefined): PlanTarjeta | null {
  return vigentes.find((p) => p.id === id) ?? null
}

/** Los que se ofrecen en la Caja para ese medio: los activos. */
export function planesDe(medio: MedioPago): PlanTarjeta[] {
  return vigentes.filter((p) => p.medio === medio && p.activo !== false)
}

/** Por qué no se puede guardar la lista, o null si se puede. */
export function problemaDeLosPlanes(lista: PlanTarjeta[]): string | null {
  const vistos = new Set<string>()
  for (const p of lista) {
    const nombre = `${p.tarjeta.trim()} ${p.nombre.trim()}`.trim()
    if (!p.tarjeta.trim() || !p.nombre.trim()) return 'Hay un plan sin el nombre de la tarjeta o del plan.'
    const clave = `${p.medio}|${nombre.toLowerCase()}`
    if (vistos.has(clave)) return `«${nombre}» está dos veces.`
    vistos.add(clave)
    if (!Number.isInteger(p.cuotas) || p.cuotas < 1) return `En «${nombre}», las cuotas tienen que ser 1 o más.`
    for (const [valor, que] of [
      [p.recargoPct, 'el recargo'],
      [p.comisionPct, 'lo que se queda la procesadora'],
    ] as const) {
      if (valor !== null && valor !== undefined && (!Number.isFinite(valor) || valor < 0 || valor >= 100)) {
        return `En «${nombre}», ${que} tiene que ser un porcentaje entre 0 y 100.`
      }
    }
    const dias = p.diasAcreditacion
    if (dias !== null && dias !== undefined && (!Number.isInteger(dias) || dias < 0)) {
      return `En «${nombre}», los días de acreditación tienen que ser 0 o más.`
    }
  }
  return null
}

/**
 * El plan que queda puesto al elegir un medio: el debito tiene uno solo;
 * la credito no tiene ninguno, para que se elija la tarjeta en cada venta
 * y no se pase un recargo por olvido.
 */
export function planAlElegirMedio(medio: MedioPago): string | null {
  const planes = planesDe(medio)
  return planes.length === 1 ? planes[0].id : null
}

/** El recargo de pagar ese monto con ese plan, redondeado al peso. */
export function recargoDe(monto: number, plan: PlanTarjeta | null): number {
  if (!plan || plan.recargoPct <= 0) return 0
  return Math.round((monto * plan.recargoPct) / 100)
}

export function nombreDelPlan(plan: PlanTarjeta): string {
  return plan.medio === 'DEBITO' ? 'Débito' : `${plan.tarjeta} ${plan.nombre}`
}

/**
 * El recargo mínimo para no perder con un plan (3/12, COD-021).
 *
 * El recargo se calcula sobre el precio de lista, pero la procesadora se
 * queda con su parte del TOTAL, recargo incluido. Con un precio P, un
 * recargo r y la procesadora c (en porcentaje), al local le entra
 * P × (1 + r/100) × (1 − c/100). Para que eso sea por lo menos P, el
 * recargo tiene que ser c / (100 − c) × 100: si la procesadora se queda
 * con lo mismo que el recargo, el local pierde.
 *
 * Redondeado para arriba al décimo: con un décimo menos ya no alcanza.
 * null si no se cargó lo que se queda la procesadora.
 */
export function recargoMinimo(comisionPct: number | null | undefined): number | null {
  if (!comisionValida(comisionPct)) return null
  const exacto = (comisionPct / (100 - comisionPct)) * 100
  // `|| 0`: con la procesadora en 0, Math.ceil da «-0».
  return Math.ceil(exacto * 10 - 1e-9) / 10 || 0
}

function comisionValida(c: number | null | undefined): c is number {
  // NaN e Infinity no pasan las comparaciones.
  return typeof c === 'number' && c >= 0 && c < 100
}

/** De cada $ 100 del precio de lista, cuánto le entra al local con ese plan; null sin la procesadora. */
export function cuantoEntraDeCada100(plan: Pick<PlanTarjeta, 'recargoPct' | 'comisionPct'>): number | null {
  if (!comisionValida(plan.comisionPct)) return null
  return ((100 + plan.recargoPct) * (100 - plan.comisionPct)) / 100
}

export interface AvisoDelRecargo {
  /** «pierde»: tiene recargo y no alcanza. «sin-recargo»: no cobra recargo y el local paga la procesadora. */
  tipo: 'pierde' | 'sin-recargo'
  texto: string
}

/**
 * Qué decir de un plan en Ajustes, o null si no hay nada que decir (sin la
 * procesadora cargada, o con un recargo que alcanza). Solo avisa: no
 * cambia el recargo ni lo cobrado.
 */
export function avisoDelRecargo(plan: PlanTarjeta): AvisoDelRecargo | null {
  const entra = cuantoEntraDeCada100(plan)
  const minimo = recargoMinimo(plan.comisionPct)
  if (entra === null || minimo === null || entra >= 100 - 1e-9) return null
  const nombre = nombreDelPlan({ ...plan, tarjeta: plan.tarjeta.trim(), nombre: plan.nombre.trim() }).trim()
  const deCada100 = `de cada $ 100 del precio de lista le entran ${plata(entra, true)}`
  if (plan.recargoPct > 0) {
    return {
      tipo: 'pierde',
      texto: `«${nombre}»: con ${porcentaje(plan.recargoPct)} de recargo el local cobra menos que el precio de lista (${deCada100}). Para no perder, el recargo tiene que ser por lo menos ${porcentaje(minimo)}.`,
    }
  }
  return { tipo: 'sin-recargo', texto: `«${nombre}» no tiene recargo: lo de la procesadora lo pone el local (${deCada100}).` }
}
