import type { Configuracion, MedioPago } from '../db/db'

/**
 * Las cuentas del negocio, editables (30/11, COD-008).
 *
 * Hasta ahora eran cuatro fijas: el cajón del turno, la caja grande, «el
 * banco» y Mercado Pago. En el local, el Banco Santander recibe las ventas
 * con débito y crédito, Mercado Pago las transferencias, el QR casi no se
 * usa, y se van a sumar más bancos. Además cada cuenta tiene un titular
 * (hoy Elena o Sandra): es lo que va a decir con qué CUIT se factura una
 * venta cobrada por un medio virtual (ver docs/propuestas/facturacion-arca.md).
 *
 * Lo cargado no se toca (decisión de Emmanuel del 30/11): cada movimiento
 * guarda el id de su cuenta, y los ids de siempre siguen iguales. «banco»
 * es la misma cuenta de antes; lo que cambia es el nombre que se ve
 * («Banco Santander»). Las cuentas nuevas tienen un id propio.
 *
 * Todo vive en un documento de `configuracion` (`ID_CUENTAS`), que viaja
 * por el servidor. Lo cambia quien está al mando, desde Ajustes. Ningún
 * número de cuenta ni CBU va acá: el nombre y el titular los carga quien
 * está al mando en la app.
 */

export const ID_CUENTAS = 'cuentas'

export type TipoDeCuenta = 'efectivo' | 'banco' | 'billetera'

export interface CuentaDelNegocio {
  id: string
  nombre: string
  tipo: TipoDeCuenta
  /** De quién es la cuenta (para la factura de lo que acredita ahí). */
  titular: string | null
  activa: boolean
  /**
   * Si paga el impuesto a los débitos y créditos sobre lo que entra
   * (18/12, COD-047): Reportes lo resta del resultado.
   */
  impuestoDebitosCreditos?: boolean
}

/** Las cuatro de siempre, con los ids que tiene guardados cada movimiento. */
export const CUENTAS_DE_SIEMPRE: readonly CuentaDelNegocio[] = [
  { id: 'cajon', nombre: 'Cajón del turno', tipo: 'efectivo', titular: null, activa: true },
  { id: 'cajaGrande', nombre: 'Caja grande', tipo: 'efectivo', titular: null, activa: true },
  { id: 'banco', nombre: 'Banco Santander', tipo: 'banco', titular: null, activa: true },
  { id: 'mercadoPago', nombre: 'Mercado Pago', tipo: 'billetera', titular: null, activa: true },
]

/** El cajón y la caja grande son la plata del local: no se apagan ni se renombran. */
export const CUENTAS_FIJAS = new Set(['cajon', 'cajaGrande'])

/** Los medios que acreditan en una cuenta que no es el cajón. */
export const MEDIOS_QUE_ACREDITAN: readonly Exclude<MedioPago, 'EFECTIVO'>[] = ['DEBITO', 'CREDITO', 'TRANSFERENCIA', 'QR']

export const ACREDITA_POR_DEFECTO: Record<Exclude<MedioPago, 'EFECTIVO'>, string> = {
  DEBITO: 'banco',
  CREDITO: 'banco',
  TRANSFERENCIA: 'mercadoPago',
  QR: 'mercadoPago',
}

/**
 * Las cuentas como están hoy: las de siempre con lo que se les cambió, y
 * las que se agregaron, en ese orden.
 */
export function cuentasDelNegocio(config: Pick<Configuracion, 'lista'> | null | undefined): CuentaDelNegocio[] {
  const guardadas = new Map((config?.lista ?? []).filter(esCuenta).map((c) => [c.id, c]))
  const deSiempre = CUENTAS_DE_SIEMPRE.map((base) => {
    const g = guardadas.get(base.id)
    if (!g) return { ...base }
    if (CUENTAS_FIJAS.has(base.id)) return { ...base, titular: g.titular ?? null }
    return {
      ...base,
      nombre: g.nombre.trim() || base.nombre,
      titular: g.titular ?? null,
      activa: g.activa !== false,
      ...(g.impuestoDebitosCreditos === true ? { impuestoDebitosCreditos: true } : {}),
    }
  })
  const nuevas = [...guardadas.values()]
    .filter((c) => !CUENTAS_DE_SIEMPRE.some((b) => b.id === c.id))
    .map((c) => ({ ...c, nombre: c.nombre.trim(), titular: c.titular ?? null, activa: c.activa !== false }))
  return [...deSiempre, ...nuevas]
}

function esCuenta(c: unknown): c is CuentaDelNegocio {
  const x = c as CuentaDelNegocio | null
  return !!x && typeof x.id === 'string' && x.id !== '' && typeof x.nombre === 'string'
}

/** Las cuentas que pagan el impuesto a los débitos y créditos (COD-047). */
export function cuentasConImpuesto(cuentas: CuentaDelNegocio[]): Set<string> {
  return new Set(cuentas.filter((c) => c.tipo !== 'efectivo' && c.impuestoDebitosCreditos === true).map((c) => c.id))
}

/** El nombre que se ve de una cuenta; el id tal cual si no se la conoce. */
export function nombreDeCuenta(id: string | null | undefined, cuentas: CuentaDelNegocio[]): string {
  if (!id) return ''
  return cuentas.find((c) => c.id === id)?.nombre ?? id
}

/**
 * Las que se ofrecen para elegir: las activas, y la que ya tenía elegida
 * lo que se está editando aunque se haya apagado (si no, el selector la
 * pierde y la cambia sin que nadie lo decida).
 */
export function cuentasParaElegir(cuentas: CuentaDelNegocio[], yaElegida?: string | null): CuentaDelNegocio[] {
  return cuentas.filter((c) => c.activa || c.id === yaElegida)
}

/** Dónde acredita cada medio que no es efectivo. Si la elegida no existe o está apagada, la de siempre. */
export function dondeAcredita(
  config: Pick<Configuracion, 'acreditaEn'> | null | undefined,
  cuentas: CuentaDelNegocio[],
): Record<Exclude<MedioPago, 'EFECTIVO'>, string> {
  const r = { ...ACREDITA_POR_DEFECTO }
  for (const medio of MEDIOS_QUE_ACREDITAN) {
    const elegida = config?.acreditaEn?.[medio]
    const cuenta = cuentas.find((c) => c.id === elegida)
    if (cuenta && cuenta.activa && cuenta.tipo !== 'efectivo') r[medio] = cuenta.id
  }
  return r
}

/** Por qué no se puede guardar la lista, o null si se puede. */
export function problemaDeLasCuentas(cuentas: CuentaDelNegocio[]): string | null {
  const nombres = new Set<string>()
  for (const c of cuentas) {
    const n = c.nombre.trim().toLowerCase()
    if (!n) return 'Hay una cuenta sin nombre.'
    if (nombres.has(n)) return `Hay dos cuentas que se llaman «${c.nombre.trim()}».`
    nombres.add(n)
  }
  return null
}
