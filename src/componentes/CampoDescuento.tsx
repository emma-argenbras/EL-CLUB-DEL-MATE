import CampoPlata from './CampoPlata'
import { plata } from '../lib/formato'
import { textoDelPct, type CobroConDescuento, type EscritoDelDescuento } from '../lib/descuentoEfectivo'

/**
 * El descuento de un cobro (18/12, COD-051; el total para redondear desde
 * el 19/12, COD-062). Viene el % del medio, que también es el tope: quien
 * cobra lo puede bajar, o poner 0 para cobrar sin descuento, o escribir el
 * total que cobra («por cuestiones de cambio redondeamos») y la app saca
 * el % exacto; pasar el tope, solo quien está al mando. Para redondear,
 * quien no está al mando puede bajar hasta el «redondeo permitido» de
 * Ajustes (COD-068). En un pago mixto con % distintos, el tope es lo que
 * da cada medio con el suyo. La cuenta está en lib/descuentoEfectivo.ts
 * (cobroConDescuento).
 */
export default function CampoDescuento({
  id,
  nombre,
  cobro,
  escrito,
  onCambiar,
  alMando,
  queEs = 'el total a cobrar',
}: {
  id: string
  /** «Descuento efectivo». */
  nombre: string
  cobro: Pick<CobroConDescuento<unknown>, 'tope' | 'pct' | 'redondeadoA' | 'conElTope' | 'minimo' | 'deLista' | 'problema' | 'mixto'>
  escrito: EscritoDelDescuento
  onCambiar: (escrito: EscritoDelDescuento) => void
  alMando: boolean
  /** Qué se escribe en el segundo campo: en un cambio, la diferencia. */
  queEs?: string
}) {
  const { tope, redondeadoA } = cobro
  const pctEnElCampo = redondeadoA !== null ? textoDelPct(cobro.pct) : (escrito.pct ?? textoDelPct(tope))
  return (
    <div className="campo" aria-label="Descuento del cobro" style={{ margin: '8px 0' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <div>
          <label htmlFor={id}>{nombre} (%)</label>
          <input
            id={id}
            inputMode="decimal"
            style={{ maxWidth: 120 }}
            value={pctEnElCampo}
            onChange={(e) => onCambiar({ pct: e.target.value, total: null })}
          />
        </div>
        <div>
          <label htmlFor={`${id}-total`}>O {queEs}, para redondear</label>
          <CampoPlata
            id={`${id}-total`}
            style={{ maxWidth: 160 }}
            value={escrito.total ?? ''}
            placeholder={plata(cobro.conElTope)}
            onChange={(texto) => onCambiar({ pct: null, total: texto })}
          />
        </div>
      </div>
      {redondeadoA !== null && (
        <div className="item-sub" aria-label="Redondeado">
          <strong>Redondeado a {plata(redondeadoA)}</strong>: {textoDelPct(cobro.pct)} % de descuento.
        </div>
      )}
      <div className="item-sub">
        {cobro.mixto ? `Viene lo que da cada medio con su % (${textoDelPct(tope)} % en total)` : `Viene el del medio (${textoDelPct(tope)} %)`}. Se
        puede bajar, o poner 0 para cobrar sin descuento, o escribir {queEs} para redondear: entre {plata(cobro.minimo)}
        {cobro.minimo < cobro.conElTope ? ` (con el redondeo permitido de ${plata(cobro.conElTope - cobro.minimo)})` : ''} y{' '}
        {plata(cobro.deLista)}
        {alMando ? '; menos también, porque estás al mando.' : '; menos, solo quien está al mando.'}
      </div>
      {cobro.problema && <div className="item-sub negativo">{cobro.problema}</div>}
    </div>
  )
}
