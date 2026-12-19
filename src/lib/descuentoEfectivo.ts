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
 * - Va si TODO el cobro se paga con medios que tienen descuento. Si un
 *   medio no tiene (efectivo y crédito, por ejemplo), no hay descuento, y
 *   la pantalla lo dice. Si todos tienen pero distinto (efectivo y
 *   débito), va el más chico, sobre todo el cobro. Repartirlo según cuánto
 *   se pone en cada medio hace que el total cambie con el reparto: fácil
 *   de cobrar mal.
 * - El % del medio es el que viene y el tope: quien cobra lo puede bajar,
 *   o escribir el total para redondear (COD-062); pasarlo, solo quien está
 *   al mando (COD-051).
 * - Lo cobrado es lo que vale (precioUnitario con descuento) para la caja,
 *   el cierre, el margen y los reportes. Cada renglón guarda además el
 *   precio sin el descuento (precioSinDescuento) y el porcentaje, para
 *   ver cuánto se descontó.
 */

export const ID_DESCUENTO_EFECTIVO = 'descuento-efectivo'

export interface DescuentoPorMedio {
  /** El % de cada medio que tiene descuento (más de 0 y menos de 100). Un medio que no está, sin descuento. */
  porMedio: Partial<Record<MedioPago, number>>
}

const pctValido = (p: unknown): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0 && p < 100

export function descuentoDeLaConfiguracion(c: Configuracion | null | undefined): DescuentoPorMedio {
  const porMedio: Partial<Record<MedioPago, number>> = {}
  if (c?.porMedio && typeof c.porMedio === 'object') {
    for (const m of MEDIOS_PAGO) {
      const p = c.porMedio[m]
      if (pctValido(p)) porMedio[m] = p
    }
    return { porMedio }
  }
  // Como estaba hasta el 19/12: un solo % para los medios tildados (de entrada, solo EFECTIVO).
  if (pctValido(c?.porcentaje)) {
    for (const m of c.medios && c.medios.length > 0 ? c.medios : (['EFECTIVO'] as MedioPago[])) {
      if (MEDIOS_PAGO.includes(m)) porMedio[m] = c.porcentaje
    }
  }
  return { porMedio }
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

/** Si el cobro se paga con varios medios que tienen descuentos distintos: va el más chico. */
export function vaElMasChico(d: DescuentoPorMedio, medios: MedioPago[]): boolean {
  const pcts = new Set([...new Set(medios)].map((m) => d.porMedio[m]))
  return pcts.size > 1 && !pcts.has(undefined)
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
  /** Lo que da con el tope: lo menos que se puede cobrar sin estar al mando. */
  conElTope: number
  deLista: number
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
): CobroConDescuento<T & ConDescuento> {
  const base = descuentoDelCobro(d, medios, false)
  const deLista = totalDe(renglones)
  const sinNada = { renglones, pct: 0, tope: base.pct, redondeadoA: null, conElTope: deLista, deLista }
  if (base.porque) return { ...sinNada, porque: base.porque, problema: null }
  const conElTope = totalDe(conDescuento(renglones, base.pct, cuales))
  const textoTotal = escrito.total?.trim() ? escrito.total : null
  if (textoTotal === null) {
    const delCobro = porcentajeDelCobro(d, medios, escrito.pct, alMando)
    return { ...sinNada, conElTope, ...delCobro, renglones: conDescuento(renglones, delCobro.pct, cuales) }
  }
  const total = leerNumero(textoTotal)
  const mal = (problema: string) => ({ ...sinNada, conElTope, porque: null, problema })
  if (total === null || !(total > 0)) return mal('Escribí el total a cobrar, en pesos.')
  if (aCentavos(total) > aCentavos(deLista)) return mal(`El total no puede pasar el precio de lista (${plata(deLista)}).`)
  if (aCentavos(total) === aCentavos(deLista)) return { ...sinNada, conElTope, porque: 'sacado', problema: null }
  if (aCentavos(total) < aCentavos(conElTope) && !alMando) {
    return mal(`Con el ${textoDelPct(base.pct)} % el total llega hasta ${plata(conElTope)}: menos, solo quien está al mando.`)
  }
  const r = conTotal(renglones, total, cuales)
  if (!r || r.pct >= 100) return mal('Con ese total no queda nada para los productos con descuento.')
  return { ...sinNada, conElTope, renglones: r.renglones, pct: r.pct, porque: null, problema: null, redondeadoA: total }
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
    deLista: deCentavos(diferenciaDeLista),
  }
  if (diferenciaDeLista === 0) return { ...sinNada, porque: null, problema: null }
  if (base.porque) return { ...sinNada, porque: base.porque, problema: null }
  const [v, l] = conDescuento([vuelve, lleva], base.pct)
  const conElTope = Math.abs(aCentavos(l.cantidad * l.precioUnitario) - aCentavos(v.cantidad * v.precioUnitario))
  const textoTotal = escrito.total?.trim() ? escrito.total : null
  if (textoTotal === null) {
    const delCobro = porcentajeDelCobro(d, [medio], escrito.pct, alMando)
    return { ...sinNada, conElTope: deCentavos(conElTope), ...delCobro, renglones: conDescuento([vuelve, lleva], delCobro.pct) }
  }
  const escritoEnPesos = leerNumero(textoTotal)
  const mal = (problema: string) => ({ ...sinNada, conElTope: deCentavos(conElTope), porque: null, problema })
  if (escritoEnPesos === null || !(escritoEnPesos > 0)) return mal('Escribí la diferencia, en pesos.')
  const objetivo = aCentavos(escritoEnPesos)
  if (objetivo > diferenciaDeLista) {
    return mal(`La diferencia no puede pasar la de lista (${plata(deCentavos(diferenciaDeLista))}).`)
  }
  if (objetivo === diferenciaDeLista) return { ...sinNada, conElTope: deCentavos(conElTope), porque: 'sacado', problema: null }
  if (objetivo < conElTope && !alMando) {
    return mal(
      `Con el ${textoDelPct(base.pct)} % la diferencia llega hasta ${plata(deCentavos(conElTope))}: menos, solo quien está al mando.`,
    )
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
  pagos?: { medio: MedioPago; monto: number }[] | null
}

/**
 * Lo que se descontó en un conjunto de ventas: (sin descuento − cobrado) ×
 * cantidad, solo de las que tienen descuento. Y por medio (COD-062): un
 * renglón pagado con varios medios reparte lo suyo según lo que se pagó
 * con cada uno.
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
  for (const v of ventas) {
    if (!v.descuentoPct || v.precioSinDescuento == null) continue
    const este = (v.precioSinDescuento - v.precioUnitario) * v.cantidad
    monto += este
    cuantas++
    const partes = (v.pagos ?? []).filter((p) => p.monto !== 0)
    const pagado = partes.reduce((s, p) => s + p.monto, 0)
    if (partes.length > 1 && pagado !== 0) for (const p of partes) sumar(p.medio, (este * p.monto) / pagado)
    else sumar(partes[0]?.medio ?? v.medioPago ?? 'EFECTIVO', este)
  }
  for (const m of Object.keys(porMedio) as MedioPago[]) porMedio[m] = Math.round(porMedio[m]! * 100) / 100
  return { monto: Math.round(monto * 100) / 100, ventas: cuantas, porMedio }
}
