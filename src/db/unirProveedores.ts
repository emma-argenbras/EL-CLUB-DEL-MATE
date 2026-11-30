import { conMotivo, db, type Borrado, type MovimientoProveedor, type Producto, type Proveedor } from './db'
import { idDeProveedor } from '../lib/idProveedor'
import { plata } from '../lib/formato'

/**
 * Unir dos fichas de proveedor que son el mismo.
 *
 * Despues de asociar los productos quedaron fichas repetidas que el id
 * derivado del nombre no junta solo, porque los nombres no normalizan
 * igual: SALDO y SALDOS, VICTOR ESTEBANEZ y VICTOR ESTEVANEZ.
 *
 * Una union mueve TODO lo que cuelga de la ficha absorbida --sus
 * productos y su cuenta corriente, compras y pagos-- y recien despues
 * la borra. Si se moviera solo una parte, la ficha quedaria con plata
 * colgada de un id que ya no existe, que es peor que tener dos fichas.
 *
 * El nombre absorbido queda como "otro nombre" de la que queda. No es
 * cosmetico: asegurarProveedor() mira los alias, asi que si mañana
 * alguien escribe el nombre viejo cae en la ficha buena en vez de
 * crear la copia de nuevo.
 */

export const MOTIVO_UNION = 'Unión de proveedores'
export const MOTIVO_FICHAS_VACIAS = 'Unión de fichas repetidas vacías'
export const MOTIVO_REPETIDAS = 'Unión de proveedores repetidos'

/**
 * La constancia de que la ficha se borro a proposito (10/11). Sin ella, un
 * aparato que estuvo apagado mientras se unian las fichas vuelve a subir la
 * borrada al abrir la app: la subida inicial sube lo que el servidor no
 * tiene, salvo lo que figura en `borrados`.
 */
function constanciaDeBorrado(id: string, quien: string | null, motivo: string): Borrado {
  return { id: `proveedores/${id}`, tabla: 'proveedores', clave: id, cuando: Date.now(), quien, motivo }
}

/** Los campos de la ficha que se pueden rescatar si estan vacios. */
const RESCATABLES = [
  ['contacto', 'el teléfono'],
  ['notas', 'las notas'],
  ['comoSeCompra', 'cómo se le compra'],
  ['web', 'la web'],
  ['aliasCbu', 'el alias o CBU'],
  ['titular', 'el titular de la cuenta'],
  ['ciudad', 'la ciudad'],
] as const

export interface VistaPreviaUnion {
  queda: Proveedor
  seAbsorbe: Proveedor
  productos: number
  compras: number
  pagos: number
  /** Lo que se le debe segun la cuenta corriente de la absorbida. */
  saldoQuePasa: number
  /** Los nombres que pasan a ser "otro nombre" de la que queda. */
  aliasNuevos: string[]
  /** En palabras: que datos vacios se completan con los de la absorbida. */
  datosQueSeRescatan: string[]
}

/** Un texto util, o nada. */
function cargado(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null
}

/**
 * Que pasaria si se unieran estas dos fichas. No toca nada.
 */
export function armarUnion(
  queda: Proveedor,
  seAbsorbe: Proveedor,
  productos: Producto[],
  movimientos: MovimientoProveedor[],
): VistaPreviaUnion {
  const mios = movimientos.filter((m) => m.proveedorId === seAbsorbe.id)
  const compras = mios.filter((m) => m.tipo === 'compra')
  const pagos = mios.filter((m) => m.tipo === 'pago')

  // Los nombres que se suman: el de la absorbida y los otros nombres
  // que ella ya tenia. Sin repetir, y sin el nombre de la que queda.
  const yaTiene = new Set([queda.nombre, ...(queda.alias ?? [])].map((n) => n.trim().toLowerCase()))
  const aliasNuevos: string[] = []
  for (const nombre of [seAbsorbe.nombre, ...(seAbsorbe.alias ?? [])]) {
    const limpio = nombre.trim()
    if (!limpio || yaTiene.has(limpio.toLowerCase())) continue
    yaTiene.add(limpio.toLowerCase())
    aliasNuevos.push(limpio)
  }

  const datosQueSeRescatan = RESCATABLES.filter(
    ([campo]) => !cargado(queda[campo]) && cargado(seAbsorbe[campo]),
  ).map(([, comoSeLlama]) => comoSeLlama)

  return {
    queda,
    seAbsorbe,
    productos: productos.filter((p) => p.proveedorId === seAbsorbe.id).length,
    compras: compras.length,
    pagos: pagos.length,
    saldoQuePasa:
      compras.reduce((s, m) => s + m.monto, 0) - pagos.reduce((s, m) => s + m.monto, 0),
    aliasNuevos,
    datosQueSeRescatan,
  }
}

