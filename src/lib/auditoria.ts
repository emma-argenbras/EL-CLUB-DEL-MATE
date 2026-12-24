import type {
  Jornada,
  Movimiento,
  MovimientoProveedor,
  PedidoInsumo,
  Producto,
  Proveedor,
  SeccionId,
  Vencimiento,
  Venta,
} from '../db/db'
import {
  costoDesactualizado,
  precioAtrasado,
  costoSospechoso,
  perdidaPorUnidad,
  precioBajoCosto,
  precioDesactualizado,
  resumirJornada,
  sinStock,
  totalArqueo,
} from './calculos'
import type { Bolsa } from './bolsa'
import { seEsperaCaja } from './feriados'
import { fechaLinda, plata } from './formato'
import { fantasmasDeLosProductos } from './proveedorDeProducto'
import { comodinesConVentas, ventasSinCodigo } from './ventaSinCodigo'
import { agenda, cuandoVence } from './vencimientos'
import { copiasDeMas, turnosRepetidos } from './turnosRepetidos'
import { esPagoSinCuenta, gastosEnlazados } from './pagosComoGasto'

/**
 * Auditoria automatica del negocio.
 *
 * Un solo lugar que revisa todos los modulos y devuelve una lista de
 * hallazgos. Lo usan el Panel, la campana y los pendientes de cada
 * persona: asi los tres dicen siempre lo mismo, en vez de que cada
 * pantalla tenga su propia idea de que hay para revisar.
 *
 * Es una funcion pura: recibe los datos ya cargados y devuelve los
 * hallazgos. No toca la base ni la pantalla, para poder probarla sola.
 */

export type NivelHallazgo = 'critico' | 'importante' | 'aviso'

export type ModuloAuditoria = 'caja' | 'productos' | 'proveedores' | 'gastos' | 'sistema'

export interface Hallazgo {
  /** Estable en el tiempo: es la clave con la que se pospone un aviso. */
  id: string
  modulo: ModuloAuditoria
  nivel: NivelHallazgo
  titulo: string
  /** Por que importa, en criollo. */
  detalle: string
  /** Que hay que hacer para que deje de aparecer. */
  comoSeResuelve: string
  /** A donde lleva el boton, ya filtrado cuando se puede. */
  ruta: string
  cantidad?: number
  /** Plata involucrada, cuando el hallazgo tiene un monto claro. */
  monto?: number
  /**
   * De cuantos: «532 de 1337». Con esto el aviso se muestra como un
   * avance («Precios al dia: 60 %») en vez de como una alarma, que es lo
   * que es un trabajo de mantenimiento que se hace de a poco.
   */
  total?: number
  /** Habla de ganancias del negocio: un empleado no lo ve. */
  soloOwner?: boolean
  /** Sin esa seccion habilitada no lo puede resolver, asi que no se le muestra. */
  requiereSeccion?: SeccionId
  /**
   * Solo para quien no está al mando (28/11): quien está al mando ve lo
   * mismo en otro aviso, con lo que tiene que hacer él.
   */
  soloEquipo?: boolean
}

export interface DatosAuditoria {
  productos: Producto[]
  proveedores: Proveedor[]
  /** Todas las jornadas, para encontrar las que quedaron abiertas. */
  jornadas: Jornada[]
  /** Ventas y movimientos del mes que se esta auditando. */
  ventas: Venta[]
  movimientos: Movimiento[]
  /** Movimientos del mes anterior, para comparar los gastos fijos. */
  movimientosMesAnterior: Movimiento[]
  /** Ventas y movimientos de las jornadas abiertas, para el cierre esperado. */
  ventasPorJornada: Map<string, Venta[]>
  movimientosPorJornada: Map<string, Movimiento[]>
  cuentaCorriente: MovimientoProveedor[]
  /** La agenda de pagos que se repiten (06/11). Opcional: sin ella no se controla. */
  vencimientos?: Vencimiento[]
  /** Los pedidos de insumos (06/11). Opcional, como la agenda. */
  pedidos?: PedidoInsumo[]
  /** La bolsa de regalo (30/11, COD-001): entra en el precio que pide cada producto que la lleva (COD-069). */
  bolsa?: Bolsa
  estadoNube: 'sin-configurar' | 'desconectado' | 'conectando' | 'sincronizado' | 'error'
  errorNube: string | null
  /**
   * Cuando fue la ultima vez que ESTE dispositivo recibio datos del
   * servidor. null si nunca sincronizo. Se guarda en el aparato, no en
   * la nube: es justamente lo que hay que mirar para darse cuenta de
   * que este aparato se quedo atras.
   */
  ultimaSync: number | null
  /** Fecha (yyyy-mm-dd) de hoy y mes (yyyy-mm) que se audita. */
  hoy: string
  mes: string
  /**
   * Turnos de este aparato que la subida inicial retuvo (ver
   * sync/retener.ts): no estan en el servidor y tienen su propio cartel.
   * El Panel no los cuenta. El 06/11 la Mac de Emmanuel tenia 406 copias
   * retenidas y el Panel las sumaba como «turnos cargados mas de una vez».
   */
  idsRetenidos?: Set<string>
}

const ORDEN_NIVEL: Record<NivelHallazgo, number> = { critico: 0, importante: 1, aviso: 2 }

export const ETIQUETA_MODULO: Record<ModuloAuditoria, string> = {
  caja: 'Caja',
  productos: 'Productos',
  proveedores: 'Proveedores',
  gastos: 'Gastos',
  sistema: 'Sistema',
}

/** Gastos que se pagan todos los meses: si falta uno, probablemente no se cargó. */
const GASTOS_HABITUALES = ['ALQUILER', 'SERVICIOS', 'SUELDOS', 'CONTADOR']

function plural(n: number, singular: string, plural_: string): string {
  return n === 1 ? singular : plural_
}

/** Dias enteros entre dos fechas yyyy-mm-dd (b - a). */
function diasEntre(a: string, b: string): number {
  const uno = Date.parse(`${a}T00:00:00`)
  const otro = Date.parse(`${b}T00:00:00`)
  if (Number.isNaN(uno) || Number.isNaN(otro)) return 0
  return Math.round((otro - uno) / 86400000)
}


/**
 * Cada turno cerrado del mes con su diferencia de caja (lo contado menos
 * lo que debería haber). Solo los que no dieron justo.
 */
export function diferenciasDeLosCierres(datos: DatosAuditoria): { jornada: Jornada; diferencia: number }[] {
  const resultado: { jornada: Jornada; diferencia: number }[] = []
  for (const jornada of datos.jornadas) {
    if (jornada.estado !== 'cerrado' || !jornada.fecha.startsWith(datos.mes) || !jornada.arqueoCierre) continue
    const resumen = resumirJornada(
      jornada.cajaInicial,
      datos.ventasPorJornada.get(jornada.id) ?? [],
      datos.movimientosPorJornada.get(jornada.id) ?? [],
    )
    const diferencia = totalArqueo(jornada.arqueoCierre) - resumen.cierreEsperado
    if (diferencia !== 0) resultado.push({ jornada, diferencia })
  }
  return resultado
}

