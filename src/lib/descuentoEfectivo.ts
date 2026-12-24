import { MEDIOS_PAGO, type Configuracion, type MedioPago } from '../db/db'
import { leerNumero, plata } from './formato'

/**
 * El descuento por medio de pago (17/12, COD-050; un % por medio desde el
 * 19/12, COD-062).
 *
 * Es la otra mitad del esquema de precios del 15/12: el precio de lista
 * cubre 3 cuotas sin interés, y quien paga en efectivo (o con débito o
 * transferencia, si se carga) tiene un descuento fijo. Los porcentajes NO
 * van en el código (el repo es público): los carga quien está al mando en
 * Ajustes, en el documento `descuento-efectivo` de `configuracion`, uno por
 * medio (`porMedio`). Un medio vacío o en 0 no tiene descuento.
 *
 * Hasta el 19/12 había un solo % para los medios tildados (`porcentaje` y
 * `medios`). Un documento así se lee como antes, sin escribir nada: cada
 * medio tildado con ese %. Y al guardar se siguen escribiendo esos dos
 * campos (ver guardarDescuentoPorMedio), así un aparato que todavía no se
 * actualizó cobra bien el efectivo.
 *
 * Reglas, para que no se preste a error en la caja:
 * - Con un solo medio (o varios con el mismo %), ese % sobre todo el cobro.
 * - Con pago mixto de medios con % distinto (24/12, COD-068), cada parte
 *   lleva el % de SU medio: lo que se paga con un medio cubre
 *   parte ÷ (1 − % del medio) del precio de lista, y lo que falta se
 *   completa con el % del medio que completa. Un medio sin descuento paga
 *   su parte a precio de lista, sin sacarle el descuento a los otros.
 *   Hasta el 24/12 iba el más chico sobre todo el cobro (y ninguno si un
 *   medio no tenía), y la caja no podía cerrar en lo que pagó el cliente.
 * - El % del medio es el que viene y el tope: quien cobra lo puede bajar,
 *   o escribir el total para redondear (COD-062); pasarlo, solo quien está
 *   al mando (COD-051). Para redondear, quien cobra puede bajar hasta el
 *   «redondeo permitido» de Ajustes por debajo del tope (COD-068).
 * - Lo cobrado es lo que vale (precioUnitario con descuento) para la caja,
 *   el cierre, el margen y los reportes. Cada renglón guarda además el
 *   precio sin el descuento (precioSinDescuento) y el porcentaje, para
 *   ver cuánto se descontó.
 */

export const ID_DESCUENTO_EFECTIVO = 'descuento-efectivo'

export interface DescuentoPorMedio {
  /** El % de cada medio que tiene descuento (más de 0 y menos de 100). Un medio que no está, sin descuento. */
  porMedio: Partial<Record<MedioPago, number>>
  /**
   * Cuántos pesos por debajo de lo que da con los % puede cobrar quien no
   * está al mando, para redondear (24/12, COD-068). 0: nada.
   */
  redondeo?: number
}

/** El redondeo permitido de Ajustes, en pesos; 0 si no hay. */
export function redondeoPermitido(d: DescuentoPorMedio): number {
  return typeof d.redondeo === 'number' && Number.isFinite(d.redondeo) && d.redondeo > 0 ? d.redondeo : 0
}

const pctValido = (p: unknown): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0 && p < 100

export function descuentoDeLaConfiguracion(c: Configuracion | null | undefined): DescuentoPorMedio {
  const porMedio: Partial<Record<MedioPago, number>> = {}
  const r = c?.redondeo
  const redondeo = typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : 0
  if (c?.porMedio && typeof c.porMedio === 'object') {
    for (const m of MEDIOS_PAGO) {
      const p = c.porMedio[m]
      if (pctValido(p)) porMedio[m] = p
    }
    return redondeo ? { porMedio, redondeo } : { porMedio }
  }
  // Como estaba hasta el 19/12: un solo % para los medios tildados (de entrada, solo EFECTIVO).
  if (pctValido(c?.porcentaje)) {
    for (const m of c.medios && c.medios.length > 0 ? c.medios : (['EFECTIVO'] as MedioPago[])) {
      if (MEDIOS_PAGO.includes(m)) porMedio[m] = c.porcentaje
    }
  }
  return redondeo ? { porMedio, redondeo } : { porMedio }
}

