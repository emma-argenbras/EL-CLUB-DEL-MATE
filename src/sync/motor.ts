import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  documentId,
  getDocs,
  getDocsFromServer,
  increment,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore'
import Dexie from 'dexie'
import { ESPERA_PERFIL_MS, queHacerAlEntrar, queHacerSiNoDejaLeer, type PerfilPropio, type QuedoAfuera } from './perfilAlEntrar'
import {
  comoRemoto,
  db,
  type Jornada,
  type Movimiento,
  type Venta,
  engancharAutor,
  engancharSync,
  guardarAjuste,
  leerAjuste,
  nuevoId,
  type AccionCambio,
  type ExtraDelCambio,
  type NombreTabla,
  type Rol,
  type SeccionId,
  ID_ARRANQUE_HISTORIAL,
} from '../db/db'
import { sinCamposSueltos } from '../db/rutasConPunto'
import { aClaveDeNube, aClaveLocal } from './claves'
import { aplicarCambiosRemotos, type FalloAlRecibir } from './aplicarRemotos'
import { colaPorClave, esperarLoBajado } from './enOrden'
import {
  compararConServidor,
  cuelgaDeRetenido,
  decidirRetenidos,
  type Coincidencia,
  type SubidaRetenida,
  type TurnoRetenido,
} from './retener'
import { ID_NEGOCIO } from './config'
import { anotarRechazoVisible, fijarEstadoNube, obtenerEstadoNube } from './estado'
import {
  claveDeFila,
  clasificarPendiente,
  describirPendiente,
  faltanEnTabla,
  filasRetenidasEn,
  firmadosPorOtroEn,
  motivoDeRechazo,
  turnosQueFaltan,
  type RenglonRevision,
  type Revision,
  type TurnoSinSubir,
} from './sinSubir'
import { haceCuanto, hoyISO } from '../lib/formato'
import {
  anotarCaida,
  anotarQueVolvio,
  esperaParaReabrir,
  estadoTrasRecibir,
  textoDeTablasSinRecibir,
} from './escuchas'
import { enTandas, type RevisionConstancias } from './constancias'
import { sumarDias } from '../lib/tablero'
import { estaAlMando, soloMira } from './permisos'
import {
  camposParaConservar,
  motivosDelRechazo,
  textoDelRechazo,
  type MotivoRechazo,
} from './motivoRechazo'
import { crearAuthSecundario, obtenerAuth, obtenerFirestore } from './firebase'
import { autorDeLaSesion, fijarSesion, obtenerSesion } from './sesion'

const TABLAS: NombreTabla[] = [
  'productos',
  'jornadas',
  'ventas',
  'movimientos',
  'proveedores',
  'usuarios',
  'historialProductos',
  'movimientosProveedor',
  // El historial sincroniza: el dueño tiene que ver en su pantalla los
  // cambios que hizo otra persona en otro dispositivo, que es el punto
  // de tener un historial.
  'historial',
  // Los borrados a proposito. Tienen que viajar: son la unica forma de
  // que un dispositivo que estuvo desconectado no vuelva a subir lo que
  // se borro mientras no miraba.
  'borrados',
  // Los conteos de la caja grande (06/11): el punto de partida de su
  // saldo tiene que ser el mismo en todos los aparatos.
  'arqueosCuenta',
  // La agenda de vencimientos (06/11): la carga Emmanuel una vez y la
  // ven todos los que pagan.
  'vencimientos',
  // Los pedidos de insumos (06/11): los anota cualquiera, los resuelve
  // quien compra.
  'pedidos',
  // Lo que comparten todos los aparatos (30/11): el costo de la bolsa de
  // regalo tiene que ser el mismo en la Caja y en Productos.
  'configuracion',
]

/**
 * El unico mail que puede auto-asignarse el rol "owner" la primera vez que
 * se loguea (arranque de la cuenta). Tiene que ser exactamente la misma
 * lista que en firestore.rules (esFundador).
 *
 * Hasta el 20/11 estaba tambien el de Sebastian: se saco porque va a
 * entrar solo a mirar, y este arranque lo hacia dueño completo en su
 * primer login. A un dueño nuevo lo da de alta otro dueño desde Ajustes.
 */
export const EMAILS_FUNDADORES = ['emmanuel@elclubdelmate.com']

/**
 * Clave donde cada dispositivo anota cuando fue la ultima vez que
 * recibio datos del servidor. Vive en "ajustes", que a proposito NO se
 * sincroniza: es informacion de ESTE aparato, y justamente sirve para
 * detectar que este aparato se quedo atras.
 */
export const CLAVE_ULTIMA_SYNC = 'ultimaSync'

/**
 * Cada cuanto se anota. Sin esto se escribiria en la base local con
 * cada snapshot que llega, que en un dia normal son cientos: para saber
 * "hace cuantos dias que no sincroniza" alcanza con la precision de
 * unos minutos.
 */
const CADA_CUANTO_ANOTAR = 5 * 60 * 1000
let ultimaAnotacion = 0

async function anotarSincronizacion(): Promise<void> {
  const ahora = Date.now()
  if (ahora - ultimaAnotacion < CADA_CUANTO_ANOTAR) return
  ultimaAnotacion = ahora
  await guardarAjuste(CLAVE_ULTIMA_SYNC, String(ahora))
}

/**
 * Claves cuya escritura el servidor rechazo hace poco.
 *
 * Firestore revierte su cache local cuando una escritura se rechaza, y
 * esa reversion llega al listener como un 'removed'. Sin esta lista no
 * hay forma de distinguir eso de un borrado real hecho por otra persona,
 * y la app terminaba borrando localmente lo que la persona acababa de
 * cargar.
 *
 * Se limpian solas: si el problema se arregla y el dato sube bien, el
 * eco siguiente ya no es un rechazo.
 */
const rechazosRecientes = new Set<string>()

/**
 * Manda un lote sin que un rechazo borre lo que hay en este aparato.
 *
 * Un lote se aplica primero en la cache de Firestore y despues va al
 * servidor. Si el servidor lo rechaza --alcanza con UNA fila que las
 * reglas no aceptan--, Firestore deshace el lote entero, y para el
 * listener eso es un 'removed' por cada fila: borraba de este aparato
 * todo lo que venia en el lote. Paso en la prueba del 04/11 contra los
 * emuladores: una venta que estaba solo en este aparato viajo en el
 * mismo lote que un renglon del historial que no podia subir, y la
 * venta desaparecio del aparato sin haber llegado nunca al servidor.
 *
 * Las claves se anotan como rechazo ANTES de mandar, asi la reversion
 * no le gana de mano al catch: si el lote entra, se desanotan.
 */
async function mandarLoteSinPerder(
  lote: ReturnType<typeof writeBatch>,
  filas: { tabla: NombreTabla; clave: string }[],
): Promise<void> {
  const claves = filas.map(({ tabla, clave }) => `${tabla}/${aClaveDeNube(clave)}`)
  for (const c of claves) rechazosRecientes.add(c)
  await lote.commit()
  for (const c of claves) rechazosRecientes.delete(c)
}

/** La escucha abierta de cada tabla (ver escuchas.ts). */
const escuchas = new Map<NombreTabla, Unsubscribe>()
/** La reapertura programada de las escuchas que se cayeron. */
const reaperturas = new Map<NombreTabla, ReturnType<typeof setTimeout>>()
let motorIniciado = false
let controlPeriodico: ReturnType<typeof setInterval> | null = null

/** Cada cuanto se vuelve a controlar si quedo algo sin subir. */
const CADA_CUANTO_CONTROLAR = 5 * 60 * 1000

/**
 * Cuanto se espera a que termine de guardarse lo que bajo de una tabla
 * antes de comparar lo de este aparato contra el servidor. Es mucho a
 * proposito: en un celular lento con la base entera puede tardar, y lo
 * que no se sube en esta pasada lo mira el control periodico.
 */
const LIMITE_ESPERA_BAJADA = 3 * 60 * 1000

/** Convierte undefined en null: Firestore no acepta valores undefined. */
function limpiar(obj: Record<string, unknown>): Record<string, unknown> {
  const limpio: Record<string, unknown> = {}
  for (const [clave, valor] of Object.entries(obj)) {
    limpio[clave] = valor === undefined ? null : valor
  }
  return limpio
}

/**
 * Esta sesión es de un dueño que solo mira (20/11): no sube nada. La app
 * no le ofrece cargar ni cambiar nada, y las reglas del servidor se lo
 * rechazarían igual; esto evita siquiera intentarlo, y que algo que este
 * aparato tenga de antes (de otra persona que lo usó) suba a su nombre.
 *
 * Se averigua preguntándole al servidor antes de la subida inicial: el
 * perfil de la sesión llega un rato después, y para entonces la subida ya
 * habría arrancado.
 */
let modoSoloMira = false

/** Corta la cadena de la subida inicial sin que cuente como error. */
class SoloMira extends Error {}

function estaSesionSoloMira(): boolean {
  return modoSoloMira || soloMira(obtenerSesion().perfil)
}

/** El rol de esta cuenta según el servidor; sin internet, según este aparato. */
async function soloMiraSegunElServidor(uid: string): Promise<boolean> {
  const ref = doc(obtenerFirestore(), 'negocios', ID_NEGOCIO, 'usuarios', uid)
  try {
    return (await getDocFromServer(ref)).data()?.rol === 'socio'
  } catch {
    return (await db.usuarios.get(uid))?.rol === 'socio'
  }
}