export function textoDeConfirmacionUnion(v: VistaPreviaUnion): string {
  const partes = [`Se une "${v.seAbsorbe.nombre}" dentro de "${v.queda.nombre}".`, '']
  if (v.productos > 0) {
    partes.push(`· ${v.productos} ${v.productos === 1 ? 'producto pasa' : 'productos pasan'} a "${v.queda.nombre}"`)
  }
  if (v.compras + v.pagos > 0) {
    partes.push(`· ${v.compras} compras y ${v.pagos} pagos pasan a su cuenta corriente`)
  }
  if (v.aliasNuevos.length > 0) {
    partes.push(`· queda como otro nombre: ${v.aliasNuevos.join(', ')}`)
  }
  partes.push(`· la ficha "${v.seAbsorbe.nombre}" se borra`)
  partes.push('', `Queda en el historial como «${MOTIVO_UNION}».`, '', '¿Unir?')
  return partes.join('\n')
}

export interface ResultadoUnion {
  productosTocados: number
  movimientosTocados: number
}

export type FalloUnion = 'no-existe' | 'es-la-misma'

/**
 * Une las dos fichas, de verdad.
 *
 * Todo adentro de una transaccion: si algo falla a mitad de camino, no
 * puede quedar la ficha borrada con sus compras colgando.
 */
export async function unirProveedores(
  idQueda: string,
  idSeAbsorbe: string,
  quien: string | null = null,
): Promise<ResultadoUnion | FalloUnion> {
  if (idQueda === idSeAbsorbe) return 'es-la-misma'

  return conMotivo(MOTIVO_UNION, async () =>
    db.transaction('rw', [db.proveedores, db.productos, db.movimientosProveedor, db.borrados], async () => {
      // Se vuelven a leer adentro de la transaccion: la vista previa se
      // dibujo hace unos segundos y pudo cambiar.
      const [queda, seAbsorbe] = await Promise.all([
        db.proveedores.get(idQueda),
        db.proveedores.get(idSeAbsorbe),
      ])
      if (!queda || !seAbsorbe) return 'no-existe' as const
      return unirAdentro(queda, seAbsorbe, quien, MOTIVO_UNION)
    }),
  )
}

/**
 * Lo que hace la unión, adentro de una transacción que ya abarca
 * proveedores, productos, movimientosProveedor y borrados.
 */