/** El % de un medio, o null si no tiene descuento. */
export function porcentajeDelMedio(d: DescuentoPorMedio, medio: MedioPago): number | null {
  return d.porMedio[medio] ?? null
}

/** Los medios que tienen descuento, en el orden de siempre. */
export function mediosConDescuento(d: DescuentoPorMedio): MedioPago[] {
  return MEDIOS_PAGO.filter((m) => d.porMedio[m] != null)
}

/** Cómo se nombra cada medio en una frase. */
export const NOMBRE_DEL_MEDIO: Record<MedioPago, string> = {
  EFECTIVO: 'efectivo',
  DEBITO: 'débito',
  CREDITO: 'crédito',
  TRANSFERENCIA: 'transferencia',
  QR: 'QR',
}

/** «efectivo, débito o transferencia». */
export function listaDeMedios(medios: MedioPago[]): string {
  const nombres = medios.map((m) => NOMBRE_DEL_MEDIO[m])
  return nombres.length <= 1 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} o ${nombres.at(-1)}`
}

/** Un porcentaje como se lee: «20», «19,76». */
export function textoDelPct(pct: number): string {
  return (Math.round(pct * 100) / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })
}

export type SinDescuentoPorque = 'sin-configurar' | 'otro-medio' | 'mixto' | 'sacado'

/** El porcentaje que corresponde a este cobro, o 0 y por qué. */
export function descuentoDelCobro(
  d: DescuentoPorMedio,
  medios: MedioPago[],
  sinDescuento: boolean,
): { pct: number; porque: SinDescuentoPorque | null } {
  if (mediosConDescuento(d).length === 0) return { pct: 0, porque: 'sin-configurar' }
  const distintos = [...new Set(medios)]
  const conDescuento = distintos.filter((m) => d.porMedio[m] != null)
  if (conDescuento.length === 0) return { pct: 0, porque: 'otro-medio' }
  if (conDescuento.length < distintos.length) return { pct: 0, porque: 'mixto' }
  if (sinDescuento) return { pct: 0, porque: 'sacado' }
  // Todos tienen: si es distinto, el más chico (COD-062).
  return { pct: Math.min(...conDescuento.map((m) => d.porMedio[m]!)), porque: null }
}

/**
 * Si el cobro es un pago mixto con descuentos distintos (24/12, COD-068):
 * medios con % distinto, o uno con % y otro sin. Ahí cada parte lleva el
 * de su medio (ver repartoPorMedio).
 */
export function esMixtoPorMedio(d: DescuentoPorMedio, medios: MedioPago[]): boolean {
  const pcts = new Set([...new Set(medios)].map((m) => d.porMedio[m] ?? 0))
  return pcts.size > 1
}

/** Una parte del cobro: el medio y lo que se paga con él; null, la que se completa sola con lo que falta. */
export interface ParteDelCobro {
  medio: MedioPago
  monto: number | null
}

/** Lo que pasa con una parte de un pago mixto: cuánto se paga, cuánto de lista cubre y cuánto se descontó. */
export interface DescuentoDeUnaParte {
  medio: MedioPago
  /** El % de su medio; 0 si no tiene. */
  pct: number
  monto: number
  cubre: number
  descontado: number
}

/**
 * El pago mixto con el % de cada medio (24/12, COD-068). En centavos.
 *
 * Lo que se paga con un medio cubre parte ÷ (1 − %) de lo de lista que
 * lleva descuento; si sobra, cubre lo que va sin descuento (un producto
 * destildado), peso por peso. La parte que completa (la que se completa
 * sola o, si todas están escritas, la última) se lleva lo que falte de
 * lista con SU %, redondeado al peso: es lo que pone «Poner lo que
 * falta». El total es lo que cubren las otras más lo que completa esa: si
 * se escribió de más en alguna, sobra, y si se escribió de menos en la
 * última, falta.
 */
export function repartoPorMedio(
  d: DescuentoPorMedio,
  conDescuentoCentavos: number,
  sinDescuentoCentavos: number,
  partes: ParteDelCobro[],
): { total: number; porParte: DescuentoDeUnaParte[] } {
  let quedaCon = conDescuentoCentavos
  let quedaSin = sinDescuentoCentavos
  const automatica = partes.findIndex((p) => p.monto === null)
  const completa = automatica >= 0 ? automatica : partes.length - 1
  const porParte: DescuentoDeUnaParte[] = []
  let total = 0
  // Lo que cubre un monto escrito, sin pasarse de lo que queda.
  const cubrir = (montoCentavos: number, pct: number) => {
    const con = Math.min(quedaCon, Math.max(0, Math.round((montoCentavos * 100) / (100 - pct))))
    const usado = Math.min(montoCentavos, Math.round((con * (100 - pct)) / 100))
    const sin = Math.min(quedaSin, Math.max(0, montoCentavos - usado))
    return { con, sin, usado: usado + sin }
  }
  partes.forEach((p, i) => {
    if (i === completa) return
    const pct = d.porMedio[p.medio] ?? 0
    const monto = aCentavos(p.monto ?? 0)
    const c = cubrir(monto, pct)
    quedaCon -= c.con
    quedaSin -= c.sin
    total += c.usado
    porParte[i] = { medio: p.medio, pct, monto: deCentavos(monto), cubre: deCentavos(c.con + c.sin), descontado: deCentavos(c.con + c.sin - c.usado) }
  })
  if (completa >= 0) {
    const p = partes[completa]
    const pct = d.porMedio[p.medio] ?? 0
    const loQueCompleta = Math.round((quedaCon * (100 - pct)) / 100 / 100) * 100 + quedaSin
    total += loQueCompleta
    if (p.monto === null) {
      porParte[completa] = { medio: p.medio, pct, monto: deCentavos(loQueCompleta), cubre: deCentavos(quedaCon + quedaSin), descontado: deCentavos(quedaCon + quedaSin - loQueCompleta) }
    } else {
      const monto = aCentavos(p.monto)
      const c = cubrir(monto, pct)
      porParte[completa] = { medio: p.medio, pct, monto: deCentavos(monto), cubre: deCentavos(c.con + c.sin), descontado: deCentavos(c.con + c.sin - c.usado) }
    }
  }
  return { total, porParte }
}

/**
 * El porcentaje de ESTE cobro (18/12, COD-051): Sandra pidió poder ponerlo
 * a mano, porque a veces se hace menos. El del medio es el que viene
 * puesto y el tope: quien cobra lo puede bajar, hasta 0 (sin descuento);
 * pasarlo, solo quien está al mando. `texto` es lo escrito en el campo, o
 * null si no se tocó (vale el del medio).
 */
export function porcentajeDelCobro(
  d: DescuentoPorMedio,
  medios: MedioPago[],
  texto: string | null,
  alMando: boolean,
): { pct: number; porque: SinDescuentoPorque | null; problema: string | null } {
  const base = descuentoDelCobro(d, medios, false)
  if (base.porque) return { ...base, problema: null }
  if (texto === null) return { pct: base.pct, porque: null, problema: null }
  const limpio = texto.trim().replace(',', '.')
  const pct = Number(limpio)
  if (!Number.isFinite(pct) || pct < 0 || pct >= 100) {
    return { pct: 0, porque: null, problema: 'El descuento tiene que ser un porcentaje entre 0 y 99.' }
  }
  // Vacío también es 0: Number('') da 0.
  if (pct === 0) return { pct: 0, porque: 'sacado', problema: null }
  if (pct > base.pct && !alMando) {
    return { pct: 0, porque: null, problema: `El descuento llega hasta ${textoDelPct(base.pct)} %: más, solo quien está al mando.` }
  }
  return { pct, porque: null, problema: null }
}

/** El precio por unidad con el descuento, redondeado al peso. */
export function precioConDescuento(precio: number, pct: number): number {
  if (!(pct > 0)) return precio
  return Math.round((precio * (100 - pct)) / 100)
}

type ConDescuento = { precioSinDescuento?: number; descuentoPct?: number }

/**
 * Los renglones con el descuento aplicado: el precio por unidad baja, y
 * cada uno guarda el precio sin descuento y el porcentaje. Sin descuento, igual
 * que antes y sin los campos nuevos.
 */
export function conDescuento<T extends { precioUnitario: number }>(
  renglones: T[],
  pct: number,
  /** Por renglón, si lleva el descuento (COD-051); sin esto, todos. */
  cuales?: boolean[],
): (T & ConDescuento)[] {
  if (!(pct > 0)) return renglones
  return renglones.map((r, i) =>
    cuales && cuales[i] === false
      ? r
      : {
          ...r,
          precioUnitario: precioConDescuento(r.precioUnitario, pct),
          precioSinDescuento: r.precioUnitario,
          descuentoPct: pct,
        },
  )
}

const aCentavos = (n: number) => Math.round(n * 100)
const deCentavos = (c: number) => c / 100
const totalDe = (rs: { precioUnitario: number; cantidad: number }[]) =>
  deCentavos(rs.reduce((s, r) => s + aCentavos(r.cantidad * r.precioUnitario), 0))

/**
 * Los renglones para que el cobro dé justo `total` (19/12, COD-062): «por
 * cuestiones de cambio redondeamos los precios», y con un % entero no se
 * llega al número redondo. El % sale de la cuenta, con decimales, igual
 * para todos los renglones que llevan descuento; lo que se cobra de cada
 * uno se reparte en pesos enteros para que la suma dé exacta. El precio
 * por unidad queda entero siempre que se pueda; si no (3 unidades por
 * $ 1.000), lleva los centavos que hagan falta y el renglón da justo.
 *
 * null si el total no se puede cobrar así (no alcanza para lo que va sin
 * descuento, o no deja nada para lo que lleva).
 */
export function conTotal<T extends { precioUnitario: number; cantidad: number }>(
  renglones: T[],
  total: number,
  cuales?: boolean[],
): { renglones: (T & ConDescuento)[]; pct: number } | null {
  const lleva = renglones.map((r, i) => !(cuales && cuales[i] === false) && r.cantidad > 0 && r.precioUnitario > 0)
  const deLista = aCentavos(totalDe(renglones.filter((_, i) => lleva[i])))
  const sinDescuento = aCentavos(totalDe(renglones.filter((_, i) => !lleva[i])))
  const objetivo = aCentavos(total) - sinDescuento
  if (deLista <= 0 || objetivo <= 0) return null
  if (objetivo >= deLista) return { renglones, pct: 0 }
  const pct = Math.round((1 - objetivo / deLista) * 10000) / 100
  // Por unidad, en centavos: primero lo que da la cuenta, sin los centavos.
  const ideal = renglones.map((r, i) => (lleva[i] ? (aCentavos(r.precioUnitario) * objetivo) / deLista : 0))
  const unidad = ideal.map((x) => Math.floor(x / 100) * 100)
  let resto = objetivo - renglones.reduce((s, r, i) => s + (lleva[i] ? unidad[i] * r.cantidad : 0), 0)
  // Después, de a un peso por unidad, a los que más perdieron al redondear.
  const orden = renglones
    .map((_, i) => i)
    .filter((i) => lleva[i])
    .sort((a, b) => ideal[b] - unidad[b] - (ideal[a] - unidad[a]))
  for (let vuelta = 0; vuelta < 2 && resto >= 100; vuelta++) {
    for (const i of orden) {
      const q = renglones[i].cantidad
      if (Number.isInteger(q) && resto >= 100 * q && unidad[i] + 100 <= aCentavos(renglones[i].precioUnitario)) {
        unidad[i] += 100
        resto -= 100 * q
      }
    }
  }
  // Lo que no entra en pesos enteros va con centavos en un solo renglón: uno de una unidad, si hay.
  const precios = unidad.map((u) => deCentavos(u))
  if (resto !== 0) {
    const i = orden.find((j) => renglones[j].cantidad === 1) ?? orden[0]
    precios[i] = deCentavos(unidad[i] * renglones[i].cantidad + resto) / renglones[i].cantidad
  }
  return {
    pct,
    renglones: renglones.map((r, i) =>
      lleva[i] ? { ...r, precioUnitario: precios[i], precioSinDescuento: r.precioUnitario, descuentoPct: pct } : r,
    ),
  }
}

/** Lo escrito en el campo del descuento de un cobro: el % o el total; null = no se tocó. */
export interface EscritoDelDescuento {
  pct: string | null
  total: string | null
}

export const SIN_ESCRIBIR: EscritoDelDescuento = { pct: null, total: null }

export interface CobroConDescuento<R> {
  renglones: R[]
  /** El % que se aplicó; con el total escrito, el que sale de la cuenta (con decimales). */
  pct: number
  /** El del medio (o el más chico de los medios): el que viene y el tope. 0 si no hay. */
  tope: number
  porque: SinDescuentoPorque | null
  problema: string | null
  /** El total escrito a mano para redondear, si se usó. */
  redondeadoA: number | null
  /** Lo que da con el tope (en un pago mixto, con el % de cada medio). */
  conElTope: number
  /** Lo menos que se puede cobrar sin estar al mando: lo que da con el tope, menos el redondeo permitido (COD-068). */
  minimo: number
  deLista: number
  /** Si es un pago mixto con % distintos: cada parte con el de su medio (COD-068). */
  mixto?: boolean
  /** En ese caso, sin nada escrito: lo de cada parte. */
  porMedio?: DescuentoDeUnaParte[]
}

/** Lo menos que se puede cobrar sin estar al mando: con el tope, menos el redondeo permitido. */
function minimoSinMando(d: DescuentoPorMedio, conElTope: number): number {
  return Math.max(0, deCentavos(aCentavos(conElTope) - aCentavos(redondeoPermitido(d))))
}

/** «Con el 10 % el total llega hasta $ 1.800» y, si hay redondeo permitido, hasta dónde se puede redondear. */
function hastaDondeLlega(conQue: string, queEs: string, conElTope: number, minimo: number): string {
  const redondeando = minimo < conElTope ? `, y redondeando hasta ${plata(minimo)}` : ''
  return `${conQue} ${queEs} llega hasta ${plata(conElTope)}${redondeando}: menos, solo quien está al mando.`
}

/**
 * Todo el descuento de un cobro (ticket o venta suelta): el % del medio, o
 * el que se escribió, o el total escrito para redondear (COD-062). El
 * total tiene que quedar entre lo que da con el tope y el precio de lista;
 * menos, solo quien está al mando.
 */
export function cobroConDescuento<T extends { precioUnitario: number; cantidad: number }>(
  d: DescuentoPorMedio,
  medios: MedioPago[],
  renglones: T[],
  cuales: boolean[] | undefined,
  escrito: EscritoDelDescuento,
  alMando: boolean,
  /** Las partes del cobro con lo escrito en cada una: con medios de % distinto, cada una lleva el suyo (COD-068). */
  partes?: ParteDelCobro[],
): CobroConDescuento<T & ConDescuento> {
  if (partes && partes.length > 1 && esMixtoPorMedio(d, partes.map((p) => p.medio))) {
    return cobroMixtoPorMedio(d, renglones, cuales, escrito, alMando, partes)
  }
  const base = descuentoDelCobro(d, medios, false)
  const deLista = totalDe(renglones)
  const sinNada = { renglones, pct: 0, tope: base.pct, redondeadoA: null, conElTope: deLista, minimo: deLista, deLista }
  if (base.porque) return { ...sinNada, porque: base.porque, problema: null }
  const conElTope = totalDe(conDescuento(renglones, base.pct, cuales))
  const minimo = minimoSinMando(d, conElTope)
  const textoTotal = escrito.total?.trim() ? escrito.total : null
  if (textoTotal === null) {
    const delCobro = porcentajeDelCobro(d, medios, escrito.pct, alMando)
    return { ...sinNada, conElTope, minimo, ...delCobro, renglones: conDescuento(renglones, delCobro.pct, cuales) }
  }
  const total = leerNumero(textoTotal)
  const mal = (problema: string) => ({ ...sinNada, conElTope, minimo, porque: null, problema })
  if (total === null || !(total > 0)) return mal('Escribí el total a cobrar, en pesos.')
  if (aCentavos(total) > aCentavos(deLista)) return mal(`El total no puede pasar el precio de lista (${plata(deLista)}).`)
  if (aCentavos(total) === aCentavos(deLista)) return { ...sinNada, conElTope, minimo, porque: 'sacado', problema: null }
  if (aCentavos(total) < aCentavos(minimo) && !alMando) {
    return mal(hastaDondeLlega(`Con el ${textoDelPct(base.pct)} %`, 'el total', conElTope, minimo))
  }
  const r = conTotal(renglones, total, cuales)
  if (!r || r.pct >= 100) return mal('Con ese total no queda nada para los productos con descuento.')
  return { ...sinNada, conElTope, minimo, renglones: r.renglones, pct: r.pct, porque: null, problema: null, redondeadoA: total }
}

/**
 * Un pago mixto con medios de % distinto (24/12, COD-068): cada parte con
 * el de su medio (repartoPorMedio). Lo cobrado se reparte en los renglones
 * con el % que resulta, igual que un total escrito. Con un % escrito va
 * ese sobre todo el cobro, y el tope es el que resulta del reparto; con un
 * total escrito, quien no está al mando puede bajar hasta el redondeo
 * permitido.
 */
function cobroMixtoPorMedio<T extends { precioUnitario: number; cantidad: number }>(
  d: DescuentoPorMedio,
  renglones: T[],
  cuales: boolean[] | undefined,
  escrito: EscritoDelDescuento,
  alMando: boolean,
  partes: ParteDelCobro[],
): CobroConDescuento<T & ConDescuento> {
  const lleva = renglones.map((r, i) => !(cuales && cuales[i] === false) && r.cantidad > 0 && r.precioUnitario > 0)
  const deLista = totalDe(renglones)
  const con = aCentavos(totalDe(renglones.filter((_, i) => lleva[i])))
  const sin = aCentavos(deLista) - con
  const reparto = repartoPorMedio(d, con, sin, partes)
  const conElTope = deCentavos(Math.min(reparto.total, aCentavos(deLista)))
  const tope = con > 0 ? Math.max(0, Math.round((1 - (aCentavos(conElTope) - sin) / con) * 10000) / 100) : 0
  const minimo = minimoSinMando(d, conElTope)
  const sinNada = { renglones, pct: 0, tope, redondeadoA: null, conElTope, minimo, deLista, mixto: true }
  const mal = (problema: string) => ({ ...sinNada, porque: null, problema })
  const textoTotal = escrito.total?.trim() ? escrito.total : null
  if (textoTotal !== null) {
    const total = leerNumero(textoTotal)
    if (total === null || !(total > 0)) return mal('Escribí el total a cobrar, en pesos.')
    if (aCentavos(total) > aCentavos(deLista)) return mal(`El total no puede pasar el precio de lista (${plata(deLista)}).`)
    if (aCentavos(total) === aCentavos(deLista)) return { ...sinNada, porque: 'sacado', problema: null }
    if (aCentavos(total) < aCentavos(minimo) && !alMando) {
      return mal(hastaDondeLlega('Con el descuento de cada medio', 'el total', conElTope, minimo))
    }
    const r = conTotal(renglones, total, cuales)
    if (!r || r.pct >= 100) return mal('Con ese total no queda nada para los productos con descuento.')
    return { ...sinNada, renglones: r.renglones, pct: r.pct, porque: null, problema: null, redondeadoA: total }
  }
  if (escrito.pct !== null) {
    const pct = Number(escrito.pct.trim().replace(',', '.'))
    if (!Number.isFinite(pct) || pct < 0 || pct >= 100) return mal('El descuento tiene que ser un porcentaje entre 0 y 99.')
    if (pct === 0) return { ...sinNada, porque: 'sacado', problema: null }
    if (pct > tope && !alMando) {
      return mal(`Con el descuento de cada medio llega hasta ${textoDelPct(tope)} %: más, solo quien está al mando.`)
    }
    return { ...sinNada, renglones: conDescuento(renglones, pct, cuales), pct, porque: null, problema: null }
  }
  if (reparto.total >= aCentavos(deLista)) return { ...sinNada, porque: null, problema: null, porMedio: reparto.porParte }
  const r = conTotal(renglones, conElTope, cuales)
  if (!r) return { ...sinNada, porque: null, problema: null, porMedio: reparto.porParte }
  return { ...sinNada, renglones: r.renglones, pct: r.pct, porque: null, problema: null, porMedio: reparto.porParte }
}

/**
 * El descuento de un cambio de producto: va sobre los dos lados, o sea
 * sobre la diferencia. Con el total escrito (COD-062), lo escrito es la
 * diferencia que se cobra (o se devuelve), y el % sale de la cuenta.
 */
export function cambioConDescuento<T extends { precioUnitario: number; cantidad: number }>(
  d: DescuentoPorMedio,
  medio: MedioPago,
  vuelve: T,
  lleva: T,
  escrito: EscritoDelDescuento,
  alMando: boolean,
): CobroConDescuento<T & ConDescuento> {
  const listaVuelve = aCentavos(vuelve.cantidad * vuelve.precioUnitario)
  const listaLleva = aCentavos(lleva.cantidad * lleva.precioUnitario)
  const diferenciaDeLista = Math.abs(listaLleva - listaVuelve)
  const base = descuentoDelCobro(d, [medio], false)
  const sinNada = {
    renglones: [vuelve, lleva] as (T & ConDescuento)[],
    pct: 0,
    tope: base.pct,
    redondeadoA: null,
    conElTope: deCentavos(diferenciaDeLista),
    minimo: deCentavos(diferenciaDeLista),
    deLista: deCentavos(diferenciaDeLista),
  }
  if (diferenciaDeLista === 0) return { ...sinNada, porque: null, problema: null }
  if (base.porque) return { ...sinNada, porque: base.porque, problema: null }
  const [v, l] = conDescuento([vuelve, lleva], base.pct)
  const conElTope = Math.abs(aCentavos(l.cantidad * l.precioUnitario) - aCentavos(v.cantidad * v.precioUnitario))
  const minimo = minimoSinMando(d, deCentavos(conElTope))
  const textoTotal = escrito.total?.trim() ? escrito.total : null
  if (textoTotal === null) {
    const delCobro = porcentajeDelCobro(d, [medio], escrito.pct, alMando)
    return { ...sinNada, conElTope: deCentavos(conElTope), minimo, ...delCobro, renglones: conDescuento([vuelve, lleva], delCobro.pct) }
  }
  const escritoEnPesos = leerNumero(textoTotal)
  const mal = (problema: string) => ({ ...sinNada, conElTope: deCentavos(conElTope), minimo, porque: null, problema })
  if (escritoEnPesos === null || !(escritoEnPesos > 0)) return mal('Escribí la diferencia, en pesos.')
  const objetivo = aCentavos(escritoEnPesos)
  if (objetivo > diferenciaDeLista) {
    return mal(`La diferencia no puede pasar la de lista (${plata(deCentavos(diferenciaDeLista))}).`)
  }
  if (objetivo === diferenciaDeLista) return { ...sinNada, conElTope: deCentavos(conElTope), minimo, porque: 'sacado', problema: null }
  if (objetivo < aCentavos(minimo) && !alMando) {
    return mal(hastaDondeLlega(`Con el ${textoDelPct(base.pct)} %`, 'la diferencia', deCentavos(conElTope), minimo))
  }
  const factor = objetivo / diferenciaDeLista
  const pct = Math.round((1 - factor) * 10000) / 100
  // Lo que vuelve, en pesos enteros; lo que se lleva, lo justo para que la diferencia dé lo escrito.
  const signo = listaLleva > listaVuelve ? 1 : -1
  const totalVuelve = Math.round((listaVuelve * factor) / 100) * 100
  const totalLleva = totalVuelve + signo * objetivo
  if (totalVuelve <= 0 || totalLleva <= 0) return mal('Con esa diferencia no se puede repartir el descuento entre los dos productos.')
  const lado = (r: T, totalCentavos: number): T & ConDescuento => ({
    ...r,
    precioUnitario: deCentavos(totalCentavos) / r.cantidad,
    precioSinDescuento: r.precioUnitario,
    descuentoPct: pct,
  })
  return {
    ...sinNada,
    conElTope: deCentavos(conElTope),
    minimo,
    renglones: [lado(vuelve, totalVuelve), lado(lleva, totalLleva)],
    pct,
    porque: null,
    problema: null,
    redondeadoA: escritoEnPesos,
  }
}

/** Cómo se llama el descuento en pantalla: «Descuento efectivo», o «Descuento débito»; con varios medios, «Descuento por medio de pago». */
export function nombreDelDescuento(medios: MedioPago[]): string {
  const distintos = [...new Set(medios)]
  return distintos.length === 1 ? `Descuento ${NOMBRE_DEL_MEDIO[distintos[0]]}` : 'Descuento por medio de pago'
}

type VentaConDescuento = {
  precioSinDescuento?: number | null
  precioUnitario: number
  cantidad: number
  descuentoPct?: number | null
  medioPago?: MedioPago
  pagos?: { medio: MedioPago; monto: number; descuentoPct?: number | null }[] | null
  id?: string
  ticketId?: string | null
}

/**
 * Lo que se descontó en un conjunto de ventas: (sin descuento − cobrado) ×
 * cantidad, solo de las que tienen descuento. Y por medio (COD-062): un
 * renglón pagado con varios medios reparte lo suyo según lo que se pagó
 * con cada uno. En un pago mixto con el % de cada medio (COD-068), cada
 * cobro guarda el suyo: lo descontado del ticket entero se reparte según
 * lo que descontó cada medio (lo pagado × % ÷ (100 − %)), porque los
 * renglones llevan todos el mismo % y los pagos se reparten en orden.
 */
export function descontadoEn(ventas: VentaConDescuento[]): {
  monto: number
  ventas: number
  porMedio: Partial<Record<MedioPago, number>>
} {
  let monto = 0
  let cuantas = 0
  const porMedio: Partial<Record<MedioPago, number>> = {}
  const sumar = (m: MedioPago, x: number) => (porMedio[m] = (porMedio[m] ?? 0) + x)
  // Los tickets con el % de cada medio: lo descontado y el peso de cada medio.
  const porTicket = new Map<string, { descontado: number; peso: Partial<Record<MedioPago, number>> }>()
  for (const v of ventas) {
    if (!v.descuentoPct || v.precioSinDescuento == null) continue
    const este = (v.precioSinDescuento - v.precioUnitario) * v.cantidad
    monto += este
    cuantas++
    const conSuPct = (v.pagos ?? []).filter((p) => p.monto !== 0 && typeof p.descuentoPct === 'number')
    if (conSuPct.length > 0) {
      const clave = v.ticketId ?? v.id ?? `renglón ${cuantas}`
      const t = porTicket.get(clave) ?? { descontado: 0, peso: {} }
      t.descontado += este
      for (const p of conSuPct) {
        const pct = Math.min(99, Math.max(0, p.descuentoPct!))
        t.peso[p.medio] = (t.peso[p.medio] ?? 0) + (p.monto * pct) / (100 - pct)
      }
      porTicket.set(clave, t)
      continue
    }
    const partes = (v.pagos ?? []).filter((p) => p.monto !== 0)
    const pagado = partes.reduce((s, p) => s + p.monto, 0)
    if (partes.length > 1 && pagado !== 0) for (const p of partes) sumar(p.medio, (este * p.monto) / pagado)
    else sumar(partes[0]?.medio ?? v.medioPago ?? 'EFECTIVO', este)
  }
  for (const t of porTicket.values()) {
    const medios = Object.keys(t.peso) as MedioPago[]
    const total = medios.reduce((s, m) => s + t.peso[m]!, 0)
    if (total === 0) {
      sumar(medios[0], t.descontado)
      continue
    }
    for (const m of medios) if (t.peso[m]! > 0) sumar(m, (t.descontado * t.peso[m]!) / total)
  }
  for (const m of Object.keys(porMedio) as MedioPago[]) porMedio[m] = Math.round(porMedio[m]! * 100) / 100
  return { monto: Math.round(monto * 100) / 100, ventas: cuantas, porMedio }
}
