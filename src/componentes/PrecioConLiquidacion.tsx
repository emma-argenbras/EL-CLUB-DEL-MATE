import type { Producto } from '../db/db'
import { hoyISO, plata } from '../lib/formato'
import { precioDeLiquidacion } from '../lib/liquidacion'

/**
 * El precio de un producto como se cobra hoy (COD-012): si está en
 * liquidación, el de liquidación y el de lista tachado; si no, el de lista.
 */
export default function PrecioConLiquidacion({
  producto,
  sinPrecio = '—',
}: {
  producto: Pick<Producto, 'precioVenta' | 'precioLiquidacion' | 'liquidacionHasta'>
  /** Lo que se muestra si no tiene precio. */
  sinPrecio?: string
}) {
  const liquidacion = precioDeLiquidacion(producto, hoyISO())
  if (liquidacion === null) return <>{producto.precioVenta ? plata(producto.precioVenta) : sinPrecio}</>
  return (
    <span className="precio-liquidacion" title="En liquidación">
      <span className="chip chip-alerta" style={{ marginRight: 4 }}>
        LIQUIDACIÓN
      </span>
      {plata(liquidacion)}
      {producto.precioVenta ? (
        <s className="silencio" style={{ marginLeft: 4 }}>
          {plata(producto.precioVenta)}
        </s>
      ) : null}
    </span>
  )
}
