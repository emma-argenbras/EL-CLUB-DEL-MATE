import { useState } from 'react'
import type { MedioPago } from '../db/db'
import {
  cuentaDelCobro,
  cuentaParaGuardar,
  cuentasParaElCobro,
  preguntaLaCuenta,
} from '../lib/cuentaDelCobro'
import type { Cuentas } from '../lib/useCuentas'

/**
 * A qué cuenta entra un cobro con QR o transferencia (9/12, COD-025).
 * Viene elegida la de Ajustes → «Dónde acredita cada cobro»; con los otros
 * medios no aparece.
 */
export function ElegirCuenta({
  id,
  medio,
  elegida,
  cuentas,
  onElegir,
}: {
  id: string
  medio: MedioPago
  /** La que eligió la persona; null mientras no tocó el selector. */
  elegida: string | null
  cuentas: Cuentas
  onElegir: (cuenta: string) => void
}) {
  if (!preguntaLaCuenta(medio)) return null
  const valor = cuentaParaGuardar(medio, elegida, cuentas.acreditaEn) ?? ''
  return (
    <div className="campo">
      <label htmlFor={id}>¿A qué cuenta entra?</label>
      <select id={id} value={valor} onChange={(e) => onElegir(e.target.value)}>
        {cuentasParaElCobro(cuentas.todas, valor).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
    </div>
  )
}

/**
 * El cobro en «Ventas del turno»: el medio y, con QR o transferencia, la
 * cuenta donde entró. Quien está al mando la toca y la corrige.
 */
export function ChipDelCobro({
  medio,
  texto,
  cuenta,
  cuentas,
  puedeCorregir,
  onCorregir,
}: {
  medio: MedioPago
  /** Lo que dice el chip antes de la cuenta: el medio, el plan, el monto. */
  texto: string
  /** La que guardó el cobro (null: ninguna, va la de Ajustes). */
  cuenta: string | null | undefined
  cuentas: Cuentas
  puedeCorregir: boolean
  onCorregir: (nueva: string) => void
}) {
  const [eligiendo, setEligiendo] = useState(false)
  const clase = medio === 'EFECTIVO' ? 'chip' : 'chip chip-banco'
  if (!preguntaLaCuenta(medio)) {
    return (
      <span className={clase} style={{ marginRight: 4 }}>
        {texto}
      </span>
    )
  }
  const actual = cuentaDelCobro({ medio, cuenta }, cuentas.acreditaEn)
  const conCuenta = actual ? `${texto} · ${cuentas.nombre(actual)}` : texto
  if (!puedeCorregir) {
    return (
      <span className={clase} style={{ marginRight: 4 }}>
        {conCuenta}
      </span>
    )
  }
  if (eligiendo) {
    return (
      <select
        aria-label={`A qué cuenta entró el cobro con ${medio}`}
        autoFocus
        value={actual}
        onBlur={() => setEligiendo(false)}
        onChange={(e) => {
          setEligiendo(false)
          if (e.target.value && e.target.value !== actual) onCorregir(e.target.value)
        }}
        style={{ padding: '2px 6px', fontSize: '0.78rem', width: 'auto', marginRight: 4 }}
      >
        {cuentasParaElCobro(cuentas.todas, actual).map((c) => (
          <option key={c.id} value={c.id}>
            {texto} · {c.nombre}
          </option>
        ))}
      </select>
    )
  }
  return (
    <button
      type="button"
      className={`${clase} chip-boton`}
      style={{ marginRight: 4 }}
      title="Cambiar la cuenta donde entró"
      onClick={() => setEligiendo(true)}
    >
      {conCuenta} ✎
    </button>
  )
}
