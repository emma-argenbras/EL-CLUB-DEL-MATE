import type { Producto } from '../db/db'
import { costoDesactualizado, precioSugerido } from './calculos'
import type { Bolsa } from './bolsa'
import { plata } from './formato'

/**
 * Actualizar los precios de venta por rentabilidad (16/12, COD-035).
 *
 * Los dueños fijaron una rentabilidad objetivo para todo el catálogo, y
 * hasta ahora se cambiaba producto por producto. Esta herramienta pone la
 * rentabilidad elegida y el precio que pide, con la misma cuenta del precio
 * sugerido de siempre: costo × (1 + rentabilidad) + bolsa de regalo SIN
 * margen (COD-001, opción B), redondeado para arriba a la centena.
 *
 * El número no está en el código (el repo es público y es un margen del
 * negocio): lo escribe quien la usa.
 *
 * Reglas, para no romper precios que están bien:
 * - De entrada SOLO SUBE. El que ya está por encima del precio nuevo queda
 *   como está, salvo que se tilde «también bajar».
 * - Quedan afuera, y se listan aparte: sin costo, con el costo viejo (hay
 *   que actualizarlo primero, si no el precio nuevo sale de un costo que ya
 *   no es), descontinuados (se están liquidando) y archivados.
 * - No toca los que ya están justo en el precio nuevo.
 */

export interface CambioDePrecio {
  codigo: string
  descripcion: string
  proveedorId: string | null
  costo: number
  /** El precio de venta de hoy; null si no tiene. */
  actual: number | null
  nuevo: number
}

export interface PlanDePrecios {
  suben: CambioDePrecio[]
  bajarian: CambioDePrecio[]
  /** Ya están en el precio nuevo: no se tocan. */
  iguales: number
  afuera: {
    sinCosto: Producto[]
    costoViejo: Producto[]
    descontinuados: Producto[]
    archivados: Producto[]
  }
}

/** La rentabilidad que se escribe (en %) como la guarda el producto (fracción). Null si no sirve. */
export function rentabilidadDelCampo(porcentaje: number | null | undefined): number | null {
  if (porcentaje == null || !Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 1000) return null
  return Math.round(porcentaje * 100) / 10000
}

/** Lo que pasaría con cada producto elegido, antes de tocar nada. */
export function planDePrecios(productos: Producto[], rentabilidad: number, bolsa: Bolsa = 0): PlanDePrecios {
  const plan: PlanDePrecios = {
    suben: [],
    bajarian: [],
    iguales: 0,
    afuera: { sinCosto: [], costoViejo: [], descontinuados: [], archivados: [] },
  }
  for (const p of productos) {
    if (p.archivado || p.activo === false) {
      plan.afuera.archivados.push(p)
      continue
    }
    if (p.descontinuado) {
      plan.afuera.descontinuados.push(p)
      continue
    }
    if (!p.precioCompra || p.precioCompra <= 0) {
      plan.afuera.sinCosto.push(p)
      continue
    }
    if (costoDesactualizado(p)) {
      plan.afuera.costoViejo.push(p)
      continue
    }
    const nuevo = precioSugerido({ ...p, rentabilidad }, bolsa)
    if (nuevo === null) {
      plan.afuera.sinCosto.push(p)
      continue
    }
    const actual = p.precioVenta && p.precioVenta > 0 ? p.precioVenta : null
    const cambio: CambioDePrecio = {
      codigo: p.codigo,
      descripcion: p.descripcion,
      proveedorId: p.proveedorId ?? null,
      costo: p.precioCompra,
      actual,
      nuevo,
    }
    if (actual === null || nuevo > actual) plan.suben.push(cambio)
    else if (nuevo < actual) plan.bajarian.push(cambio)
    else plan.iguales += 1
  }
  return plan
}

/** Los que se tocan al aplicar: los que suben, y los que bajan solo si se tildó «también bajar». */
export function cambiosAAplicar(plan: PlanDePrecios, tambienBajar: boolean): CambioDePrecio[] {
  return tambienBajar ? [...plan.suben, ...plan.bajarian] : plan.suben
}

export function cuantosAfuera(plan: PlanDePrecios): number {
  const a = plan.afuera
  return a.sinCosto.length + a.costoViejo.length + a.descontinuados.length + a.archivados.length
}

const productos = (n: number) => `${n} ${n === 1 ? 'producto' : 'productos'}`

/** El historial agrupado: «Rentabilidad 120%: 340 productos». */
export function motivoDePrecios(porcentaje: number, n: number): string {
  return `Rentabilidad ${porcentaje}%: ${productos(n)}`
}

/** La pregunta antes de aplicar, con los números. */
export function preguntaDePrecios(plan: PlanDePrecios, porcentaje: number, tambienBajar: boolean): string {
  const lista = cambiosAAplicar(plan, tambienBajar)
  const ejemplo = [...lista].sort((a, b) => b.nuevo - a.nuevo)[0]
  const partes = [
    `Vas a cambiar el precio de venta de ${productos(lista.length)}, con rentabilidad ${porcentaje}% (costo × ${(1 + porcentaje / 100).toLocaleString('es-AR')} + la bolsa).`,
    `Suben ${plan.suben.length}.` +
      (tambienBajar
        ? ` Bajan ${plan.bajarian.length} (tildaste «también bajar»).`
        : plan.bajarian.length > 0
          ? ` ${plan.bajarian.length === 1 ? 'Queda igual 1 que ya está más caro' : `Quedan igual ${plan.bajarian.length} que ya están más caros`}.`
          : ''),
  ]
  if (ejemplo) {
    partes.push(
      `Por ejemplo, ${ejemplo.descripcion}: de ${ejemplo.actual !== null ? plata(ejemplo.actual) : 'sin precio'} a ${plata(ejemplo.nuevo)}.`,
    )
  }
  const afuera = cuantosAfuera(plan)
  if (afuera > 0) partes.push(`Quedan afuera ${productos(afuera)} (sin costo, con el costo viejo, descontinuados o archivados).`)
  partes.push(`Queda en el historial como «${motivoDePrecios(porcentaje, lista.length)}». No se deshace de una: habría que corregir cada precio a mano.`)
  return partes.join('\n\n')
}
