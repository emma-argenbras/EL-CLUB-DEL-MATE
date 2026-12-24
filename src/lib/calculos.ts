import {
  type Arqueo,
  type Jornada,
  type Movimiento,
  type MedioPago,
  type PagoDeVenta,
  type Producto,
  type Venta,
  MEDIOS_BANCO,
  cobrosDe,
  esRecargo,
} from '../db/db'
import { bolsaDe, costoDeLaVenta, porQueNoResta, restaEnElResultado, type Bolsa } from './bolsa'
import { cuentaDelCobro } from './cuentaDelCobro'
import { hoyISO } from './formato'
import { precioDeLiquidacion } from './liquidacion'
import type { PlanTarjeta } from './tarjetas'

/**
 * Denominaciones de billetes en circulacion.
 * El arqueo se carga por CANTIDAD de billetes y la app hace la cuenta:
 * es mas rapido y evita el error de sumar mal a mano.
 */
export const DENOMINACIONES = [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10]

export function arqueoVacio(): Arqueo {
  const billetes: Record<string, number> = {}
  for (const d of DENOMINACIONES) billetes[String(d)] = 0
  return { billetes, monedas: 0 }
}

export function totalArqueo(arqueo: Arqueo | null | undefined): number {
  if (!arqueo) return 0
  let total = arqueo.monedas || 0
  for (const [denominacion, cantidad] of Object.entries(arqueo.billetes || {})) {
    total += Number(denominacion) * (cantidad || 0)
  }
  return total
}

/**
 * Redondea siempre para arriba, a un multiplo de 100: nunca a favor
 * nuestro por error de redondeo, y un numero facil de cobrar en el
 * momento (sin decimales sueltos).
 */
export function redondearPrecio(monto: number): number {
  return Math.ceil(monto / 100) * 100
}

/**
 * Precio de venta sugerido segun el markup objetivo del producto, mas la
 * bolsa de regalo sin margen (30/11, COD-001, ver lib/bolsa.ts), si el
 * producto la lleva (COD-069).
 */
export function precioSugerido(producto: Producto, bolsa: Bolsa = 0): number | null {
  if (!producto.precioCompra || !producto.rentabilidad) return null
  return redondearPrecio(producto.precioCompra * (1 + producto.rentabilidad) + bolsaDe(producto, bolsa))
}

/** Margen unitario en pesos: lo que deja el producto por unidad. */
export function margenUnitario(precioVenta: number, costo: number | null): number | null {
  if (costo === null || costo === undefined) return null
  return precioVenta - costo
}

/** Margen sobre la venta, en porcentaje. */
export function margenPorcentual(precioVenta: number, costo: number | null): number | null {
  if (costo === null || costo === undefined || precioVenta <= 0) return null
  return ((precioVenta - costo) / precioVenta) * 100
}

export interface ResumenJornada {
  efectivo: number
  banco: number
  totalVentas: number
  unidades: number
  costoMercaderia: number
  /** Ventas menos costo de la mercaderia vendida. */
  margenBruto: number
  egresosCaja: number
  aCajaGrande: number
  /** Efectivo que deberia haber en la caja al cerrar. */
  cierreEsperado: number
  /** Cuantas ventas no tienen costo cargado (ensucian el margen). */
  ventasSinCosto: number
}

export function resumirJornada(
  cajaInicial: number,
  ventas: Venta[],
  movimientos: Movimiento[],
): ResumenJornada {
  let efectivo = 0
  let banco = 0
  let unidades = 0
  let costoMercaderia = 0
  let ventasSinCosto = 0

  for (const v of ventas) {
    // Por lo que se cobro, no por el medio del renglon: un ticket pagado
    // con dos medios reparte el renglon entre los dos (ver cobrosDe).
    for (const c of cobrosDe(v)) {
      if (c.medio === 'EFECTIVO') efectivo += c.monto
      else if (MEDIOS_BANCO.includes(c.medio)) banco += c.monto
    }
    // El recargo de tarjeta es plata, no mercaderia: no suma unidades.
    if (!esRecargo(v)) unidades += v.cantidad
    // Con la bolsa de regalo de cada unidad (ver lib/bolsa.ts).
    const costo = costoDeLaVenta(v)
    if (costo === null) ventasSinCosto += 1
    else costoMercaderia += costo
  }

  const egresosCaja = movimientos
    .filter((m) => m.tipo === 'EGRESO_CAJA')
    .reduce((suma, m) => suma + m.monto, 0)
  const aCajaGrande = movimientos
    .filter((m) => m.tipo === 'A_CAJA_GRANDE')
    .reduce((suma, m) => suma + m.monto, 0)

  const totalVentas = efectivo + banco

  return {
    efectivo,
    banco,
    totalVentas,
    unidades,
    costoMercaderia,
    margenBruto: totalVentas - costoMercaderia,
    egresosCaja,
    aCajaGrande,
    cierreEsperado: cajaInicial + efectivo - egresosCaja - aCajaGrande,
    ventasSinCosto,
  }
}