function auditarCaja(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  // --- Turnos que quedaron abiertos de dias anteriores ---
  const abiertosViejos = datos.jornadas
    .filter(
      (j) =>
        j.estado === 'abierto' &&
        diasEntre(j.fecha, datos.hoy) >= 1 &&
        // Si ya se pidio cerrarlo, no esta olvidado: esta esperando al
        // dueño. Ese caso tiene su propio aviso, mas abajo.
        j.solicitudCierre?.estado !== 'pendiente',
    )
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

  if (abiertosViejos.length > 0) {
    const masViejo = abiertosViejos[0]
    hallazgos.push({
      id: 'caja-turnos-abiertos',
      modulo: 'caja',
      nivel: 'critico',
      titulo: `${abiertosViejos.length} ${plural(abiertosViejos.length, 'turno quedó abierto', 'turnos quedaron abiertos')} sin cerrar`,
      detalle: `El más viejo es del ${masViejo.fecha}. Mientras un turno está abierto no se sabe si la caja cerró bien ese día.`,
      comoSeResuelve:
        'Entrá a Caja, elegí ese día y turno, contá la caja en la pestaña Cierre y cerralo. Si son de hace días y ya nadie los va a contar, un dueño los cierra sin conteo desde Turnos del día.',
      ruta: '/caja',
      cantidad: abiertosViejos.length,
      requiereSeccion: 'caja',
    })
  }

  // --- Pedidos para cerrar un turno tarde ---
  // Van antes que los turnos abiertos viejos a proposito: si hay un
  // pedido, el turno esta abierto justamente porque alguien lo esta
  // esperando a el. Reclamarle "cerra el turno" al que no puede
  // cerrarlo seria mandarlo contra una pared.
  const pedidosCierre = datos.jornadas.filter((j) => j.solicitudCierre?.estado === 'pendiente')

  if (pedidosCierre.length > 0) {
    const primero = pedidosCierre.reduce((a, b) => (a.fecha <= b.fecha ? a : b))
    const quien = primero.solicitudCierre?.porNombre ?? 'Alguien'
    hallazgos.push({
      id: 'caja-pedidos-cierre',
      modulo: 'caja',
      nivel: 'critico',
      titulo: `${pedidosCierre.length} ${plural(pedidosCierre.length, 'turno espera', 'turnos esperan')} que autorices el cierre`,
      detalle: `El más viejo es del ${primero.fecha}: ${quien} anotó «${primero.solicitudCierre?.motivo}». Hasta que lo autorices el turno sigue abierto, y del otro lado están esperando.`,
      comoSeResuelve: 'Entrá a Caja: los pedidos están arriba de todo, con el conteo y la diferencia que quedaría.',
      ruta: '/caja',
      cantidad: pedidosCierre.length,
      soloOwner: true,
      requiereSeccion: 'caja',
    })
  }

  // --- Diferencias de caja en los cierres del mes ---
  // Una diferencia que el dueño ya miro y dio por buena deja de ser un
  // pendiente: sigue existiendo, pero ya tiene dueño. Lo que hay que
  // reclamar es la que todavia nadie reviso. Hasta el 28/11 el aviso del
  // equipo («N cierres con diferencia este mes») las contaba igual y no se
  // iba en todo el mes (COD-006); ahora las revisadas están en «Resueltas»,
  // con quién y cuándo (ver lib/avisosResueltos.ts).
  const sinRevisar = diferenciasDeLosCierres(datos).filter((c) => !c.jornada.cierreAutorizado)
  if (sinRevisar.length > 0) {
    const suma = sinRevisar.reduce((t, c) => t + Math.abs(c.diferencia), 0)
    const peor = sinRevisar.reduce((a, b) => (Math.abs(b.diferencia) > Math.abs(a.diferencia) ? b : a))
    const signo = peor.diferencia > 0 ? '+' : ''
    const laMasGrande = `La más grande fue el ${peor.jornada.fecha} (${signo}${plata(peor.diferencia)}): si sobra puede haber una venta sin cargar, si falta un egreso sin registrar.`
    hallazgos.push({
      id: 'caja-cierres-sin-visto-bueno',
      modulo: 'caja',
      nivel: 'importante',
      titulo: `${sinRevisar.length} ${plural(sinRevisar.length, 'cierre con diferencia espera', 'cierres con diferencia esperan')} tu visto bueno`,
      detalle: `Suman ${plata(suma)}. ${laMasGrande} Darles el visto bueno no cambia la diferencia: deja la constancia de que la miró un dueño, con quién y cuándo.`,
      comoSeResuelve:
        'Entrá a Caja: arriba de todo están los cierres pendientes, con lo que anotó quien cerró el turno.',
      ruta: '/caja',
      cantidad: sinRevisar.length,
      monto: suma,
      soloOwner: true,
      requiereSeccion: 'caja',
    })
    // Lo mismo, para el equipo: buscar lo que quedó sin anotar.
    hallazgos.push({
      id: 'caja-diferencias',
      modulo: 'caja',
      nivel: suma >= 20000 ? 'importante' : 'aviso',
      titulo: `${sinRevisar.length} ${plural(sinRevisar.length, 'cierre con diferencia', 'cierres con diferencia')} de caja sin revisar este mes`,
      detalle: `Suman ${plata(suma)} de diferencia. ${laMasGrande}`,
      comoSeResuelve:
        'Revisá esos turnos en Caja y buscá la venta o el egreso que quedó sin anotar. Cuando un dueño le da el visto bueno, pasa a «Resueltas».',
      ruta: '/caja',
      cantidad: sinRevisar.length,
      monto: suma,
      requiereSeccion: 'caja',
      soloEquipo: true,
    })
  }

  // --- Dias del mes ya pasados sin ningun turno cargado ---
  const conJornada = new Set(
    datos.jornadas.filter((j) => j.fecha.startsWith(datos.mes)).map((j) => j.fecha),
  )
  const diaDeHoy = Number(datos.hoy.slice(8, 10))
  const esMesEnCurso = datos.hoy.startsWith(datos.mes)
  const ultimoDia = esMesEnCurso ? diaDeHoy - 1 : 31
  const faltantes: string[] = []
  for (let dia = 1; dia <= ultimoDia; dia++) {
    const fecha = `${datos.mes}-${String(dia).padStart(2, '0')}`
    // Ni los dias que no existen (el 30 de febrero), ni los domingos, ni
    // los feriados (20/11): el local esta cerrado y no se reclaman. Si
    // abre igual, el turno cargado se cuenta como cualquier otro.
    if (!seEsperaCaja(fecha)) continue
    if (!conJornada.has(fecha)) faltantes.push(fecha)
  }

  if (faltantes.length > 0) {
    hallazgos.push({
      id: 'caja-dias-sin-cargar',
      modulo: 'caja',
      nivel: faltantes.length >= 5 ? 'importante' : 'aviso',
      titulo: `${faltantes.length} ${plural(faltantes.length, 'día del mes no tiene', 'días del mes no tienen')} caja cargada`,
      detalle:
        faltantes.length <= 4
          ? `Son el ${faltantes.join(', ')}. Puede ser que el local haya estado cerrado, o que quedaron sin cargar.`
          : `Del ${faltantes[0]} al ${faltantes[faltantes.length - 1]}. Puede ser que el local haya estado cerrado, o que quedaron sin cargar.`,
      comoSeResuelve: 'Si el local abrió esos días, cargá el turno desde Caja eligiendo la fecha.',
      ruta: '/caja',
      cantidad: faltantes.length,
      requiereSeccion: 'caja',
    })
  }

  // --- El mismo turno cargado dos veces ---
  // Dos aparatos que trabajaron el mismo dia sin verse (uno sin señal,
  // o con la app atrasada) terminan con dos turnos para la misma fecha
  // y horario. Caja muestra uno solo y los reportes suman los dos. La
  // subida retenida (sync/retener.ts) evita que pase desde el 31/10;
  // esto encuentra los que ya quedaron, de cualquier mes.
  // Los de la importacion de la planilla vieja no van aca: no se
  // resuelven de a uno: los limpia un dueño de una vez (COD-026 y COD-027). Se cuentan
  // aparte, en la revision completa.
  const repetidos = turnosRepetidos(datos.jornadas).deVerdad

  if (repetidos.length > 0) {
    const nombre = (j: Jornada) => `${fechaLinda(j.fecha)} ${j.turno === 'M' ? 'mañana' : 'tarde'}`
    const ultimos = repetidos.slice(-3).map((lista) => nombre(lista[0]))
    const deMas = copiasDeMas(repetidos)
    hallazgos.push({
      id: 'caja-turnos-repetidos',
      modulo: 'caja',
      nivel: 'importante',
      titulo: `${repetidos.length} ${plural(repetidos.length, 'turno está cargado', 'turnos están cargados')} más de una vez`,
      detalle:
        `${repetidos.length <= 3 ? 'Son' : 'Los últimos son'} ${ultimos.join(', ')}. ` +
        `Caja muestra uno solo de cada par, pero los reportes suman las ventas de ${
          deMas === 1 ? 'la copia de más' : `las ${deMas} copias de más`
        }. Suele pasar cuando dos aparatos cargaron el mismo turno sin verse: uno sin señal, o con la app atrasada.`,
      comoSeResuelve:
        'En Turnos del día elegí la fecha: aparecen los dos con sus ventas. Si uno es copia del otro, borralo con su motivo. Si cada uno tiene ventas distintas, pasá las ventas a uno desde Caja antes de borrar el otro.',
      ruta: '/turnos',
      cantidad: repetidos.length,
      soloOwner: true,
      requiereSeccion: 'caja',
    })
  }

  // --- Ventas cuyo turno no esta ---
  // 07/11: tres turnos de Gabriela (03/11 y 04/11) no estaban en el
  // servidor, pero sus 19 ventas si. Caja no los mostraba, y faltaba con
  // cuanto abrieron, el conteo del cierre y la diferencia. Un turno que no
  // subio vive solo en el aparato donde se cargo; desde cualquier otro, lo
  // unico que se ve son sus ventas sin turno.
  const idsDeTurnos = new Set(datos.jornadas.map((j) => j.id))
  const sinTurno = datos.ventas.filter((v) => v.jornadaId && !idsDeTurnos.has(v.jornadaId))
  if (sinTurno.length > 0) {
    const porTurno = new Map<string, { fecha: string; ventas: number; vendedor: string | null }>()
    for (const v of sinTurno) {
      const t = porTurno.get(v.jornadaId) ?? { fecha: v.fecha, ventas: 0, vendedor: v.vendedor ?? null }
      t.ventas++
      if (v.fecha < t.fecha) t.fecha = v.fecha
      if (!t.vendedor && v.vendedor) t.vendedor = v.vendedor
      porTurno.set(v.jornadaId, t)
    }
    const turnos = [...porTurno.values()].sort((a, b) => a.fecha.localeCompare(b.fecha))
    const nombres = turnos.map((t) => `${fechaLinda(t.fecha)}${t.vendedor ? ` (${t.vendedor})` : ''}`)
    hallazgos.push({
      id: 'caja-turnos-sin-subir',
      modulo: 'caja',
      nivel: 'critico',
      titulo: `${turnos.length} ${plural(turnos.length, 'turno no llegó', 'turnos no llegaron')} al servidor: sus ventas sí`,
      detalle:
        `${turnos.length === 1 ? 'Es el del' : 'Son los del'} ${nombres.join(', ')}, con ${sinTurno.length} ${plural(sinTurno.length, 'venta', 'ventas')}. ` +
        'Las ventas cuentan en los reportes, pero el turno no está: falta con cuánto abrió, el conteo del cierre y la diferencia. ' +
        'Seguramente quedó solo en el aparato donde se cargó.',
      comoSeResuelve:
        'En Turnos del día está la lista de los que faltan, con lo que se rearma de cada uno: con cuánto abrió (lo que contó el turno anterior al cerrar), el conteo del cierre del historial y la diferencia. Revisala y tocá «Rearmar». Si el aparato donde se cargó todavía lo tiene, no borres la app ni sus datos: es el mismo turno y no queda repetido.',
      ruta: '/turnos',
      cantidad: turnos.length,
      monto: sinTurno.reduce((s, v) => s + v.total, 0),
      soloOwner: true,
      requiereSeccion: 'caja',
    })
  }

  // --- La plata tiene que engancharse entre un turno y el siguiente ---
  // Lo que se conto al cerrar la manana deberia ser lo que aparece al
  // abrir la tarde. Si no engancha, o alguien saco plata entre medio, o
  // uno de los dos conteos esta mal. Es el control que sigue el rastro
  // del efectivo de punta a punta, y no lo hacia nadie.
  const enOrden = datos.jornadas
    .filter((j) => j.estado === 'cerrado' && j.arqueoCierre && j.fecha.startsWith(datos.mes))
    .sort((a, b) => (a.fecha + a.turno).localeCompare(b.fecha + b.turno))

  const saltos: { fecha: string; turno: string; salto: number }[] = []
  for (let i = 0; i < enOrden.length - 1; i++) {
    const cierra = enOrden[i]
    const abre = enOrden[i + 1]
    // Solo tiene sentido comparar turnos consecutivos de verdad: si en
    // el medio hubo un dia cerrado, la plata pudo ir a caja grande.
    const seguidos =
      (cierra.fecha === abre.fecha && cierra.turno === 'M' && abre.turno === 'T') ||
      (diasEntre(cierra.fecha, abre.fecha) === 1 && cierra.turno === 'T' && abre.turno === 'M')
    if (!seguidos) continue
    const salto = abre.cajaInicial - totalArqueo(cierra.arqueoCierre)
    if (Math.abs(salto) < 1) continue
    saltos.push({ fecha: abre.fecha, turno: abre.turno, salto })
  }

  if (saltos.length > 0) {
    const total = saltos.reduce((suma, x) => suma + Math.abs(x.salto), 0)
    const peorSalto = saltos.reduce((a, b) => (Math.abs(b.salto) > Math.abs(a.salto) ? b : a))
    hallazgos.push({
      id: 'caja-no-engancha',
      modulo: 'caja',
      nivel: total >= 20000 ? 'importante' : 'aviso',
      titulo: `${saltos.length} ${plural(saltos.length, 'turno abrió', 'turnos abrieron')} con una plata distinta a la que había quedado`,
      detalle: `Lo que se contó al cerrar un turno tiene que ser lo mismo que aparece al abrir el siguiente. Suman ${plata(total)} de diferencia; la mayor fue al abrir el ${peorSalto.fecha} ${peorSalto.turno === 'M' ? 'a la mañana' : 'a la tarde'} (${peorSalto.salto > 0 ? 'apareció' : 'faltó'} ${plata(Math.abs(peorSalto.salto))}).`,
      comoSeResuelve:
        'Revisá esos dos turnos: puede que se haya sacado plata entre medio sin registrarla como egreso, o que uno de los dos conteos esté mal.',
      ruta: '/caja',
      cantidad: saltos.length,
      monto: total,
      requiereSeccion: 'caja',
    })
  }
}

