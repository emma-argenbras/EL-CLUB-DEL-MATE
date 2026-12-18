import { mesActualISO, mesLindo, plata } from '../lib/formato'
import type { DeudaAHoy as LaDeuda } from '../lib/sueldos'

/**
 * Lo que se le debe a una persona a hoy, con el detalle por mes plegado
 * (18/12, COD-056). Lo usan Sueldos (para cada una) y Mi sueldo (para quien
 * entra). `quien`: «se le debe» o «te deben».
 */
export default function DeudaAHoy({ deuda, nombre, paraMi = false }: { deuda: LaDeuda; nombre?: string; paraMi?: boolean }) {
  const mesDeHoy = mesActualISO()
  const etiqueta =
    deuda.total > 0
      ? paraMi
        ? 'A hoy te deben'
        : 'A hoy se le debe'
      : deuda.total < 0
        ? paraMi
          ? 'A hoy cobraste de más'
          : 'A hoy cobró de más'
        : 'A hoy, al día'
  return (
    <div aria-label={nombre ? `Deuda a hoy de ${nombre}` : 'Deuda a hoy'}>
      <div className="fila destacada">
        <span className="fila-etiqueta">
          {nombre ? <strong>{nombre}</strong> : null}
          {nombre ? ' · ' : ''}
          {etiqueta}
        </span>
        <span className="fila-valor">{deuda.total === 0 ? '—' : plata(Math.abs(deuda.total))}</span>
      </div>
      {deuda.meses.length > 0 && (
        <details>
          <summary className="silencio">Mes por mes</summary>
          <p className="item-sub" style={{ margin: '4px 0' }}>
            {deuda.meses
              .map(
                (m) =>
                  `${mesLindo(m.mes).split(' ')[0].toLowerCase()}${m.mes === mesDeHoy ? ' a hoy' : ''} ${
                    m.saldo < 0 ? `cobró de más ${plata(-m.saldo)}` : plata(m.saldo)
                  }`,
              )
              .join(' · ')}
          </p>
        </details>
      )}
      {deuda.quedanEsteMes > 0 && (
        <p className="silencio" style={{ margin: '2px 0 6px' }}>
          De los sábados que vienen este mes: {plata(deuda.quedanEsteMes)} (todavía no corresponde).
        </p>
      )}
    </div>
  )
}