async function unirAdentro(queda: Proveedor, seAbsorbe: Proveedor, quien: string | null, motivo: string): Promise<ResultadoUnion> {
  const [productos, movimientos] = await Promise.all([
    db.productos.where('proveedorId').equals(seAbsorbe.id).toArray(),
    db.movimientosProveedor.where('proveedorId').equals(seAbsorbe.id).toArray(),
  ])
  const plan = armarUnion(queda, seAbsorbe, productos, movimientos)

  // 1. Los productos, con el nombre escrito tambien: si quedara el
  //    viejo, el filtro de "proveedor inexistente" lo volveria a
  //    marcar como suelto.
  for (const p of productos) {
    await db.productos.update(p.codigo, {
      proveedorId: queda.id,
      proveedor: queda.nombre,
    })
  }

  // 2. La cuenta corriente.
  for (const m of movimientos) {
    await db.movimientosProveedor.update(m.id, { proveedorId: queda.id })
  }

  // 3. La ficha que queda: los otros nombres y los datos rescatados.
  const cambios: Partial<Proveedor> = { actualizadoEn: Date.now() }
  if (plan.aliasNuevos.length > 0) {
    cambios.alias = [...(queda.alias ?? []), ...plan.aliasNuevos]
  }
  for (const [campo] of RESCATABLES) {
    if (!cargado(queda[campo]) && cargado(seAbsorbe[campo])) {
      ;(cambios as Record<string, unknown>)[campo] = seAbsorbe[campo]
    }
  }
  // Si la que queda estaba inactiva y ahora tiene productos, se
  // reactiva: si no, desaparece del selector al editar un producto.
  if (queda.activo === false && productos.length > 0) cambios.activo = true
  await db.proveedores.update(queda.id, cambios)

  // 4. Recien ahora, cuando ya no cuelga nada de ella. La constancia
  //    primero, como en borrarJornada.
  await db.borrados.put(constanciaDeBorrado(seAbsorbe.id, quien, motivo))
  await db.proveedores.delete(seAbsorbe.id)

  return { productosTocados: productos.length, movimientosTocados: movimientos.length }
}

export interface ResultadoRepetidas {
  /** Cuántas fichas se unieron (y se borraron). */
  unidas: number
  idsUnidas: string[]
  productosTocados: number
  movimientosTocados: number
  /** Las que se dejaron porque cambiaron desde que se armó la lista. */
  salteadas: { id: string; nombre: string; porque: string }[]
}

/**
 * Une de una los proveedores repetidos que se eligieron en la lista
 * (30/11, COD-016; ver planDeUnionDeRepetidas). Cada ficha se une a la que
 * queda igual que en la unión de a una: pasan sus productos y su cuenta
 * corriente, la que queda se completa con los datos que le faltaban y con
 * sus otros nombres, y la unida se borra con su constancia.
 *
 * Todo se vuelve a mirar adentro de la transacción, porque la lista se
 * mostró antes: si alguna ya no está o ya no se llama como su grupo, se
 * saltea y se dice. Todo junto: si algo falla, no queda nada a medias.
 */
export async function unirRepetidas(
  grupos: { idQueda: string; idsSeUnen: string[] }[],
  quien: string | null,
): Promise<ResultadoRepetidas> {
  return conMotivo(MOTIVO_REPETIDAS, async () =>
    db.transaction('rw', [db.proveedores, db.productos, db.movimientosProveedor, db.borrados], async () => {
      const r: ResultadoRepetidas = { unidas: 0, idsUnidas: [], productosTocados: 0, movimientosTocados: 0, salteadas: [] }
      for (const { idQueda, idsSeUnen } of grupos) {
        const queda = await db.proveedores.get(idQueda)
        for (const id of idsSeUnen) {
          const seUne = await db.proveedores.get(id)
          const saltear = (porque: string) => r.salteadas.push({ id, nombre: seUne?.nombre ?? id, porque })
          if (!queda) {
            saltear('la ficha que quedaba ya no está')
            continue
          }
          if (id === idQueda) {
            saltear('es la misma ficha que queda')
            continue
          }
          if (!seUne) {
            saltear('ya no está')
            continue
          }
          if (idDeProveedor(seUne.nombre) !== idDeProveedor(queda.nombre)) {
            saltear('ya no se llama como la que queda')
            continue
          }
          const hecho = await unirAdentro((await db.proveedores.get(idQueda))!, seUne, quien, MOTIVO_REPETIDAS)
          r.unidas++
          r.idsUnidas.push(id)
          r.productosTocados += hecho.productosTocados
          r.movimientosTocados += hecho.movimientosTocados
        }
      }
      return r
    }),
  )
}

