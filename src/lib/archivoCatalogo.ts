import type { Producto } from '../db/db'
import { normalizar } from './formato'

/**
 * El archivo del catálogo público (`public/catalogo.json`) y de qué fecha
 * son sus precios (16/12, COD-043).
 *
 * El archivo es lo único que ve un cliente que abre el catálogo, y también
 * lo que siembra un aparato nuevo. Hasta el 16/12 era la lista sola, sin
 * fecha: la página mostraba en diciembre los precios del 21/08 sin decirlo.
 * Ahora es `{ fecha, productos }`. Se siguen leyendo las listas viejas, sin
 * fecha, para no romper un catálogo publicado antes del cambio.
 */

/** Un producto del catálogo. Los nombres son de una letra: el archivo se baja entero en el celular del cliente. */
export interface ProductoPublico {
  /** código */ c: string
  /** descripción */ d: string
  /** precio de venta */ p: number
  /** texto normalizado para buscar */ b: string
}

export interface ArchivoCatalogo {
  /** De cuándo son los precios (yyyy-mm-dd). */
  fecha: string
  productos: ProductoPublico[]
}

const DIA = /^\d{4}-\d{2}-\d{2}$/

/** Lee el archivo en cualquiera de los dos formatos: la lista sola (sin fecha) o con fecha. */
export function leerArchivoCatalogo(dato: unknown): { fecha: string | null; productos: ProductoPublico[] } {
  if (Array.isArray(dato)) return { fecha: null, productos: dato as ProductoPublico[] }
  const x = dato as Partial<ArchivoCatalogo> | null
  if (x && Array.isArray(x.productos)) {
    return { fecha: typeof x.fecha === 'string' && DIA.test(x.fecha) ? x.fecha : null, productos: x.productos }
  }
  throw new Error('El catálogo no tiene el formato esperado.')
}

/** Lo que va al catálogo: activos, no archivados ni descontinuados, con precio y descripción. Sin costos ni proveedores. */
export function productosPublicos(productos: Producto[]): ProductoPublico[] {
  return productos
    .filter(
      (p) =>
        p.activo &&
        !p.archivado &&
        !p.descontinuado &&
        p.precioVenta !== null &&
        p.precioVenta > 0 &&
        p.descripcion.trim() !== '',
    )
    .map((p) => ({
      c: p.codigo.trim(),
      d: p.descripcion.trim(),
      p: Math.round(p.precioVenta as number),
      b: normalizar(`${p.codigo} ${p.descripcion}`),
    }))
    .sort((a, b) => a.b.localeCompare(b.b))
}

export function armarArchivoCatalogo(productos: Producto[], fecha: string): ArchivoCatalogo {
  return { fecha, productos: productosPublicos(productos) }
}

/** «Precios al 21/08/2026», o null si la lista no dice de cuándo es. */
export function textoDeLaFecha(fecha: string | null): string | null {
  if (!fecha) return null
  const [a, m, d] = fecha.split('-')
  return `Precios al ${d}/${m}/${a}`
}