function pushCambio(tabla: NombreTabla, accion: AccionCambio, clave: string, doc_: unknown, extra?: ExtraDelCambio) {
  const auth = obtenerAuth()
  if (!auth.currentUser) return
  if (estaSesionSoloMira()) return
  const firestore = obtenerFirestore()

  // La clave se escapa para nombrar el documento (ver claves.ts): hay
  // 34 codigos de producto con barra, y la barra es el separador de
  // rutas de Firestore. Sin esto, doc() TIRA --no rechaza, tira-- y la
  // excepcion ni siquiera llegaba a avisarRechazo: el producto se
  // guardaba local y no subia nunca, en silencio.
  const idEnLaNube = aClaveDeNube(clave)
  let referencia
  try {
    referencia = doc(firestore, 'negocios', ID_NEGOCIO, tabla, idEnLaNube)
  } catch (e) {
    avisarRechazo(tabla, clave, e)
    return
  }
  if (accion === 'borrar') {
    deleteDoc(referencia).catch((e) =>
      avisarRechazo(tabla, clave, e, { accion, referencia, enviado: null }),
    )
  } else if (accion === 'actualizar') {
    // Solo los campos que cambiaron. mergeFields y no merge: con merge,
    // un objeto adentro (los billetes de un arqueo) se mezclaria con el
    // viejo en vez de reemplazarlo; con mergeFields cada campo nombrado
    // se reemplaza entero.
    const datos = limpiar(doc_ as Record<string, unknown>)
    // El stock movido por una venta, un cambio o un ingreso va como
    // diferencia (18/12, COD-054): el servidor la suma a lo que tenga, así
    // dos aparatos que venden lo mismo, o uno que estuvo sin conexión, no
    // se pisan. Lo que vuelve del servidor pisa el número de acá, como
    // siempre. El stock escrito a mano sigue yendo como número.
    //
    // Va en su propia escritura y con merge: con mergeFields, un campo
    // nombrado en la máscara que lleva increment() se borra antes de
    // sumarle, y el stock quedaba en la diferencia sola (−1 en vez de 9).
    if (tabla === 'productos' && extra?.stockDiferencia !== undefined && 'stock' in datos) {
      const { stock: _numero, ...resto } = datos
      if (Object.keys(resto).length > 0) {
        setDoc(referencia, resto, { mergeFields: Object.keys(resto) }).catch((e) =>
          avisarRechazo(tabla, clave, e, { accion, referencia, enviado: resto }),
        )
      }
      const diferencia = { stock: increment(extra.stockDiferencia) }
      setDoc(referencia, diferencia, { merge: true }).catch((e) =>
        avisarRechazo(tabla, clave, e, { accion, referencia, enviado: { stock: extra.stockDiferencia } }),
      )
      return
    }
    setDoc(referencia, datos, { mergeFields: Object.keys(datos) }).catch((e) =>
      avisarRechazo(tabla, clave, e, { accion, referencia, enviado: datos }),
    )
  } else {
    const datos = limpiar(doc_ as Record<string, unknown>)
    setDoc(referencia, datos).catch((e) =>
      avisarRechazo(tabla, clave, e, { accion, referencia, enviado: datos }),
    )
  }
}

/** Lo que se intento mandar, para poder explicar despues por que no entro. */
interface IntentoRechazado {
  accion: AccionCambio
  referencia: DocumentReference
  /** Con 'actualizar', solo los campos que se mandaron. */
  enviado: Record<string, unknown> | null
}

function esPermisoDenegado(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'permission-denied'
}

/**
 * Cuando el servidor rechaza una escritura.
 *
 * Esto pasaba en silencio: un console.warn que nadie mira. Y el rechazo
 * no es inocuo --Firestore revierte la escritura optimista de su cache y
 * eso llega como un cambio 'removed', o sea que el dato desaparece de la
 * pantalla-- asi que quedaba como "lo cargue y se borro", sin ninguna
 * pista de por que. Una vez costo varias semanas de trabajo de una
 * persona: cargaba la caja de la mañana y se le iba.
 *
 * Ahora el estado de la nube pasa a 'error' con el motivo, que es lo que
 * el Panel y la campana ya muestran. No arregla la causa, pero la hace
 * visible el primer dia en vez de a las tres semanas.
 */
function avisarRechazo(
  tabla: NombreTabla,
  clave: string,
  error: unknown,
  intento?: IntentoRechazado,
): void {
  const mensaje = error instanceof Error ? error.message : String(error)
  // Se anota con el nombre que tiene el documento en la nube, que es el
  // que va a venir en el snapshot cuando llegue el eco del rechazo.
  rechazosRecientes.add(`${tabla}/${aClaveDeNube(clave)}`)
  console.warn(`El servidor rechazo un cambio en ${tabla}:`, error)
  const texto = `El servidor rechazó un cambio en ${tabla} (${clave}). Lo que cargaste puede no haberse guardado. (${mensaje})`
  fijarEstadoNube({ estado: 'error', error: texto })
  // En el cartel va sin el mensaje tecnico de Firebase, que es largo y
  // no le dice nada a quien esta en el mostrador. El completo queda en
  // la constancia del servidor.
  const textoCorto = `El servidor no aceptó un cambio en ${tabla} (${clave}). Lo que cargaste puede no haberse guardado.`

  // En productos se averigua el motivo exacto: la regla tiene varias
  // condiciones y Firestore no dice cual fallo. Ver motivoRechazo.ts.
  if (tabla === 'productos' && intento && esPermisoDenegado(error)) {
    // Fuera de la transaccion de Dexie: el envio salio de un gancho de
    // la base local, y esa transaccion ya termino. Sin esto, lo que
    // esta funcion escribe en la base local tira TransactionInactiveError
    // (la prueba contra el emulador lo agarro: el servidor quedaba bien
    // y este dispositivo seguia mostrando lo viejo).
    Dexie.ignoreTransaction(() => explicarRechazoDeProducto(clave, intento, mensaje)).catch((e) => {
      console.warn('No se pudo averiguar el motivo del rechazo:', e)
      anotarRechazoVisible(textoCorto)
      void dejarConstanciaDelRechazo(tabla, clave, intento.accion, texto, null, 'no')
    })
    return
  }
  // El aviso de arriba lo borra el proximo snapshot --que en un rechazo
  // es justamente la reversion, milisegundos despues--, asi que hasta
  // el 22/10 nadie llegaba a verlo. Este queda hasta que la persona lo
  // lee.
  anotarRechazoVisible(textoCorto)
  void dejarConstanciaDelRechazo(tabla, clave, intento?.accion ?? 'guardar', texto, null, 'no')
}

/**
 * Le pregunta al servidor --no a la copia local-- como esta el producto
 * y como figura el perfil propio, y con eso dice que condicion de la
 * regla fallo.
 *
 * Si lo unico que fallaba era un dato que el cambio dejaba vacio, lo
 * vuelve a mandar sin esos campos: el servidor conserva lo que tenia y
 * el resto de la edicion (el precio, el costo, el desarchivado) entra.
 */
async function explicarRechazoDeProducto(
  clave: string,
  intento: IntentoRechazado,
  mensajeOriginal: string,
): Promise<void> {
  const firestore = obtenerFirestore()
  const uid = obtenerAuth().currentUser?.uid
  const [enElServidor, perfil] = await Promise.all([
    getDocFromServer(intento.referencia),
    uid
      ? getDocFromServer(doc(firestore, 'negocios', ID_NEGOCIO, 'usuarios', uid))
      : Promise.resolve(null),
  ])
  const servidor = enElServidor.exists() ? enElServidor.data() : null
  // La regla ve el documento como quedaria: con una actualizacion
  // parcial, eso es lo del servidor con los campos mandados encima.
  const comoQuedaria =
    intento.accion === 'actualizar' && intento.enviado
      ? { ...(servidor ?? {}), ...intento.enviado }
      : intento.enviado
  const motivos = motivosDelRechazo(
    intento.accion === 'borrar' ? 'borrar' : 'guardar',
    comoQuedaria,
    servidor,
    perfil && perfil.exists() ? perfil.data() : null,
  )

  // Un borrado que no entra sobre un producto que en el servidor ya esta
  // archivado es lo esperado mientras las reglas no permitan borrar
  // productos: es el segundo paso de cambiar un codigo, y el primero
  // (archivarlo) ya entro. No hay nada que la persona tenga que hacer.
  const borradoEsperable =
    intento.accion === 'borrar' &&
    servidor?.archivado === true &&
    motivos.length === 1 &&
    motivos[0].tipo === 'borrar-no-permitido'

  const conservar = intento.enviado ? camposParaConservar(motivos) : null
  let reintento: 'entro' | 'no' | null = null
  if (conservar && intento.enviado) {
    const sinVacios = Object.fromEntries(
      Object.entries(intento.enviado).filter(([campo]) => !conservar.includes(campo)),
    )
    try {
      await setDoc(intento.referencia, sinVacios, { mergeFields: Object.keys(sinVacios) })
      reintento = 'entro'
      // El rechazo ya le devolvio a este dispositivo lo viejo del
      // servidor. Lo que quedo alla ahora es lo nuevo con lo conservado:
      // se trae, porque el eco de una escritura propia no llega por el
      // listener.
      const fresco = await getDocFromServer(intento.referencia)
      if (fresco.exists()) {
        // Lo del servidor se trae antes; adentro solo se guarda.
        const delServidor = sinCamposSueltos({ ...fresco.data() })
        await comoRemoto(db.table('productos'), async () => {
          await db.table('productos').put(delServidor)
        })
      }
    } catch (e) {
      console.warn('Tampoco entro sin los campos vacios:', e)
      reintento = 'no'
    }
  }

  let texto = textoDelRechazo(clave, motivos)
  if (reintento === 'entro') {
    texto += ' Se volvió a mandar sin esos campos --quedaron como estaban en el servidor-- y el resto del cambio entró.'
  } else if (borradoEsperable) {
    texto += ' El producto ya está archivado en el servidor: no se ve en ningún lado.'
  } else if (reintento === 'no') {
    // Si sin esos campos tampoco entro, la cuenta de esta app no cierra
    // con lo que dice el servidor: lo mas probable es que las reglas
    // publicadas no sean las que esta app conoce.
    texto +=
      ' Se volvió a mandar sin esos campos y tampoco entró: el servidor tiene otra condición que esta versión de la app no conoce. El cambio no se guardó.'
  } else {
    texto += ' El cambio no se guardó: en este dispositivo vuelve a verse lo que hay en el servidor.'
  }

  if (reintento !== 'entro' && !borradoEsperable) anotarRechazoVisible(texto)
  else fijarEstadoNube({ error: null })
  await dejarConstanciaDelRechazo(
    'productos',
    clave,
    intento.accion,
    texto,
    motivos,
    reintento ?? (borradoEsperable ? 'esperable' : 'no'),
    mensajeOriginal,
  )
}