/**
 * Si cerrar este turno AHORA es un cierre tardio, es decir una
 * correccion sobre algo que ya paso y no el cierre normal del turno que
 * se acaba de trabajar.
 *
 * Son tardios dos casos:
 *   - el turno es de un dia anterior a hoy;
 *   - es el turno de la mañana de hoy, pero el de la tarde ya se abrio.
 *
 * No se mira la hora: un turno de mañana que se estira hasta las tres de
 * la tarde es normal, y adivinar por reloj daria falsas alarmas todos
 * los dias. Lo que delata la correccion es que el tiempo ya siguio de
 * largo: cambio el dia, o ya arranco el turno siguiente.
 *
 * @param turnosDelDia los turnos que ya existen para esa misma fecha.
 */
export function esCierreTardio(
  jornada: Pick<Jornada, 'fecha' | 'turno'>,
  turnosDelDia: Pick<Jornada, 'turno'>[],
  hoy = hoyISO(),
): boolean {
  if (jornada.fecha < hoy) return true
  if (jornada.fecha > hoy) return false
  return jornada.turno === 'M' && turnosDelDia.some((t) => t.turno === 'T')
}

export interface ResumenMes {
  ventasEfectivo: number
  ventasBanco: number
  ventasTotales: number
  unidades: number
  operaciones: number
  costoMercaderia: number
  /** Ventas - costo de mercaderia - gastos variables. */
  margenContribucion: number
  margenContribucionPorcentual: number
  gastosVariables: number
  gastosFijos: number
  /**
   * Lo que se quedó la procesadora de las tarjetas, con el % que guardó
   * cada cobro (18/12, COD-047). Resta después del margen.
   */
  comisionesTarjeta: number
  /**
   * Los cobros con tarjeta que no guardaron su %, estimados con el % que
   * tiene HOY su plan, su tarjeta o su medio (18/12, COD-058). Restan aparte.
   */
  comisionesEstimadas: number
  cobrosEstimados: number
  /** Los cobros con tarjeta sin % y sin con qué estimarlo: no restan, y el resultado sale más alto. */
  cobrosSinComision: number
  montoSinComision: number
  /** El impuesto a los débitos y créditos de lo que entró en las cuentas que lo pagan (COD-047). */
  impuestoDebitosCreditos: number
  /** Margen de contribucion menos comisiones, impuesto y gastos fijos: el resultado del mes. */
  resultado: number
  /** Lo pagado a proveedores en el mes: no resta, la mercaderia ya resto al venderse (COD-034). */
  pagosProveedores: number
  /** Lo que se llevaron los dueños: va abajo del resultado, no es un gasto (COD-034). */
  retirosDuenos: number
  /** El resultado menos los retiros de los dueños. */
  despuesDeRetiros: number
  ventasSinCosto: number
  montoSinCosto: number
  diasConVentas: number
  /** Cambios de producto: cada uno son dos renglones, pero es una operacion. */
  cambios: number
  /** Lo que dejaron los cambios: lo cobrado de diferencia menos lo devuelto. */
  diferenciaCambios: number
}

/**
 * La tasa general del impuesto a los débitos y créditos bancarios (ley
 * 25.413), sobre lo que entra en la cuenta. Es la de la ley, no un número
 * del negocio; en Ajustes se marca qué cuentas lo pagan (COD-047).
 */
export const IMPUESTO_DEBITOS_CREDITOS_PCT = 0.6

export interface OpcionesDelMes {
  /** Dónde acredita cada medio, para los cobros que no guardaron su cuenta. */
  acreditaEn?: Partial<Record<MedioPago, string>>
  /** Las cuentas que pagan el impuesto a los débitos y créditos. */
  cuentasConImpuesto?: ReadonlySet<string>
  /** Los planes de hoy, para estimar la comisión de los cobros viejos (COD-058). */
  planes?: readonly PlanTarjeta[]
}