/** La pregunta antes de unir de una: cuántos nombres, cuántas fichas, qué pasa y los saldos. */
export function textoDeConfirmacionRepetidas(
  grupos: { queda: { proveedor: Proveedor }; seUnen: { proveedor: Proveedor; productos: number; movimientos: number; saldo: number }[] }[],
): string {
  const fichas = grupos.reduce((s, g) => s + g.seUnen.length, 0)
  const productos = grupos.reduce((s, g) => s + g.seUnen.reduce((x, f) => x + f.productos, 0), 0)
  const movimientos = grupos.reduce((s, g) => s + g.seUnen.reduce((x, f) => x + f.movimientos, 0), 0)
  const conSaldo = grupos.flatMap((g) => g.seUnen.filter((f) => f.saldo !== 0).map((f) => ({ f, g })))
  const ej = [...grupos].sort((a, b) => b.seUnen.length - a.seUnen.length)[0]
  return [
    `Vas a unir ${fichas} ${fichas === 1 ? 'ficha' : 'fichas'} de ${grupos.length} ${grupos.length === 1 ? 'proveedor repetido' : 'proveedores repetidos'}.`,
    '',
    ej ? `Por ejemplo: ${ej.seUnen.map((f) => `"${f.proveedor.nombre}"`).join(', ')} dentro de "${ej.queda.proveedor.nombre}".` : '',
    '',
    `· ${productos} ${productos === 1 ? 'producto pasa' : 'productos pasan'} a la ficha que queda, y ${movimientos} ${movimientos === 1 ? 'compra o pago pasa' : 'compras y pagos pasan'} a su cuenta corriente.`,
    '· Si a la que queda le faltaba el teléfono, el alias para transferir o las notas, se completan con los de la que se une.',
    '· Cada ficha unida se borra, con su constancia: no vuelve aunque un aparato haya estado apagado.',
    ...(conSaldo.length > 0
      ? [
          `· OJO: ${conSaldo.length === 1 ? '1 ficha tiene' : `${conSaldo.length} fichas tienen`} saldo distinto de cero, que pasa a la que queda: ` +
            conSaldo.map(({ f }) => `${f.proveedor.nombre} (${plata(f.saldo)})`).join(', ') +
            '.',
        ]
      : []),
    '',
    `Queda en el historial como «${MOTIVO_REPETIDAS}».`,
    '',
    '¿Unir?',
  ].join('\n')
}

export interface ResultadoFichasVacias {
  unidas: number
  /** Los ids de las fichas que se unieron (y se borraron): sus constancias se revisan en el servidor. */
  idsUnidas: string[]
  /** Las que se dejaron porque cambiaron desde que se armo la lista. */
  salteadas: { id: string; nombre: string; porque: string }[]
}

/**
 * Une de una las fichas repetidas vacias a su gemela (ver
 * fichasRepetidas.ts): el 10/11 eran 94, todas de la importacion del 18/08.
 *
 * Cada una se vuelve a mirar adentro de la transaccion, porque la lista se
 * mostro antes: si ya no esta, si cambio de nombre o si le cargaron algun
 * producto, compra o pago, se saltea y se dice. De las que se unen, la
 * gemela se queda con los datos que tenia vacios (telefono, ciudad, alias
 * para transferir...) y con sus otros nombres; la vacia se borra con su
 * constancia. Todo junto: si algo falla, no queda nada a medias.
 */