/**
 * Deja el rechazo anotado en el servidor (coleccion `rechazos`), para
 * que el dueño lo vea desde la consola de Firebase sin tener que
 * pedirle a nadie que le saque una foto a la pantalla. Si tampoco se
 * puede escribir ahi (perfil desactivado, sin internet), se sigue: es
 * una constancia, no parte del trabajo.
 */
async function dejarConstanciaDelRechazo(
  tabla: NombreTabla,
  clave: string,
  accion: AccionCambio | 'recibir' | 'revisar' | 'descartar' | 'escuchar',
  texto: string,
  motivos: MotivoRechazo[] | null,
  reintento: 'entro' | 'no' | 'esperable',
  mensajeOriginal?: string,
  extra?: Record<string, unknown>,
): Promise<void> {
  try {
    const usuario = obtenerAuth().currentUser
    await setDoc(doc(obtenerFirestore(), 'negocios', ID_NEGOCIO, 'rechazos', nuevoId()), {
      cuando: Date.now(),
      quien: usuario?.email ?? null,
      uid: usuario?.uid ?? null,
      tabla,
      clave,
      accion,
      texto,
      motivos: motivos ? JSON.parse(JSON.stringify(motivos)) : null,
      reintento,
      mensajeOriginal: mensajeOriginal ?? null,
      ...(extra ? JSON.parse(JSON.stringify(extra)) : {}),
    })
  } catch (e) {
    console.warn('No se pudo dejar constancia del rechazo:', e)
  }
}

/**
 * Sube todo lo que ya hay en el dispositivo. Se usa una vez, al iniciar
 * sesion — puede ser el primer catalogo entero (miles de productos), asi
 * que va en lotes (limite de Firestore: 500 operaciones por lote) en vez
 * de un pedido de red por cada fila, que en el primer login real se
 * volvia lentisimo y saturaba la base local con el eco de cada escritura.
 *
 * Solo sube lo que el servidor NO tiene todavia. Es la diferencia entre
 * "traigo lo mio" y "piso lo de todos": un celular recien instalado
 * arranca con el catalogo semilla, que es una foto vieja, y subirlo tal
 * cual dejaria el catalogo del negocio con los precios de esa foto. Lo
 * que ya esta en el servidor es de todos y manda.
 *
 * El costo de esto es que una edicion hecha en este dispositivo SIN
 * sesion iniciada, sobre algo que ya existe en el servidor, no sube en
 * este momento. Es la decision correcta: entre perder una edicion suelta
 * y pisar el catalogo entero con datos viejos, se pierde la edicion. Con
 * la sesion abierta no aplica: ahi cada cambio sube solo, incluso sin
 * internet (Firestore lo encola y lo manda cuando vuelve).
 */
async function empujarTodoLocal() {
  const firestore = obtenerFirestore()
  const operaciones: { tabla: NombreTabla; clave: string }[] = []

  // Lo que se borro a proposito, preguntado AL SERVIDOR y no a la copia
  // local: este es justamente el caso en que la copia local esta
  // atrasada. Sin esto, un dispositivo que estuvo apagado mientras se
  // borraba un turno lo vuelve a subir al encenderse, y el borrado se
  // deshace solo.
  const borrados = new Set<string>()
  try {
    const docs = await getDocs(collection(firestore, 'negocios', ID_NEGOCIO, 'borrados'))
    for (const d of docs.docs) borrados.add(aClaveLocal(d.id))
  } catch (e) {
    // Si no se pueden leer, se sube igual: perder un dato por no poder
    // leer una lista seria peor que revivir uno borrado, que al menos
    // se vuelve a borrar.
    console.warn('No se pudo leer la lista de borrados:', e)
  }

  // Los turnos primero, y con sus datos: un turno local que el servidor
  // ya tiene para esa fecha y horario con otro id no se sube, ni sus
  // ventas ni sus egresos (ver retener.ts). Las tablas van en un orden
  // que deja 'jornadas' antes que 'ventas' y 'movimientos'.
  const retenidos = new Set<string>()
  {
    const jornadasServidor = (
      await getDocs(collection(firestore, 'negocios', ID_NEGOCIO, 'jornadas'))
    ).docs.map((d) => d.data() as Pick<Jornada, 'id' | 'fecha' | 'turno'>)
    const ids = new Set(jornadasServidor.map((j) => aClaveDeNube(j.id)))
    // Sin saber que turnos de este aparato faltan de verdad no se puede
    // decidir que retener: no se sube nada en esta pasada.
    if (!(await esperarLoBajado(guardadoEnOrden, 'jornadas', LIMITE_ESPERA_BAJADA))) {
      console.warn('La subida inicial no corre: todavia se esta guardando lo que bajo de jornadas.')
      return
    }
    const jornadasSinSubir = (await db.jornadas.toArray()).filter(
      (j) => !ids.has(aClaveDeNube(j.id)) && !borrados.has(`jornadas/${j.id}`),
    )
    const turnosRetenidos =
      jornadasSinSubir.length > 0
        ? decidirRetenidos(
            jornadasSinSubir,
            jornadasServidor,
            await db.ventas.toArray(),
            await db.movimientos.toArray(),
          )
        : []
    for (const t of turnosRetenidos) retenidos.add(t.id)
    await anotarRetenidos(turnosRetenidos)
  }

  for (const tabla of TABLAS) {
    const enElServidor = new Set(
      (await getDocs(collection(firestore, 'negocios', ID_NEGOCIO, tabla))).docs.map((d) => d.id),
    )
    // Lo de este aparato se lee recien cuando termino de guardarse lo
    // que bajo de esta tabla (ver esperarLoBajado). Si se lee antes, una
    // fila que otro aparato borro mientras este estaba cerrado todavia
    // esta aca, parece "la tengo yo y el servidor no", y se vuelve a
    // subir: lo borrado reaparece para todos.
    if (!(await esperarLoBajado(guardadoEnOrden, tabla, LIMITE_ESPERA_BAJADA))) {
      console.warn(`No se sube nada de ${tabla} en esta pasada: todavia se esta guardando lo que bajo.`)
      continue
    }
    const filas = await db.table(tabla).toArray()
    for (const fila of filas) {
      const clave =
        tabla === 'productos' ? (fila as { codigo: string }).codigo : (fila as { id: string }).id
      // Se compara contra el nombre que el documento tiene alla, no el
      // de aca: para los codigos con barra no son el mismo.
      if (enElServidor.has(aClaveDeNube(clave))) continue
      if (borrados.has(`${tabla}/${clave}`)) continue
      if (cuelgaDeRetenido(tabla, fila as Record<string, unknown>, retenidos)) continue
      // La marca de arranque del historial la pone cada aparato para si
      // (ver marcarArranqueDelHistorial): va firmada por 'sistema' y las
      // reglas no la dejan subir. En un lote, tiraba abajo todo el lote.
      if (tabla === 'historial' && clave === ID_ARRANQUE_HISTORIAL) continue
      operaciones.push({ tabla, clave })
    }
  }

  const TAMANO_LOTE = 400
  const rechazadas: string[] = []
  let algunLoteFallo = false
  for (let i = 0; i < operaciones.length; i += TAMANO_LOTE) {
    const lote = writeBatch(firestore)
    const enEsteLote: { tabla: NombreTabla; clave: string }[] = []
    for (const { tabla, clave } of operaciones.slice(i, i + TAMANO_LOTE)) {
      // Entre que se armo la lista y este momento pudo llegar el borrado
      // de esa fila desde otro aparato: lo que ya no esta aca no se
      // sube. Y lo que sigue aca se manda como esta ahora, no como
      // estaba cuando se armo la lista.
      const fila = (await db.table(tabla).get(clave)) as Record<string, unknown> | undefined
      if (fila === undefined) continue
      const datos = limpiar(fila)
      // Cada referencia va en su propio try. doc() tira al armar la
      // referencia, no al enviarla, asi que antes una sola clave mala
      // cortaba el armado del lote y con el se cortaba todo lo que
      // venia despues en la cola: el resto de los productos, los
      // turnos, las ventas y los proveedores. Por eso quedaron
      // productos apuntando a proveedores que en el servidor no
      // existen. Ahora una clave mala se saltea sola y el resto sube.
      try {
        lote.set(doc(firestore, 'negocios', ID_NEGOCIO, tabla, aClaveDeNube(clave)), datos)
        enEsteLote.push({ tabla, clave })
      } catch (e) {
        rechazadas.push(`${tabla}/${clave}`)
        console.warn(`No se pudo armar la referencia de ${tabla}/${clave}:`, e)
      }
    }
    // Un lote es todo o nada: una sola fila que las reglas rechazan
    // tira abajo las otras 399, en cada arranque, en silencio. Eso es
    // lo que dejaba un numero fijo en el aviso «sin subir». Si un lote
    // falla, la revision lo intenta de a uno y dice que no entro y por que.
    await mandarLoteSinPerder(lote, enEsteLote).catch((e) => {
      console.warn('No se pudo subir un lote de datos:', e)
      algunLoteFallo = true
    })
  }
  if (rechazadas.length > 0) {
    fijarEstadoNube({
      estado: 'error',
      error: `Quedaron ${rechazadas.length} registros sin subir porque su clave no es válida para el servidor (${rechazadas.slice(0, 3).join(', ')}…).`,
    })
  }
  if (algunLoteFallo) await revisarPendientes()
}