const igual = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()

/** El único % entre esos planes; null si no hay ninguno o hay más de uno. */
function unSoloPorcentaje(planes: readonly PlanTarjeta[]): number | null {
  const pcts = [...new Set(planes.map((p) => p.comisionPct).filter((x): x is number => typeof x === 'number'))]
  return pcts.length === 1 ? pcts[0] : null
}

/**
 * El % con que se estima la comisión de un cobro con tarjeta que no guardó
 * el suyo (18/12, COD-058): el que tiene hoy su plan; si el plan ya no
 * está, el de su tarjeta con las mismas cuotas; y un cobro de antes de los
 * planes, el de su medio. Solo si es uno: con dos % distintos no se sabe
 * cuál era, y no se estima. null: sin con qué estimarlo.
 */
export function porcentajeParaEstimar(
  c: Pick<PagoDeVenta, 'medio' | 'tarjeta' | 'plan' | 'cuotas'>,
  planes: readonly PlanTarjeta[],
): number | null {
  const delMedio = planes.filter((p) => p.medio === c.medio)
  if (c.tarjeta) {
    const plan = delMedio.find((p) => igual(p.tarjeta, c.tarjeta) && igual(p.nombre, c.plan))
    if (plan && typeof plan.comisionPct === 'number') return plan.comisionPct
    return unSoloPorcentaje(delMedio.filter((p) => igual(p.tarjeta, c.tarjeta) && p.cuotas === (c.cuotas ?? 1)))
  }
  return unSoloPorcentaje(delMedio.filter((p) => p.cuotas === 1))
}

export function resumirMes(ventas: Venta[], movimientos: Movimiento[], opciones: OpcionesDelMes = {}): ResumenMes {
  let ventasEfectivo = 0
  let ventasBanco = 0
  let unidades = 0
  let costoMercaderia = 0
  let ventasSinCosto = 0
  let montoSinCosto = 0
  const dias = new Set<string>()
  let comisionesTarjeta = 0
  let comisionesEstimadas = 0
  let cobrosEstimados = 0
  let cobrosSinComision = 0
  let montoSinComision = 0
  let impuestoDebitosCreditos = 0
  let ventasSueltas = 0
  const cambios = new Set<string>()
  let diferenciaCambios = 0
  const tickets = new Set<string>()

  for (const v of ventas) {
    // Un cambio son dos renglones (el que vuelve, en negativo, y el que
    // se lleva) y entra en las sumas como cualquier venta. Lo unico que
    // no se cuenta doble es la operacion: un cambio es uno.
    if (v.cambioId) {
      cambios.add(v.cambioId)
      diferenciaCambios += v.total
    } else if (v.ticketId) {
      // Un ticket es una operacion, tenga los productos que tenga.
      tickets.add(v.ticketId)
    } else {
      ventasSueltas += 1
    }
    for (const c of cobrosDe(v)) {
      if (c.medio === 'EFECTIVO') ventasEfectivo += c.monto
      else ventasBanco += c.monto
      // Lo que se queda la procesadora, con el % de ese cobro (COD-047).
      if (c.medio === 'DEBITO' || c.medio === 'CREDITO') {
        if (c.comisionPct === null || c.comisionPct === undefined) {
          const estimado = c.monto !== 0 ? porcentajeParaEstimar(c, opciones.planes ?? []) : null
          if (estimado !== null) {
            comisionesEstimadas += Math.round((c.monto * estimado) / 100)
            cobrosEstimados += 1
          } else if (c.monto !== 0) {
            cobrosSinComision += 1
            montoSinComision += c.monto
          }
        } else {
          comisionesTarjeta += Math.round((c.monto * c.comisionPct) / 100)
        }
      }
      if (c.medio !== 'EFECTIVO' && opciones.cuentasConImpuesto?.has(cuentaDelCobro(c, opciones.acreditaEn ?? {}))) {
        impuestoDebitosCreditos += Math.round((c.monto * IMPUESTO_DEBITOS_CREDITOS_PCT) / 100)
      }
    }
    if (!esRecargo(v)) unidades += v.cantidad
    dias.add(v.fecha)
    // Con la bolsa de regalo de cada unidad (ver lib/bolsa.ts).
    const costo = costoDeLaVenta(v)
    if (costo === null) {
      ventasSinCosto += 1
      montoSinCosto += v.total
    } else {
      costoMercaderia += costo
    }
  }

  // Las compras de bolsas y los pagos a proveedores no restan: lo que
  // compraron ya restó al venderse, como costo de la venta. Los retiros de
  // los dueños van aparte (ver porQueNoResta).
  const egresos = movimientos.filter((m) => m.tipo === 'GASTO_CAJA_GRANDE' || m.tipo === 'EGRESO_CAJA')
  const gastos = egresos.filter(restaEnElResultado)
  const sumaDe = (que: ReturnType<typeof porQueNoResta>) =>
    egresos.filter((m) => porQueNoResta(m) === que).reduce((suma, m) => suma + m.monto, 0)
  const pagosProveedores = sumaDe('mercaderia')
  const retirosDuenos = sumaDe('retiro')
  const gastosVariables = gastos
    .filter((m) => m.esVariable)
    .reduce((suma, m) => suma + m.monto, 0)
  const gastosFijos = gastos
    .filter((m) => !m.esVariable)
    .reduce((suma, m) => suma + m.monto, 0)

  const ventasTotales = ventasEfectivo + ventasBanco
  const margenContribucion = ventasTotales - costoMercaderia - gastosVariables

  return {
    ventasEfectivo,
    ventasBanco,
    ventasTotales,
    unidades,
    operaciones: ventasSueltas + cambios.size + tickets.size,
    costoMercaderia,
    margenContribucion,
    margenContribucionPorcentual:
      ventasTotales > 0 ? (margenContribucion / ventasTotales) * 100 : 0,
    gastosVariables,
    gastosFijos,
    comisionesTarjeta,
    comisionesEstimadas,
    cobrosEstimados,
    cobrosSinComision,
    montoSinComision: Math.round(montoSinComision * 100) / 100,
    impuestoDebitosCreditos,
    resultado: margenContribucion - comisionesTarjeta - comisionesEstimadas - impuestoDebitosCreditos - gastosFijos,
    pagosProveedores,
    retirosDuenos,
    despuesDeRetiros:
      margenContribucion - comisionesTarjeta - comisionesEstimadas - impuestoDebitosCreditos - gastosFijos - retirosDuenos,
    ventasSinCosto,
    montoSinCosto,
    diasConVentas: dias.size,
    cambios: cambios.size,
    diferenciaCambios: Math.round(diferenciaCambios * 100) / 100,
  }
}

