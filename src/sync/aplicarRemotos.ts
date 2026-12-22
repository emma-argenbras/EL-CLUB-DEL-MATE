import { comoRemoto, db, type NombreTabla } from '../db/db'
import { sinCamposSueltos } from '../db/rutasConPunto'
import { aClaveLocal } from './claves'

/**
 * Guardar en este dispositivo lo que llega del servidor.
 *
 * Vive aparte del motor para poder probarlo sin Firebase: es la mitad
 * de la sincronización que nunca tuvo pruebas, y la que explica por qué
 * un dispositivo puede quedar con datos viejos sin que nadie se entere.
 *
 * Hasta el 22/10 los cambios de un snapshot se guardaban en un solo
 * recorrido, y el primero que fallaba cortaba el recorrido entero: todo
 * lo que venía después en ese snapshot no se guardaba. Al abrir la app
 * el primer snapshot trae la colección completa --miles de productos,
 * en orden de código--, así que un solo documento malo dejaba atrasados
 * a todos los que venían detrás, en cada arranque, con un console.warn
 * como única señal. Es la explicación más probable de que la copia de
 * Sandra tuviera vacíos datos que el servidor sí tenía.
 *
 * Ahora cada cambio va por su cuenta: el que falla se anota y el resto
 * se guarda igual.
 *
 * Y se guardan marcados como remotos en transacciones propias (19/11,
 * ver comoRemoto en db/db.ts): no vuelven a subir ni dejan historial,
 * y lo que la persona cargue mientras dura el recorrido --al abrir la
 * app es la tabla entera-- sigue siendo suyo.
 *
 * Van en tandas (ver TANDA). La primera version de ese arreglo abria
 * una transaccion por documento, y con la tabla entera eran miles: en
 * la prueba con 3.000 ventas, la primera sincronizacion pasaba de 130 s
 * a 180 s. En tandas de 200 son 10 s.
 */

/**
 * Cuantos documentos se guardan en una misma transaccion. Al abrir la app
 * llega cada tabla entera: de a uno eran miles de transacciones. Es un
 * numero chico a proposito: mientras dura una tanda, lo que la persona
 * quiera escribir en esa tabla espera a que termine.
 */
export const TANDA = 200

/**
 * Si dos valores tal como los guarda la base (texto, números, listas,
 * objetos comunes) son iguales. Ante cualquier otra cosa —una fecha, un
 * objeto de Firebase— dice que no: en la duda se guarda.
 */