/** Donde queda anotado, en este aparato, lo que la subida retuvo. */
export const CLAVE_SUBIDA_RETENIDA = 'subidaRetenida'

async function anotarRetenidos(turnos: TurnoRetenido[]): Promise<void> {
  fijarEstadoNube({ retenidos: turnos })
  const anotado: SubidaRetenida = { cuando: Date.now(), turnos }
  await guardarAjuste(CLAVE_SUBIDA_RETENIDA, turnos.length > 0 ? JSON.stringify(anotado) : '')
  if (turnos.length > 0) console.warn('Subida retenida para no duplicar turnos:', turnos)
}

/** Lo retenido en este aparato, para la pantalla de Ajustes aunque se recargue. */
export async function leerRetenidos(): Promise<TurnoRetenido[]> {
  const texto = await leerAjuste(CLAVE_SUBIDA_RETENIDA)
  if (!texto) return []
  try {
    return (JSON.parse(texto) as SubidaRetenida).turnos
  } catch {
    return []
  }
}

/**
 * "Ya estaba cargado desde otro aparato": el turno retenido, sus ventas y
 * sus egresos se borran de ESTE aparato nada mas. Nunca estuvieron en el
 * servidor, asi que no hay nada que borrar alla ni constancia que dejar
 * en `borrados`. Va en comoRemoto para que no viaje ni se anote como
 * borrado de la persona.
 */
export async function descartarTurnoRetenido(id: string): Promise<void> {
  await comoRemoto([db.jornadas, db.ventas, db.movimientos], async () => {
    await db.ventas.where('jornadaId').equals(id).delete()
    await db.movimientos.where('jornadaId').equals(id).delete()
    await db.jornadas.delete(id)
  })
  await anotarRetenidos((await leerRetenidos()).filter((t) => t.id !== id))
}

/**
 * "De verdad falta": se sube el turno retenido con sus ventas y egresos,
 * tal como lo habria hecho la subida inicial. Queda un turno repetido
 * para esa fecha y horario, a sabiendas: Turnos del dia lo muestra.
 */
export async function subirTurnoRetenido(id: string): Promise<number> {
  const firestore = obtenerFirestore()
  const jornada = await db.jornadas.get(id)
  if (!jornada) return 0
  const ventas: Venta[] = await db.ventas.where('jornadaId').equals(id).toArray()
  const movimientos: Movimiento[] = await db.movimientos.where('jornadaId').equals(id).toArray()
  const lote = writeBatch(firestore)
  const ref = (tabla: NombreTabla, clave: string) =>
    doc(firestore, 'negocios', ID_NEGOCIO, tabla, aClaveDeNube(clave))
  lote.set(ref('jornadas', jornada.id), limpiar(jornada as unknown as Record<string, unknown>))
  for (const v of ventas) lote.set(ref('ventas', v.id), limpiar(v as unknown as Record<string, unknown>))
  for (const m of movimientos) {
    lote.set(ref('movimientos', m.id), limpiar(m as unknown as Record<string, unknown>))
  }
  await mandarLoteSinPerder(lote, [
    { tabla: 'jornadas', clave: jornada.id },
    ...ventas.map((v) => ({ tabla: 'ventas' as const, clave: v.id })),
    ...movimientos.map((m) => ({ tabla: 'movimientos' as const, clave: m.id })),
  ])
  await anotarRetenidos((await leerRetenidos()).filter((t) => t.id !== id))
  return 1 + ventas.length + movimientos.length
}

/**
 * Para cada turno retenido: si es una copia exacta del turno que el
 * servidor ya tiene para esa fecha y horario (ver compararConServidor en
 * retener.ts). Se compara contra la copia del servidor que este aparato
 * ya bajo; si todavia no llego, la respuesta es 'sin-servidor'.
 */
export async function compararRetenidos(
  turnos: TurnoRetenido[],
): Promise<Map<string, Coincidencia>> {
  const ids = turnos.flatMap((t) => [t.id, t.idEnServidor])
  const [ventas, movimientos, jornadasServidor] = await Promise.all([
    db.ventas.where('jornadaId').anyOf(ids).toArray(),
    db.movimientos.where('jornadaId').anyOf(ids).toArray(),
    db.jornadas.bulkGet(turnos.map((t) => t.idEnServidor)),
  ])
  const ventasDe = new Map<string, Venta[]>()
  for (const v of ventas) ventasDe.set(v.jornadaId, [...(ventasDe.get(v.jornadaId) ?? []), v])
  const movimientosDe = new Map<string, Movimiento[]>()
  for (const m of movimientos) {
    if (!m.jornadaId) continue
    movimientosDe.set(m.jornadaId, [...(movimientosDe.get(m.jornadaId) ?? []), m])
  }
  const resultado = new Map<string, Coincidencia>()
  turnos.forEach((t, i) => {
    const hayServidor = jornadasServidor.at(i) !== undefined
    resultado.set(
      t.id,
      compararConServidor(
        { ventas: ventasDe.get(t.id) ?? [], movimientos: movimientosDe.get(t.id) ?? [] },
        hayServidor
          ? {
              ventas: ventasDe.get(t.idEnServidor) ?? [],
              movimientos: movimientosDe.get(t.idEnServidor) ?? [],
            }
          : null,
      ),
    )
  })
  return resultado
}

/**
 * Saca de ESTE aparato los turnos retenidos que son copias exactas de lo
 * que ya tiene el servidor, con sus ventas y movimientos. Se vuelve a
 * comparar en el momento: si algo cambio desde que se mostro la cuenta,
 * ese turno se deja. El servidor no se toca.
 *
 * Es una operacion sobre muchos registros, asi que deja un renglon en el
 * historial con cuantos y por que, y la lista entera en `rechazos`
 * (accion 'descartar'), para poder ver despues que se saco.
 */
export async function descartarCopiasRetenidas(
  motivo: string,
): Promise<{ turnos: number; ventas: number; movimientos: number }> {
  const retenidos = await leerRetenidos()
  const comparacion = await compararRetenidos(retenidos)
  const copias = retenidos.filter((t) => comparacion.get(t.id) === 'igual')
  if (copias.length === 0) return { turnos: 0, ventas: 0, movimientos: 0 }
  const ids = copias.map((t) => t.id)

  let ventas = 0
  let movimientos = 0
  await comoRemoto([db.jornadas, db.ventas, db.movimientos], async () => {
    ventas = await db.ventas.where('jornadaId').anyOf(ids).delete()
    movimientos = await db.movimientos.where('jornadaId').anyOf(ids).delete()
    await db.jornadas.bulkDelete(ids)
  })
  const quedan = retenidos.filter((t) => !ids.includes(t.id))
  await anotarRetenidos(quedan)

  const texto =
    `Se sacaron de un aparato ${copias.length} turnos retenidos con ${ventas} ventas y ` +
    `${movimientos} movimientos: copias exactas de turnos que ya estaban en el servidor ` +
    `(del ${copias[0].fecha} al ${copias[copias.length - 1].fecha}). El servidor no cambió.`
  const autor = autorDeLaSesion(obtenerSesion())
  if (autor) {
    // Un renglon que se ve en Historial, a nombre de quien lo hizo. Va
    // por la base local como cualquier renglon, asi sube y lo ven todos.
    // Si no se pudiera anotar, lo sacado ya esta sacado: queda la
    // constancia de abajo.
    await db.historial.add({
      id: nuevoId(),
      tabla: 'jornadas',
      clave: 'copias-retenidas',
      accion: 'borro',
      queEs: `${copias.length} turnos retenidos de este aparato (copias exactas del servidor)`,
      campo: null,
      valorAnterior: `${copias.length} turnos, ${ventas} ventas, ${movimientos} movimientos`,
      valorNuevo: null,
      quien: autor.email,
      quienNombre: autor.nombre,
      quienRol: autor.rol ?? null,
      cuando: Date.now(),
      motivo,
    }).catch((e) => console.warn('No se pudo anotar en el historial:', e))
  }
  await dejarConstanciaDelRechazo('jornadas', '-', 'descartar', texto, null, 'entro', undefined, {
    motivo,
    turnos: copias.map((t) => ({ id: t.id, fecha: t.fecha, turno: t.turno, idEnServidor: t.idEnServidor, ventas: t.ventas, total: t.totalVentas })),
  })
  await controlarSinSubir(false)
  return { turnos: copias.length, ventas, movimientos }
}

/**
 * Cuenta cuantos registros tiene este dispositivo que el servidor no.
 *
 * Compara CANTIDADES, no documento por documento: una consulta de
 * conteo por tabla en vez de traerse miles de ids. Es barato --nueve
 * lecturas en total-- asi que se puede correr seguido.
 *
 * No dice CUALES faltan, y para el unico proposito que tiene alcanza:
 * avisarle a quien esta cargando que lo que carga no esta llegando a
 * ningun lado. Eso es lo que no se vio durante tres dias en el celular
 * de Gabi.
 *
 * Si el servidor tiene mas que el dispositivo --lo normal en un
 * telefono recien instalado-- da cero: lo que falta aca lo trae la
 * sincronizacion sola, y no es un problema de nadie.
 */
