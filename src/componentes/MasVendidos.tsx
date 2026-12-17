import { useLiveQuery } from 'dexie-react-hooks'
import { db, productoVisible, type Producto } from '../db/db'
import { hoyISO } from '../lib/formato'
import { masVendidos } from '../lib/masVendidos'
import { sumarDias } from '../lib/tablero'
import { pideDescripcionAlVender } from '../lib/ventaSinCodigo'
import PrecioConLiquidacion from './PrecioConLiquidacion'

/**
 * Lo que mas salio en los ultimos siete dias, a un toque, en la caja de la
 * compu (opcion B, 06/11). Tocar uno es lo mismo que elegirlo en el
 * buscador. Desde el 17/12 (COD-044) va en su propia tarjeta, abajo de las
 * ventas del turno: sin ventas en la semana no se muestra nada.
 */
export default function MasVendidos({ onElegir }: { onElegir: (p: Producto) => void }) {
  const hoy = hoyISO()
  const productos = useLiveQuery(async () => {
    const ventas = await db.ventas.where('fecha').between(sumarDias(hoy, -6), hoy, true, true).toArray()
    // Se piden de mas: alguno puede estar archivado o pausado.
    const codigos = masVendidos(ventas, 12)
    const encontrados = await db.productos.bulkGet(codigos)
    return encontrados
      .filter((p): p is Producto => p !== undefined && p.activo !== false && productoVisible(p))
      .slice(0, 6)
  }, [hoy])

  if (!productos || productos.length === 0) return null
  return (
    <section className="tarjeta" aria-label="Lo más vendido de la semana">
      <p className="tarjeta-titulo">Lo más vendido de la semana</p>
      <div className="mas-vendidos">
        {productos.map((p) => (
          <button key={p.codigo} className="mas-vendido" onClick={() => onElegir(p)}>
            <span className="mas-vendido-nombre">{p.descripcion}</span>
            <span className="silencio">
              {p.codigo}
              {pideDescripcionAlVender(p)
                ? ' · pide qué salió'
                : p.stock !== null && p.stock !== undefined
                  ? ` · quedan ${p.stock}`
                  : ''}
            </span>
            <strong>
              <PrecioConLiquidacion producto={p} sinPrecio="Precio a mano" />
            </strong>
          </button>
        ))}
      </div>
    </section>
  )
}
