import { conMotivo, db, moverStock, type CriterioFlete, type FleteCompra, type Producto } from './db'
import { problemaDelIngreso, repartirFlete, type RenglonIngreso } from './ingresoMercaderia'
import {
  compraAnterior,
  diferenciasDelIngreso,
  esLaCompraMasNueva,
  hayCambios,
  itemsDelIngreso,
  montoDeLaCompra,
  motivoDeLaCorreccion,
  problemaDeLaCorreccion,
  stockDespues,
  type DiferenciaDeRenglon,
} from '../lib/corregirIngreso'

/**
 * Guarda la corrección de un ingreso de mercadería (15/12, COD-033): la
 * compra con sus renglones nuevos y, en cada producto que cambió, solo la
 * diferencia de stock y el costo (ver lib/corregirIngreso.ts). Todo junto,
 * y en el historial con el motivo y lo que cambió.
 */
export async function corregirIngreso(datos: {
  id: string
  proveedor: string
  fecha: string
  comprobante: string | null
  notas: string | null
  renglones: RenglonIngreso[]
  flete: { monto: number; criterio: CriterioFlete; transportista: string | null } | null
  motivo: string
}): Promise<{ diferencias: DiferenciaDeRenglon[]; costoSinTocar: string[] }> {
  const original = await db.movimientosProveedor.get(datos.id)
  if (!original || original.tipo !== 'compra') throw new Error('Ese ingreso ya no está: puede que lo hayan borrado.')
  const montoFlete = datos.flete?.monto ?? 0
  const problema = problemaDelIngreso(original.proveedorId, datos.renglones, montoFlete)
  if (problema) throw new Error(problema)

  const { porUnidad } = repartirFlete(datos.renglones, montoFlete, datos.flete?.criterio ?? 'costo')
  const items = itemsDelIngreso(
    datos.renglones.map((r) => ({
      codigo: r.producto.codigo,
      descripcion: r.producto.descripcion,
      cantidad: r.cantidad,
      costoUnitario: r.costoUnitario,
    })),
    porUnidad,
    montoFlete,
  )
  const flete: FleteCompra | null =
    montoFlete > 0
      ? {
          monto: Math.round(montoFlete * 100) / 100,
          criterio: datos.flete!.criterio,
          transportista: datos.flete!.transportista?.trim() || null,
        }
      : null
  const comprobante = datos.comprobante?.trim() || null
  const notas = datos.notas?.trim() || null
  const diferencias = diferenciasDelIngreso(original.items ?? [], items)
  const cambia = hayCambios(original, { fecha: datos.fecha, comprobante, notas, flete }, diferencias)
  const falta = problemaDeLaCorreccion(datos.motivo, cambia)
  if (falta) throw new Error(falta)

  const montoAntes = original.monto
  const monto = montoDeLaCompra(items)
  const costoSinTocar: string[] = []

  await conMotivo(
    motivoDeLaCorreccion(datos.proveedor, original, datos.motivo, diferencias, montoAntes, monto),
    () =>
      db.transaction('rw', db.movimientosProveedor, db.productos, async () => {
        // Se vuelve a leer adentro: si otro aparato la cambió o la borró
        // mientras se corregía, no se ajusta sobre algo que ya no es.
        const ahora = await db.movimientosProveedor.get(datos.id)
        if (!ahora || ahora.tipo !== 'compra' || ahora.monto !== original.monto || ahora.fecha !== original.fecha) {
          throw new Error('Ese ingreso cambió mientras lo corregías. Volvé a abrirlo.')
        }
        const compras = await db.movimientosProveedor.where('tipo').equals('compra').toArray()
        const corregida = { ...original, fecha: datos.fecha }
        for (const d of diferencias) {
          const producto = await db.productos.get(d.codigo)
          if (!producto) {
            if (d.despues) throw new Error(`No encuentro el producto ${d.codigo}. Sacalo y volvé a buscarlo.`)
            continue
          }
          const cambios: Partial<Producto> = {}
          // Sin stock cargado, solo una suma lo arranca, con ese número; con
          // stock, va como diferencia (COD-054), abajo.
          if (d.stock !== 0 && producto.stock == null) cambios.stock = stockDespues(producto.stock, d.stock)
          const cambiaElCosto = d.despues && (!d.antes || d.antes.costo !== d.despues.costo)
          if (d.despues && cambiaElCosto) {
            if (esLaCompraMasNueva(d.codigo, corregida, compras)) {
              cambios.precioCompra = d.despues.costo
              cambios.fechaCompra = datos.fecha
            } else {
              costoSinTocar.push(d.descripcion)
            }
          }
          // Se saca del ingreso y era su compra más nueva: el costo vuelve
          // al de la compra anterior, si hay una.
          if (!d.despues && esLaCompraMasNueva(d.codigo, original, compras)) {
            const anterior = compraAnterior(d.codigo, original.id, compras)
            if (anterior) {
              cambios.precioCompra = anterior.costo
              cambios.fechaCompra = anterior.fecha
            }
          }
          if (Object.keys(cambios).length > 0) await db.productos.update(d.codigo, cambios)
          if (d.stock !== 0 && producto.stock != null) await moverStock(d.codigo, d.stock)
        }
        await db.movimientosProveedor.update(datos.id, {
          fecha: datos.fecha,
          monto,
          items,
          flete,
          comprobante,
          notas,
        })
      }),
  )
  return { diferencias, costoSinTocar }
}
