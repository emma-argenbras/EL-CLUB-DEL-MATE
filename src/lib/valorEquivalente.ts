/**
 * Si dos valores de un campo se leen igual (16/12, COD-040).
 *
 * El 16/12 el historial sumó 1.377 renglones y 244 eran «Editó
 * descontinuado: — → no»: productos que se abrieron y se guardaron para
 * cambiarles el precio. El formulario mandaba descontinuado: false donde no
 * había nada, y para el historial eso era un cambio. No lo es: un producto
 * sin la marca no está descontinuado.
 *
 * Qué es «lo mismo»:
 * - Lo que es igual de verdad (y los objetos que se escriben igual).
 * - Sin dato (null, sin el campo) y texto vacío.
 * - En los campos de sí o no que de entrada son «no» (descontinuado,
 *   archivado, generico, sinCuenta): sin dato y false.
 * - En los que de entrada son «sí» (activo): sin dato y true. Ojo, al revés
 *   no: pasar de sin dato a false es desactivar.
 */

export const CAMPOS_NO_POR_DEFECTO: ReadonlySet<string> = new Set(['descontinuado', 'archivado', 'generico', 'sinCuenta'])
export const CAMPOS_SI_POR_DEFECTO: ReadonlySet<string> = new Set(['activo'])

const sinDato = (x: unknown) => x === null || x === undefined || x === ''

function normalizado(campo: string, x: unknown): unknown {
  if (sinDato(x)) {
    if (CAMPOS_NO_POR_DEFECTO.has(campo)) return false
    if (CAMPOS_SI_POR_DEFECTO.has(campo)) return true
    return null
  }
  return x
}

export function mismoValorDelCampo(campo: string, antes: unknown, despues: unknown): boolean {
  const a = normalizado(campo, antes)
  const b = normalizado(campo, despues)
  if (a === b) return true
  if (a === null || b === null) return false
  if (typeof a === 'object' || typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b)
    } catch {
      return false
    }
  }
  return false
}