function auditarProductos(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const visibles = datos.productos.filter((p) => !p.archivado)

  // Contando la bolsa de regalo de cada artículo (COD-059).
  const bolsa = datos.bolsa ?? 0
  const costoBolsa = typeof bolsa === 'number' ? bolsa : bolsa.costo
  const bajoCosto = visibles.filter((p) => precioBajoCosto(p, bolsa))
  if (bajoCosto.length > 0) {
    const perdida = bajoCosto.reduce((suma, p) => suma + perdidaPorUnidad(p, bolsa), 0)
    hallazgos.push({
      id: 'productos-bajo-costo',
      modulo: 'productos',
      nivel: 'critico',
      titulo: `${bajoCosto.length} ${plural(bajoCosto.length, 'producto se vende', 'productos se venden')} al costo o por debajo`,
      detalle: `Cada unidad que sale pierde plata${costoBolsa > 0 ? `, contando la bolsa de regalo de ${plata(costoBolsa)} en los que la llevan` : ''}: entre todos son ${plata(perdida)} de pérdida por unidad vendida. Pasa cuando el proveedor aumenta y el precio de venta queda sin actualizar, o con productos baratos que llevan bolsa.`,
      comoSeResuelve: 'Abrí cada uno y poné el precio de venta que sugiere la app según su rentabilidad.',
      ruta: '/productos?bajoCosto=1',
      cantidad: bajoCosto.length,
      monto: perdida,
      requiereSeccion: 'productos',
    })
  }

  // --- Costo absurdamente bajo: casi siempre un cero que falta ---
  //
  // Es critico por lo que pasa despues, no por lo que pasa ahora: con
  // el costo diez veces mas chico, el "precio sugerido segun su
  // rentabilidad" sale diez veces mas barato. Alcanza con que alguien
  // acepte esa sugerencia para vender a un decimo.
  const sospechosos = visibles
    .map((p) => ({ p, s: costoSospechoso(p) }))
    .filter((x): x is { p: Producto; s: NonNullable<ReturnType<typeof costoSospechoso>> } => x.s !== null)
  if (sospechosos.length > 0) {
    const conSugerencia = sospechosos.filter((x) => x.s.costoProbable !== undefined)
    hallazgos.push({
      id: 'productos-costo-sospechoso',
      modulo: 'productos',
      nivel: 'critico',
      titulo: `${sospechosos.length} ${plural(sospechosos.length, 'producto tiene', 'productos tienen')} un costo que no cierra`,
      detalle: `Se venden mucho más caro de lo que su costo explica${
        conSugerencia.length > 0 ? ', como si al costo le faltara un cero' : ''
      }. Mientras esté así, el margen del reporte miente y —lo más peligroso— el precio que la app sugiere para ese producto sale diez veces más barato de lo que corresponde.`,
      comoSeResuelve:
        'Abrí cada uno y fijate el costo contra la última factura del proveedor. Suele ser un cero de menos al cargarlo.',
      ruta: '/productos?costoSospechoso=1',
      cantidad: sospechosos.length,
      requiereSeccion: 'productos',
    })
  }

  // --- Sin precio de venta: no se pueden vender ---
  // Es distinto de "precio viejo": aca directamente no hay precio, asi
  // que el producto no se puede cargar en una venta ni sale en el
  // catalogo publico. Esta primero porque es lo unico de esta lista que
  // impide vender.
  const sinPrecio = visibles.filter((p) => !p.descontinuado && !p.precioVenta)
  if (sinPrecio.length > 0) {
    const conCosto = sinPrecio.filter((p) => p.precioCompra).length
    hallazgos.push({
      id: 'productos-sin-precio',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${sinPrecio.length} ${plural(sinPrecio.length, 'producto no tiene', 'productos no tienen')} precio de venta`,
      detalle:
        `Sin precio no se pueden cargar en una venta ni aparecen en el catálogo que ven los clientes.` +
        (conCosto > 0
          ? ` ${conCosto} de ${plural(conCosto, 'ellos ya tiene', 'ellos ya tienen')} el costo cargado, así que la app te puede sugerir el precio sola.`
          : ''),
      comoSeResuelve:
        'Abrí cada uno y poné el precio de venta. Si tiene costo y rentabilidad cargados, la app te sugiere el número redondeado.',
      ruta: '/productos?sinPrecio=1',
      cantidad: sinPrecio.length,
      requiereSeccion: 'productos',
    })
  }

  // --- Stock en negativo: se vendio mas de lo que figuraba ---
  const enNegativo = visibles.filter((p) => typeof p.stock === 'number' && p.stock < 0)
  if (enNegativo.length > 0) {
    hallazgos.push({
      id: 'productos-stock-negativo',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${enNegativo.length} ${plural(enNegativo.length, 'producto tiene', 'productos tienen')} el stock en negativo`,
      detalle:
        'Se vendieron más unidades de las que figuraban cargadas. O falta registrar una compra al proveedor, o el conteo de stock quedó mal.',
      comoSeResuelve:
        'Contá lo que hay en el local y corregí el stock, o registrá la compra que faltaba desde Proveedores.',
      ruta: '/productos?stockNegativo=1',
      cantidad: enNegativo.length,
      requiereSeccion: 'productos',
    })
  }

  // --- Sin nombre: figuran por el codigo pelado ---
  const sinNombre = visibles.filter((p) => {
    const d = (p.descripcion ?? '').trim()
    return !d || d.toUpperCase() === (p.codigo ?? '').trim().toUpperCase()
  })
  if (sinNombre.length > 0) {
    hallazgos.push({
      id: 'productos-sin-nombre',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${sinNombre.length} ${plural(sinNombre.length, 'producto figura', 'productos figuran')} solo con su código`,
      detalle:
        'Nadie sabe qué son sin buscarlos en el estante. Aparecen así en las ventas, en los reportes y en el catálogo que ven los clientes.',
      comoSeResuelve: 'Abrí cada uno y escribile el nombre.',
      ruta: '/productos?sinNombre=1',
      cantidad: sinNombre.length,
      requiereSeccion: 'productos',
    })
  }

  const agotados = visibles.filter(sinStock)
  if (agotados.length > 0) {
    hallazgos.push({
      id: 'productos-sin-stock',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${agotados.length} ${plural(agotados.length, 'producto se quedó', 'productos se quedaron')} sin stock`,
      detalle: 'No se pueden vender hasta reponerlos, y si se venden igual el stock queda en negativo.',
      comoSeResuelve: 'Registrá la compra al proveedor: el stock se actualiza solo y el costo también.',
      ruta: '/productos?sinStock=1',
      cantidad: agotados.length,
      requiereSeccion: 'productos',
    })
  }

  // La planilla de precios lleva DOS fechas por producto, y son dos
  // problemas distintos que antes se avisaban juntos:
  //
  //   fecha del costo         -> si esta vieja, el margen del reporte
  //                              miente (el costo real subio).
  //   fecha del precio venta  -> si esta vieja, se esta cobrando de
  //                              menos (el precio quedo planchado).
  //
  // Mezclarlos daba un solo aviso rojo sobre el 90 % del catalogo, que
  // no le decia a nadie que hacer primero.

  // 1. Lo mas accionable: el precio quedo por debajo de su propia
  //    rentabilidad. No depende de ninguna fecha.
  const atrasados = visibles
    .map((p) => ({ producto: p, atraso: precioAtrasado(p, datos.bolsa ?? 0) }))
    .filter((x) => x.atraso !== null)
  if (atrasados.length > 0) {
    const falta = atrasados.reduce((suma, x) => suma + (x.atraso?.falta ?? 0), 0)
    hallazgos.push({
      id: 'productos-precio-atrasado',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${atrasados.length} ${plural(atrasados.length, 'producto está más barato', 'productos están más baratos')} de lo que dice su rentabilidad`,
      detalle: `Sumando todos, se están dejando de cobrar ${plata(falta)} por unidad vendida. No es que falte actualizar una fecha: con el costo y la rentabilidad que ya tienen cargados, el precio debería ser más alto.`,
      comoSeResuelve:
        'Abrí cada uno: la app te muestra el precio que sale de su rentabilidad y lo podés poner de una.',
      ruta: '/productos?precioAtrasado=1',
      cantidad: atrasados.length,
      monto: falta,
      requiereSeccion: 'productos',
    })
  }

  // 2. Hace mucho que no se remarca. Puede estar bien igual, pero con
  //    inflación conviene revisarlo.
  const precioViejo = visibles.filter((p) => precioDesactualizado(p))
  if (precioViejo.length > 0) {
    hallazgos.push({
      id: 'productos-precio-vencido',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${precioViejo.length} de ${visibles.length} productos no se remarcan hace más de un año`,
      detalle:
        'El precio de venta quedó donde estaba mientras todo lo demás aumentaba. No siempre está mal, pero conviene repasarlos.',
      comoSeResuelve:
        'Empezá por los que más se venden. Al abrir cada uno vas a ver desde cuándo tiene ese precio.',
      ruta: '/productos?precioViejo=1',
      cantidad: precioViejo.length,
      total: visibles.length,
      requiereSeccion: 'productos',
    })
  }

  // 3. El costo vencido no cambia lo que se cobra: ensucia el reporte.
  const vencidos = visibles.filter((p) => costoDesactualizado(p))
  if (vencidos.length > 0) {
    hallazgos.push({
      id: 'productos-costo-vencido',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${vencidos.length} de ${visibles.length} productos tienen el costo vencido o sin cargar`,
      detalle:
        'Esto no afecta lo que le cobrás al cliente: afecta al reporte. Como el costo cargado es más viejo que el real, el margen de contribución sale más alto de lo que en verdad es.',
      comoSeResuelve:
        'Actualizá primero los que más se venden. Desde Proveedores se puede subir todos los costos de un proveedor de una vez.',
      ruta: '/productos?alertas=1',
      cantidad: vencidos.length,
      total: visibles.length,
      requiereSeccion: 'productos',
    })
  }

  const sinProveedor = visibles.filter((p) => !p.proveedorId)
  if (sinProveedor.length > 0) {
    hallazgos.push({
      id: 'productos-sin-proveedor',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${sinProveedor.length} ${plural(sinProveedor.length, 'producto no tiene', 'productos no tienen')} proveedor asignado`,
      detalle: 'No entran en los aumentos en bloque ni en la cuenta corriente de ningún proveedor.',
      comoSeResuelve: 'Al editar cada producto, elegile el proveedor en la lista.',
      ruta: '/productos',
      cantidad: sinProveedor.length,
      requiereSeccion: 'productos',
    })
  }

  // Los que apuntan a una ficha de proveedor que no existe. No entran
  // en el aviso de arriba --su proveedorId no es null-- y tampoco
  // aparecen dentro de ningun proveedor, asi que sin este aviso no hay
  // forma de llegar a ellos: quedan invisibles para los dos lados.
  const fantasmas = fantasmasDeLosProductos(visibles, new Map(datos.proveedores.map((p) => [p.id, p])))
  const conFantasma = fantasmas.reduce((s, f) => s + f.productos, 0)
  if (conFantasma > 0) {
    const quienes = fantasmas
      .slice(0, 3)
      .map((f) => `${f.nombre ?? 'sin nombre'} (${f.productos})`)
      .join(', ')
    hallazgos.push({
      id: 'productos-proveedor-inexistente',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${conFantasma} ${plural(conFantasma, 'producto tiene', 'productos tienen')} un proveedor que no existe`,
      detalle: `Tienen cargado un proveedor cuya ficha no está: ${quienes}${fantasmas.length > 3 ? ' y otros' : ''}. No figuran como "sin proveedor" y tampoco aparecen dentro de ningún proveedor, así que no se los encuentra buscando de la forma habitual.`,
      comoSeResuelve:
        'En Productos, filtrá por "Proveedor inexistente" y elegile a cada uno el proveedor que corresponde.',
      ruta: '/productos?proveedor=fantasma',
      cantidad: conFantasma,
      requiereSeccion: 'productos',
    })
  }

  const pedidosDeArchivado = visibles.filter((p) => p.solicitudBorrado)
  if (pedidosDeArchivado.length > 0) {
    hallazgos.push({
      id: 'productos-solicitudes',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${pedidosDeArchivado.length} ${plural(pedidosDeArchivado.length, 'pedido', 'pedidos')} de archivado esperando autorización`,
      detalle: 'Alguien del equipo pidió sacar un producto del catálogo y necesita que un dueño lo apruebe.',
      comoSeResuelve: 'En Productos, arriba de todo, autorizalo o rechazalo.',
      ruta: '/productos',
      cantidad: pedidosDeArchivado.length,
      soloOwner: true,
      requiereSeccion: 'productos',
    })
  }
}

