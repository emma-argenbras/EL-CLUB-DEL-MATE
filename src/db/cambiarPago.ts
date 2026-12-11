import { conMotivo, db, type Venta } from './db'
import { cobrosParaGuardar, medioPrincipal, necesitaPagos, repartirPagos } from './ticket'
import { cargarPlanesDeTarjeta } from './tarjetas'
import { problemaDelCambio, type CobroEditable } from '../lib/cambiarPago'

/**
 * Cambia cómo se pagó una venta o un ticket entero ya cargados (11/12,
 * COD-028): reparte los cobros nuevos entre los renglones igual que al
 * cobrar un ticket, y deja el medio principal de cada uno. No cambia los
 * productos, los precios ni el total. Queda en el historial con su motivo.
 * Devuelve cuántos renglones cambió.
 */
export async function cambiarComoSePago(
  filas: Pick<Venta, 'id'>[],
  nuevos: CobroEditable[],
  motivo: string,
): Promise<number> {
  // La lista de planes guardada, antes de mirar los cobros (COD-007).
  await cargarPlanesDeTarjeta()
  return conMotivo(motivo, () =>
    db.transaction('rw', db.ventas, async () => {
      // Se leen al momento: lo que muestra la pantalla puede estar atrasado.
      const actuales = (await db.ventas.bulkGet(filas.map((f) => f.id))).filter((v): v is Venta => Boolean(v))
      if (actuales.length !== filas.length) throw new Error('La venta cambió mientras tanto: volvé a abrirla.')
      const problema = problemaDelCambio(actuales, nuevos)
      if (problema) throw new Error(problema)
      const cobros = cobrosParaGuardar(nuevos.map((c) => ({ medio: c.medio, monto: c.monto, planId: c.planId, cuenta: c.cuenta })))
      const partes = repartirPagos(
        actuales.map((v) => v.total),
        cobros,
      )
      let cuantos = 0
      for (const [i, v] of actuales.entries()) {
        const suyas = partes.at(i) ?? []
        await db.ventas.update(v.id, {
          medioPago: medioPrincipal(suyas, nuevos[0].medio),
          pagos: necesitaPagos(suyas) ? suyas : null,
        })
        cuantos++
      }
      return cuantos
    }),
  )
}
