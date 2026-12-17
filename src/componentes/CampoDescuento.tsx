/**
 * El porcentaje de descuento de un cobro (18/12, COD-051). Viene el de
 * Ajustes, que también es el tope: quien cobra lo puede bajar, o poner 0
 * para cobrar sin descuento; pasarlo, solo quien está al mando. La cuenta
 * está en lib/descuentoEfectivo.ts (porcentajeDelCobro).
 */
export default function CampoDescuento({
  id,
  nombre,
  tope,
  texto,
  onCambiar,
  alMando,
  problema,
}: {
  id: string
  /** «Descuento efectivo». */
  nombre: string
  /** El de Ajustes. */
  tope: number
  /** Lo escrito; null si no se tocó (vale el de Ajustes). */
  texto: string | null
  onCambiar: (texto: string) => void
  alMando: boolean
  problema: string | null
}) {
  return (
    <div className="campo" aria-label="Descuento del cobro" style={{ margin: '8px 0' }}>
      <label htmlFor={id}>{nombre} (%)</label>
      <input
        id={id}
        inputMode="decimal"
        style={{ maxWidth: 120 }}
        value={texto ?? String(tope)}
        onChange={(e) => onCambiar(e.target.value)}
      />
      <div className="item-sub">
        Viene el de Ajustes ({tope} %). Se puede bajar, o poner 0 para cobrar sin descuento
        {alMando ? '.' : `; más de ${tope} %, solo quien está al mando.`}
      </div>
      {problema && <div className="item-sub negativo">{problema}</div>}
    </div>
  )
}
