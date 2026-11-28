/**
 * Los avisos de la pantalla de Productos, resumidos en una línea (28/11).
 *
 * Estaban arriba del buscador, para todos: quien atiende el mostrador
 * tenía que bajar para llegar a buscar un producto (pedido de Sandra,
 * 25/11). Ahora el buscador va primero, los avisos los ve solo quien está
 * al mando, y vienen plegados en una línea que se abre.
 */

/** Cuántos productos tiene cada aviso. */
export interface ConteoAvisos {
  bajoCosto: number
  costoSospechoso: number
  repetidos: number
  sinPrecio: number
  stockNegativo: number
  precioAtrasado: number
  sinStock: number
  precioViejo: number
  sinNombre: number
  costoViejo: number
}

/** Los que se muestran en rojo: plata que se pierde o productos que no se pueden vender bien. */
const URGENTES: (keyof ConteoAvisos)[] = ['bajoCosto', 'costoSospechoso', 'sinPrecio', 'stockNegativo', 'precioAtrasado', 'sinStock']

export function resumenDeAvisos(conteo: ConteoAvisos): { avisos: number; urgentes: number } {
  const conAlgo = (Object.keys(conteo) as (keyof ConteoAvisos)[]).filter((k) => conteo[k] > 0)
  return { avisos: conAlgo.length, urgentes: conAlgo.filter((k) => URGENTES.includes(k)).length }
}

/** «5 avisos del catálogo · 2 urgentes», o null si no hay ninguno. */
export function textoDelResumen(r: { avisos: number; urgentes: number }): string | null {
  if (r.avisos === 0) return null
  const avisos = `${r.avisos} ${r.avisos === 1 ? 'aviso' : 'avisos'} del catálogo`
  return r.urgentes > 0 ? `${avisos} · ${r.urgentes} ${r.urgentes === 1 ? 'urgente' : 'urgentes'}` : avisos
}