function auditarVentas(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const sinCosto = datos.ventas.filter((v) => v.costoUnitario === null || v.costoUnitario === undefined)
  if (sinCosto.length === 0) return

  const monto = sinCosto.reduce((suma, v) => suma + v.total, 0)
  hallazgos.push({
    id: 'ventas-sin-costo',
    modulo: 'productos',
    nivel: 'importante',
    titulo: `${sinCosto.length} ${plural(sinCosto.length, 'venta del mes no tiene', 'ventas del mes no tienen')} costo cargado`,
    detalle: `Son ${plata(monto)} que entran completos como ganancia en el reporte, así que el margen del mes sale más alto de lo real.`,
    // Hasta el 28/11 decía que cargando el costo «el reporte se corrige
    // solo», y no: cada venta guarda el costo que había al venderse, así
    // que el aviso seguía todo el mes (COD-006).
    comoSeResuelve:
      'Cargá el precio de compra de esos productos en Productos: así las próximas ventas ya salen con costo. Las que ya se hicieron guardan el costo que había al venderse (ninguno), así que este aviso sigue hasta fin de mes. Completarles el costo es una decisión que está pendiente con Emmanuel.',
    ruta: '/reportes',
    cantidad: sinCosto.length,
    monto,
    soloOwner: true,
  })
}

