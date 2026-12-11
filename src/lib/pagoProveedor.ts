import { cuentasParaElegir, type CuentaDelNegocio } from './cuentas'

/**
 * De dónde sale la plata de un pago a un proveedor (11/12, COD-029).
 *
 * «Registrar pago» venía con la caja grande elegida. Sandra pagó con plata
 * del cajón, lo dejó así, y el turno cerró con faltante: el pago no se
 * descontó del efectivo que tenía que haber. Ahora no viene ninguna
 * elegida, y con un turno abierto el cajón aparece primero.
 */

/** Las cuentas para elegir: con un turno abierto, el cajón primero; sin turno, el cajón al final (no se puede elegir). */
export function cuentasParaElPago(
  todas: CuentaDelNegocio[],
  hayTurnoAbierto: boolean,
  yaElegida?: string | null,
): CuentaDelNegocio[] {
  const lista = cuentasParaElegir(todas, yaElegida)
  const cajon = lista.filter((c) => c.id === 'cajon')
  const resto = lista.filter((c) => c.id !== 'cajon')
  return hayTurnoAbierto ? [...cajon, ...resto] : [...resto, ...cajon]
}

/** Qué caja descuenta, para el texto de abajo del selector. */
export function queDescuenta(cuenta: string, nombre: (id: string) => string): string {
  if (!cuenta) return 'Elegí de dónde salió la plata: esa es la caja o la cuenta que se descuenta.'
  if (cuenta === 'cajon') return 'Se descuenta del efectivo que tiene que haber en el cajón del turno abierto, así el cierre da bien.'
  if (cuenta === 'cajaGrande')
    return 'Se descuenta de la caja grande. No toca el cajón del turno: si pagaste con plata del cajón, elegí «Cajón del turno».'
  return `No toca ninguna caja: queda con la cuenta de ${nombre(cuenta)}, para conciliarla con su resumen.`
}

/** Por qué no se puede guardar el pago, o null si se puede. */
export function problemaDelPago(monto: number | null, cuenta: string, hayTurnoAbierto: boolean): string | null {
  if (!monto || monto <= 0) return 'Cargá un monto válido.'
  if (!cuenta) return 'Elegí de dónde salió la plata.'
  if (cuenta === 'cajon' && !hayTurnoAbierto) return 'No hay ningún turno abierto, así que la plata no puede salir del cajón.'
  return null
}
