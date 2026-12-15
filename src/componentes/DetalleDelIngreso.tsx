import type { MovimientoProveedor } from '../db/db'
import { ETIQUETA_CRITERIO } from '../db/ingresoMercaderia'
import { costoDelRenglon } from '../lib/corregirIngreso'
import { plata } from '../lib/formato'

/**
 * Qué llegó en un ingreso de mercadería (15/12, COD-033): cada producto con
 * su cantidad y su costo, el flete y las notas. Se abre desde «Ingresos de
 * mercadería recientes» sin entrar a la cuenta del proveedor.
 */
export default function DetalleDelIngreso({ compra }: { compra: MovimientoProveedor }) {
  const items = compra.items ?? []
  return (
    <div className="detalle-ingreso" aria-label="Detalle del ingreso">
      {items.length === 0 ? (
        <p className="silencio" style={{ margin: 0 }}>
          Esta compra no tiene el detalle de los productos (se cargó antes de que existiera).
        </p>
      ) : (
        <ul className="detalle-ticket">
          {items.map((it, i) => (
            <li key={`${it.codigo}-${i}`}>
              <span>
                {it.descripcion} <span className="silencio">· {it.codigo}</span>
              </span>
              <span className="numero">
                {it.cantidad} × {plata(it.costoUnitario)}
                {it.costoConFlete != null && it.costoConFlete !== it.costoUnitario && (
                  <span className="silencio"> (con flete {plata(costoDelRenglon(it))})</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {compra.flete && compra.flete.monto > 0 && (
        <p className="silencio" style={{ margin: '4px 0 0' }}>
          Flete {plata(compra.flete.monto)}
          {compra.flete.transportista ? ` (${compra.flete.transportista})` : ''}, repartido{' '}
          {ETIQUETA_CRITERIO[compra.flete.criterio].toLowerCase()}, en el costo.
        </p>
      )}
      {compra.notas && (
        <p className="silencio" style={{ margin: '4px 0 0' }}>
          Notas: {compra.notas}
        </p>
      )}
    </div>
  )
}
