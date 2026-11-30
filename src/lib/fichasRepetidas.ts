import type { MovimientoProveedor, Producto, Proveedor } from '../db/db'
import { idDeProveedor } from './idProveedor'

/**
 * Las fichas de proveedor que tienen el mismo nombre exacto que otra.
 *
 * El 10/11 se encontraron 94 en el servidor, todas de la importación del
 * 18/08: fichas sin un solo producto ni compra ni pago, al lado de su
 * gemela, que es la que tiene los productos. Esas se pueden unir de una
 * (ver unirFichasVacias). Si dos fichas del mismo nombre tienen datos,
 * no hay forma de saber cuál es la buena sin mirar: se unen a mano, de a
 * una, desde la misma pantalla.
 *
 * Si TODAS las del nombre están vacías (20/11), tampoco hay nada que
 * perder: ninguna tiene productos, compras ni pagos. Queda una y las demás
 * se le unen en la misma pasada (ver quedaEntreVacias), así la limpieza
 * se hace de una vez y no deja nombres repetidos sueltos.
 *
 * Mismo nombre EXACTO quiere decir el mismo texto, sin los espacios de
 * las puntas. Los parecidos (SALDO y SALDOS) siguen en las sugerencias
 * de siempre (fichasParecidas): esos los decide una persona.
 */

export interface FichaConUso {
  proveedor: Proveedor
  productos: number
  /** Compras y pagos de su cuenta corriente. */
  movimientos: number
}

export interface RepetidaVacia {
  /** La que se une: sin productos, sin compras y sin pagos. */
  vacia: Proveedor
  /**
   * La que queda: la única de ese nombre con datos o, si todas están
   * vacías, la que eligió quedaEntreVacias.
   */
  gemela: FichaConUso
  /** Todas las de ese nombre están vacías: la gemela tampoco tiene datos. */
  todasVacias: boolean
}

export interface PlanRepetidas {
  /** Se pueden unir de una a su gemela. */
  vacias: RepetidaVacia[]
  /** Mismo nombre, con datos en más de una ficha: se unen a mano. */
  aMano: { nombre: string; fichas: FichaConUso[] }[]
}

/** Los datos de contacto y pago que tiene cargados una ficha. */
const DATOS: (keyof Proveedor)[] = ['contacto', 'notas', 'comoSeCompra', 'web', 'aliasCbu', 'titular', 'ciudad']
function datosCargados(p: Proveedor): number {
  const cargado = (v: unknown) => (typeof v === 'string' ? v.trim() !== '' : v != null)
  return DATOS.filter((campo) => cargado(p[campo])).length + (p.alias?.length ? 1 : 0)
}

/**
 * Cuál queda cuando todas las del nombre están vacías. Primero la que ya
 * tiene el id de su nombre (ver idProveedor.ts): es a la que llegan la
 * importación del Excel y cualquier aparato. Después, la que tiene más
 * datos cargados, la activa, la más vieja.
 */
export function quedaEntreVacias(nombre: string, fichas: Proveedor[]): Proveedor {
  const id = idDeProveedor(nombre)
  return [...fichas].sort(
    (a, b) =>
      Number(b.id === id) - Number(a.id === id) ||
      datosCargados(b) - datosCargados(a) ||
      Number(b.activo !== false) - Number(a.activo !== false) ||
      (a.creadoEn ?? Number.MAX_SAFE_INTEGER) - (b.creadoEn ?? Number.MAX_SAFE_INTEGER) ||
      a.id.localeCompare(b.id),
  )[0]
}

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, 'es')

export function planDeRepetidas(
  proveedores: Proveedor[],
  productos: Pick<Producto, 'proveedorId'>[],
  movimientos: Pick<MovimientoProveedor, 'proveedorId'>[],
): PlanRepetidas {
  const productosDe = new Map<string, number>()
  for (const p of productos) {
    if (p.proveedorId) productosDe.set(p.proveedorId, (productosDe.get(p.proveedorId) ?? 0) + 1)
  }
  const movimientosDe = new Map<string, number>()
  for (const m of movimientos) movimientosDe.set(m.proveedorId, (movimientosDe.get(m.proveedorId) ?? 0) + 1)

  const grupos = new Map<string, Proveedor[]>()
  for (const p of proveedores) {
    const nombre = p.nombre.trim()
    if (!nombre) continue
    grupos.set(nombre, [...(grupos.get(nombre) ?? []), p])
  }

  const plan: PlanRepetidas = { vacias: [], aMano: [] }
  for (const [nombre, fichas] of grupos) {
    if (fichas.length < 2) continue
    const conUso: FichaConUso[] = fichas.map((proveedor) => ({
      proveedor,
      productos: productosDe.get(proveedor.id) ?? 0,
      movimientos: movimientosDe.get(proveedor.id) ?? 0,
    }))
    const conDatos = conUso.filter((f) => f.productos + f.movimientos > 0)
    if (conDatos.length === 1) {
      const [gemela] = conDatos
      for (const f of conUso) {
        if (f !== gemela) plan.vacias.push({ vacia: f.proveedor, gemela, todasVacias: false })
      }
    } else if (conDatos.length > 1) {
      plan.aMano.push({
        nombre,
        fichas: conUso.sort((a, b) => b.productos - a.productos || b.movimientos - a.movimientos),
      })
    } else {
      const queda = quedaEntreVacias(nombre, fichas)
      const gemela = conUso.find((f) => f.proveedor === queda)!
      for (const f of conUso) {
        if (f !== gemela) plan.vacias.push({ vacia: f.proveedor, gemela, todasVacias: true })
      }
    }
  }
  plan.vacias.sort((a, b) => porNombre(a.vacia, b.vacia) || a.vacia.id.localeCompare(b.vacia.id))
  plan.aMano.sort(porNombre)
  return plan
}