/**
 * Se quedo sin stock. Solo aplica a los productos que llevan control
 * (stock null = no se controla, no es que este agotado). Un numero
 * negativo tambien cuenta: significa que se vendio mas de lo que la app
 * creia que habia, y hay que revisarlo igual.
 */
export function sinStock(producto: Producto): boolean {
  if (producto.stock === null || producto.stock === undefined) return false
  if (producto.archivado) return false
  // Un producto descontinuado no se repone: avisar que "hay que
  // reponerlo" es pedirle a alguien algo que no puede hacer.
  if (producto.descontinuado) return false
  return producto.stock <= 0
}

/**
 * Se esta vendiendo al costo o por debajo: cada unidad que sale es plata
 * perdida. Suele pasar cuando el proveedor aumenta y el precio de venta
 * queda sin actualizar. A diferencia del costo vencido, aca el problema
 * no es el dato sino el precio: hay que corregirlo si o si.
 */
/**
 * Hace mucho que nadie toca el precio de VENTA de este producto.
 *
 * Es un problema distinto del costo vencido, y conviene no mezclarlos:
 *
 *   - costo vencido      -> el margen del reporte miente, porque el
 *                           costo cargado es mas viejo que el real.
 *   - precio vencido     -> se esta cobrando de menos, porque el precio
 *                           quedo planchado mientras todo aumentaba.
 *
 * En la planilla de precios son dos fechas separadas justamente por
 * esto: la fecha del costo cambia cuando se le compra al proveedor, y
 * la del precio de venta cambia cuando se remarca, se haya comprado o no.
 */
