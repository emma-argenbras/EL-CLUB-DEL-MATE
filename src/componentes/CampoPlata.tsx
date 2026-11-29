import { forwardRef, useState, type InputHTMLAttributes } from 'react'
import { plataDelCampo } from '../lib/formato'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string
  onChange: (texto: string) => void
}

/**
 * Un campo donde se escribe plata (28/11, COD-010).
 *
 * Mientras se escribe muestra lo que se escribe, tal cual; al salir del
 * campo se ve en pesos argentinos: «$ 1.234.567», o «$ 1.234,56» con
 * centavos. Al entrar, el número queda seleccionado. Lo que se guarda no
 * cambia: el valor sigue siendo el texto escrito, y cada pantalla lo lee
 * como siempre (`leerNumero`).
 */
const CampoPlata = forwardRef<HTMLInputElement, Props>(function CampoPlata(
  { value, onChange, onFocus, onBlur, inputMode, ...resto },
  ref,
) {
  const [escribiendo, setEscribiendo] = useState(false)
  return (
    <input
      {...resto}
      ref={ref}
      type="text"
      inputMode={inputMode ?? 'decimal'}
      value={escribiendo ? value : plataDelCampo(value)}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => {
        setEscribiendo(true)
        // Al entrar, el texto cambia de «$ 2.000» a «2000» y el navegador
        // pierde lo que tenía seleccionado: lo que se escribía se agregaba
        // al final («20001500»). Se selecciona el número entero, así
        // escribir lo reemplaza, como en cualquier campo de monto.
        const campo = e.currentTarget
        requestAnimationFrame(() => {
          if (document.activeElement === campo) campo.select()
        })
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setEscribiendo(false)
        onBlur?.(e)
      }}
    />
  )
})

export default CampoPlata