export async function contarSinSubir(): Promise<number | null> {
  const auth = obtenerAuth()
  if (!auth.currentUser) return null
  const firestore = obtenerFirestore()

  try {
    let total = 0
    for (const tabla of TABLAS) {
      const [aca, alla] = await Promise.all([
        db.table(tabla).count(),
        getCountFromServer(collection(firestore, 'negocios', ID_NEGOCIO, tabla)).then(
          (r) => r.data().count,
        ),
      ])
      // Lo retenido no se sube a proposito y tiene su propio cartel; un
      // renglon del historial firmado por otra persona no lo puede subir
      // esta sesion. Ninguno de los dos es "lo que cargo y no llega".
      const { retenidos, revision } = obtenerEstadoNube()
      total += faltanEnTabla(
        aca,
        alla,
        filasRetenidasEn(tabla, retenidos) +
          firmadosPorOtroEn(tabla, revision) +
          (tabla === 'historial' ? await marcaDeArranqueSoloAca() : 0),
      )
    }
    return total
  } catch (e) {
    // Sin internet no se puede saber, y no saber no es lo mismo que
    // estar al dia: queda en null y el cartel no dice nada.
    console.warn('No se pudo controlar lo que falta subir:', e)
    return null
  }
}

/**
 * Si esa clave ya existe en el servidor. null = no se pudo averiguar.
 *
 * Por que hace falta mirar el servidor y no alcanza con la base local:
 * un dispositivo que estuvo un rato sin internet NO tiene los productos
 * que se crearon mientras tanto. Si alguien carga ahi un producto con un
 * codigo que ya existe, la base local dice que esta libre, el motor lo
 * sube con setDoc --que pisa-- y el producto del servidor desaparece
 * debajo del nuevo. Es el mismo final del 20/10 por otro camino.
 *
 * Las tres respuestas son distintas y las tres importan: true es "ya
 * existe", false es "esta libre", y null es "no se pudo saber", que NO
 * es lo mismo que estar libre y por eso no se confunden.
 */
export async function existeEnLaNube(tabla: NombreTabla, clave: string): Promise<boolean | null> {
  const auth = obtenerAuth()
  if (!auth.currentUser) return null
  try {
    const referencia = doc(obtenerFirestore(), 'negocios', ID_NEGOCIO, tabla, aClaveDeNube(clave))
    return (await getDoc(referencia)).exists()
  } catch (e) {
    console.warn('No se pudo controlar si la clave ya existe en el servidor:', e)
    return null
  }
}

let marcaEnElServidor: boolean | null = null

/**
 * 1 si este aparato tiene la marca de arranque del historial y el
 * servidor no: es local a proposito y no tiene que contar. Se pregunta
 * una vez por sesion (una lectura).
 */
async function marcaDeArranqueSoloAca(): Promise<number> {
  if (!(await db.historial.get(ID_ARRANQUE_HISTORIAL))) return 0
  if (marcaEnElServidor === null) {
    marcaEnElServidor = (
      await getDocFromServer(
        doc(obtenerFirestore(), 'negocios', ID_NEGOCIO, 'historial', ID_ARRANQUE_HISTORIAL),
      )
    ).exists()
  }
  return marcaEnElServidor ? 0 : 1
}

/** Cuantos dias para atras se controlan los turnos uno por uno. */
const DIAS_DE_TURNOS_A_CONTROLAR = 21
/** Un turno recien abierto puede estar viajando: no se reclama antes de esto. */
const MARGEN_TURNO_NUEVO = 2 * 60 * 1000
/** Firestore acepta hasta 30 valores en un `in`. */
const TANDA_IN = 30

/**
 * Los turnos recientes de este aparato que el servidor no tiene, por id
 * (07/11). El aviso «sin subir» compara cantidades por tabla, y si a un
 * aparato le faltan otros turnos del servidor, uno pendiente queda tapado:
 * asi quedaron tres turnos de Gabriela del 03/11 y el 04/11, con sus
 * ventas arriba y el turno solo en su aparato.
 *
 * Primero se cuenta (una lectura por tanda de 30); recien si falta alguno
 * se pregunta cuales. No sube nada: solo avisa. Lo que hacer con un turno
 * que no llego lo decide Emmanuel.
 */
async function controlarTurnosRecientes(): Promise<void> {
  if (!obtenerAuth().currentUser) return
  try {
    const firestore = obtenerFirestore()
    const coleccion = collection(firestore, 'negocios', ID_NEGOCIO, 'jornadas')
    const desde = sumarDias(hoyISO(), -DIAS_DE_TURNOS_A_CONTROLAR)
    const retenidos = new Set(obtenerEstadoNube().retenidos.map((t) => t.id))
    const recientes = (await db.jornadas.where('fecha').aboveOrEqual(desde).toArray()).filter(
      (j) => !retenidos.has(j.id),
    )
    const tandas: string[][] = []
    for (let i = 0; i < recientes.length; i += TANDA_IN) {
      tandas.push(recientes.slice(i, i + TANDA_IN).map((j) => aClaveDeNube(j.id)))
    }
    let estan = 0
    for (const tanda of tandas) {
      estan += (await getCountFromServer(query(coleccion, where(documentId(), 'in', tanda)))).data().count
    }
    if (estan >= recientes.length) {
      if (obtenerEstadoNube().turnosSinSubir.length > 0) fijarEstadoNube({ turnosSinSubir: [] })
      return
    }
    const enServidor = new Set<string>()
    for (const tanda of tandas) {
      for (const d of (await getDocs(query(coleccion, where(documentId(), 'in', tanda)))).docs) {
        enServidor.add(aClaveLocal(d.id))
      }
    }
    const faltan = turnosQueFaltan(recientes, {
      enServidor,
      retenidos,
      desde,
      creadoAntesDe: Date.now() - MARGEN_TURNO_NUEVO,
    })
    // Lo borrado a proposito desde otro aparato no es «no llego»: la
    // revision de lo que no sube lo saca de aca. Se pregunta por cada uno.
    const turnosSinSubir: TurnoSinSubir[] = []
    for (const j of faltan) {
      const borrado = await getDoc(
        doc(firestore, 'negocios', ID_NEGOCIO, 'borrados', aClaveDeNube(`jornadas/${j.id}`)),
      )
      if (borrado.exists()) continue
      turnosSinSubir.push({ ...j, ventas: await db.ventas.where('jornadaId').equals(j.id).count() })
    }
    fijarEstadoNube({ turnosSinSubir })
    if (turnosSinSubir.length > 0) console.warn('Turnos de este aparato que no estan en el servidor:', turnosSinSubir)
  } catch (e) {
    // Sin internet no se puede saber: queda lo que se sabia.
    console.warn('No se pudo controlar los turnos recientes:', e)
  }
}

/** Desde cuando el aviso viene diciendo que hay algo sin subir. */
let pendientesDesde: number | null = null
let ultimaRevisionAutomatica = 0
/** Lo que recien se cargo puede estar en viaje: se espera antes de revisar. */
const ESPERA_ANTES_DE_REVISAR = 60 * 1000
/** La revision lee colecciones enteras: no mas seguido que esto, sola. */
const ENTRE_REVISIONES = 30 * 60 * 1000

/**
 * Controla y deja el resultado en el estado de la nube.
 *
 * Si el numero sigue arriba de cero despues de un minuto --ya no es algo
 * en viaje--, revisa que es cada cosa y la resuelve (ver sinSubir.ts).
 * Antes el aviso quedaba fijo y nadie podia saber que estaba contando.
 */
export async function controlarSinSubir(revisarSiHaceFalta = true): Promise<void> {
  await controlarTurnosRecientes()
  const cuantos = await contarSinSubir()
  fijarEstadoNube({ sinSubir: cuantos })
  if (!cuantos) {
    pendientesDesde = null
    return
  }
  if (!revisarSiHaceFalta) return
  const ahora = Date.now()
  if (pendientesDesde === null) {
    pendientesDesde = ahora
    setTimeout(() => void controlarSinSubir(), ESPERA_ANTES_DE_REVISAR + 2000)
    return
  }
  if (
    ahora - pendientesDesde >= ESPERA_ANTES_DE_REVISAR &&
    ahora - ultimaRevisionAutomatica >= ENTRE_REVISIONES
  ) {
    ultimaRevisionAutomatica = ahora
    await revisarPendientes()
  }
}

/**
 * Si las constancias de las fichas de proveedor unidas estan en el
 * servidor (ver constancias.ts). Sin `ids`, controla las que hay en este
 * aparato. null si no se pudo preguntar: sin sesion, sin internet, o el
 * servidor no contesto.
 *
 * Primero espera a que salga lo que este aparato tiene en cola, con un
 * limite: recien unidas, las constancias pueden estar viajando todavia.
 * Despues pregunta por cada una AL SERVIDOR, no a la copia local, que es
 * justamente la que puede creer que estan.
 */
export async function revisarConstanciasDeProveedores(ids?: string[]): Promise<RevisionConstancias | null> {
  if (!obtenerAuth().currentUser) return null
  const firestore = obtenerFirestore()
  const coleccion = collection(firestore, 'negocios', ID_NEGOCIO, 'borrados')
  try {
    const pedidas =
      ids ?? (await db.borrados.where('tabla').equals('proveedores').toArray()).map((b) => b.clave)
    let espera: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      waitForPendingWrites(firestore),
      new Promise((_, rechazar) => {
        espera = setTimeout(() => rechazar(new Error('El servidor no contestó a tiempo.')), 20_000)
      }),
    ]).finally(() => clearTimeout(espera))
    const estan = new Set<string>()
    for (const tanda of enTandas(pedidas, 30)) {
      const docs = await getDocsFromServer(
        query(coleccion, where(documentId(), 'in', tanda.map((id) => aClaveDeNube(`proveedores/${id}`)))),
      )
      for (const d of docs.docs) estan.add(aClaveLocal(d.id).slice('proveedores/'.length))
    }
    const enElServidor = (
      await getCountFromServer(query(coleccion, where('tabla', '==', 'proveedores')))
    ).data().count
    return { pedidas: pedidas.length, faltan: pedidas.filter((id) => !estan.has(id)), enElServidor }
  } catch (e) {
    console.warn('No se pudieron revisar las constancias de proveedores:', e)
    return null
  }
}