export async function unirFichasVacias(
  pares: { idVacia: string; idGemela: string }[],
  quien: string | null,
): Promise<ResultadoFichasVacias> {
  return conMotivo(MOTIVO_FICHAS_VACIAS, async () =>
    db.transaction('rw', [db.proveedores, db.productos, db.movimientosProveedor, db.borrados], async () => {
      const resultado: ResultadoFichasVacias = { unidas: 0, idsUnidas: [], salteadas: [] }
      for (const { idVacia, idGemela } of pares) {
        const [vacia, gemela] = await Promise.all([db.proveedores.get(idVacia), db.proveedores.get(idGemela)])
        const saltear = (porque: string) =>
          resultado.salteadas.push({ id: idVacia, nombre: vacia?.nombre ?? idVacia, porque })
        if (!vacia || !gemela || idVacia === idGemela) {
          saltear('ya no está')
          continue
        }
        if (vacia.nombre.trim() !== gemela.nombre.trim()) {
          saltear('ya no se llama igual que su gemela')
          continue
        }
        const [productos, movimientos] = await Promise.all([
          db.productos.where('proveedorId').equals(idVacia).count(),
          db.movimientosProveedor.where('proveedorId').equals(idVacia).count(),
        ])
        if (productos + movimientos > 0) {
          saltear('ahora tiene productos, compras o pagos')
          continue
        }

        const plan = armarUnion(gemela, vacia, [], [])
        const cambios: Partial<Proveedor> = {}
        if (plan.aliasNuevos.length > 0) cambios.alias = [...(gemela.alias ?? []), ...plan.aliasNuevos]
        for (const [campo] of RESCATABLES) {
          if (!cargado(gemela[campo]) && cargado(vacia[campo])) {
            ;(cambios as Record<string, unknown>)[campo] = vacia[campo]
          }
        }
        if (Object.keys(cambios).length > 0) {
          await db.proveedores.update(gemela.id, { ...cambios, actualizadoEn: Date.now() })
        }
        await db.borrados.put(constanciaDeBorrado(vacia.id, quien, MOTIVO_FICHAS_VACIAS))
        await db.proveedores.delete(vacia.id)
        resultado.unidas++
        resultado.idsUnidas.push(vacia.id)
      }
      return resultado
    }),
  )
}

/** La pregunta antes de unir de una: cuántas, un ejemplo, y qué pasa. */
export function textoDeConfirmacionVacias(
  pares: { vacia: Proveedor; gemela: { proveedor: Proveedor; productos: number; movimientos?: number }; todasVacias?: boolean }[],
): string {
  const n = pares.length
  // De los nombres que tenían todas sus fichas vacías (20/11).
  const nombresTodasVacias = new Set(pares.filter((p) => p.todasVacias).map((p) => p.vacia.nombre.trim())).size
  // El ejemplo, de una gemela con productos: se entiende mejor.
  const ej = [...pares].sort((a, b) => b.gemela.productos - a.gemela.productos)[0]
  const deLaGemela = (g: { productos: number; movimientos?: number }) =>
    [
      `${g.productos} ${g.productos === 1 ? 'producto' : 'productos'}`,
      ...(g.movimientos ? [`${g.movimientos} ${g.movimientos === 1 ? 'compra o pago' : 'compras y pagos'}`] : []),
    ].join(', ')
  return [
    `Vas a unir ${n} ${n === 1 ? 'ficha repetida vacía' : 'fichas repetidas vacías'} a su gemela.`,
    '',
    ej
      ? `Por ejemplo: "${ej.vacia.nombre}" (sin productos, ni compras, ni pagos) dentro de "${ej.gemela.proveedor.nombre}" (${deLaGemela(ej.gemela)}).`
      : '',
    '',
    '· Cada ficha vacía se borra, con su constancia: no vuelve aunque un aparato haya estado apagado.',
    '· Si tenía teléfono, ciudad o alias para transferir y la gemela no, pasan a la gemela.',
    ...(nombresTodasVacias > 0
      ? [
          `· ${nombresTodasVacias === 1 ? 'De 1 nombre' : `De ${nombresTodasVacias} nombres`} todas las fichas estaban vacías: queda una de cada uno, la del número interno de su nombre o la más completa.`,
        ]
      : []),
    '· Ningún producto, compra ni pago cambia de lugar.',
    '',
    `Queda en el historial como «${MOTIVO_FICHAS_VACIAS}».`,
    '',
    '¿Unir?',
  ].join('\n')
}