export function mismoContenido(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => mismoContenido(x, b[i]))
  }
  const comun = (o: object) => {
    const p = Object.getPrototypeOf(o)
    return p === Object.prototype || p === null
  }
  if (!comun(a) || !comun(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) &&
      mismoContenido((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  )
}

/**
 * Las marcas que pone este aparato al guardar cualquier fila (ver los
 * ganchos de db.ts): `actualizadoEn` es la hora en que se guardo ACA
 * --la del servidor se pisa siempre--, y `creadoEn` y `creadoPor` se
 * conservan cuando lo que llega no los trae. No dicen nada del dato.
 */
const MARCAS_DE_ESTE_APARATO = new Set(['actualizadoEn', 'creadoEn', 'creadoPor'])

/**
 * Si guardar lo que llego del servidor no cambiaria nada de lo que ya hay
 * en este aparato: mismos datos, sin contar las marcas de arriba.
 */
export function yaEstaGuardado(guardado: unknown, datos: Record<string, unknown> | null): boolean {
  if (!datos || typeof guardado !== 'object' || guardado === null || Array.isArray(guardado)) return false
  const fila = guardado as Record<string, unknown>
  for (const [campo, valor] of Object.entries(datos)) {
    if (campo === 'actualizadoEn') continue
    if (!Object.prototype.hasOwnProperty.call(fila, campo) || !mismoContenido(fila[campo], valor)) return false
  }
  // Lo que hay aca y no vino: guardar lo sacaria, salvo las marcas.
  for (const [campo, valor] of Object.entries(fila)) {
    if (campo in datos || MARCAS_DE_ESTE_APARATO.has(campo) || valor === undefined) continue
    return false
  }
  return true
}

export interface CambioRemoto {
  tipo: 'added' | 'modified' | 'removed'
  /** El nombre del documento en el servidor (escapado si la clave tenía barra). */
  id: string
  datos: Record<string, unknown> | null
  /** El eco de una escritura de este mismo dispositivo, todavía sin confirmar. */
  pendiente: boolean
}

export interface FalloAlRecibir {
  id: string
  error: string
}

export async function aplicarCambiosRemotos(
  tabla: NombreTabla,
  cambios: CambioRemoto[],
  /** Un 'removed' que es la reversión de un rechazo propio, no un borrado. */
  esReversionDeRechazo: (id: string) => boolean,
  /** Llega el dato bueno: el rechazo de esa clave ya no hace falta recordarlo. */
  alRecibir: (id: string) => void,
): Promise<FalloAlRecibir[]> {
  const fallos: FalloAlRecibir[] = []
  const t = db.table(tabla)
  // Sin los campos sueltos con punto que dejó el error del 22/12 (COD-066).
  cambios = cambios.map((c) => (c.datos ? { ...c, datos: sinCamposSueltos(c.datos) } : c))
  const anotarFallo = (cambio: CambioRemoto, e: unknown) =>
    fallos.push({ id: cambio.id, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) })

  // La clave de cada fila sale de sus datos (codigo en productos, id en
  // las demas). Si no es un nombre de campo simple, no se compara.
  const campoClave = typeof t.schema.primKey.keyPath === 'string' ? t.schema.primKey.keyPath : null

  /** Guarda un cambio. Va adentro de una transaccion remota (ver comoRemoto). */
  const guardar = async (cambio: CambioRemoto, yaGuardado?: unknown) => {
    // Si ya esta tal cual, no se escribe (28/11, COD-011). Cada vez que
    // se abre la app, cada tabla llega entera --miles de ventas, el
    // historial completo-- y se volvia a escribir fila por fila aunque
    // fuera lo mismo que habia. Cada escritura hace que las pantallas
    // abiertas vuelvan a leer y calcular: con la base del local y una
    // PC comun, la app quedaba trabada un buen rato despues de abrirla.
    if (cambio.tipo !== 'removed' && yaEstaGuardado(yaGuardado, cambio.datos)) return
    if (cambio.tipo === 'removed') {
      // El id viene escapado si la clave tenia barra: se desescapa
      // para borrar la fila local correcta.
      await t.delete(aClaveLocal(cambio.id))
    } else {
      await t.put({ ...cambio.datos })
    }
  }

  // Lo que de verdad hay que guardar, en el orden en que llego.
  const paraGuardar: CambioRemoto[] = []
  for (const cambio of cambios) {
    // Un cambio "pendiente" es el eco de una escritura que salio de
    // este mismo dispositivo. Un alta pendiente ya esta en la base local
    // tal cual (de ahi salio): reescribirla es trabajo de mas, y con
    // miles de filas es lo que saturaba la app en el primer login real.
    //
    // Una modificacion pendiente es distinta desde el 31/10: las
    // ediciones mandan solo los campos que cambiaron, asi que lo que
    // Firestore muestra mientras espera la confirmacion es lo del
    // servidor con lo nuestro encima, y puede traer campos que otro
    // dispositivo cambio mientras este estaba sin señal. Si se saltea,
    // y despues la confirmacion no cambia el contenido, no llega ningun
    // otro aviso: el celular se quedaria con el precio viejo hasta
    // recargar la app (paso en la prueba contra los emuladores).
    if (cambio.pendiente && cambio.tipo !== 'modified') continue
    // Un 'removed' puede ser dos cosas muy distintas: alguien borro
    // el dato de verdad, o el servidor rechazo una escritura de ESTE
    // dispositivo y Firestore esta revirtiendo su cache. En el
    // segundo caso, borrar la fila local es destruir lo que la
    // persona acaba de cargar por un problema de permisos. Ante la
    // duda no se borra.
    if (cambio.tipo === 'removed' && esReversionDeRechazo(cambio.id)) continue
    if (cambio.tipo !== 'removed') alRecibir(cambio.id)
    paraGuardar.push(cambio)
  }

  /**
   * Las claves de la tanda que se pueden comparar con lo guardado: undefined
   * si es un borrado, si no se sabe su clave o si la fila se repite en la
   * tanda (lo leido al principio ya no valdria para la segunda vez).
   */
  const clavesParaComparar = (tanda: CambioRemoto[]): (string | number | undefined)[] => {
    if (!campoClave) return tanda.map(() => undefined)
    const claves = tanda.map((c) => {
      const k = c.tipo === 'removed' ? undefined : c.datos?.[campoClave]
      return typeof k === 'string' || typeof k === 'number' ? k : undefined
    })
    const vistas = new Map<string | number, number>()
    for (const k of claves) if (k !== undefined) vistas.set(k, (vistas.get(k) ?? 0) + 1)
    return claves.map((k) => (k !== undefined && vistas.get(k) === 1 ? k : undefined))
  }

  for (let i = 0; i < paraGuardar.length; i += TANDA) {
    const tanda = paraGuardar.slice(i, i + TANDA)
    const fallosDeLaTanda: [CambioRemoto, unknown][] = []
    try {
      // La tanda entera en UNA transaccion remota: abrir una por
      // documento era lo que hacia lento el arranque. Cada cambio sigue
      // por su cuenta: el que falla se anota y los demas se guardan.
      await comoRemoto(t, async () => {
        // Lo que ya hay de cada una, leido de una vez. Se espera directo
        // la lectura de Dexie, sin funciones async en el medio: con una
        // de por medio, las escrituras que siguen quedaban fuera de esta
        // transaccion, ya no contaban como remotas y se volvian a subir
        // (lo agarro la prueba «editar el MISMO producto…»).
        const claves = clavesParaComparar(tanda)
        const aLeer = claves.filter((k): k is string | number => k !== undefined)
        const leidas = aLeer.length > 0 ? await t.bulkGet(aLeer) : []
        const guardado = new Map(aLeer.map((k, j) => [k, leidas[j]]))
        for (const [j, cambio] of tanda.entries()) {
          try {
            const k = claves[j]
            await guardar(cambio, k === undefined ? undefined : guardado.get(k))
          } catch (e) {
            fallosDeLaTanda.push([cambio, e])
          }
        }
      })
      for (const [cambio, e] of fallosDeLaTanda) anotarFallo(cambio, e)
    } catch {
      // La transaccion no llego a cerrar (uno malo la tiro abajo, o el
      // navegador la corto): no quedo nada de la tanda. Se guarda de a
      // uno, cada cual en su transaccion, como se hizo siempre.
      for (const cambio of tanda) {
        try {
          await comoRemoto(t, () => guardar(cambio))
        } catch (e) {
          anotarFallo(cambio, e)
        }
      }
    }
  }
  return fallos
}