/**
 * Si la limpieza de los turnos repetidos de la importación (COD-027) llegó
 * al servidor: que esos turnos ya no estén ahí y que cada uno tenga su
 * constancia en `borrados` (sin ella, un aparato atrasado lo vuelve a
 * subir). Pregunta AL SERVIDOR, como con los proveedores unidos. null si
 * no se pudo preguntar.
 */
export async function revisarLimpiezaEnElServidor(
  ids: string[],
): Promise<{ pedidas: number; siguenEnElServidor: string[]; sinConstancia: string[] } | null> {
  if (!obtenerAuth().currentUser) return null
  const firestore = obtenerFirestore()
  const jornadas = collection(firestore, 'negocios', ID_NEGOCIO, 'jornadas')
  const borrados = collection(firestore, 'negocios', ID_NEGOCIO, 'borrados')
  try {
    let espera: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      waitForPendingWrites(firestore),
      new Promise((_, rechazar) => {
        espera = setTimeout(() => rechazar(new Error('El servidor no contestó a tiempo.')), 60_000)
      }),
    ]).finally(() => clearTimeout(espera))
    const siguen = new Set<string>()
    const conConstancia = new Set<string>()
    for (const tanda of enTandas(ids, 30)) {
      const quedan = await getDocsFromServer(query(jornadas, where(documentId(), 'in', tanda.map((id) => aClaveDeNube(id)))))
      for (const d of quedan.docs) siguen.add(aClaveLocal(d.id))
      const constancias = await getDocsFromServer(
        query(borrados, where(documentId(), 'in', tanda.map((id) => aClaveDeNube(`jornadas/${id}`)))),
      )
      for (const d of constancias.docs) conConstancia.add(aClaveLocal(d.id).slice('jornadas/'.length))
    }
    return {
      pedidas: ids.length,
      siguenEnElServidor: ids.filter((id) => siguen.has(id)),
      sinConstancia: ids.filter((id) => !conConstancia.has(id)),
    }
  } catch (e) {
    console.warn('No se pudo revisar la limpieza en el servidor:', e)
    return null
  }
}

let revisando: Promise<Revision | null> | null = null

/**
 * Busca, una por una, las filas de este aparato que el servidor no
 * tiene, dice que es cada una y hace con ella lo que corresponde:
 *
 * - borrada a proposito desde otro aparato: se saca de ESTE aparato;
 * - de un turno retenido: se deja, tiene su propio cartel;
 * - renglon del historial firmado por otra persona: se deja, sube
 *   cuando esa persona entre desde aca;
 * - lo demas: se sube, de a una, sin pisar nada que ya este alla.
 *
 * Lo que no entra queda con el motivo. Todo se anota en `rechazos`
 * (accion 'revisar') para poder verlo desde la consola sin pedir fotos.
 */
export function revisarPendientes(): Promise<Revision | null> {
  if (!revisando) {
    revisando = hacerRevision().finally(() => {
      revisando = null
    })
  }
  return revisando
}

async function hacerRevision(): Promise<Revision | null> {
  const usuario = obtenerAuth().currentUser
  if (!usuario) return null
  const firestore = obtenerFirestore()
  const coleccion = (tabla: NombreTabla) => collection(firestore, 'negocios', ID_NEGOCIO, tabla)

  try {
    const borrados = new Set(
      (await getDocs(coleccion('borrados'))).docs.map((d) => aClaveLocal(d.id)),
    )
    const retenidos = new Set(obtenerEstadoNube().retenidos.map((t) => t.id))
    const alMando = estaAlMando(obtenerSesion().perfil)
    const renglones: RenglonRevision[] = []
    // Las tablas que este aparato no esta recibiendo (ver escuchas.ts):
    // lo que les falta no se sube hasta que la escucha vuelva.
    const sinRecibir = new Set(obtenerEstadoNube().sinRecibir.map((t) => t.tabla))

    for (const tabla of TABLAS) {
      const [aca, alla] = await Promise.all([
        db.table(tabla).count(),
        getCountFromServer(coleccion(tabla)).then((r) => r.data().count),
      ])
      const marca = tabla === 'historial' ? await marcaDeArranqueSoloAca() : 0
      if (aca - marca <= alla) continue
      const enElServidor = new Set((await getDocs(coleccion(tabla))).docs.map((d) => d.id))
      // Igual que en la subida inicial: lo de aca se lee cuando termino
      // de guardarse lo que bajo de esta tabla.
      if (!(await esperarLoBajado(guardadoEnOrden, tabla, LIMITE_ESPERA_BAJADA))) {
        console.warn(`La revision saltea ${tabla}: todavia se esta guardando lo que bajo.`)
        continue
      }
      const filas = (await db.table(tabla).toArray()) as Record<string, unknown>[]
      for (const fila of filas) {
        const clave = claveDeFila(tabla, fila)
        if (enElServidor.has(aClaveDeNube(clave))) continue
        if (tabla === 'historial' && clave === ID_ARRANQUE_HISTORIAL) continue
        const pendiente = { tabla, clave, fila }
        const que = describirPendiente(pendiente)
        const destino = clasificarPendiente(pendiente, {
          borrados,
          retenidos,
          email: usuario.email,
          uid: usuario.uid,
          sinRecibir,
        })
        if (destino === 'ya-borrado' || destino === 'usuario-viejo') {
          await comoRemoto(db.table(tabla), async () => {
            await db.table(tabla).delete(clave)
          })
          renglones.push({ tabla, clave, que, resultado: 'sacado-de-aca' })
        } else if (destino === 'retenido' || destino === 'firmado-por-otro' || destino === 'sin-recibir') {
          renglones.push({ tabla, clave, que, resultado: destino })
        } else {
          // Pudo llegar su borrado mientras se revisaban las anteriores.
          if ((await db.table(tabla).get(clave)) === undefined) continue
          renglones.push({ tabla, clave, que, ...(await subirUno(tabla, clave, fila, alMando)) })
        }
      }
    }

    const revision: Revision = { cuando: Date.now(), renglones }
    fijarEstadoNube({ revision })
    if (renglones.length > 0) {
      console.warn('Revision de lo que no subia:', renglones)
      void dejarConstanciaDelRechazo(
        'borrados',
        '-',
        'revisar',
        `Revisión de lo que no subía: ${resumirRevision(renglones)}`,
        null,
        renglones.some((r) => r.resultado === 'rechazado') ? 'no' : 'entro',
        undefined,
        { renglones: renglones.slice(0, 100) },
      )
    }
    await controlarSinSubir(false)
    return revision
  } catch (e) {
    console.warn('No se pudo revisar lo que falta subir:', e)
    return null
  }
}

function resumirRevision(renglones: RenglonRevision[]): string {
  const cuantos = new Map<string, number>()
  for (const r of renglones) cuantos.set(r.resultado, (cuantos.get(r.resultado) ?? 0) + 1)
  return [...cuantos.entries()].map(([resultado, n]) => `${n} ${resultado}`).join(', ')
}

/**
 * Sube UNA fila que el servidor no tiene, sin pisar nada: si en el
 * medio alguien la creo, se deja la del servidor (el 20/10 se aprendio
 * que un setDoc a ciegas pisa). Va en una transaccion, que no escribe
 * en la cache local antes de que el servidor acepte: si las reglas la
 * rechazan, no hay reversion que llegue como un borrado.
 */
async function subirUno(
  tabla: NombreTabla,
  clave: string,
  fila: Record<string, unknown>,
  alMando: boolean,
): Promise<{ resultado: 'subido' | 'ya-estaba' | 'rechazado'; motivo?: string }> {
  const firestore = obtenerFirestore()
  const datos = limpiar(fila)
  // Un turno con el cierre ya autorizado no se puede CREAR asi (la regla
  // de alta pide que no traiga autorizacion). Alguien al mando lo sube
  // en dos pasos: el turno, y despues la autorizacion, que es una
  // edicion que si puede hacer. Un empleado no: se le explica.
  const enDosPasos = tabla === 'jornadas' && datos.cierreAutorizado != null && alMando
  const primero = enDosPasos ? { ...datos, cierreAutorizado: null } : datos
  try {
    const referencia = doc(firestore, 'negocios', ID_NEGOCIO, tabla, aClaveDeNube(clave))
    const yaEstaba = await runTransaction(firestore, async (tx) => {
      if ((await tx.get(referencia)).exists()) return true
      tx.set(referencia, primero)
      return false
    })
    if (yaEstaba) return { resultado: 'ya-estaba' }
    if (enDosPasos) {
      await setDoc(
        referencia,
        { cierreAutorizado: datos.cierreAutorizado },
        { mergeFields: ['cierreAutorizado'] },
      )
    }
    return { resultado: 'subido' }
  } catch (e) {
    console.warn(`No entro ${tabla}/${clave}:`, e)
    return { resultado: 'rechazado', motivo: motivoDeRechazo(tabla, fila, e) }
  }
}

/**
 * Saca de ESTE aparato una fila que el servidor no acepta, despues de
 * que alguien al mando lo decide mirando que es. No se pierde: la fila
 * entera queda en la constancia del servidor (`rechazos`, accion
 * 'descartar'), de donde se puede recuperar.
 */