/**
 * Las ventas que no dicen qué salió: las sin código y las de productos
 * comodín (ver lib/ventaSinCodigo.ts). Se miran las del mes.
 */
function auditarVentasSinCodigo(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const sinCodigo = ventasSinCodigo(datos.ventas)
  if (sinCodigo.length > 0) {
    const monto = sinCodigo.reduce((s, v) => s + v.total, 0)
    hallazgos.push({
      id: 'ventas-sin-codigo',
      modulo: 'productos',
      nivel: 'aviso',
      titulo: `${sinCodigo.length} ${plural(sinCodigo.length, 'venta del mes se cargó', 'ventas del mes se cargaron')} sin código`,
      detalle: `Son ${plata(monto)} que no dicen de qué producto son: no tienen costo ni mueven stock.`,
      comoSeResuelve:
        'En Ventas sin código, asignale a cada una su producto. Si no existe, dalo de alta en Productos primero.',
      ruta: '/ventas-sin-codigo',
      cantidad: sinCodigo.length,
      monto,
      soloOwner: true,
      requiereSeccion: 'productos',
    })
  }

  const comodines = comodinesConVentas(datos.productos, datos.ventas)
  if (comodines.length > 0) {
    const monto = comodines.reduce((s, c) => s + c.monto, 0)
    const ventas = comodines.reduce((s, c) => s + c.ventas, 0)
    hallazgos.push({
      id: 'productos-comodin',
      modulo: 'productos',
      nivel: 'importante',
      titulo: `${ventas} ${plural(ventas, 'venta del mes es', 'ventas del mes son')} de productos comodín`,
      detalle:
        comodines
          .map((c) => `«${c.producto.descripcion}»: ${c.ventas} ${plural(c.ventas, 'venta', 'ventas')}, ${plata(c.monto)}`)
          .join('. ') +
        `. En total ${plata(monto)} sin saber qué salió: sin proveedor, costo ni precio, no tienen margen y no mueven stock.`,
      comoSeResuelve:
        'De acá en adelante: «Vender igual, sin código» con el nombre de lo que salió, o «↔ Cambio» en Caja para un cambio. Qué hacer con las ventas que ya están lo decide Emmanuel.',
      ruta: '/ventas-sin-codigo',
      cantidad: ventas,
      monto,
      soloOwner: true,
      requiereSeccion: 'productos',
    })
  }
}

function auditarProveedores(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  auditarPagosComoGasto(datos, hallazgos)
  const saldos = new Map<string, number>()
  for (const movimiento of datos.cuentaCorriente) {
    const actual = saldos.get(movimiento.proveedorId) ?? 0
    saldos.set(
      movimiento.proveedorId,
      actual + (movimiento.tipo === 'compra' ? movimiento.monto : -movimiento.monto),
    )
  }

  const deudores = [...saldos.entries()].filter(([, saldo]) => saldo > 0)
  if (deudores.length === 0) return

  const total = deudores.reduce((suma, [, saldo]) => suma + saldo, 0)
  const nombres = new Map(datos.proveedores.map((p) => [p.id, p.nombre]))
  const mayor = deudores.sort((a, b) => b[1] - a[1])[0]

  hallazgos.push({
    id: 'proveedores-saldo',
    modulo: 'proveedores',
    nivel: 'aviso',
    titulo: `Se le debe plata a ${deudores.length} ${plural(deudores.length, 'proveedor', 'proveedores')}`,
    detalle: `${plata(total)} en total. El saldo más grande es con ${nombres.get(mayor[0]) ?? 'un proveedor'}: ${plata(mayor[1])}.`,
    comoSeResuelve: 'Cuando le pagues, registrá el pago en su cuenta corriente: descuenta la deuda y queda cargado como gasto.',
    // Desde el 7/12 (COD-023), a la pantalla con todas las cuentas juntas.
    ruta: '/cuentas-corrientes',
    cantidad: deudores.length,
    monto: total,
    soloOwner: true,
    requiereSeccion: 'proveedores',
  })
}

