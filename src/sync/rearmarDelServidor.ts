import { collection, documentId, getDocsFromServer, query, where } from 'firebase/firestore'
import type { EntradaHistorial, Jornada, Movimiento, Venta } from '../db/db'
import { sumarDias } from '../lib/tablero'
import { esTurnoCompleto, type DatosParaRearmar } from '../lib/rearmarTurnos'
import { aClaveDeNube, aClaveLocal } from './claves'
import { ID_NEGOCIO } from './config'
import { obtenerAuth, obtenerFirestore } from './firebase'

/**
 * Lo que hace falta para rearmar los turnos que no llegaron, leído del
 * SERVIDOR (30/11, COD-003). Ver lib/rearmarTurnos.ts.
 *
 * La primera versión leía de este aparato, y un aparato con copias viejas
 * tiene ventas de turnos que el servidor ya no tiene, o al revés: el 21/11
 * aparecieron 23 turnos «que faltaban», casi todos de esas copias. Lo que
 * falta en el servidor se pregunta al servidor.
 *
 * Qué se lee, para gastar pocas lecturas:
 * - Todos los turnos: son pocos, y los que quedaron a medias no tienen
 *   fecha, así que no se pueden buscar por fecha.
 * - Las ventas de los últimos `DIAS_PARA_ATRAS` días.
 * - Los movimientos y el historial solo de los turnos que faltan, de a 30
 *   (lo más que acepta Firestore en un `in`).
 */
export const DIAS_PARA_ATRAS = 60
const TANDA_IN = 30
/** Cuánto se espera al servidor antes de decir que no contesta. */
const ESPERA = 20000

function deA30(ids: string[]): string[][] {
  const tandas: string[][] = []
  for (let i = 0; i < ids.length; i += TANDA_IN) tandas.push(ids.slice(i, i + TANDA_IN))
  return tandas
}

/** null si no hay sesión: sin servidor no se puede saber qué le falta. */
export async function leerDelServidorParaRearmar(hoy: string): Promise<DatosParaRearmar | null> {
  if (!obtenerAuth().currentUser) return null
  const firestore = obtenerFirestore()
  const coleccion = (tabla: string) => collection(firestore, 'negocios', ID_NEGOCIO, tabla)

  const leer = async (): Promise<DatosParaRearmar> => {
    const [jornadasDocs, ventasDocs] = await Promise.all([
      getDocsFromServer(coleccion('jornadas')),
      getDocsFromServer(query(coleccion('ventas'), where('fecha', '>=', sumarDias(hoy, -DIAS_PARA_ATRAS)))),
    ])
    // El id sale del nombre del documento: uno a medias no lo tiene adentro.
    const jornadas = jornadasDocs.docs.map((d) => ({ ...d.data(), id: aClaveLocal(d.id) }) as Jornada)
    const ventas = ventasDocs.docs.map((d) => d.data() as Venta)

    const completos = new Set(jornadas.filter(esTurnoCompleto).map((j) => j.id))
    const faltan = [
      ...new Set([
        ...ventas.map((v) => v.jornadaId).filter((id): id is string => Boolean(id) && !completos.has(id!)),
        ...jornadas.filter((j) => !completos.has(j.id)).map((j) => j.id),
      ]),
    ]
    if (faltan.length === 0) return { jornadas, ventas, movimientos: [], historial: [] }

    const movimientos: Movimiento[] = []
    const historial: EntradaHistorial[] = []
    const borrados = new Set<string>()
    for (const tanda of deA30(faltan)) {
      const [m, h, b] = await Promise.all([
        getDocsFromServer(query(coleccion('movimientos'), where('jornadaId', 'in', tanda))),
        getDocsFromServer(query(coleccion('historial'), where('clave', 'in', tanda))),
        // Los que se borraron a propósito dejaron su constancia: no se reviven.
        getDocsFromServer(query(coleccion('borrados'), where(documentId(), 'in', tanda.map((id) => aClaveDeNube(`jornadas/${id}`))))),
      ])
      movimientos.push(...m.docs.map((d) => d.data() as Movimiento))
      historial.push(...h.docs.map((d) => d.data() as EntradaHistorial).filter((x) => x.tabla === 'jornadas'))
      for (const d of b.docs) borrados.add(aClaveLocal(d.id).slice('jornadas/'.length))
    }
    // Las ventas de los turnos que faltan que sean de antes de lo leído.
    const yaLeidas = new Set(ventas.map((v) => v.id))
    for (const tanda of deA30(faltan)) {
      for (const d of (await getDocsFromServer(query(coleccion('ventas'), where('jornadaId', 'in', tanda)))).docs) {
        const v = d.data() as Venta
        if (!yaLeidas.has(v.id)) ventas.push(v)
      }
    }
    return { jornadas, ventas, movimientos, historial, borrados }
  }

  let reloj: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('El servidor no contestó. Probá de nuevo en un rato.')), ESPERA)
  })
  try {
    return await Promise.race([leer(), limite])
  } finally {
    clearTimeout(reloj)
  }
}
