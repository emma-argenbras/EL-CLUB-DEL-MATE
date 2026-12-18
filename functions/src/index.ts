/**
 * Las funciones del timbre del asistente (30/11, COD-018). Escritas y
 * probadas en la rama: NO están desplegadas. Las despliega Emmanuel cuando
 * estén pegadas las reglas de la colección (ver el README, «El timbre del
 * asistente»). Ninguna clave está acá: las dos viven en Google Cloud Secret
 * Manager y la función las lee de ahí.
 *
 * - alLlegarMensaje: cuando Sandra escribe en la pantalla «Asistente»,
 *   despierta a la tarea del asistente (como mucho una vez cada 10 minutos).
 * - dispararPendientes: cada 10 minutos, saca lo que quedó esperando.
 * - mensajesAsistente: la puerta de la tarea. GET devuelve los mensajes sin
 *   contestar; POST guarda una respuesta. Solo con la segunda clave.
 */
import { timingSafeEqual } from 'node:crypto'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, type Transaction } from 'firebase-admin/firestore'
import { defineSecret, defineString } from 'firebase-functions/params'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import {
  alLlegarUnMensaje,
  alPasarElReloj,
  claveValida,
  ESTADO_INICIAL,
  respuestaValida,
  siFalloElDisparo,
  textoDelDisparo,
  type Decision,
  type EstadoDelTimbre,
} from './logica.js'

initializeApp()
const db = getFirestore()

const NEGOCIO = 'negocios/el-club-del-mate'
const MENSAJES = `${NEGOCIO}/mensajesAsistente`
const ESTADO = `${NEGOCIO}/timbreAsistente/estado`

/** La clave del disparador API de la tarea del asistente (la da claude.ai una sola vez). */
const CLAVE_DISPARO = defineSecret('ASISTENTE_CLAVE_DISPARO')
/** La segunda clave: con ella la tarea lee los mensajes y contesta. */
const CLAVE_RESPUESTA = defineSecret('ASISTENTE_CLAVE_RESPUESTA')
/** El id de la tarea del asistente en claude.ai/code (no es secreto). */
const ID_TAREA = defineString('ASISTENTE_ID_TAREA')

async function despertar(mensajes: number): Promise<void> {
  const r = await fetch(`https://api.anthropic.com/v1/claude_code/routines/${ID_TAREA.value()}/fire`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${CLAVE_DISPARO.value()}`,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ text: textoDelDisparo(mensajes) }),
  })
  if (!r.ok) throw new Error(`El disparo no entró: ${r.status}`)
}

/** Decide en una transacción (dos mensajes juntos no disparan dos veces) y después dispara. */
async function decidirYDisparar(decidir: (antes: EstadoDelTimbre) => Decision): Promise<void> {
  const ref = db.doc(ESTADO)
  let antes: EstadoDelTimbre = ESTADO_INICIAL
  const decision = await db.runTransaction(async (t: Transaction) => {
    const doc = await t.get(ref)
    antes = { ...ESTADO_INICIAL, ...(doc.data() as Partial<EstadoDelTimbre> | undefined) }
    const d = decidir(antes)
    t.set(ref, d.estado)
    return d
  })
  if (!decision.disparar) return
  try {
    await despertar(decision.mensajes)
  } catch (e) {
    // Quedan esperando: salen en la pasada siguiente.
    await ref.set(siFalloElDisparo(antes, decision))
    throw e
  }
}

export const alLlegarMensaje = onDocumentCreated({ document: `${MENSAJES}/{id}`, secrets: [CLAVE_DISPARO] }, async (evento) => {
  if (evento.data?.data()?.de !== 'persona') return
  await decidirYDisparar((antes) => alLlegarUnMensaje(antes, Date.now()))
})

export const dispararPendientes = onSchedule({ schedule: 'every 10 minutes', secrets: [CLAVE_DISPARO] }, async () => {
  await decidirYDisparar((antes) => alPasarElReloj(antes, Date.now()))
})

export const mensajesAsistente = onRequest({ secrets: [CLAVE_RESPUESTA] }, async (pedido, respuesta) => {
  if (!claveValida(pedido.get('authorization'), CLAVE_RESPUESTA.value(), timingSafeEqual)) {
    respuesta.status(401).json({ error: 'Clave inválida.' })
    return
  }
  if (pedido.method === 'GET') {
    const sinContestar = await db.collection(MENSAJES).where('de', '==', 'persona').where('contestado', '==', false).orderBy('cuando').limit(50).get()
    respuesta.json({ mensajes: sinContestar.docs.map((d) => ({ id: d.id, ...d.data() })) })
    return
  }
  if (pedido.method !== 'POST') {
    respuesta.status(405).json({ error: 'Solo GET o POST.' })
    return
  }
  const r = respuestaValida(pedido.body)
  if (typeof r === 'string') {
    respuesta.status(400).json({ error: r })
    return
  }
  const lote = db.batch()
  const nuevo = db.collection(MENSAJES).doc()
  lote.set(nuevo, { id: nuevo.id, de: 'asistente', texto: r.texto, cuando: Date.now(), enRespuestaA: r.enRespuestaA, leido: false, contestado: true })
  // Lo contestado deja de salir en el GET: el de la respuesta, o todo lo de antes.
  const aMarcar = r.enRespuestaA
    ? [db.collection(MENSAJES).doc(r.enRespuestaA)]
    : (await db.collection(MENSAJES).where('de', '==', 'persona').where('contestado', '==', false).get()).docs.map((d) => d.ref)
  for (const ref of aMarcar) lote.update(ref, { contestado: true })
  await lote.commit()
  respuesta.json({ id: nuevo.id })
})
