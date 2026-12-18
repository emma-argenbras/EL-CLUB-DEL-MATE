import { cuentaParaElSueldo, TIPOS_DE_PAGO_SUELDO, type TipoDePagoSueldo } from '../lib/sueldos'

/**
 * «¿Qué es?» en un pago de sueldo (18/12, COD-061): sueldo, adelanto,
 * aguinaldo u otro extra. El aguinaldo y los extras van aparte y no bajan
 * lo que se le debe del sueldo. Si la descripción dice «aguinaldo» o
 * «SAC», viene propuesto; se cambia igual.
 */
export default function CampoQueEsElPago({
  id,
  valor,
  propuesto,
  onCambiar,
}: {
  id: string
  valor: TipoDePagoSueldo
  /** Si el valor lo propuso la app por lo que dice la descripción. */
  propuesto: boolean
  onCambiar: (tipo: TipoDePagoSueldo) => void
}) {
  const aparte = !cuentaParaElSueldo({ tipoSueldo: valor })
  return (
    <div className="campo">
      <label htmlFor={id}>¿Qué es?</label>
      <select id={id} value={valor} onChange={(e) => onCambiar(e.target.value as TipoDePagoSueldo)}>
        {TIPOS_DE_PAGO_SUELDO.map((t) => (
          <option key={t.id} value={t.id}>
            {t.nombre}
          </option>
        ))}
      </select>
      <p className="silencio" style={{ marginTop: 4 }}>
        {propuesto ? 'Lo propone la app por lo que dice la descripción. ' : ''}
        {aparte
          ? 'Va aparte: no baja lo que se le debe del sueldo. En Reportes sigue siendo un gasto de sueldos.'
          : 'Cuenta para lo acordado: baja lo que se le debe.'}
      </p>
    </div>
  )
}
