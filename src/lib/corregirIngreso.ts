import type { FleteCompra, ItemCompra, MovimientoProveedor } from '../db/db'
import { fechaLinda, plata } from './formato'

/**
 * Corregir un ingreso de mercadería ya cargado (15/12, COD-033).
 *
 * Pedido de Sandra: para corregir un ingreso había que borrarlo y volver
 * a cargarlo entero. Ahora quien está al mando lo abre en el mismo
 * formulario, con lo cargado, y al guardar se ajusta SOLO la diferencia:
 *
 * - el stock de cada producto suma o resta lo que cambió la cantidad
 *   (sacar un producto le resta lo que había sumado);
 * - el costo de cada producto tocado pasa a ser el corregido, pero solo
 *   si esta es su compra más nueva: si después llegó otra, el costo ya es
 *   el de esa y no se pisa;
 * - el monto de la compra, que es lo que suma a la cuenta corriente del
 *   proveedor, se recalcula.
 *
 * Si un producto ya se vendió y el stock quedaría negativo, se avisa y se
 * deja guardar: el stock negativo dice justamente que algo no cierra.
 */

export interface CantidadYCosto {
  cantidad: number
  /** El costo que queda en el producto: con flete, si vino con flete. */
  costo: number
}

export interface DiferenciaDeRenglon {
  codigo: string
  descripcion: string
  antes: CantidadYCosto | null
  despues: CantidadYCosto | null
  /** Lo que suma (positivo) o resta (negativo) al stock. */
  stock: number
}

const redondear = (n: number) => Math.round(n * 100) / 100

/** El costo que dejó (o deja) cada renglón en el producto. */
export function costoDelRenglon(it: Pick<ItemCompra, 'costoUnitario' | 'costoConFlete'>): number {
  return it.costoConFlete ?? it.costoUnitario
}

/** Los renglones de la compra, como los guarda el ingreso (ver db/ingresoMercaderia.ts). */
export function itemsDelIngreso(
  renglones: { codigo: string; descripcion: string; cantidad: number; costoUnitario: number }[],
  porUnidad: number[],
  montoFlete: number,
): ItemCompra[] {
  return renglones.map((r, i) => ({
    codigo: r.codigo,
    descripcion: r.descripcion,
    cantidad: r.cantidad,
    costoUnitario: r.costoUnitario,
    costoConFlete: montoFlete > 0 ? redondear(r.costoUnitario + (porUnidad.at(i) ?? 0)) : null,
  }))
}

/** Lo que se le debe al proveedor por esa compra: la mercadería sin flete. */
export function montoDeLaCompra(items: Pick<ItemCompra, 'cantidad' | 'costoUnitario'>[]): number {
  return redondear(items.reduce((s, it) => s + it.cantidad * it.costoUnitario, 0))
}

function porCodigo(items: ItemCompra[]): Map<string, { descripcion: string } & CantidadYCosto> {
  const mapa = new Map<string, { descripcion: string } & CantidadYCosto>()
  for (const it of items) {
    const ya = mapa.get(it.codigo)
    mapa.set(it.codigo, {
      descripcion: it.descripcion,
      cantidad: (ya?.cantidad ?? 0) + it.cantidad,
      costo: costoDelRenglon(it),
    })
  }
  return mapa
}

/** Los productos que cambian con la corrección: los que se agregan, se sacan o cambian de cantidad o de costo. */
export function diferenciasDelIngreso(viejos: ItemCompra[], nuevos: ItemCompra[]): DiferenciaDeRenglon[] {
  const antes = porCodigo(viejos)
  const despues = porCodigo(nuevos)
  const codigos = [...despues.keys(), ...[...antes.keys()].filter((c) => !despues.has(c))]
  const lista: DiferenciaDeRenglon[] = []
  for (const codigo of codigos) {
    const a = antes.get(codigo) ?? null
    const d = despues.get(codigo) ?? null
    if (a && d && a.cantidad === d.cantidad && a.costo === d.costo) continue
    lista.push({
      codigo,
      descripcion: (d ?? a)!.descripcion,
      antes: a ? { cantidad: a.cantidad, costo: a.costo } : null,
      despues: d ? { cantidad: d.cantidad, costo: d.costo } : null,
      stock: (d?.cantidad ?? 0) - (a?.cantidad ?? 0),
    })
  }
  return lista
}

/** Si cambia algo del ingreso, además de sus productos. */
export function hayCambios(
  viejo: Pick<MovimientoProveedor, 'fecha' | 'comprobante' | 'notas' | 'flete'>,
  nuevo: { fecha: string; comprobante: string | null; notas: string | null; flete: FleteCompra | null },
  diferencias: DiferenciaDeRenglon[],
): boolean {
  if (diferencias.length > 0) return true
  if (viejo.fecha !== nuevo.fecha) return true
  if ((viejo.comprobante?.trim() || null) !== (nuevo.comprobante?.trim() || null)) return true
  if ((viejo.notas?.trim() || null) !== (nuevo.notas?.trim() || null)) return true
  const f = (x: FleteCompra | null | undefined) =>
    x ? `${redondear(x.monto)}|${x.criterio}|${x.transportista?.trim() || ''}` : ''
  return f(viejo.flete) !== f(nuevo.flete)
}

/** El stock después de sumarle (o restarle) la diferencia. Sin stock cargado, solo una suma lo pone. */
export function stockDespues(stock: number | null | undefined, diferencia: number): number | null {
  if (stock != null) return stock + diferencia
  return diferencia > 0 ? diferencia : null
}

export interface StockNegativo {
  codigo: string
  descripcion: string
  queda: number
}

