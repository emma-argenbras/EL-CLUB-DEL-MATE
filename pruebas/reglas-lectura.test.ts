/**
 * Pruebas de quién puede LEER el negocio (16/12, COD-037).
 *
 * Hasta entonces leer pedía solo tener sesión, y el registro de cuentas de
 * Firebase está abierto (la app da de alta desde el navegador): cualquiera
 * que se creara una cuenta con la clave pública de la app leía costos,
 * ventas, gastos y los mails del equipo. Ahora leer pide perfil activo.
 *
 * Lo que se prueba:
 * - sin perfil no lee nada (solo puede preguntar por SU perfil, que no existe);
 * - desactivado lee solo su perfil (lo que necesita la pantalla de acceso desactivado);
 * - los tres roles y el que solo mira leen como antes, documento por documento
 *   y la colección entera (que es como escucha la app);
 * - el fundador sin perfil lee (el arranque de la cuenta); con perfil
 *   desactivado, no.
 *
 * Va con `npm run test:reglas`, como las demás.
 */
import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

const NEGOCIO = 'negocios/el-club-del-mate'
const FUNDADOR = 'emmanuel@elclubdelmate.com'
let entorno: RulesTestEnvironment

// Lo que la app escucha o lee del negocio (montos inventados).
const DOCUMENTOS: Record<string, Record<string, unknown>> = {
  'productos/TM015': { codigo: 'TM015', descripcion: 'MATE TITO', precioCompra: 100, precioVenta: 230, stock: 3, activo: true },
  'jornadas/j1': { id: 'j1', fecha: '2026-12-10', turno: 'M', estado: 'cerrado', cajaInicial: 1000 },
  'ventas/v1': { id: 'v1', jornadaId: 'j1', fecha: '2026-12-10', total: 230, medioPago: 'EFECTIVO' },
  'movimientos/m1': { id: 'm1', fecha: '2026-12-10', tipo: 'GASTO_CAJA_GRANDE', monto: 10, categoria: 'OTROS' },
  'proveedores/p1': { id: 'p1', nombre: 'LA ESTRELLA', activo: true },
  'movimientosProveedor/mp1': { id: 'mp1', proveedorId: 'p1', monto: 50 },
  'historial/h1': { id: 'h1', quien: FUNDADOR },
  'historialProductos/hp1': { id: 'hp1', quien: FUNDADOR },
  'borrados/ventas%2Fv9': { id: 'ventas/v9' },
  'configuracion/general': { id: 'general' },
}
const RUTAS = Object.keys(DOCUMENTOS)
const COLECCIONES = ['productos', 'jornadas', 'ventas', 'movimientos', 'proveedores', 'historial', 'usuarios']

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'club-del-mate-lectura',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})

afterAll(async () => {
  await entorno?.cleanup()
})

beforeEach(async () => {
  await entorno.clearFirestore()
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-emma`), { nombre: 'Emmanuel', rol: 'owner', activo: true })
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-sandra`), { nombre: 'Sandra', rol: 'encargado', activo: true })
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-gabi`), { nombre: 'Gabriela', rol: 'empleado', activo: true })
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-elena`), { nombre: 'Elena', rol: 'socio', activo: true })
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-ex`), { nombre: 'Ex empleada', rol: 'empleado', activo: false })
    for (const ruta of RUTAS) await setDoc(doc(db, `${NEGOCIO}/${ruta}`), DOCUMENTOS[ruta])
  })
})

const como = (uid: string, email: string) => entorno.authenticatedContext(uid, { email }).firestore()
type Base = ReturnType<typeof como>
const ref = (db: Base, ruta: string) => doc(db, `${NEGOCIO}/${ruta}`)
const toda = (db: Base, coleccion: string) => collection(db, `${NEGOCIO}/${coleccion}`)

async function leeTodo(db: Base) {
  for (const ruta of RUTAS) await assertSucceeds(getDoc(ref(db, ruta)))
  for (const c of COLECCIONES) await assertSucceeds(getDocs(toda(db, c)))
  await assertSucceeds(getDoc(ref(db, 'usuarios/uid-gabi')))
}

async function noLeeNadaDelNegocio(db: Base) {
  for (const ruta of RUTAS) await assertFails(getDoc(ref(db, ruta)))
  for (const c of COLECCIONES) await assertFails(getDocs(toda(db, c)))
  await assertFails(getDoc(ref(db, 'usuarios/uid-gabi')))
}

describe('quien se crea una cuenta y no tiene perfil', () => {
  it('no lee nada del negocio: ni productos, ni ventas, ni gastos, ni proveedores, ni los usuarios', async () => {
    await noLeeNadaDelNegocio(como('uid-intruso', 'intruso@prueba.test'))
  })

  it('solo puede preguntar por SU perfil, para que la app le diga que no tiene', async () => {
    await assertSucceeds(getDoc(ref(como('uid-intruso', 'intruso@prueba.test'), 'usuarios/uid-intruso')))
  })

  it('sin sesión, menos', async () => {
    const db = entorno.unauthenticatedContext().firestore()
    for (const ruta of RUTAS) await assertFails(getDoc(ref(db, ruta)))
    await assertFails(getDoc(ref(db, 'usuarios/uid-emma')))
  })
})

describe('alguien desactivado', () => {
  it('lee solo su perfil: lo que necesita la pantalla de acceso desactivado', async () => {
    const db = como('uid-ex', 'ex@prueba.test')
    await assertSucceeds(getDoc(ref(db, 'usuarios/uid-ex')))
    await noLeeNadaDelNegocio(db)
  })
})

describe('el equipo lee como antes', () => {
  it('el dueño', async () => await leeTodo(como('uid-emma', FUNDADOR)))
  it('la encargada', async () => await leeTodo(como('uid-sandra', 'sandra@prueba.test')))
  it('la empleada', async () => await leeTodo(como('uid-gabi', 'gabi@prueba.test')))
  it('el dueño que solo mira', async () => await leeTodo(como('uid-elena', 'elena@prueba.test')))

  it('los sueldos siguen aparte: la empleada lee el suyo y no el de otro', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${NEGOCIO}/sueldos/uid-gabi`), { id: 'uid-gabi', acuerdos: [], forma: 2 })
      await setDoc(doc(ctx.firestore(), `${NEGOCIO}/sueldos/uid-sandra`), { id: 'uid-sandra', acuerdos: [], forma: 2 })
    })
    const db = como('uid-gabi', 'gabi@prueba.test')
    await assertSucceeds(getDoc(ref(db, 'sueldos/uid-gabi')))
    await assertFails(getDoc(ref(db, 'sueldos/uid-sandra')))
  })
})

describe('el fundador', () => {
  it('sin perfil todavía, lee: es el arranque de la cuenta', async () => {
    const db = como('uid-fundador-nuevo', FUNDADOR)
    await assertSucceeds(getDocs(toda(db, 'productos')))
    await assertSucceeds(getDocs(toda(db, 'usuarios')))
    await assertSucceeds(getDoc(ref(db, 'ventas/v1')))
  })

  it('con perfil desactivado es uno más: no lee', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `${NEGOCIO}/usuarios/uid-fundador-nuevo`), { nombre: 'E', rol: 'owner', activo: false })
    })
    const db = como('uid-fundador-nuevo', FUNDADOR)
    await assertSucceeds(getDoc(ref(db, 'usuarios/uid-fundador-nuevo')))
    await noLeeNadaDelNegocio(db)
  })
})
