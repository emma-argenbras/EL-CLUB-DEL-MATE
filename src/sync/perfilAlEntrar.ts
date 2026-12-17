/**
 * Qué hace la app con el perfil propio antes de escuchar el negocio, y
 * cuando el servidor no la deja leer (16/12, COD-037).
 *
 * Desde las reglas del 16/12, leer el negocio pide perfil activo: sin
 * perfil, o desactivado, solo se puede leer el perfil propio. Si la app
 * abriera las escuchas igual, todas volverían con «permiso denegado»: el
 * cartel de error de sincronización, los reintentos cada tanto y, peor,
 * la escucha de usuarios caída, que es por donde la app se enteraba de que
 * a alguien lo desactivaron. Por eso primero pregunta por el perfil propio
 * y, si la escucha se cae por permiso, vuelve a preguntar antes de avisar
 * nada.
 *
 * Con las reglas de antes esto no cambia nada para quien tiene perfil
 * activo: la pregunta es una lectura más y la respuesta es «escuchar».
 */

/** Lo que se sabe del perfil propio: null si el servidor dice que no existe, undefined si no se pudo preguntar. */
export type PerfilPropio = { activo?: boolean | null } | null | undefined

export type QuedoAfuera = 'desactivada' | 'sin-perfil'

/**
 * Al entrar. Sin poder preguntar (sin internet, o el servidor tarda) se
 * escucha como siempre: las escuchas esperan a la conexión, y si el perfil
 * resulta desactivado, se entera después (ver queHacerSiNoDejaLeer).
 */
export function queHacerAlEntrar(perfil: PerfilPropio, esFundador: boolean): 'escuchar' | QuedoAfuera {
  if (perfil === undefined) return 'escuchar'
  if (perfil === null) return esFundador ? 'escuchar' : 'sin-perfil'
  if (perfil.activo === false) return 'desactivada'
  return 'escuchar'
}

/**
 * Cuando una escucha se cae con «permiso denegado». Si el perfil propio
 * explica el rechazo, la persona quedó afuera y se le muestra su pantalla;
 * si no (perfil activo, o no se pudo preguntar), es una caída como
 * cualquier otra: se avisa y se reintenta, como siempre.
 */
export function queHacerSiNoDejaLeer(perfil: PerfilPropio, esFundador: boolean): 'reintentar' | QuedoAfuera {
  const que = queHacerAlEntrar(perfil, esFundador)
  return que === 'escuchar' ? 'reintentar' : que
}

/** Cuánto se espera al servidor al entrar antes de seguir como siempre. */
export const ESPERA_PERFIL_MS = 4000