function auditarVencimientos(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const lista = agenda(datos.vencimientos ?? [], datos.hoy, [...datos.movimientos, ...datos.movimientosMesAnterior])
  const linea = (s: (typeof lista)[number]) =>
    `${s.vencimiento.concepto}: ${cuandoVence(s).toLowerCase()} (${fechaLinda(s.fecha)}${s.vencimiento.montoAproximado ? `, aprox. ${plata(s.vencimiento.montoAproximado)}` : ''})`
  const suma = (l: typeof lista) => l.reduce((t, s) => t + (s.vencimiento.montoAproximado ?? 0), 0)

  // Lo vencido y lo que vence hoy: para hoy.
  const hoy = lista.filter((s) => (s.estado === 'vencido' || s.estado === 'por-vencer') && s.dias <= 0)
  if (hoy.length > 0) {
    hallazgos.push({
      id: 'vencimientos-hoy',
      modulo: 'gastos',
      nivel: 'critico',
      titulo:
        hoy.length === 1
          ? `${hoy[0].vencimiento.concepto}: ${cuandoVence(hoy[0]).toLowerCase()}`
          : `${hoy.length} pagos vencidos o que vencen hoy`,
      detalle: `${hoy.map(linea).join(' · ')}.`,
      comoSeResuelve:
        'Si ya se pagó, marcalo pagado en Vencimientos: el gasto se carga solo (o se engancha el que ya estaba en Gastos). Si no, es para hoy.',
      ruta: '/vencimientos',
      cantidad: hoy.length,
      monto: suma(hoy) || undefined,
      soloOwner: true,
      requiereSeccion: 'gastos',
    })
  }

  // Lo que vence en los proximos dias: para esta semana.
  const pronto = lista.filter((s) => s.estado === 'por-vencer' && s.dias > 0)
  if (pronto.length > 0) {
    hallazgos.push({
      id: 'vencimientos-proximos',
      modulo: 'gastos',
      nivel: 'importante',
      titulo:
        pronto.length === 1
          ? `${pronto[0].vencimiento.concepto}: ${cuandoVence(pronto[0]).toLowerCase()}`
          : `${pronto.length} pagos vencen en los próximos días`,
      detalle: `${pronto.map(linea).join(' · ')}.`,
      comoSeResuelve: 'Cuando lo pagues, marcalo pagado en Vencimientos.',
      ruta: '/vencimientos',
      cantidad: pronto.length,
      monto: suma(pronto) || undefined,
      soloOwner: true,
      requiereSeccion: 'gastos',
    })
  }
}

function auditarPedidos(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const faltan = (datos.pedidos ?? []).filter((p) => p.estado === 'pendiente').sort((a, b) => a.cuando - b.cuando)
  if (faltan.length === 0) return
  const dias = (p: PedidoInsumo) => Math.max(0, Math.floor((Date.parse(`${datos.hoy}T23:59:59`) - p.cuando) / 86_400_000))
  hallazgos.push({
    id: 'pedidos-insumos',
    modulo: 'gastos',
    nivel: 'importante',
    titulo:
      faltan.length === 1
        ? `Falta en el local: ${faltan[0].que}`
        : `Faltan ${faltan.length} cosas en el local`,
    detalle: `${faltan
      .slice(0, 5)
      .map((p) => `${p.que}${p.cantidad ? ` (${p.cantidad})` : ''}: ${p.pidioNombre ? `lo anotó ${p.pidioNombre}` : 'anotado'} ${dias(p) === 0 ? 'hoy' : dias(p) === 1 ? 'ayer' : `hace ${dias(p)} días`}`)
      .join(' · ')}${faltan.length > 5 ? ` · y ${faltan.length - 5} más` : ''}.`,
    comoSeResuelve: 'En Pedidos, marcalo «Pedido» cuando lo encargues y «Recibido» cuando llegue.',
    ruta: '/pedidos',
    cantidad: faltan.length,
    soloOwner: true,
    requiereSeccion: 'gastos',
  })
}

function auditarGastos(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  // Lo que ya esta en la agenda de vencimientos lo avisa la agenda, antes
  // de que venza: no hace falta avisarlo dos veces.
  const enLaAgenda = new Set<string>(
    (datos.vencimientos ?? []).filter((v) => v.activo !== false).map((v) => v.categoria),
  )
  // Lo pagado desde la caja grande y lo pagado del cajón del turno (un
  // sueldo, por ejemplo). Hasta el 28/11 miraba solo la caja grande, y un
  // gasto pagado del cajón seguía reclamándose todo el mes (COD-006).
  const esGasto = (m: Movimiento) => (m.tipo === 'GASTO_CAJA_GRANDE' || m.tipo === 'EGRESO_CAJA') && !!m.categoria
  const categoriasDelMes = new Set(datos.movimientos.filter(esGasto).map((m) => m.categoria as string))
  const categoriasMesAnterior = new Set(datos.movimientosMesAnterior.filter(esGasto).map((m) => m.categoria as string))

  // Solo se avisa por lo que efectivamente se pago el mes pasado: asi no
  // reclama un gasto que este negocio no tiene.
  const faltantes = GASTOS_HABITUALES.filter(
    (categoria) =>
      categoriasMesAnterior.has(categoria) && !categoriasDelMes.has(categoria) && !enLaAgenda.has(categoria),
  )
  if (faltantes.length === 0) return

  hallazgos.push({
    id: 'gastos-habituales-faltantes',
    modulo: 'gastos',
    nivel: 'importante',
    titulo: `Falta cargar ${faltantes.length === 1 ? 'un gasto habitual' : `${faltantes.length} gastos habituales`} de este mes`,
    detalle: `El mes pasado se pagó ${faltantes.join(', ')} y este mes todavía no figura. Si no se carga, el resultado del mes va a dar mejor de lo que es.`,
    comoSeResuelve: 'Cargalo en Gastos cuando lo pagues, con la fecha real del pago.',
    ruta: '/gastos',
    cantidad: faltantes.length,
    soloOwner: true,
    requiereSeccion: 'gastos',
  })
}

/** Dias que puede pasar un dispositivo sin sincronizar antes de que moleste. */
const DIAS_SIN_SYNC = 3

function auditarSistema(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  // --- Este dispositivo se quedo atras ---
  // El estado de la nube dice como esta la conexion AHORA. Esto es otra
  // cosa: cuanto hace que este aparato no recibe nada. Un celular que
  // se quedo sin sesion hace una semana puede verse "conectando" un
  // rato y no avisar nunca que sus datos no llegan a ningun lado.
  if (datos.estadoNube !== 'sin-configurar' && datos.ultimaSync !== null) {
    const dias = Math.floor((Date.parse(`${datos.hoy}T23:59:59`) - datos.ultimaSync) / 86_400_000)
    if (dias >= DIAS_SIN_SYNC) {
      hallazgos.push({
        id: 'sistema-sync-atrasado',
        modulo: 'sistema',
        nivel: 'importante',
        titulo: `Este dispositivo no sincroniza desde hace ${dias} días`,
        detalle:
          'Lo que se cargó acá en ese tiempo puede no haber llegado al resto, y lo que cargaron los demás puede no estar acá. Los datos no se pierden: suben solos cuando el aparato se vuelva a conectar.',
        comoSeResuelve:
          'Fijate que haya internet y abrí la app un rato. Si sos dueño y sigue igual, cerrá sesión y volvé a entrar desde Ajustes; si no, avisale al dueño.',
        ruta: '/panel',
        cantidad: dias,
      })
    }
  }

  if (datos.estadoNube === 'error') {
    hallazgos.push({
      id: 'sistema-sync-error',
      modulo: 'sistema',
      nivel: 'critico',
      titulo: 'Hay un problema sincronizando con la nube',
      detalle: datos.errorNube ?? 'Los cambios de este dispositivo pueden no estar llegando a los demás.',
      comoSeResuelve:
        'Revisá la conexión. Si sos dueño y sigue igual, cerrá sesión y volvé a entrar desde Ajustes; si no, avisale al dueño.',
      ruta: '/panel',
    })
  }

  if (datos.estadoNube === 'desconectado') {
    hallazgos.push({
      id: 'sistema-sync-desconectado',
      modulo: 'sistema',
      nivel: 'importante',
      titulo: 'Este dispositivo no está sincronizando',
      detalle: 'Lo que se carga acá no se está compartiendo con los demás dispositivos ni respaldando en la nube.',
      comoSeResuelve:
        'Si sos dueño, iniciá sesión de nuevo desde Ajustes. Si no, avisale al dueño: lo que cargues acá no está llegando al resto.',
      ruta: '/panel',
    })
  }
}

