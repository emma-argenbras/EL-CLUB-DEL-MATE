import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore/lite'
import { problemaDelMensaje, type MensajeAsistente } from '../lib/asistente'
import { ID_NEGOCIO } from './config'
import { obtenerAuth } from './firebase'

/**
 * Los mensajes al asistente, en el servidor (30/11, COD-018). Como los
 * sueldos (ver sueldosNube.ts), no pasan por el motor ni quedan guardados
 * en el aparato: la versión liviana de Firestore pide y contesta, sin cache.
 * Lo que Sandra le cuenta al asistente no tiene que quedar en la compu del
 * local. Las respuestas las escribe la función `mensajesAsistente`.
 */
const COLECCION = 'mensajesAsistente'

let liviana: Firestore | null = null
function base(): Firestore {
  if (!liviana) {
    liviana = getFirestore(obtenerAuth().app)
    if (import.meta.env.VITE_FIREBASE_EMULADOR) {
      try {
        connectFirestoreEmulator(liviana, '127.0.0.1', 8080)
      } catch {
        /* Ya conectada por la pantalla de sueldos: es la misma. */
      }
    }
  }
  return liviana
}

/** Los últimos mensajes, de lo más viejo a lo más nuevo. */
export async function leerMensajes(): Promise<MensajeAsistente[]> {
  const r = await getDocs(query(collection(base(), 'negocios', ID_NEGOCIO, COLECCION), orderBy('cuando', 'desc'), limit(100)))
  return r.docs.map((d) => ({ ...(d.data() as MensajeAsistente), id: d.id })).reverse()
}

export async function mandarMensaje(texto: string, quien: { email: string | null; nombre: string | null }): Promise<void> {
  const problema = problemaDelMensaje(texto)
  if (problema) throw new Error(problema)
  const ref = doc(collection(base(), 'negocios', ID_NEGOCIO, COLECCION))
  const mensaje: MensajeAsistente = {
    id: ref.id,
    de: 'persona',
    texto: texto.trim(),
    cuando: Date.now(),
    quien: quien.email,
    quienNombre: quien.nombre,
    contestado: false,
  }
  await setDoc(ref, mensaje)
}

/** Marca como vistas las respuestas que ya se mostraron. */
export async function marcarLeidas(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => updateDoc(doc(base(), 'negocios', ID_NEGOCIO, COLECCION, id), { leido: true })))
}