export async function sacarDeEsteAparato(tabla: NombreTabla, clave: string): Promise<void> {
  const fila = (await db.table(tabla).get(clave)) as Record<string, unknown> | undefined
  if (fila) {
    await dejarConstanciaDelRechazo(
      tabla,
      clave,
      'descartar',
      `Se sacó de un aparato: ${describirPendiente({ tabla, clave, fila })}. El servidor no la aceptaba.`,
      null,
      'no',
      undefined,
      { fila },
    )
    await comoRemoto(db.table(tabla), async () => {
      await db.table(tabla).delete(clave)
    })
  }
  const { revision } = obtenerEstadoNube()
  if (revision) {
    fijarEstadoNube({
      revision: {
        ...revision,
        renglones: revision.renglones.filter((r) => !(r.tabla === tabla && r.clave === clave)),
      },
    })
  }
  await controlarSinSubir(false)
}

/**
 * Si el perfil propio (usuarios/{uid}) cambio en la nube, actualiza la
 * sesion. Se llama tanto al loguearse como cada vez que llega un cambio
 * remoto de la coleccion "usuarios" — asi, si un owner desactiva a
 * alguien mientras esta usando la app, se entera al toque (no hace
 * falta esperar a que cierre y vuelva a abrir).
 */
async function actualizarPerfilPropio(): Promise<void> {
  const uid = obtenerAuth().currentUser?.uid
  if (!uid) return
  // El servidor ya dijo que no tiene perfil (COD-037): una copia vieja en
  // el aparato no lo vuelve a dejar entrar.
  if (afueraSinPerfil === uid) return
  const fila = await db.usuarios.get(uid)
  if (!fila) return

  if (fila.activo === false) {
    fijarSesion({ cargando: false, perfil: null, sinPerfil: false, desactivada: true })
    await signOut(obtenerAuth())
    return
  }

  fijarSesion({
    cargando: false,
    perfil: { nombre: fila.nombre, rol: fila.rol, secciones: fila.secciones },
    sinPerfil: false,
    desactivada: false,
  })
}

/** Lo que baja de cada tabla se guarda de a un aviso, en el orden en que llego. */
const guardadoEnOrden = colaPorClave<NombreTabla>()

function escucharColecciones() {
  dejarDeEscuchar()
  for (const tabla of TABLAS) escucharTabla(tabla, false)
}

/**
 * Abre la escucha de una tabla. `reabriendo` es cuando se cayo antes:
 * ahi se pide que avise tambien los cambios de estado (de la copia
 * local a lo confirmado por el servidor), que es la unica forma de
 * saber que volvio aunque en el medio nadie haya cambiado nada. Las
 * escuchas que nunca se cayeron quedan exactamente como antes.
 */
function escucharTabla(tabla: NombreTabla, reabriendo: boolean) {
  const firestore = obtenerFirestore()
  const referencia = collection(firestore, 'negocios', ID_NEGOCIO, tabla)
  escuchas.get(tabla)?.()
  const cancelar = onSnapshot(
    referencia,
    { includeMetadataChanges: reabriendo },
    (instantanea) => {
      // Cada cambio por su cuenta: uno que falla ya no corta a los que
      // vienen detras, y se guardan marcados como remotos en
      // transacciones propias, de a tandas (ver aplicarRemotos.ts).
      // Hasta el 19/11 todo este recorrido iba adentro de un solo
      // comoRemoto, y mientras duraba --el primer snapshot trae la
      // tabla entera-- lo que la persona cargaba no se subia (ver
      // comoRemoto en db.ts).
      //
      // Y cada aviso espera a que termine de guardarse el anterior de
      // su tabla (ver enOrden.ts): si no, el eco de un cambio hecho
      // mientras se guardaba el primer aviso quedaba pisado por lo viejo.
      const cambios = instantanea.docChanges().map((cambio) => ({
        tipo: cambio.type,
        id: cambio.doc.id,
        datos: cambio.type === 'removed' ? null : cambio.doc.data(),
        pendiente: cambio.doc.metadata.hasPendingWrites,
      }))
      void guardadoEnOrden.encolar(
        tabla,
        async () => {
          const fallos = await aplicarCambiosRemotos(
            tabla,
            cambios,
            (id) => rechazosRecientes.has(`${tabla}/${id}`),
            (id) => rechazosRecientes.delete(`${tabla}/${id}`),
          )
          if (fallos.length > 0) avisarFallosAlRecibir(tabla, fallos)
          if (tabla === 'usuarios') await actualizarPerfilPropio()
        },
        (e) => console.warn(`Error aplicando cambios remotos de ${tabla}:`, e),
      )
      if (!instantanea.metadata.fromCache) volvioARecibir(tabla)
      // Con otra tabla caida no es «Sincronizado»: hasta el 13/11 este
      // renglon lo decia igual y tapaba la escucha caida.
      fijarEstadoNube(estadoTrasRecibir(obtenerEstadoNube().sinRecibir, Date.now()))
      anotarSincronizacion().catch(() => {
        /* Si no se puede anotar, la app sigue: es solo para el aviso. */
      })
    },
    (error) => {
      console.warn(`Error escuchando ${tabla}:`, error)
      // Firestore ya la dio por terminada: no hay que cancelarla.
      escuchas.delete(tabla)
      // Con permiso denegado, primero se pregunta si la persona quedó
      // afuera (16/12, COD-037): desactivada o sin perfil, no lee nada y no
      // es una caída para avisar ni reintentar.
      if (esPermisoDenegado(error)) void noDejaLeer(tabla, error)
      else seCayoLaEscucha(tabla, error)
    },
  )
  escuchas.set(tabla, cancelar)
}

/**
 * Firestore termina una escucha cuando le da error y no la vuelve a
 * abrir. Hasta el 13/11 la app tampoco: el aparato dejaba de recibir esa
 * tabla hasta que alguien recargaba (ver escuchas.ts).
 */
function seCayoLaEscucha(tabla: NombreTabla, error: unknown): void {
  const mensaje = error instanceof Error ? error.message : String(error)
  const codigo = (error as { code?: unknown } | null)?.code
  const antes = obtenerEstadoNube().sinRecibir
  const sinRecibir = anotarCaida(antes, tabla, mensaje, Date.now(), typeof codigo === 'string' ? codigo : null)
  fijarEstadoNube({ estado: 'error', error: textoDeTablasSinRecibir(sinRecibir), sinRecibir })
  const caida = sinRecibir.find((t) => t.tabla === tabla)!
  // Una constancia por corte, no una por reintento: si la cuota se
  // agoto, los reintentos fallan cada cinco minutos hasta las 5 de la
  // mañana.
  if (caida.caidas === 1) {
    void dejarConstanciaDelRechazo(
      tabla,
      '-',
      'escuchar',
      `Este aparato dejó de recibir ${tabla}. La app la vuelve a abrir sola.`,
      null,
      'no',
      mensaje,
    )
  }
  const pendiente = reaperturas.get(tabla)
  if (pendiente) clearTimeout(pendiente)
  reaperturas.set(
    tabla,
    setTimeout(() => {
      reaperturas.delete(tabla)
      // Si en el medio se cerro la sesion, no hay nada que reabrir.
      if (obtenerAuth().currentUser) escucharTabla(tabla, true)
    }, esperaParaReabrir(caida.caidas)),
  )
}

/** Llego algo confirmado por el servidor: si esa tabla estaba caida, volvio. */
function volvioARecibir(tabla: NombreTabla): void {
  const antes = obtenerEstadoNube().sinRecibir
  const caida = antes.find((t) => t.tabla === tabla)
  if (!caida) return
  fijarEstadoNube({ sinRecibir: anotarQueVolvio(antes, tabla) })
  void dejarConstanciaDelRechazo(
    tabla,
    '-',
    'escuchar',
    `Este aparato volvió a recibir ${tabla}. Se había cortado ${haceCuanto(caida.desde)} y se volvió a abrir ${caida.caidas === 1 ? 'al primer intento' : `después de ${caida.caidas} intentos`}.`,
    null,
    'entro',
    caida.error,
  )
}

/**
 * Lo que llego del servidor y este dispositivo no pudo guardar.
 *
 * La persona no puede hacer nada con esto --es un dato malo en el
 * servidor, o una base local rota--, asi que no va al cartel: queda en
 * `rechazos` para que el dueño lo vea en la consola, una vez por sesion
 * y por documento (el primer snapshot de cada arranque lo volveria a
 * intentar, y anotarlo cada vez seria ruido).
 */
const fallosYaAnotados = new Set<string>()

function avisarFallosAlRecibir(tabla: NombreTabla, fallos: FalloAlRecibir[]): void {
  console.warn(`No se pudieron guardar ${fallos.length} cambios recibidos de ${tabla}:`, fallos)
  for (const fallo of fallos) {
    const clave = `${tabla}/${fallo.id}`
    if (fallosYaAnotados.has(clave)) continue
    fallosYaAnotados.add(clave)
    void dejarConstanciaDelRechazo(
      tabla,
      aClaveLocal(fallo.id),
      'recibir',
      `Este dispositivo no pudo guardar ${tabla}/${fallo.id}, que llegó del servidor. El resto se guardó bien.`,
      null,
      'no',
      fallo.error,
    )
  }
}

/**
 * El perfil propio, preguntado al servidor (16/12, COD-037). null si no
 * existe; undefined si no se pudo preguntar o el servidor tardó más de
 * ESPERA_PERFIL_MS (sin internet): ahí la app sigue como siempre.
 */