/** Los productos que quedarían con stock negativo: ya se vendió parte de lo que se resta. */
export function stockQueQuedaNegativo(
  diferencias: DiferenciaDeRenglon[],
  stockDe: (codigo: string) => number | null | undefined,
): StockNegativo[] {
  const lista: StockNegativo[] = []
  for (const d of diferencias) {
    if (d.stock >= 0) continue
    const queda = stockDespues(stockDe(d.codigo), d.stock)
    if (queda != null && queda < 0) lista.push({ codigo: d.codigo, descripcion: d.descripcion, queda })
  }
  return lista
}

type CompraParaComparar = Pick<MovimientoProveedor, 'id' | 'fecha' | 'creadoEn'>

/**
 * Si es la compra más nueva de ese producto: no hay otra que lo traiga con
 * fecha posterior, o del mismo día cargada después. Solo ahí la corrección
 * cambia el costo del producto.
 */
export function esLaCompraMasNueva(
  codigo: string,
  compra: CompraParaComparar,
  compras: Pick<MovimientoProveedor, 'id' | 'tipo' | 'fecha' | 'creadoEn' | 'items'>[],
): boolean {
  return !compras.some(
    (c) =>
      c.id !== compra.id &&
      c.tipo === 'compra' &&
      (c.items ?? []).some((it) => it.codigo === codigo) &&
      (c.fecha > compra.fecha || (c.fecha === compra.fecha && (c.creadoEn ?? 0) > (compra.creadoEn ?? 0))),
  )
}

/** La compra más nueva de ese producto sin contar esta: el costo al que vuelve si se lo saca del ingreso. */
export function compraAnterior(
  codigo: string,
  compraId: string,
  compras: Pick<MovimientoProveedor, 'id' | 'tipo' | 'fecha' | 'creadoEn' | 'items'>[],
): { fecha: string; costo: number } | null {
  let mejor: { fecha: string; creadoEn: number; costo: number } | null = null
  for (const c of compras) {
    if (c.id === compraId || c.tipo !== 'compra') continue
    const it = (c.items ?? []).find((x) => x.codigo === codigo)
    if (!it) continue
    const creadoEn = c.creadoEn ?? 0
    if (!mejor || c.fecha > mejor.fecha || (c.fecha === mejor.fecha && creadoEn > mejor.creadoEn)) {
      mejor = { fecha: c.fecha, creadoEn, costo: costoDelRenglon(it) }
    }
  }
  return mejor ? { fecha: mejor.fecha, costo: mejor.costo } : null
}

const unidades = (n: number) => `${n} ${n === 1 ? 'unidad' : 'unidades'}`

/** Un producto de la corrección, en criollo. */
export function renglonEnPalabras(d: DiferenciaDeRenglon): string {
  if (!d.antes && d.despues) return `${d.descripcion}: se agrega, ${unidades(d.despues.cantidad)} a ${plata(d.despues.costo)}`
  if (d.antes && !d.despues) return `${d.descripcion}: se saca (eran ${unidades(d.antes.cantidad)})`
  const a = d.antes!
  const n = d.despues!
  const partes: string[] = []
  if (a.cantidad !== n.cantidad) partes.push(`${a.cantidad} → ${unidades(n.cantidad)}`)
  if (a.costo !== n.costo) partes.push(`${plata(a.costo)} → ${plata(n.costo)} c/u`)
  return `${d.descripcion}: ${partes.join(', ')}`
}

/** Qué falta para poder guardar la corrección, o null. */
export function problemaDeLaCorreccion(motivo: string, cambia: boolean): string | null {
  if (!cambia) return 'No cambiaste nada del ingreso.'
  if (!motivo.trim()) return 'Escribí el motivo de la corrección: queda en el historial.'
  return null
}

/** Lo que se pregunta antes de guardar: cuántos productos toca, cuánto cambia la cuenta y si algún stock queda negativo. */
export function preguntaDeLaCorreccion(
  diferencias: DiferenciaDeRenglon[],
  montoAntes: number,
  montoDespues: number,
  negativos: StockNegativo[],
): string {
  const partes: string[] = []
  if (diferencias.length > 0) {
    const n = diferencias.length
    partes.push(
      `Se ${n === 1 ? 'ajusta 1 producto' : `ajustan ${n} productos`} (stock y costo, solo la diferencia):\n` +
        diferencias.map((d) => `• ${renglonEnPalabras(d)}`).join('\n'),
    )
  }
  if (montoAntes !== montoDespues) {
    partes.push(`La compra pasa de ${plata(montoAntes)} a ${plata(montoDespues)} en la cuenta corriente del proveedor.`)
  }
  if (negativos.length > 0) {
    partes.push(
      'Ojo: ya se vendió parte de lo que se resta. Queda en negativo el stock de ' +
        negativos.map((x) => `${x.descripcion} (${x.queda})`).join(', ') +
        '. Se guarda igual.',
    )
  }
  partes.push('¿Guardar la corrección?')
  return partes.join('\n\n')
}

/** El motivo que queda en el historial, con lo que cambió. */
export function motivoDeLaCorreccion(
  proveedor: string,
  compra: Pick<MovimientoProveedor, 'fecha' | 'comprobante'>,
  motivo: string,
  diferencias: DiferenciaDeRenglon[],
  montoAntes: number,
  montoDespues: number,
): string {
  const cual = `Corrección del ingreso de ${proveedor} del ${fechaLinda(compra.fecha)}${compra.comprobante ? ` (${compra.comprobante})` : ''}`
  const detalle = [
    ...diferencias.map(renglonEnPalabras),
    ...(montoAntes !== montoDespues ? [`cuenta corriente ${plata(montoAntes)} → ${plata(montoDespues)}`] : []),
  ]
  return `${cual}: ${motivo.trim()}${detalle.length > 0 ? `. ${detalle.join('; ')}` : ''}`
}