export function precioDesactualizado(producto: Producto, mesesLimite = 12): boolean {
  if (producto.archivado) return false
  // Igual que con el costo: a nadie le sirve que le reclamen remarcar
  // algo que esta dejando de vender.
  if (producto.descontinuado) return false
  // Un producto sin precio de venta no es "precio viejo", es otra cosa
  // (no se puede vender), y ya se avisa por otro lado.
  if (!producto.precioVenta) return false
  if (!producto.fechaPrecioVenta) return true
  const puesto = new Date(producto.fechaPrecioVenta)
  if (Number.isNaN(puesto.getTime())) return true
  const limite = new Date()
  limite.setMonth(limite.getMonth() - mesesLimite)
  return puesto < limite
}

/**
 * Cuanto le falta al precio de venta para llegar al que sale de su
 * propia rentabilidad. Devuelve null cuando no se puede calcular o
 * cuando el precio ya esta donde tiene que estar.
 *
 * Esta es la senal mas afilada de las tres, porque no depende de
 * ninguna fecha: compara el precio que hay con el que la propia
 * planilla dice que deberia haber. Si el costo esta al dia y el precio
 * quedo atras, aparece aca aunque las dos fechas sean recientes.
 */
export function precioAtrasado(
  producto: Producto,
  /** La bolsa de regalo: el sugerido la suma sin margen, si el producto la lleva (ver lib/bolsa.ts). */
  bolsa: Bolsa = 0,
  tolerancia = 0.05,
  hoy = hoyISO(),
): { actual: number; sugerido: number; falta: number } | null {
  if (producto.archivado) return null
  // Un descontinuado se esta liquidando: que quede por debajo de su
  // markup puede ser a proposito.
  if (producto.descontinuado) return null
  // Lo mismo con uno en liquidacion (COD-012): mientras vale, el precio de
  // lista no es lo que se cobra.
  if (precioDeLiquidacion(producto, hoy) !== null) return null
  const { precioCompra: compra, rentabilidad: rent, precioVenta: venta } = producto
  if (!compra || !rent || !venta) return null
  const sugerido = redondearPrecio(compra * (1 + rent) + bolsaDe(producto, bolsa))
  // Una diferencia chica es redondeo o una decision de precio, no un
  // olvido: recien se avisa cuando se despego de verdad.
  if (venta >= sugerido * (1 - tolerancia)) return null
  return { actual: venta, sugerido, falta: sugerido - venta }
}

/**
 * Cuanto se puede desviar el precio de lo que el costo explica antes de
 * que sea un error de carga y no una oferta.
 *
 * Con la base real: los markups que se usan van de 1,0 a 2,2 --o sea,
 * se vende entre 2 y 3,2 veces el costo-- y el desvio contra la propia
 * rentabilidad del producto casi nunca pasa de 3. Un cero de menos en
 * el costo lo lleva a 10. En 6 no entra ninguna oferta normal de las
 * 1.152 que tienen los tres datos cargados, y si entran las dos que
 * estan mal.
 */
export const DESVIO_COSTO_SOSPECHOSO = 6

/** Sin rentabilidad cargada no hay con que comparar mas que el precio pelado. */
export const VECES_COSTO_SOSPECHOSO = 15

export interface CostoSospechoso {
  /** Cuantas veces mas caro se vende de lo que el costo cargado explica. */
  veces: number
  /** De donde salio la cuenta. */
  segun: 'rentabilidad' | 'precio'
  /**
   * El costo con un cero mas, cuando ese numero da un precio que cierra.
   *
   * Es la correccion mas probable: TM051 con costo 3.100 y venta 71.900
   * no es una ganga, es que el costo son 31.000. Solo se ofrece cuando
   * el cero de mas deja el precio donde corresponde; si no, se avisa
   * igual pero sin sugerir un numero inventado.
   */
  costoProbable?: number
}

/**
 * Un costo tan bajo que el margen no tiene sentido.
 *
 * No es lo mismo que vender bajo costo --eso es precioBajoCosto() y es
 * plata que se pierde-- sino al reves: el costo cargado es tan chico
 * que el producto parece dejar una ganancia que no existe. Casi siempre
 * es un cero que falta, y mientras esta asi el reporte de margen miente
 * y el precio sugerido queda por el piso.
 */
