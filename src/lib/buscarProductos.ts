import { productoVisible, type Producto } from '../db/db'
import { normalizar } from './formato'

/**
 * El buscador de productos de la Caja (y de la venta sin código, el
 * ingreso de mercadería y el cambio), en memoria (28/11).
 *
 * En la PC del local tardaba mucho (pedido de Sandra, 25/11). En cada
 * tecla recorría la tabla de productos de la base del aparato con un
 * cursor, registro por registro, hasta juntar 25: con un código o un
 * nombre que pocos tienen, eran los 1.400 productos en cada tecla, y una
 * tecla no esperaba a la anterior. Con la CPU de una PC común, casi un
 * segundo después de la última tecla.
 *
 * Ahora el catálogo se lee una vez (y otra solo cuando cambia algo) y se
 * busca en memoria: unos milisegundos.
 *
 * También el orden: antes se tomaban los 25 primeros que aparecían y
 * recién ahí se ordenaba, así que el código exacto podía quedar afuera.
 * Ahora se ordenan todos los que coinciden y se muestran los mejores.
 */

export interface ParaBuscar {
  producto: Producto
  /** Lo que se busca: código y nombre, normalizados (Producto.busqueda). */
  busqueda: string
  codigo: string
  descripcion: string
}

/** Los que se pueden vender, listos para buscar. */
export function prepararCatalogo(productos: Producto[]): ParaBuscar[] {
  return productos
    .filter((p) => p.activo !== false && productoVisible(p))
    .map((p) => ({
      producto: p,
      busqueda: p.busqueda || normalizar(`${p.codigo} ${p.descripcion ?? ''}`),
      codigo: normalizar(p.codigo ?? ''),
      descripcion: normalizar(p.descripcion ?? ''),
    }))
}

const ordenAlfabetico = new Intl.Collator('es').compare

/**
 * Los que tienen todas las palabras escritas, los mejores primero: el
 * código exacto, después los códigos que empiezan con lo escrito, después
 * los nombres que empiezan igual, y el resto por nombre.
 */
export function buscarEnCatalogo(catalogo: ParaBuscar[], texto: string, limite = 25): Producto[] {
  const consulta = normalizar(texto)
  if (consulta.length < 2) return []
  const partes = consulta.split(/\s+/).filter(Boolean)
  const puesto = (x: ParaBuscar) =>
    x.codigo === consulta ? 0 : x.codigo.startsWith(consulta) ? 1 : x.descripcion.startsWith(consulta) ? 2 : 3
  return catalogo
    .filter((x) => partes.every((parte) => x.busqueda.includes(parte)))
    .map((x) => ({ x, puesto: puesto(x) }))
    .sort((a, b) => a.puesto - b.puesto || ordenAlfabetico(a.x.producto.descripcion, b.x.producto.descripcion))
    .slice(0, limite)
    .map(({ x }) => x.producto)
}
