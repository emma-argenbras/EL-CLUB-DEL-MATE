import type { ResumenMes } from '../lib/calculos'
import { plata, porcentaje } from '../lib/formato'
import { loQueCubreElMargen, renglonesDelResultado } from '../lib/renglonesDelResultado'

/**
 * «Cómo se arma» del costo de lo vendido para abajo, igual en Por mes y en
 * Por año (18/12, COD-057): las comisiones (las guardadas y las estimadas),
 * el impuesto, los gastos fijos, el resultado, los retiros de los dueños y
 * la nota de los pagos a proveedores. Ver lib/renglonesDelResultado.ts.
 */
export default function ElResultado({ resumen, periodo }: { resumen: ResumenMes; periodo: 'mes' | 'año' }) {
  const elPeriodo = periodo === 'mes' ? 'El mes' : 'El año'
  return (
    <>
      {renglonesDelResultado(resumen, periodo).map((r) => (
        <div key={r.clave} className={r.tipo === 'resta' ? 'fila' : 'fila destacada'} aria-label={r.etiqueta.replace(/^− /, '')}>
          <span className="fila-etiqueta">{r.etiqueta}</span>
          {r.tipo === 'resta' ? (
            <span className="fila-valor negativo">−{plata(r.monto)}</span>
          ) : (
            <span className={r.monto >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'}>
              {plata(r.monto)}
              {r.clave === 'margen' && periodo === 'año' ? ` · ${porcentaje(resumen.margenContribucionPorcentual)}` : ''}
            </span>
          )}
        </div>
      ))}
      <p className="silencio" style={{ marginTop: 10 }}>
        {resumen.resultado >= 0
          ? `${elPeriodo} dio a favor: el margen alcanzó para cubrir ${loQueCubreElMargen(resumen)}.`
          : `${elPeriodo} dio en contra: faltaron ${plata(Math.abs(resumen.resultado))} para cubrir ${loQueCubreElMargen(resumen)}.`}
      </p>
      {resumen.retirosDuenos > 0 && (
        <div aria-label="Retiros de los dueños">
          <div className="fila">
            <span className="fila-etiqueta">− Retiros de los dueños</span>
            <span className="fila-valor negativo">−{plata(resumen.retirosDuenos)}</span>
          </div>
          <div className="fila destacada">
            <span className="fila-etiqueta">Lo que queda después de los retiros</span>
            <span className={resumen.despuesDeRetiros >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'}>
              {plata(resumen.despuesDeRetiros)}
            </span>
          </div>
          <p className="silencio" style={{ marginTop: 6 }}>
            Los retiros no son un gasto del negocio: es plata que se llevan los dueños. Por eso van abajo del
            resultado y no lo cambian.
          </p>
        </div>
      )}
      {resumen.pagosProveedores > 0 && (
        <p className="silencio" aria-label="Pagos a proveedores" style={{ marginTop: 6 }}>
          Pagos a proveedores {periodo === 'mes' ? 'del mes' : 'del año'}: {plata(resumen.pagosProveedores)}. No restan
          acá: la mercadería ya resta como costo de lo vendido, y restar también el pago la contaba dos veces. Se
          siguen viendo en Gastos y en la cuenta corriente de cada proveedor. Si alguno no es mercadería (un servicio,
          un flete aparte), pasalo a su categoría en Gastos para que reste.
        </p>
      )}
    </>
  )
}

/** Los avisos de las comisiones: cuántos cobros se estimaron, y cuántos no tienen con qué (COD-047, COD-058). */
export function AvisoDeComisiones({ resumen, periodo }: { resumen: ResumenMes; periodo: 'mes' | 'año' }) {
  const del = periodo === 'mes' ? 'del mes' : 'del año'
  return (
    <>
      {resumen.cobrosEstimados > 0 && (
        <div className="aviso aviso-ojo" aria-label="Comisiones estimadas">
          <strong>{resumen.cobrosEstimados}</strong>{' '}
          {resumen.cobrosEstimados === 1 ? `cobro con tarjeta ${del}` : `cobros con tarjeta ${del}`} no{' '}
          {resumen.cobrosEstimados === 1 ? 'guardó' : 'guardaron'} la comisión: se{' '}
          {resumen.cobrosEstimados === 1 ? 'estima' : 'estiman'} con el % que tiene hoy su plan (o su tarjeta), en
          «Comisiones estimadas de cobros viejos». Si el % cambió desde entonces, el número es aproximado.
        </div>
      )}
      {resumen.cobrosSinComision > 0 && (
        <div className="aviso aviso-ojo" aria-label="Cobros sin comisión">
          <strong>{resumen.cobrosSinComision}</strong>{' '}
          {resumen.cobrosSinComision === 1 ? `cobro con tarjeta ${del}` : `cobros con tarjeta ${del}`} por{' '}
          <strong>{plata(resumen.montoSinComision)}</strong>{' '}
          {resumen.cobrosSinComision === 1 ? 'no tiene' : 'no tienen'} la comisión cargada ni un % en su plan para
          estimarla: {resumen.cobrosSinComision === 1 ? 'no resta' : 'no restan'} nada, así que el resultado sale más
          alto que el real. Cargá el % de cada plan en Ajustes →
          Tarjetas y planes.
        </div>
      )}
    </>
  )
}
