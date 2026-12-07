/**
 * Pruebas de las reglas del asistente (COD-018) contra el emulador de
 * Firestore: los mensajes los ven y los escriben solo quienes están al
 * mando, cada uno a su nombre; de una respuesta solo se marca «leído»;
 * nadie borra, y el timbre no se toca desde la app. Con el mismo
 * `npm run test:reglas`.
 */
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

const NEGOCIO = 'negocios/el-club-del-mate'
const M = `${NEGOCIO}/mensajesAsistente`
let entorno: RulesTestEnvironment

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'club-del-mate-asistente',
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
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-seba`), { nombre: 'Sebastián', rol: 'socio', activo: true })
    await setDoc(doc(db, `${NEGOCIO}/usuarios/uid-exenc`), { nombre: 'Ex encargada', rol: 'encargado', activo: false })
    await setDoc(doc(db, `${M}/p1`), { id: 'p1', de: 'persona', texto: '¿Cuánto vendimos ayer?', cuando: 1, quien: 'ventas@elclubdelmate.com', quienNombre: 'Sandra', contestado: false })
    await setDoc(doc(db, `${M}/a1`), { id: 'a1', de: 'asistente', texto: 'Ayer se vendió…', cuando: 2, respondeA: 'p1', leido: false })
    await setDoc(doc(db, `${M}/a2`), { id: 'a2', de: 'asistente', texto: 'Otra respuesta', cuando: 4, respondeA: 'p1', leido: false })
    await setDoc(doc(db, `${NEGOCIO}/timbreAsistente/ultimo`), { cuando: 1 })
  })
})

const como = (uid: string, email: string) => entorno.authenticatedContext(uid, { email }).firestore()
const comoEmma = () => como('uid-emma', 'emmanuel@elclubdelmate.com')
const comoSandra = () => como('uid-sandra', 'ventas@elclubdelmate.com')
const comoGabi = () => como('uid-gabi', 'sucursalconcordia@elclubdelmate.com')
const comoSeba = () => como('uid-seba', 'seba@prueba.com')
const comoExEncargada = () => como('uid-exenc', 'exenc@prueba.com')

/** Un mensaje como lo arma la app (src/sync/asistenteNube.ts). */
const mensaje = (id: string, quien: string, extra: Record<string, unknown> = {}) => ({
  id, de: 'persona', texto: 'Hola', cuando: 3, quien, quienNombre: 'Sandra', contestado: false, ...extra,
})

describe('el asistente: quién ve los mensajes', () => {
  it('los dueños y la encargada leen la conversación', async () => {
    await assertSucceeds(getDocs(collection(comoSandra(), M)))
    await assertSucceeds(getDoc(doc(comoEmma(), `${M}/a1`)))
  })

  it('UNA EMPLEADA NO LOS LEE, ni un dueño que solo mira, ni una encargada desactivada, ni sin sesión', async () => {
    for (const db of [comoGabi(), comoSeba(), comoExEncargada(), entorno.unauthenticatedContext().firestore()]) {
      await assertFails(getDocs(collection(db, M)))
      await assertFails(getDoc(doc(db, `${M}/p1`)))
    }
  })
})

describe('el asistente: mandar un mensaje', () => {
  it('quien está al mando manda uno suyo, a su nombre y sin contestar', async () => {
    await assertSucceeds(setDoc(doc(comoSandra(), `${M}/n1`), mensaje('n1', 'ventas@elclubdelmate.com')))
    await assertSucceeds(setDoc(doc(comoEmma(), `${M}/n2`), mensaje('n2', 'emmanuel@elclubdelmate.com')))
  })

  it('una empleada, un dueño que solo mira o una encargada desactivada no mandan', async () => {
    await assertFails(setDoc(doc(comoGabi(), `${M}/n1`), mensaje('n1', 'sucursalconcordia@elclubdelmate.com')))
    await assertFails(setDoc(doc(comoSeba(), `${M}/n1`), mensaje('n1', 'seba@prueba.com')))
    await assertFails(setDoc(doc(comoExEncargada(), `${M}/n1`), mensaje('n1', 'exenc@prueba.com')))
  })

  it('NO SE MANDA A NOMBRE DE OTRO, ni como si fuera el asistente, ni ya contestado', async () => {
    const db = comoSandra()
    await assertFails(setDoc(doc(db, `${M}/n1`), mensaje('n1', 'emmanuel@elclubdelmate.com')))
    await assertFails(setDoc(doc(db, `${M}/n2`), mensaje('n2', 'ventas@elclubdelmate.com', { de: 'asistente' })))
    await assertFails(setDoc(doc(db, `${M}/n3`), mensaje('n3', 'ventas@elclubdelmate.com', { contestado: true })))
  })

  it('ni vacío, ni de más de 4000 letras, ni algo que no sea texto', async () => {
    const db = comoSandra()
    await assertFails(setDoc(doc(db, `${M}/n1`), mensaje('n1', 'ventas@elclubdelmate.com', { texto: '' })))
    await assertFails(setDoc(doc(db, `${M}/n2`), mensaje('n2', 'ventas@elclubdelmate.com', { texto: 'x'.repeat(4001) })))
    await assertFails(setDoc(doc(db, `${M}/n3`), mensaje('n3', 'ventas@elclubdelmate.com', { texto: 1234 })))
    await assertFails(setDoc(doc(db, `${M}/n5`), mensaje('n5', 'ventas@elclubdelmate.com', { texto: ['hola'] })))
    await assertSucceeds(setDoc(doc(db, `${M}/n4`), mensaje('n4', 'ventas@elclubdelmate.com', { texto: 'x'.repeat(4000) })))
  })
})

describe('el asistente: después de mandado', () => {
  it('de una respuesta del asistente solo se marca que se vio', async () => {
    await assertSucceeds(updateDoc(doc(comoSandra(), `${M}/a1`), { leido: true }))
    await assertFails(updateDoc(doc(comoSandra(), `${M}/a1`), { texto: 'Otra respuesta' }))
    // Con «leído» de por medio tampoco: a2 todavía no se vio.
    await assertFails(updateDoc(doc(comoSandra(), `${M}/a2`), { leido: true, texto: 'Otra' }))
  })

  it('una empleada no marca nada, y un mensaje de una persona no se retoca', async () => {
    await assertFails(updateDoc(doc(comoGabi(), `${M}/a1`), { leido: true }))
    await assertFails(updateDoc(doc(comoSandra(), `${M}/p1`), { texto: 'Lo que en realidad pregunté' }))
    await assertFails(updateDoc(doc(comoSandra(), `${M}/p1`), { contestado: true }))
    // Lo que se marca como visto son las respuestas, no los mensajes de una persona.
    await assertFails(updateDoc(doc(comoSandra(), `${M}/p1`), { leido: true }))
  })

  it('NADIE BORRA, ni el dueño', async () => {
    await assertFails(deleteDoc(doc(comoEmma(), `${M}/p1`)))
    await assertFails(deleteDoc(doc(comoSandra(), `${M}/a1`)))
  })
})

describe('el timbre del asistente y el resto del negocio', () => {
  it('el timbre no se lee ni se escribe desde la app, ni siendo dueño', async () => {
    await assertFails(getDoc(doc(comoEmma(), `${NEGOCIO}/timbreAsistente/ultimo`)))
    await assertFails(setDoc(doc(comoEmma(), `${NEGOCIO}/timbreAsistente/ultimo`), { cuando: 9 }))
  })

  it('lo demás del negocio sigue igual: una empleada carga una venta y lee los gastos', async () => {
    await assertSucceeds(setDoc(doc(comoGabi(), `${NEGOCIO}/ventas/v1`), { id: 'v1', total: 100 }))
    await assertSucceeds(getDocs(collection(comoGabi(), `${NEGOCIO}/movimientos`)))
  })
})