/** Los datos sin los turnos retenidos en este aparato, ni sus ventas y movimientos. */
function sinLoRetenido(datos: DatosAuditoria): DatosAuditoria {
  const ids = datos.idsRetenidos
  if (!ids || ids.size === 0) return datos
  const afuera = <T extends { jornadaId: string | null }>(filas: T[]) =>
    filas.filter((f) => !(f.jornadaId && ids.has(f.jornadaId)))
  return {
    ...datos,
    jornadas: datos.jornadas.filter((j) => !ids.has(j.id)),
    ventas: afuera(datos.ventas),
    movimientos: afuera(datos.movimientos),
    movimientosMesAnterior: afuera(datos.movimientosMesAnterior),
  }
}

/** Revisa todo el negocio y devuelve los hallazgos, del mas grave al menos. */
export function auditar(datosCompletos: DatosAuditoria): Hallazgo[] {
  const datos = sinLoRetenido(datosCompletos)
  const hallazgos: Hallazgo[] = []
  auditarCaja(datos, hallazgos)
  auditarProductos(datos, hallazgos)
  auditarVentas(datos, hallazgos)
  auditarVentasSinCodigo(datos, hallazgos)
  auditarProveedores(datos, hallazgos)
  auditarGastos(datos, hallazgos)
  auditarVencimientos(datos, hallazgos)
  auditarPedidos(datos, hallazgos)
  auditarSistema(datos, hallazgos)

  return hallazgos.sort((a, b) => {
    const porNivel = ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel]
    if (porNivel !== 0) return porNivel
    return (b.monto ?? 0) - (a.monto ?? 0)
  })
}

/**
 * Deja solo los hallazgos que esta persona puede ver y resolver: sin los
 * numeros de ganancia si es empleado, y sin las secciones que tenga
 * apagadas. Mostrarle algo que no puede arreglar solo genera ruido.
 */
export function hallazgosVisibles<T extends Pick<Hallazgo, 'soloOwner' | 'requiereSeccion' | 'soloEquipo'>>(
  hallazgos: T[],
  esOwner: boolean,
  secciones: SeccionId[],
): T[] {
  return hallazgos.filter((h) => {
    if (h.soloOwner && !esOwner) return false
    if (h.soloEquipo && esOwner) return false
    if (h.requiereSeccion && !esOwner && !secciones.includes(h.requiereSeccion)) return false
    return true
  })
}

/** Una nota de salud del 0 al 100, para el semaforo del Panel. */
export function puntajeSalud(hallazgos: Hallazgo[]): number {
  const penalidad = { critico: 25, importante: 10, aviso: 3 }
  const total = hallazgos.reduce((suma, h) => suma + penalidad[h.nivel], 0)
  return Math.max(0, 100 - total)
}

/**
 * Pagos a proveedores cargados como gasto, sin pasar a la cuenta corriente
 * (11/12, COD-029): la cuenta corriente los sigue mostrando como deuda.
 * Mira el mes y el anterior, que son los que tiene la auditoria.
 */
function auditarPagosComoGasto(datos: DatosAuditoria, hallazgos: Hallazgo[]): void {
  const enlazados = gastosEnlazados(datos.cuentaCorriente)
  // Primero los del mes: si hay, el aviso lleva a este mes.
  const sinPasar = [...datos.movimientos, ...datos.movimientosMesAnterior].filter((m) => esPagoSinCuenta(m, enlazados))
  if (sinPasar.length === 0) return
  const n = sinPasar.length
  const total = sinPasar.reduce((s, m) => s + m.monto, 0)
  // Gastos los lista de a un mes.
  const mes = sinPasar[0].fecha.slice(0, 7)
  hallazgos.push({
    id: 'proveedores-pagos-como-gasto',
    modulo: 'proveedores',
    nivel: 'aviso',
    titulo: `${n} ${plural(n, 'pago a proveedores cargado', 'pagos a proveedores cargados')} como gasto, sin pasar a la cuenta corriente`,
    detalle: `${plata(total)} en total. Se cargaron en Gastos con categoría PROVEEDORES y no desde «Registrar pago», así que «Cuentas corrientes» los sigue mostrando como deuda.`,
    comoSeResuelve:
      'En Gastos, en «Pagos a proveedores sin pasar a la cuenta corriente», elegí de qué proveedor era cada uno. Queda como pago en su cuenta, sin cargar otro gasto.',
    ruta: `/gastos?mes=${mes}`,
    cantidad: n,
    monto: total,
    soloOwner: true,
    requiereSeccion: 'gastos',
  })
}

/* ------------------------------------------------------------------ */
/* Revision completa: que se controla, no solo que salio mal           */
/* ------------------------------------------------------------------ */

/**
 * Cada control que corre la auditoria, con la explicacion de que mira.
 *
 * El Panel muestra solo lo que esta mal, que es lo util para trabajar.
 * Pero para saber si el negocio esta sano hace falta lo otro: ver la
 * lista entera y que los que estan bien digan que estan bien. Si no,
 * "no hay avisos" y "no se reviso nada" se ven igual.
 *
 * La clave es el id del hallazgo, asi hay una sola fuente de verdad:
 * si un id no aparece entre los hallazgos, ese control paso.
 */