export function costoSospechoso(producto: Producto): CostoSospechoso | null {
  if (producto.archivado) return null
  const costo = producto.precioCompra
  const venta = producto.precioVenta
  if (!costo || !venta || costo <= 0 || venta <= 0) return null
  // Vender bajo costo es el problema opuesto y ya tiene su propio aviso.
  if (venta <= costo) return null

  const rent = producto.rentabilidad
  const segun = rent != null && rent > -1 ? 'rentabilidad' : 'precio'
  const veces = segun === 'rentabilidad' ? venta / (costo * (1 + rent!)) : venta / costo
  const limite = segun === 'rentabilidad' ? DESVIO_COSTO_SOSPECHOSO : VECES_COSTO_SOSPECHOSO
  if (veces < limite) return null

  // El cero de mas solo se sugiere si deja el precio donde deberia estar.
  const conUnCeroMas = veces / 10
  const cierra = segun === 'rentabilidad' ? conUnCeroMas >= 0.7 && conUnCeroMas <= 1.5 : conUnCeroMas >= 1.5 && conUnCeroMas <= 4
  return { veces, segun, ...(cierra ? { costoProbable: costo * 10 } : {}) }
}

/**
 * Se vende al costo o por debajo, contando la bolsa de regalo que lleva
 * cada artículo (18/12, COD-059): desde el 28/11 la bolsa es parte del
 * costo de cada venta, así que un producto barato puede perder plata
 * aunque su precio pase el costo del proveedor. Un producto que no lleva
 * bolsa (24/12, COD-069) se mide sin ella.
 */
export function precioBajoCosto(producto: Producto, bolsa: Bolsa = 0): boolean {
  if (producto.archivado) return false
  if (!producto.precioCompra || !producto.precioVenta) return false
  return producto.precioVenta <= producto.precioCompra + bolsaDe(producto, bolsa)
}

/** Lo que pierde cada unidad vendida, con su bolsa; 0 si no pierde. */
export function perdidaPorUnidad(producto: Producto, bolsa: Bolsa = 0): number {
  if (!precioBajoCosto(producto, bolsa)) return 0
  return (producto.precioCompra ?? 0) + bolsaDe(producto, bolsa) - (producto.precioVenta ?? 0)
}

/**
 * Un costo de compra viejo infla el margen: si el precio de venta se
 * actualizo por inflacion y el de compra no, la ganancia parece mayor
 * de lo que es. Marcamos los productos con costo desactualizado.
 */
export function costoDesactualizado(producto: Producto, mesesLimite = 6): boolean {
  // Descontinuado a proposito: nadie va a actualizar el costo de algo
  // que no se vuelve a comprar, asi que no tiene sentido seguir avisando.
  if (producto.descontinuado) return false
  if (!producto.precioCompra) return true
  if (!producto.fechaCompra) return true
  const compra = new Date(producto.fechaCompra)
  if (Number.isNaN(compra.getTime())) return true
  const limite = new Date()
  limite.setMonth(limite.getMonth() - mesesLimite)
  return compra < limite
}

export interface GastoDetallado {
  concepto: string
  monto: number
  fecha: string
  /** Un egreso de caja sale del turno; un gasto grande, de la caja grande. */
  deLaCaja: boolean
}

export interface CategoriaGastada {
  categoria: string
  monto: number
  /** Cuanto pesa dentro de su grupo (fijos o variables). */
  porcentaje: number
  movimientos: GastoDetallado[]
}

export interface GrupoGastos {
  total: number
  categorias: CategoriaGastada[]
}

export interface DesgloseGastos {
  variables: GrupoGastos
  fijos: GrupoGastos
  total: number
}

/**
 * Abre los dos totales de gastos del mes para ver de que estan hechos.
 *
 * Se agrupa primero por fijo/variable —que es lo que cambia el calculo
 * del margen— y adentro por categoria, de mayor a menor: asi se ve de un
 * vistazo cual es el gasto que mas pesa en cada grupo.
 *
 * Toma los mismos movimientos que resumirMes: los gastos pagados con la
 * caja grande y los egresos chicos de la caja del turno. Los pases a
 * caja grande no son un gasto (es plata que cambia de lugar), y los
 * ingresos tampoco.
 */
