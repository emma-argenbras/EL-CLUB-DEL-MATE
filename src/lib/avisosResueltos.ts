import type { Jornada, SeccionId } from '../db/db'
import type { Hallazgo, ModuloAuditoria } from './auditoria'
import { fechaLinda, plata } from './formato'

/**
 * Los avisos resueltos (28/11, COD-006): la pestaña «Resueltas» del mate
 * de arriba.
 *
 * Un aviso de la app no se «marca» resuelto: se va solo cuando el dato
 * que lo causa se arregla. Hasta ahora, cuando se iba, no quedaba rastro,
 * y no había forma de ver qué se resolvió ni quién lo hizo. Hay dos
 * fuentes:
 *
 * - Lo que dice el dato: el visto bueno de una diferencia de caja tiene
 *   quién y cuándo. Esas diferencias siguen existiendo, pero ya tienen
 *   dueño: van acá y no en «Por resolver».
 * - Lo que este aparato vio irse: un aviso que estaba y en la cuenta
 *   siguiente ya no está. Se sabe cuándo se vio, no quién lo arregló.
 *   Es de cada aparato: lo que se resolvió con la app cerrada se ve al
 *   abrirla.
 *
 * Lo resuelto no cuenta en el número del ícono.
 */

export interface AvisoResuelto {
  /** El id del aviso que se fue, o `visto-bueno-<turno>`. */
  id: string
  titulo: string
  modulo: ModuloAuditoria
  /** Cuándo se resolvió (o cuándo lo vio este aparato), en ms. */
  cuando: number
  /** Quién lo resolvió, si el dato lo dice. */
  quien: string | null
  /** Qué se hizo, en una frase. */
  como: string
  ruta: string
  soloOwner?: boolean
  requiereSeccion?: SeccionId
}

/** Lo que se guarda de cada aviso para darse cuenta, la próxima vez, de que se fue. */
export type AvisoVisto = Pick<Hallazgo, 'id' | 'titulo' | 'modulo' | 'ruta' | 'soloOwner' | 'requiereSeccion'>

/** Cuántos días se muestran y cuántos se guardan como mucho. */
export const DIAS_DE_RESUELTOS = 14
export const MAXIMO_DE_RESUELTOS = 40

export function comoVisto(h: Hallazgo): AvisoVisto {
  return {
    id: h.id,
    titulo: h.titulo,
    modulo: h.modulo,
    ruta: h.ruta,
    ...(h.soloOwner ? { soloOwner: true } : {}),
    ...(h.requiereSeccion ? { requiereSeccion: h.requiereSeccion } : {}),
  }
}

/** Los avisos que estaban la vez anterior y ahora no están. */
export function losQueSeFueron(antes: AvisoVisto[], ahora: Hallazgo[], cuando: number): AvisoResuelto[] {
  const siguen = new Set(ahora.map((h) => h.id))
  return antes
    .filter((a) => !siguen.has(a.id))
    .map((a) => ({
      id: a.id,
      titulo: a.titulo,
      modulo: a.modulo,
      ruta: a.ruta,
      cuando,
      quien: null,
      como: 'Dejó de aparecer',
      ...(a.soloOwner ? { soloOwner: true } : {}),
      ...(a.requiereSeccion ? { requiereSeccion: a.requiereSeccion } : {}),
    }))
}

/**
 * Lo guardado más lo nuevo: sin repetir (queda el más reciente), sin lo
 * que volvió a aparecer, solo los últimos días y los más nuevos primero.
 */
export function juntarResueltos(
  guardados: AvisoResuelto[],
  nuevos: AvisoResuelto[],
  ahora: Hallazgo[],
  hoyMs: number,
): AvisoResuelto[] {
  const vigentes = new Set(ahora.map((h) => h.id))
  const desde = hoyMs - DIAS_DE_RESUELTOS * 86_400_000
  const porId = new Map<string, AvisoResuelto>()
  for (const r of [...guardados, ...nuevos]) {
    if (vigentes.has(r.id) || r.cuando < desde) continue
    const antes = porId.get(r.id)
    if (!antes || r.cuando >= antes.cuando) porId.set(r.id, r)
  }
  return [...porId.values()].sort((a, b) => b.cuando - a.cuando).slice(0, MAXIMO_DE_RESUELTOS)
}

/**
 * Las diferencias de caja del mes que ya tienen el visto bueno: quién lo
 * dio y cuándo. `diferencia` es la cuenta de la auditoría (conteo menos
 * lo esperado) de cada turno.
 */
export function vistosBuenosDelMes(cierres: { jornada: Jornada; diferencia: number }[]): AvisoResuelto[] {
  return cierres
    .filter(({ jornada, diferencia }) => diferencia !== 0 && jornada.cierreAutorizado)
    .map(({ jornada, diferencia }) => {
      const vb = jornada.cierreAutorizado!
      const turno = jornada.turno === 'M' ? 'mañana' : 'tarde'
      return {
        id: `visto-bueno-${jornada.id}`,
        titulo: `Diferencia de caja del ${fechaLinda(jornada.fecha)} a la ${turno}: ${diferencia > 0 ? 'sobraron' : 'faltaron'} ${plata(Math.abs(diferencia))}`,
        modulo: 'caja' as const,
        cuando: vb.cuando,
        quien: vb.porNombre || vb.por || null,
        como: 'Visto bueno',
        ruta: '/caja',
        requiereSeccion: 'caja' as const,
      }
    })
}

/** Cómo se lee el «cuándo» en la lista: «hoy 15:10», «ayer 9:05», «25/11». */
export function cuandoSeResolvio(cuando: number, ahora: number): string {
  const d = new Date(cuando)
  const hora = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  const dia = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`
  const hoy = new Date(ahora)
  const ayer = new Date(ahora - 86_400_000)
  if (dia(d) === dia(hoy)) return `hoy ${hora}`
  if (dia(d) === dia(ayer)) return `ayer ${hora}`
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

const CLAVE_VISTOS = 'ecdm.avisos.vistos'
const CLAVE_RESUELTOS = 'ecdm.avisos.resueltos'

type Almacen = Pick<Storage, 'getItem' | 'setItem'>

function leerLista<T>(almacen: Almacen, clave: string): T[] | null {
  try {
    const crudo = almacen.getItem(clave)
    if (crudo === null) return null
    const lista = JSON.parse(crudo)
    return Array.isArray(lista) ? (lista as T[]) : null
  } catch {
    return null
  }
}

/**
 * Anota en este aparato lo que se fue desde la última cuenta y devuelve
 * los resueltos guardados. Sin dónde guardar (navegador privado, permisos)
 * no anota nada y la app sigue igual.
 */
export function seguirLosResueltos(todos: Hallazgo[], ahora: number, almacen: Almacen | null = almacenDelNavegador()): AvisoResuelto[] {
  if (!almacen) return []
  const antes = leerLista<AvisoVisto>(almacen, CLAVE_VISTOS)
  const guardados = leerLista<AvisoResuelto>(almacen, CLAVE_RESUELTOS) ?? []
  // La primera vez no hay con qué comparar: no se fue nada.
  const nuevos = losQueSeFueron(antes ?? [], todos, ahora)
  const resueltos = juntarResueltos(guardados, nuevos, todos, ahora)
  try {
    almacen.setItem(CLAVE_VISTOS, JSON.stringify(todos.map(comoVisto)))
    almacen.setItem(CLAVE_RESUELTOS, JSON.stringify(resueltos))
  } catch {
    /* Sin lugar para guardar: se ve lo de esta vez y nada más. */
  }
  return resueltos
}

function almacenDelNavegador(): Almacen | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