export const CONTROLES: {
  id: string
  modulo: ModuloAuditoria
  /** Que se revisa. */
  que: string
  /** Que quiere decir que este bien. */
  bien: string
  soloOwner?: boolean
  requiereSeccion?: SeccionId
  /** Como en el hallazgo: quien está al mando lo ve en otro control. */
  soloEquipo?: boolean
  /**
   * Cuando devuelve true, el control no se pudo correr. Un control que
   * no corrio NO es un control que dio bien: mostrarlo con un tilde
   * verde seria mentir. Pasa, por ejemplo, con la sincronizacion
   * cuando el negocio todavia no activo la nube.
   */
  noSePudoCorrer?: (datos: DatosAuditoria) => boolean
  /** Por que no se pudo correr, para explicarlo en la revision. */
  porque?: string | ((datos: DatosAuditoria) => string)
  /**
   * Cuando esta bien pero hay algo para contar aparte (10/12): lo que dice
   * en lugar de `bien`. null para decir `bien` tal cual.
   */
  bienCon?: (datos: DatosAuditoria) => string | null
}[] = [
  {
    id: 'caja-turnos-abiertos',
    modulo: 'caja',
    que: 'Que no queden turnos abiertos de días anteriores',
    bien: 'Todos los turnos de días pasados están cerrados',
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-diferencias',
    modulo: 'caja',
    que: 'Que la caja contada al cerrar coincida con lo que debería haber',
    bien: 'No hay diferencias de caja sin revisar en el mes',
    requiereSeccion: 'caja',
    soloEquipo: true,
  },
  {
    id: 'caja-pedidos-cierre',
    modulo: 'caja',
    que: 'Que nadie esté esperando que autorices cerrar un turno',
    bien: 'No hay pedidos de cierre esperándote',
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-cierres-sin-visto-bueno',
    modulo: 'caja',
    que: 'Que un dueño haya mirado cada diferencia de caja',
    bien: 'Todas las diferencias del mes tienen el visto bueno de un dueño',
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-no-engancha',
    modulo: 'caja',
    que: 'Que la plata de un turno sea la misma con la que abre el siguiente',
    bien: 'El efectivo se engancha turno a turno sin saltos',
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-dias-sin-cargar',
    modulo: 'caja',
    que: 'Que no falte cargar ningún día del mes',
    bien: 'Todos los días del mes tienen caja cargada',
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-turnos-sin-subir',
    modulo: 'caja',
    que: 'Que cada venta del mes tenga su turno en el servidor',
    bien: 'Todas las ventas del mes tienen su turno',
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-turnos-repetidos',
    modulo: 'caja',
    que: 'Que ningún turno esté cargado dos veces (misma fecha y horario, desde dos aparatos)',
    bien: 'Cada fecha y horario tiene un solo turno',
    soloOwner: true,
    requiereSeccion: 'caja',
    // Los de la importacion no son un aviso para resolver (COD-026): se
    // cuentan aca, en una linea, hasta que Code los limpie.
    bienCon: (datos) => {
      const deLaImportacion = turnosRepetidos(sinLoRetenido(datos).jornadas).deLaImportacion
      if (deLaImportacion.length === 0) return null
      const n = deLaImportacion.length
      const hasta = fechaLinda(deLaImportacion[n - 1][0].fecha)
      return `Los cargados desde la app, sí. Aparte, ${n} ${plural(n, 'turno repetido', 'turnos repetidos')} de la importación de la planilla (hasta el ${hasta}): no hace falta tocarlos de a uno, un dueño los limpia de una vez desde Turnos del día`
    },
  },
  {
    id: 'productos-bajo-costo',
    modulo: 'productos',
    que: 'Que ningún producto se venda por debajo de lo que costó',
    bien: 'Todos los productos se venden por encima de su costo',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-sin-precio',
    modulo: 'productos',
    que: 'Que todos los productos tengan precio de venta',
    bien: 'Todos los productos se pueden vender',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-precio-atrasado',
    modulo: 'productos',
    que: 'Que el precio coincida con el que sale de su rentabilidad',
    bien: 'Ningún precio quedó por debajo de su propio markup',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-stock-negativo',
    modulo: 'productos',
    que: 'Que no haya stock en negativo',
    bien: 'Ningún producto vendió más de lo que tenía cargado',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-sin-stock',
    modulo: 'productos',
    que: 'Que no haya productos agotados sin reponer',
    bien: 'No hay productos agotados',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-precio-vencido',
    modulo: 'productos',
    que: 'Que los precios se revisen al menos una vez al año',
    bien: 'Todos los precios se remarcaron en el último año',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-costo-vencido',
    modulo: 'productos',
    que: 'Que los costos estén al día, para que el margen sea confiable',
    bien: 'Todos los costos tienen menos de 6 meses',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-sin-nombre',
    modulo: 'productos',
    que: 'Que todos los productos tengan nombre y no solo código',
    bien: 'Todos los productos tienen nombre',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-sin-proveedor',
    modulo: 'productos',
    que: 'Que cada producto sepa de qué proveedor viene',
    bien: 'Todos los productos tienen proveedor asignado',
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-solicitudes',
    modulo: 'productos',
    que: 'Que no queden pedidos de archivado sin responder',
    bien: 'No hay pedidos esperando autorización',
    requiereSeccion: 'productos',
  },
  {
    id: 'ventas-sin-costo',
    modulo: 'productos',
    que: 'Que las ventas del mes tengan el costo cargado',
    bien: 'Todas las ventas del mes tienen costo, así que el margen es real',
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'ventas-sin-codigo',
    modulo: 'productos',
    que: 'Que las ventas sin código del mes estén resueltas',
    bien: 'Todas las ventas del mes dicen de qué producto son',
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-comodin',
    modulo: 'productos',
    que: 'Que no se venda con productos comodín (sin proveedor, costo ni precio)',
    bien: 'Ninguna venta del mes es de un producto comodín',
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'proveedores-pagos-como-gasto',
    modulo: 'proveedores',
    que: 'Que los pagos a proveedores cargados como gasto estén en su cuenta corriente',
    bien: 'Este mes y el anterior, cada pago a un proveedor está en su cuenta corriente',
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'proveedores-saldo',
    modulo: 'proveedores',
    que: 'Cuánto se le debe a los proveedores',
    bien: 'No se le debe nada a ningún proveedor',
    requiereSeccion: 'proveedores',
  },
  {
    id: 'gastos-habituales-faltantes',
    modulo: 'gastos',
    que: 'Que no falte cargar un gasto que se paga todos los meses',
    bien: 'Los gastos habituales del mes están cargados',
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'vencimientos-hoy',
    modulo: 'gastos',
    que: 'Que no haya pagos de la agenda vencidos',
    bien: 'Ningún pago de la agenda está vencido',
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'vencimientos-proximos',
    modulo: 'gastos',
    que: 'Los pagos de la agenda que vencen en los próximos días',
    bien: 'Nada de la agenda vence en los próximos días',
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'pedidos-insumos',
    modulo: 'gastos',
    que: 'Lo que anotaron que falta en el local',
    bien: 'No hay nada anotado sin pedir',
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'sistema-sync-atrasado',
    modulo: 'sistema',
    que: 'Que este dispositivo esté al día con el servidor',
    bien: 'Este dispositivo sincronizó hace poco',
    noSePudoCorrer: (d) => d.estadoNube === 'sin-configurar' || d.ultimaSync === null,
    porque: (d) =>
      d.estadoNube === 'sin-configurar'
        ? 'El respaldo automático todavía no está activado'
        : 'Este dispositivo todavía no sincronizó nunca',
  },
  {
    id: 'sistema-sync-error',
    modulo: 'sistema',
    que: 'Que la sincronización con el servidor funcione',
    bien: 'La sincronización anda bien',
    noSePudoCorrer: (d) => d.estadoNube === 'sin-configurar',
    porque: 'El respaldo automático todavía no está activado',
  },
  {
    id: 'sistema-sync-desconectado',
    modulo: 'sistema',
    que: 'Que este dispositivo esté vinculado al respaldo automático',
    bien: 'Este dispositivo está vinculado y respalda solo',
    noSePudoCorrer: (d) => d.estadoNube === 'sin-configurar',
    porque: 'El respaldo automático todavía no está activado: los datos viven solo acá',
  },
]

export interface ResultadoControl {
  id: string
  modulo: ModuloAuditoria
  que: string
  /**
   * 'bien' cuando el control paso, 'no-corrio' cuando no se pudo
   * revisar, y si no el nivel del hallazgo que encontro.
   */
  estado: 'bien' | 'no-corrio' | NivelHallazgo
  /** Lo que se comprobo, o el titulo del problema encontrado. */
  resultado: string
  hallazgo?: Hallazgo
}

/**
 * La foto completa: todos los controles con su resultado, los que
 * pasaron y los que no. Se arma cruzando el catalogo de arriba con los
 * hallazgos, para que no haya dos listas que se puedan desincronizar.
 */
export function revisionCompleta(
  hallazgos: Hallazgo[],
  esOwner = true,
  secciones?: SeccionId[],
  datos?: DatosAuditoria,
): ResultadoControl[] {
  const porId = new Map(hallazgos.map((h) => [h.id, h]))
  return CONTROLES.filter((c) => {
    if (c.soloOwner && !esOwner) return false
    if (c.soloEquipo && esOwner) return false
    if (c.requiereSeccion && secciones && !secciones.includes(c.requiereSeccion)) return false
    return true
  }).map((c) => {
    const hallazgo = porId.get(c.id)
    if (hallazgo) {
      return {
        id: c.id,
        modulo: c.modulo,
        que: c.que,
        estado: hallazgo.nivel,
        resultado: hallazgo.titulo,
        hallazgo,
      }
    }
    if (datos && c.noSePudoCorrer?.(datos)) {
      return {
        id: c.id,
        modulo: c.modulo,
        que: c.que,
        estado: 'no-corrio' as const,
        resultado:
          (typeof c.porque === 'function' ? c.porque(datos) : c.porque) ?? 'No se pudo revisar',
      }
    }
    return {
      id: c.id,
      modulo: c.modulo,
      que: c.que,
      estado: 'bien' as const,
      resultado: (datos && c.bienCon?.(datos)) || c.bien,
    }
  })
}