async function perfilPropioDelServidor(uid: string): Promise<PerfilPropio> {
  const ref = doc(obtenerFirestore(), 'negocios', ID_NEGOCIO, 'usuarios', uid)
  let espera: ReturnType<typeof setTimeout> | undefined
  const tarde = new Promise<undefined>((listo) => {
    espera = setTimeout(() => listo(undefined), ESPERA_PERFIL_MS)
  })
  try {
    const pregunta = getDocFromServer(ref).then((d) => (d.exists() ? (d.data() as { activo?: boolean | null }) : null))
    return await Promise.race([pregunta, tarde])
  } catch {
    return undefined
  } finally {
    clearTimeout(espera)
  }
}

function esCorreoFundador(correo: string | null): boolean {
  return EMAILS_FUNDADORES.includes((correo ?? '').toLowerCase())
}

/**
 * Al entrar: con perfil activo (o sin poder preguntar) abre las escuchas,
 * como siempre. Desactivada o sin perfil, no: con las reglas del 16/12
 * todas volverían con permiso denegado.
 */
async function revisarElPerfilYEscuchar(usuario: User): Promise<void> {
  const perfil = await perfilPropioDelServidor(usuario.uid)
  // Si en el medio se cerró la sesión o entró otra persona, no es de esta.
  if (obtenerAuth().currentUser?.uid !== usuario.uid) return
  const que = queHacerAlEntrar(perfil, esCorreoFundador(usuario.email))
  if (que === 'escuchar') escucharColecciones()
  else await quedoAfuera(que)
}

/** A quién el servidor le dijo que no tiene perfil, en esta sesión. */
let afueraSinPerfil: string | null = null

/** Una sola pregunta aunque se caigan todas las escuchas juntas. */
let revisandoPermiso: Promise<'reintentar' | QuedoAfuera> | null = null

/** Una escucha se cayó con permiso denegado: ¿la persona quedó afuera, o es una caída más? */
async function noDejaLeer(tabla: NombreTabla, error: unknown): Promise<void> {
  const usuario = obtenerAuth().currentUser
  if (!usuario) return
  revisandoPermiso ??= perfilPropioDelServidor(usuario.uid)
    .then((perfil) => queHacerSiNoDejaLeer(perfil, esCorreoFundador(usuario.email)))
    .finally(() => {
      revisandoPermiso = null
    })
  const que = await revisandoPermiso
  if (obtenerAuth().currentUser?.uid !== usuario.uid) return
  if (que === 'reintentar') seCayoLaEscucha(tabla, error)
  else await quedoAfuera(que)
}

/**
 * Desactivada o sin perfil: se cierran las escuchas sin cartel de error y
 * se muestra su pantalla. A la desactivada, además, se le cierra la
 * sesión, como hacía actualizarPerfilPropio.
 */
async function quedoAfuera(que: QuedoAfuera): Promise<void> {
  dejarDeEscuchar()
  fijarEstadoNube({ estado: 'desconectado', error: null })
  if (que === 'desactivada') {
    fijarSesion({ cargando: false, perfil: null, sinPerfil: false, desactivada: true })
    await signOut(obtenerAuth())
    return
  }
  afueraSinPerfil = obtenerAuth().currentUser?.uid ?? null
  fijarSesion({ cargando: false, perfil: null, sinPerfil: true })
}

function dejarDeEscuchar() {
  for (const cancelar of escuchas.values()) cancelar()
  escuchas.clear()
  guardadoEnOrden.vaciar()
  for (const pendiente of reaperturas.values()) clearTimeout(pendiente)
  reaperturas.clear()
  fijarEstadoNube({ sinRecibir: [] })
}

/**
 * Si es un mail fundador y todavia no tiene perfil, se lo crea el mismo
 * como owner (arranque de la cuenta). Para cualquier otra persona el
 * perfil lo tiene que crear un owner ya existente, desde Ajustes.
 */
async function intentarArrancarFundador(usuario: User): Promise<void> {
  const correo = (usuario.email ?? '').toLowerCase()
  if (!EMAILS_FUNDADORES.includes(correo)) return
  const existente = await db.usuarios.get(usuario.uid)
  if (existente) return
  await db.usuarios.add({
    id: usuario.uid,
    email: correo,
    nombre: correo.split('@')[0],
    rol: 'owner',
    activo: true,
  })
}

/**
 * Arranca el motor de sincronizacion. Se llama solo despues de confirmar
 * que la nube esta configurada (ver App.tsx), asi que aca ya se puede
 * usar Firebase sin chequear de nuevo.
 */
export function iniciarMotor(): void {
  if (motorIniciado) return
  motorIniciado = true

  engancharSync(pushCambio)
  engancharAutor(() => autorDeLaSesion(obtenerSesion()))

  onAuthStateChanged(obtenerAuth(), (usuario: User | null) => {
    if (usuario) {
      fijarEstadoNube({ estado: 'conectando', email: usuario.email, error: null })
      fijarSesion({
        cargando: true,
        uid: usuario.uid,
        email: usuario.email,
        sinPerfil: false,
        desactivada: false,
      })
      // Primero el perfil propio, después las escuchas (16/12, COD-037).
      afueraSinPerfil = null
      void revisarElPerfilYEscuchar(usuario)
      // Lo retenido la ultima vez se muestra desde el arranque: si ahora
      // no hay internet, la subida inicial no corre y no lo recalcula.
      leerRetenidos()
        .then((t) => fijarEstadoNube({ retenidos: t }))
        .catch(() => {})
      modoSoloMira = false
      soloMiraSegunElServidor(usuario.uid)
        .then((mira) => {
          modoSoloMira = mira
          // Quien solo mira no sube nada ni tiene nada que controlar.
          if (mira) throw new SoloMira()
        })
        .then(() => empujarTodoLocal())
        .catch((e) => {
          if (!(e instanceof SoloMira)) console.warn('No se pudo subir el estado inicial:', e)
        })
        // Recien despues de intentar subir tiene sentido contar lo que
        // quedo: si se controlara antes, el numero seria el de lo que
        // esta por subirse y asustaria sin motivo.
        .finally(() => {
          if (modoSoloMira) return
          void controlarSinSubir()
          // Y cada tanto despues: lo que no sube no avisa solo, asi que
          // hay que ir a preguntar.
          if (controlPeriodico) clearInterval(controlPeriodico)
          controlPeriodico = setInterval(() => void controlarSinSubir(), CADA_CUANTO_CONTROLAR)
        })
      ;(async () => {
        await intentarArrancarFundador(usuario)
        await actualizarPerfilPropio()
        if (!(await db.usuarios.get(usuario.uid))) {
          // Ni tiene perfil en la nube ni es fundador: alguien con acceso
          // a Firebase creo la cuenta pero nadie le asigno rol todavia.
          fijarSesion({ cargando: false, sinPerfil: true })
        }
      })()
    } else {
      dejarDeEscuchar()
      if (controlPeriodico) {
        clearInterval(controlPeriodico)
        controlPeriodico = null
      }
      fijarEstadoNube({ estado: 'desconectado', email: null, sinSubir: null })
      fijarSesion({ cargando: false, uid: null, email: null, perfil: null, sinPerfil: false })
    }
  })
}

export async function iniciarSesion(email: string, contrasena: string): Promise<void> {
  const auth = obtenerAuth()
  const correo = email.trim().toLowerCase()
  try {
    await signInWithEmailAndPassword(auth, correo, contrasena)
  } catch (e) {
    const codigo = (e as { code?: string }).code
    const puedeArrancarCuenta =
      EMAILS_FUNDADORES.includes(correo) &&
      (codigo === 'auth/user-not-found' || codigo === 'auth/invalid-credential')
    if (puedeArrancarCuenta) {
      await createUserWithEmailAndPassword(auth, correo, contrasena)
    } else {
      throw e
    }
  }
}

export async function cerrarSesion(): Promise<void> {
  await signOut(obtenerAuth())
}

/** Manda un mail para elegir una contraseña nueva, si ese mail tiene cuenta. */
export async function recuperarContrasena(email: string): Promise<void> {
  await sendPasswordResetEmail(obtenerAuth(), email.trim().toLowerCase())
}

/**
 * Da de alta a una persona nueva (Gabriela, otro socio, etc.): crea su
 * login y su perfil con el rol elegido. Solo tiene efecto real si quien
 * llama a esto ya es un owner (lo valida Firestore, no esta funcion).
 */
export async function crearUsuario(
  email: string,
  contrasena: string,
  nombre: string,
  rol: Rol,
  secciones?: SeccionId[] | null,
): Promise<void> {
  const correo = email.trim().toLowerCase()
  const { auth: authSecundaria, limpiar } = crearAuthSecundario()
  try {
    const credencial = await createUserWithEmailAndPassword(authSecundaria, correo, contrasena)
    await db.usuarios.add({
      id: credencial.user.uid,
      email: correo,
      nombre: nombre.trim(),
      rol,
      activo: true,
      secciones: rol === 'empleado' ? (secciones ?? null) : null,
    })
  } finally {
    await limpiar()
  }
}

/**
 * Crea la cuenta de un dueño que va a entrar solo a mirar (20/11), con una
 * contraseña al azar que nadie ve, y devuelve su id. El usuario lo arma
 * después pasarALaCuenta (db/accesoParaMirar.ts), y la persona elige su
 * contraseña con el mail de recuperarContrasena. Así la contraseña no pasa
 * por nadie: ni por el chat, ni por quien le da el acceso.
 */
export async function crearCuentaParaMirar(email: string): Promise<string> {
  const { contrasenaAlAzar, mailLimpio } = await import('../lib/accesoParaMirar')
  const { auth: authSecundaria, limpiar } = crearAuthSecundario()
  try {
    const credencial = await createUserWithEmailAndPassword(authSecundaria, mailLimpio(email), contrasenaAlAzar())
    return credencial.user.uid
  } finally {
    await limpiar()
  }
}
