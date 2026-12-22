import { cobrosDe, esRecargo, type Jornada, type MedioPago, type PagoDeVenta, type Venta } from '../db/db'
import { cuentaDelCobro } from './cuentaDelCobro'
import { detalleDelCobro } from './detalleDelTicket'

/**
 * Los cobros que entraron en una cuenta, uno por uno (22/12, COD-067).
 *
 * Sandra preguntó: «¿puedo tirar un listado de las ventas de diciembre que
 * se hayan vendido con Macro para saber qué facturar?». La Caja virtual da
 * el total por medio y por cuenta, pero no el detalle. Esto lo da, con la
 * misma regla que la Caja virtual (cuentaDelCobro):
 * - QR y transferencia, en la cuenta elegida al cobrar;
 * - tarjeta, en la de su plan;
 * - lo que no guardó cuenta (lo de antes del 9/12, o un plan sin cuenta),
 *   en la de Ajustes → «Dónde acredita cada cobro». Esos van marcados: no
 *   se sabe dónde entraron de verdad.
 *
 * Un ticket es una fila. Si se pagó con más de un medio, va solo la parte
 * de esta cuenta. Un cambio de producto también es una fila, con la
 * diferencia que se cobró (o se devolvió) por esta cuenta. El efectivo no
 * entra nunca: no acredita en una cuenta. Solo lectura.
 */

export interface CobroDeLaCuenta {
  /** El ticket, el cambio o el renglón suelto. */
  clave: string
  fecha: string
  hora: string
  /** 'M' o 'T', del turno; null si el turno no está en este aparato. */
  turno: string | null
  /** Lo que se vendió, en criollo («2 × MATE…»), sin el recargo de tarjeta. */
  productos: string[]
  /** Cómo se cobró la parte de esta cuenta («QR», «Consumax 3 pagos»…). */
  medios: string[]
  /** Lo que entró en esta cuenta. En un cambio con devolución, negativo. */
  monto: number
  /** Lo cobrado en todo el ticket, con todos los medios. */
  totalDelTicket: number
  /** Si una parte se cobró por otro medio o en otra cuenta. */
  conOtrosMedios: boolean
  /** Si algo de la parte de esta cuenta no guardó la cuenta: va a la de Ajustes. */
  sinCuentaElegida: boolean
  esCambio: boolean
}

export interface ListadoDeLaCuenta {
  filas: CobroDeLaCuenta[]
  total: number
  /** Cuántas filas tienen algo sin cuenta elegida. */
  sinCuentaElegida: number
}

const redondo = (n: number) => Math.round(n * 100) / 100

const NOMBRE: Record<MedioPago, string> = {
  EFECTIVO: 'Efectivo',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  TRANSFERENCIA: 'Transferencia',
  QR: 'QR',
}

/** Cómo se cobró, en criollo: con tarjeta, la tarjeta y el plan como se guardaron («Consumax 3 pagos»). */
export function nombreDelCobro(c: Pick<PagoDeVenta, 'medio' | 'tarjeta' | 'plan'>): string {
  return detalleDelCobro(c) ?? NOMBRE[c.medio]
}

export function cobrosDeLaCuenta(
  ventas: Venta[],
  cuenta: string,
  acreditaEn: Partial<Record<MedioPago, string>>,
  turnos: Map<string, Pick<Jornada, 'turno'>> = new Map(),
): ListadoDeLaCuenta {
  const grupos = new Map<string, Venta[]>()
  for (const v of ventas) {
    const clave = v.ticketId || v.cambioId || v.id
    const g = grupos.get(clave)
    if (g) g.push(v)
    else grupos.set(clave, [v])
  }

  const filas: CobroDeLaCuenta[] = []
  for (const [clave, renglones] of grupos) {
    let monto = 0
    let total = 0
    let deEsta = 0
    let otros = false
    let sinCuenta = false
    const medios = new Set<string>()
    for (const v of renglones) {
      for (const c of cobrosDe(v)) {
        total += c.monto
        if (c.medio !== 'EFECTIVO' && cuentaDelCobro(c, acreditaEn) === cuenta) {
          monto += c.monto
          deEsta++
          medios.add(nombreDelCobro(c))
          if (!c.cuenta) sinCuenta = true
        } else if (c.monto !== 0) {
          otros = true
        }
      }
    }
    if (deEsta === 0) continue
    // Los renglones de un ticket o de un cambio comparten fecha, hora y turno.
    const primero = renglones[0]
    filas.push({
      clave,
      fecha: primero.fecha,
      hora: primero.hora,
      turno: turnos.get(primero.jornadaId)?.turno ?? null,
      productos: renglones
        .filter((v) => !esRecargo(v))
        .map((v) => `${v.cambio === 'vuelve' ? 'Vuelve: ' : v.cambio === 'lleva' ? 'Se lleva: ' : ''}${Math.abs(v.cantidad)} × ${v.descripcion}`),
      medios: [...medios],
      monto: redondo(monto),
      totalDelTicket: redondo(total),
      conOtrosMedios: otros,
      sinCuentaElegida: sinCuenta,
      esCambio: renglones.some((v) => v.cambioId),
    })
  }

  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || '').localeCompare(b.hora || ''))
  return {
    filas,
    total: redondo(filas.reduce((s, f) => s + f.monto, 0)),
    sinCuentaElegida: filas.filter((f) => f.sinCuentaElegida).length,
  }
}

/** Un número para la planilla: con coma decimal, como lo lee una planilla en castellano. */
function numeroCsv(n: number): string {
  return String(redondo(n)).replace('.', ',')
}

function celda(texto: string): string {
  return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

/**
 * El listado para bajar y abrir en una planilla: separado por punto y coma
 * y con coma decimal, que es como lo abre Excel en castellano. Al final, el
 * total.
 */
export function listadoCsv(listado: ListadoDeLaCuenta, nombreCuenta: string, titular: string | null): string {
  const cabecera = [
    'fecha', 'hora', 'turno', 'productos', 'como_se_cobro', 'en_esta_cuenta', 'total_del_ticket',
    'otros_medios', 'cuenta_elegida',
  ]
  const filas = listado.filas.map((f) =>
    [
      f.fecha,
      f.hora,
      f.turno === 'M' ? 'mañana' : f.turno === 'T' ? 'tarde' : '',
      celda(f.productos.join(' + ')),
      celda(f.medios.join(' + ')),
      numeroCsv(f.monto),
      numeroCsv(f.totalDelTicket),
      f.conOtrosMedios ? 'sí' : 'no',
      f.sinCuentaElegida ? 'no: la de Ajustes' : 'sí',
    ].join(';'),
  )
  const pie = ['', '', '', celda(`Total en ${nombreCuenta}${titular ? ` (${titular})` : ''}`), '', numeroCsv(listado.total), '', '', ''].join(';')
  return [cabecera.join(';'), ...filas, pie].join('\n')
}