export function desglosarGastos(movimientos: Movimiento[]): DesgloseGastos {
  // Igual que en resumirMes: las compras de bolsas de regalo no son gasto del mes.
  const gastos = movimientos.filter(
    (m) => (m.tipo === 'GASTO_CAJA_GRANDE' || m.tipo === 'EGRESO_CAJA') && restaEnElResultado(m),
  )

  function armarGrupo(deEsteGrupo: Movimiento[]): GrupoGastos {
    const total = deEsteGrupo.reduce((suma, m) => suma + m.monto, 0)
    const porCategoria = new Map<string, GastoDetallado[]>()

    for (const m of deEsteGrupo) {
      const categoria = m.categoria ?? 'OTROS'
      const detalle: GastoDetallado = {
        concepto: m.concepto,
        monto: m.monto,
        fecha: m.fecha,
        deLaCaja: m.tipo === 'EGRESO_CAJA',
      }
      const actual = porCategoria.get(categoria)
      if (actual) actual.push(detalle)
      else porCategoria.set(categoria, [detalle])
    }

    const categorias: CategoriaGastada[] = [...porCategoria.entries()]
      .map(([categoria, movs]) => {
        const monto = movs.reduce((suma, m) => suma + m.monto, 0)
        return {
          categoria,
          monto,
          porcentaje: total > 0 ? (monto / total) * 100 : 0,
          movimientos: movs.sort((a, b) => a.fecha.localeCompare(b.fecha)),
        }
      })
      .sort((a, b) => b.monto - a.monto)

    return { total, categorias }
  }

  const variables = armarGrupo(gastos.filter((m) => m.esVariable))
  const fijos = armarGrupo(gastos.filter((m) => !m.esVariable))

  return { variables, fijos, total: variables.total + fijos.total }
}

export interface ResumenDeUnMes extends ResumenMes {
  /** Mes en formato yyyy-mm. */
  mes: string
  /** El mes que todavia esta corriendo: no cerro, todavia le faltan dias. */
  enCurso: boolean
}

export interface ResumenAnual {
  anio: string
  /** Un renglon por cada mes que tuvo movimiento, del mas viejo al mas nuevo. */
  meses: ResumenDeUnMes[]
  /** El año entero, calculado igual que un mes. */
  total: ResumenMes
  mejorMes: ResumenDeUnMes | null
  peorMes: ResumenDeUnMes | null
  /** Promedio de ventas de los meses con actividad, ya cerrados. */
  promedioMensual: number
}

/**
 * El año completo, mes por mes y en total.
 *
 * Solo entran los meses que tuvieron algo cargado: un año recien
 * empezado no muestra diez meses en cero, que solo ensucian la
 * comparacion y el promedio.
 */
export function resumirAnio(
  anio: string,
  ventas: Venta[],
  movimientos: Movimiento[],
  hoy: string = hoyISO(),
  opciones: OpcionesDelMes = {},
): ResumenAnual {
  const ventasPorMes = new Map<string, Venta[]>()
  const movimientosPorMes = new Map<string, Movimiento[]>()

  for (const v of ventas) {
    const mes = v.fecha.slice(0, 7)
    const actual = ventasPorMes.get(mes)
    if (actual) actual.push(v)
    else ventasPorMes.set(mes, [v])
  }
  for (const m of movimientos) {
    const mes = m.fecha.slice(0, 7)
    const actual = movimientosPorMes.get(mes)
    if (actual) actual.push(m)
    else movimientosPorMes.set(mes, [m])
  }

  const conActividad = [...new Set([...ventasPorMes.keys(), ...movimientosPorMes.keys()])].sort()

  const mesActual = hoy.slice(0, 7)
  const meses: ResumenDeUnMes[] = conActividad.map((mes) => ({
    mes,
    enCurso: mes === mesActual,
    ...resumirMes(ventasPorMes.get(mes) ?? [], movimientosPorMes.get(mes) ?? [], opciones),
  }))

  // El mes que todavia esta corriendo no se compara con los cerrados:
  // le faltan dias, siempre saldria "el peor" y bajaria el promedio sin
  // que eso signifique nada. Igual suma al total del año.
  const conVentas = meses.filter((m) => m.ventasTotales > 0 && !m.enCurso)
  const ordenadosPorVenta = [...conVentas].sort((a, b) => b.ventasTotales - a.ventasTotales)

  return {
    anio,
    meses,
    total: resumirMes(ventas, movimientos, opciones),
    mejorMes: ordenadosPorVenta[0] ?? null,
    peorMes: ordenadosPorVenta.length > 1 ? ordenadosPorVenta[ordenadosPorVenta.length - 1] : null,
    promedioMensual: conVentas.length
      ? conVentas.reduce((suma, m) => suma + m.ventasTotales, 0) / conVentas.length
      : 0,
  }
}
