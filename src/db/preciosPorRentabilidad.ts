import { conMotivo, db } from './db'
import { costoDesactualizado, precioSugerido } from '../lib/calculos'
import type { Bolsa } from '../lib/bolsa'
import { hoyISO } from '../lib/formato'

/**
 * Aplica los precios de venta por rentabilidad (16/12, COD-035; la cuenta
 * en lib/preciosPorRentabilidad.ts). Escribe en muchos productos de una:
 * la pantalla pregunta antes con los números, y todo queda en el historial
 * con un solo motivo. Cada precio se vuelve a calcular con el producto como
 * está en ese momento: si alguien cambió un costo mientras se miraba la
 * lista, se usa el costo nuevo, y lo que ya no corresponde se saltea.
 */
export async function aplicarPreciosPorRentabilidad(datos: {
  codigos: string[]
  rentabilidad: number
  bolsa: Bolsa
  tambienBajar: boolean
  motivo: string
}): Promise<number> {
  if (!(datos.rentabilidad > 0)) throw new Error('Falta la rentabilidad.')
  let hechos = 0
  const hoy = hoyISO()
  await conMotivo(datos.motivo, () =>
    db.transaction('rw', db.productos, async () => {
      hechos = 0
      for (const codigo of datos.codigos) {
        const p = await db.productos.get(codigo)
        if (!p || p.archivado || p.activo === false || p.descontinuado || costoDesactualizado(p)) continue
        const nuevo = precioSugerido({ ...p, rentabilidad: datos.rentabilidad }, datos.bolsa)
        if (nuevo === null) continue
        const actual = p.precioVenta && p.precioVenta > 0 ? p.precioVenta : null
        if (actual !== null && (nuevo === actual || (nuevo < actual && !datos.tambienBajar))) continue
        await db.productos.update(codigo, { rentabilidad: datos.rentabilidad, precioVenta: nuevo, fechaPrecioVenta: hoy })
        hechos++
      }
    }),
  )
  return hechos
}
