/**
 * Pruebas de la regla del precio de liquidación (COD-012) contra el
 * emulador: como el precio de venta, lo ponen, lo cambian y lo sacan solo
 * los dueños y la encargada, también su fecha de fin. Una empleada sigue
 * cargando stock y costos de un producto en liquidación, y un aparato que
 * manda el campo en null en un producto sin liquidación no le hace
 * rechazar nada. Con el mismo `npm run test:reglas`. Montos inventados.
 */
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, updateDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

const NEGOCIO = 'negocios/el-club-del-mate'
const P = `${NEGOCIO}/productos`
let entorno: RulesTestEnvironment

const PRODUCTO = {
  codigo: 'TM015', descripcion: 'MATE DE PRUEBA', proveedor: null, proveedorId: null, fechaCompra: null,
  precioCompra: 2000, rentabilidad: 1, precioVenta: 4000, fechaPrecioVenta: null, busqueda: 'tm015 mate de prueba',
  stock: 3, activo: true,
}

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'club-del-mate-liquidacion',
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
    await setDoc(doc(db, `${P}/TM015`), PRODUCTO)
    await setDoc(doc(db, `${P}/LQ001`), { ...PRODUCTO, codigo: 'LQ001', precioLiquidacion: 3000, liquidacionHasta: '2026-12-31' })
  })
})

const como = (uid: string) => entorno.authenticatedContext(uid, { email: `${uid}@prueba.com` }).firestore()

describe('el precio de liquidación lo maneja quien está al mando', () => {
  it('la encargada y el dueño la ponen, la cambian y la sacan', async () => {
    await assertSucceeds(updateDoc(doc(como('uid-sandra'), `${P}/TM015`), { precioLiquidacion: 3200, liquidacionHasta: '2026-12-20' }))
    await assertSucceeds(updateDoc(doc(como('uid-emma'), `${P}/LQ001`), { precioLiquidacion: 2800 }))
    await assertSucceeds(updateDoc(doc(como('uid-sandra'), `${P}/LQ001`), { precioLiquidacion: null, liquidacionHasta: null }))
  })

  it('UNA EMPLEADA NO LA PONE, NI LA CAMBIA, NI LA SACA', async () => {
    const db = como('uid-gabi')
    await assertFails(updateDoc(doc(db, `${P}/TM015`), { precioLiquidacion: 100 }))
    await assertFails(updateDoc(doc(db, `${P}/LQ001`), { precioLiquidacion: 100 }))
    await assertFails(updateDoc(doc(db, `${P}/LQ001`), { precioLiquidacion: null }))
  })

  it('ni le estira la fecha de fin', async () => {
    await assertFails(updateDoc(doc(como('uid-gabi'), `${P}/LQ001`), { liquidacionHasta: '2027-06-30' }))
    await assertFails(updateDoc(doc(como('uid-gabi'), `${P}/TM015`), { liquidacionHasta: '2027-06-30' }))
  })

  it('pero sigue cargando stock y costo, también de un producto en liquidación', async () => {
    const db = como('uid-gabi')
    await assertSucceeds(updateDoc(doc(db, `${P}/LQ001`), { stock: 2 }))
    await assertSucceeds(updateDoc(doc(db, `${P}/TM015`), { precioCompra: 2100 }))
    // El producto entero, como lo manda el aparato, con la liquidación igual.
    await assertSucceeds(setDoc(doc(db, `${P}/LQ001`), { ...PRODUCTO, codigo: 'LQ001', stock: 1, precioLiquidacion: 3000, liquidacionHasta: '2026-12-31' }))
  })

  it('UN APARATO QUE MANDA LA LIQUIDACIÓN EN NULL, en un producto que no la tiene, no le hace rechazar el cambio', async () => {
    await assertSucceeds(setDoc(doc(como('uid-gabi'), `${P}/TM015`), { ...PRODUCTO, stock: 2, precioLiquidacion: null, liquidacionHasta: null }))
  })

  it('el precio de venta sigue reservado como siempre', async () => {
    await assertFails(updateDoc(doc(como('uid-gabi'), `${P}/TM015`), { precioVenta: 1 }))
  })
})
