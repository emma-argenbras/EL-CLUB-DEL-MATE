import Dexie from 'dexie'

/**
 * Los cambios de una edición, con cada ruta con punto pasada a su campo de
 * arriba (22/12, COD-066).
 *
 * Dexie 4 le pasa al hook 'updating' la diferencia entre el registro de
 * antes y el de después, y para un objeto adentro (el descuento por medio
 * de Ajustes, los billetes de un arqueo, la solicitud de cierre de un
 * turno) la diferencia viene campo por campo: «porMedio.QR». Así, tal
 * cual, no se puede mandar al servidor:
 * - con mergeFields, «porMedio.QR» se lee como una ruta y falta en los
 *   datos;
 * - con setDoc entero, Firestore lo guarda como un campo SUELTO que se
 *   llama literalmente «porMedio.QR».
 *
 * Hasta el 22/12 se mandaba el documento de ANTES más ese campo suelto.
 * El servidor quedaba con el valor viejo, el aparato bajaba el documento y
 * el cambio se perdía, aunque la pantalla hubiera dicho «Listo».
 *
 * Acá cada ruta se reemplaza por su campo de arriba con el valor completo
 * ya modificado. Las rutas se aplican con las mismas funciones de Dexie y
 * en el mismo orden, así queda igual que en este aparato. Lo de antes no
 * se toca.
 */
export function subirRutasConPunto(
  antes: Record<string, unknown>,
  cambios: Record<string, unknown>,
): Record<string, unknown> {
  const claves = Object.keys(cambios)
  if (!claves.some((clave) => clave.includes('.'))) return cambios

  const despues = Dexie.deepClone(antes) as Record<string, unknown>
  for (const clave of claves) Dexie.setByKeyPath(despues, clave, cambios[clave])

  const conRuta = new Set(claves.filter((c) => c.includes('.')).map(campoDeArriba))
  const resultado: Record<string, unknown> = {}
  for (const clave of claves) {
    const campo = campoDeArriba(clave)
    resultado[campo] = conRuta.has(campo) ? despues[campo] : cambios[clave]
  }
  return resultado
}

/**
 * Lo que llega del servidor, sin los campos sueltos con punto que dejó ese
 * error. En este aparato no sirven, y estorban: Dexie toma «porMedio.QR»
 * como una ruta, y al guardar el formulario sin ese campo lo informa como
 * «porMedio.QR» borrado, encima del cambio de verdad adentro de porMedio.
 * En el servidor quedan como están: limpiarlos va aparte, con el OK de
 * Emmanuel (scripts/campos-con-punto.js los cuenta).
 */
export function sinCamposSueltos<T extends Record<string, unknown>>(datos: T): T {
  if (!Object.keys(datos).some((clave) => clave.includes('.'))) return datos
  const limpio: Record<string, unknown> = {}
  for (const [clave, valor] of Object.entries(datos)) if (!clave.includes('.')) limpio[clave] = valor
  return limpio as T
}

function campoDeArriba(clave: string): string {
  const punto = clave.indexOf('.')
  return punto === -1 ? clave : clave.slice(0, punto)
}