/** Una ficha que se une a la que queda, con lo que lleva. */
export interface QueSeUne extends FichaConUso {
  compras: number
  pagos: number
  /** Compras menos pagos: lo que se le debe según esa ficha. Pasa a la que queda. */
  saldo: number
}

/** Un nombre repetido, con la ficha que queda y las que se le unen. */
export interface GrupoRepetido {
  /** El id del nombre (ver idProveedor.ts): agrupa mayúsculas, acentos y espacios. */
  clave: string
  queda: FichaConUso
  seUnen: QueSeUne[]
}

/**
 * Los proveedores repetidos para unir de una vez (30/11, COD-016): los que
 * tienen datos en más de una ficha, que hasta ahora Sandra unía de a uno.
 *
 * Se agrupan por el id del nombre (`idDeProveedor`): para la app, dos
 * nombres que dan el mismo id son el mismo proveedor («JOSÉ SARMIENTO» y
 * «Jose Sarmiento»). Los parecidos que no dan el mismo id (SALDO y SALDOS)
 * no entran: esos los decide una persona, en las sugerencias.
 *
 * Queda la de más productos; si empatan, la de más compras y pagos, la que
 * ya tiene el id de su nombre, la más completa, la activa y la más vieja.
 * No entran las fichas vacías de nombre exacto: esas van en su tarjeta
 * (`vaciasYaCubiertas`), así una ficha no aparece en dos listas.
 */
export function planDeUnionDeRepetidas(
  proveedores: Proveedor[],
  productos: Pick<Producto, 'proveedorId'>[],
  movimientos: Pick<MovimientoProveedor, 'proveedorId' | 'tipo' | 'monto'>[],
  vaciasYaCubiertas: Set<string> = new Set(),
): GrupoRepetido[] {
  const productosDe = new Map<string, number>()
  for (const p of productos) {
    if (p.proveedorId) productosDe.set(p.proveedorId, (productosDe.get(p.proveedorId) ?? 0) + 1)
  }
  const cuenta = new Map<string, { compras: number; pagos: number; saldo: number }>()
  for (const m of movimientos) {
    const c = cuenta.get(m.proveedorId) ?? { compras: 0, pagos: 0, saldo: 0 }
    if (m.tipo === 'compra') {
      c.compras++
      c.saldo += m.monto
    } else {
      c.pagos++
      c.saldo -= m.monto
    }
    cuenta.set(m.proveedorId, c)
  }

  const grupos = new Map<string, Proveedor[]>()
  for (const p of proveedores) {
    if (vaciasYaCubiertas.has(p.id)) continue
    const clave = idDeProveedor(p.nombre)
    if (!clave) continue
    grupos.set(clave, [...(grupos.get(clave) ?? []), p])
  }

  const resultado: GrupoRepetido[] = []
  for (const [clave, fichas] of grupos) {
    if (fichas.length < 2) continue
    const conUso = (proveedor: Proveedor): QueSeUne => {
      const c = cuenta.get(proveedor.id) ?? { compras: 0, pagos: 0, saldo: 0 }
      return {
        proveedor,
        productos: productosDe.get(proveedor.id) ?? 0,
        movimientos: c.compras + c.pagos,
        compras: c.compras,
        pagos: c.pagos,
        saldo: Math.round(c.saldo * 100) / 100,
      }
    }
    const ordenadas = fichas.map(conUso).sort(
      (a, b) =>
        b.productos - a.productos ||
        b.movimientos - a.movimientos ||
        Number(b.proveedor.id === clave) - Number(a.proveedor.id === clave) ||
        datosCargados(b.proveedor) - datosCargados(a.proveedor) ||
        Number(b.proveedor.activo !== false) - Number(a.proveedor.activo !== false) ||
        (a.proveedor.creadoEn ?? Number.MAX_SAFE_INTEGER) - (b.proveedor.creadoEn ?? Number.MAX_SAFE_INTEGER) ||
        a.proveedor.id.localeCompare(b.proveedor.id),
    )
    const [queda, ...seUnen] = ordenadas
    resultado.push({ clave, queda, seUnen })
  }
  return resultado.sort((a, b) => porNombre(a.queda.proveedor, b.queda.proveedor))
}
