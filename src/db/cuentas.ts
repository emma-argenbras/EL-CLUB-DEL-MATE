import { db } from './db'
import { ID_CUENTAS, problemaDeLasCuentas, type CuentaDelNegocio } from '../lib/cuentas'
import type { MedioPago } from './db'

/**
 * Guarda la lista de cuentas y dónde acredita cada medio (30/11, COD-008).
 * Lo hace quien está al mando, desde Ajustes; queda en el historial. No
 * toca ningún movimiento: lo cargado guarda el id de su cuenta.
 */
export async function guardarCuentas(lista: CuentaDelNegocio[], acreditaEn: Partial<Record<MedioPago, string>>): Promise<void> {
  const problema = problemaDeLasCuentas(lista)
  if (problema) throw new Error(problema)
  const limpia = lista.map((c) => ({
    id: c.id,
    nombre: c.nombre.trim(),
    tipo: c.tipo,
    titular: c.titular?.trim() || null,
    activa: c.activa,
    // El impuesto a los débitos y créditos (COD-047): solo si se marcó.
    ...(c.tipo !== 'efectivo' && c.impuestoDebitosCreditos ? { impuestoDebitosCreditos: true } : {}),
  }))
  await db.transaction('rw', db.configuracion, async () => {
    if (await db.configuracion.get(ID_CUENTAS)) await db.configuracion.update(ID_CUENTAS, { lista: limpia, acreditaEn })
    else await db.configuracion.add({ id: ID_CUENTAS, lista: limpia, acreditaEn })
  })
}
