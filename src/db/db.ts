import { idDeProveedor } from '../lib/idProveedor'
import { mismoValorDelCampo } from '../lib/valorEquivalente'
import { subirRutasConPunto } from './rutasConPunto'
import Dexie, {
  type CreatingHookContext,
  type DeletingHookContext,
  type Table,
  type Transaction,
  type UpdatingHookContext,
} from 'dexie'

/**
 * Base de datos local (IndexedDB) del Club del Mate.
 *
 * Todo vive primero en el dispositivo: la app funciona sin internet.
 * Si en Ajustes se vincula una cuenta en la nube, un motor de
 * sincronización (src/sync/motor.ts) escucha los cambios de estas
 * tablas y los replica en Firestore, y viceversa. Sin vincular, la
 * app funciona exactamente igual, solo que sin compartir datos entre
 * dispositivos.
 */

export type MedioPago = 'EFECTIVO' | 'DEBITO' | 'CREDITO' | 'TRANSFERENCIA' | 'QR'

export const MEDIOS_PAGO: MedioPago[] = [
  'EFECTIVO',
  'DEBITO',
  'CREDITO',
  'TRANSFERENCIA',
  'QR',
]

/** Los medios que no son efectivo entran por banco, no por la caja. */
export const MEDIOS_BANCO: MedioPago[] = ['DEBITO', 'CREDITO', 'TRANSFERENCIA', 'QR']

export type Turno = 'M' | 'T'

/**
 * Genera un identificador unico por dispositivo (UUID v4).
 * Es clave para la sincronizacion: si dos celulares crean una venta
 * al mismo tiempo estando sin internet, cada una necesita un id
 * distinto para que al sincronizar no se pisen entre si.
 */
export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  // Alternativa por si el navegador es muy viejo y no trae crypto.randomUUID.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/** Quien pidio borrar un producto, a la espera de que un dueño lo autorice. */
export interface SolicitudBorrado {
  por: string
  porNombre: string
  cuando: number
  motivo: string | null
}

export interface Producto {
  codigo: string
  descripcion: string
  /** Nombre del proveedor tal como venia de la planilla vieja. Se mantiene
   *  para historial, pero para agrupar/filtrar se usa proveedorId. */
  proveedor: string | null
  /** Vinculo al proveedor real (tabla proveedores). Null = sin asignar. */
  proveedorId: string | null
  fechaCompra: string | null
  precioCompra: number | null
  /** Markup objetivo cargado en la planilla: 1.3 = 130 %. */
  rentabilidad: number | null
  precioVenta: number | null
  fechaPrecioVenta: string | null
  /** Texto normalizado (minusculas, sin acentos) para el buscador. */
  busqueda: string
  stock: number | null
  activo: boolean
  /**
   * Nunca se borra un producto de verdad: se archiva. Asi el historial
   * de ventas y de ediciones queda intacto para siempre.
   */
  archivado?: boolean
  /**
   * Ya no se fabrica / no se va a reponer, pero todavia puede quedar
   * stock para vender: a diferencia de archivado, sigue viendose en el
   * catalogo y en Caja. Sirve para que deje de aparecer como "costo
   * desactualizado", ya que nadie va a actualizar el costo de algo que
   * no se vuelve a comprar.
   */
  descontinuado?: boolean
  /**
   * Producto generico, como «SALDOS – DE TODO»: al venderlo, Caja pide
   * escribir que salio y eso queda como descripcion de la venta (punto 15
   * del pedido del 06/11). Los comodines sin proveedor, costo ni precio
   * lo piden aunque no tengan la marca (ver pideDescripcionAlVender).
   */
  generico?: boolean
  /**
   * Precio de liquidacion (7/12, COD-012): mientras esta vigente, la Caja
   * cobra esto y muestra el de lista tachado. Lo pone quien esta al mando
   * (ver firestore.rules y lib/liquidacion.ts). null o sin el campo: no
   * esta en liquidacion.
   */
  precioLiquidacion?: number | null
  /** Hasta que dia vale (yyyy-mm-dd, inclusive). null: hasta que se saque. */
  liquidacionHasta?: string | null
  /**
   * Si lleva la bolsa de regalo (24/12, COD-069): 'si' o 'no' para las
   * excepciones; sin esto, segun el monto de Ajustes (ver lib/bolsa.ts).
   */
  llevaBolsa?: 'si' | 'no' | null
  /** Un empleado pidio archivarlo; espera que un dueño lo autorice. */
  solicitudBorrado?: SolicitudBorrado | null
  creadoPor?: string | null
  actualizadoPor?: string | null
  creadoEn?: number
  actualizadoEn?: number
}

/** Una edicion de un producto, para poder ver quien cambio que y cuando. */
/**
 * Que paso con el documento.
 *
 * "archivo" es aparte de "borro" a proposito: en esta app casi nada se
 * borra de verdad --un producto se archiva, un proveedor se desactiva--
 * y mezclarlos haria que el historial diga "borrado" sobre algo que
 * sigue existiendo.
 */
export type AccionHistorial = 'creo' | 'edito' | 'archivo' | 'borro'

/**
 * Un renglon del historial de modificaciones.
 *
 * Reemplaza a HistorialProducto, que solo cubria productos y solo
 * ediciones. Esta tabla cubre las ocho entidades del negocio y las tres
 * cosas que se les pueden hacer.
 *
 * Es un registro: se agregan renglones y nunca se editan ni se borran,
 * por ningun rol, ni siquiera un dueño (ver firestore.rules). Un
 * historial que se puede retocar no sirve como historial.
 */
export interface EntradaHistorial {
  id: string
  /** En que tabla paso. */
  tabla: NombreTabla
  /** La clave del documento: el codigo de un producto, el id de un turno. */
  clave: string
  accion: AccionHistorial
  /**
   * Que es el documento, en palabras, guardado en el momento del cambio.
   *
   * Sin esto, un renglon dice "ventas / a3f9-21bc / creo", que no le
   * sirve a nadie. Y no se puede resolver despues: si el documento se
   * borro, ya no hay de donde sacar el nombre.
   */
  queEs: string
  /** Solo en 'edito': que campo cambio. En los demas, null. */
  campo: string | null
  valorAnterior: unknown
  valorNuevo: unknown
  quien: string
  quienNombre: string
  /** Con que rol lo hizo. Null en los renglones que no los tenian. */
  quienRol: Rol | null
  cuando: number
  /**
   * De que operacion vino, cuando no fue una edicion suelta a mano:
   * "Importación Excel 11/10". Null en lo normal.
   */
  motivo: string | null
}

/** @deprecated Reemplazada por EntradaHistorial. Queda para la migracion. */
export interface HistorialProducto {
  id: string
  codigo: string
  campo: string
  valorAnterior: unknown
  valorNuevo: unknown
  quien: string
  quienNombre: string
  cuando: number
}

export interface Proveedor {
  id: string
  nombre: string
  contacto: string | null
  notas: string | null
  activo: boolean
  /**
   * Otros nombres con los que aparece este mismo proveedor.
   *
   * El id sale del nombre (ver lib/idProveedor.ts), asi que dos formas
   * de escribirlo que no se normalizan igual --"ARANDU" y "ARANDUPO"--
   * darian dos fichas distintas. Cargar el segundo como alias de la
   * ficha buena las junta, y mantiene juntas a las que vengan despues:
   * la importacion del Excel tambien mira los alias antes de crear.
   *
   * Es a proposito que esto sea un dato y no una regla en el codigo.
   * Cada caso nuevo se resuelve cargando el alias desde Proveedores,
   * sin tocar la app ni esperar una version nueva.
   */
  alias?: string[]
  /**
   * Como se le compra: por WhatsApp, por la pagina, en persona, por
   * viajante. No es un dato de color: define a quien hay que escribirle
   * y por donde, que es la mitad del trabajo de reponer mercaderia.
   */
  comoSeCompra?: string | null
  /** Pagina web o Instagram. */
  web?: string | null
  /** Alias o CBU para transferirle. */
  aliasCbu?: string | null
  /** A nombre de quien esta esa cuenta. */
  titular?: string | null
  ciudad?: string | null
  creadoEn?: number
  actualizadoEn?: number
}

/** Las formas en que se le compra a un proveedor. */
export const FORMAS_DE_COMPRA = [
  'WhatsApp',
  'Página web',
  'En persona',
  'Viajante',
  'Teléfono',
] as const

/** Una linea de producto dentro de una compra: lo que se lleva a stock. */
export interface ItemCompra {
  codigo: string
  descripcion: string
  cantidad: number
  /** Lo que cobra el proveedor por unidad: es lo que suma a su cuenta. */
  costoUnitario: number
  /**
   * Desde el 06/11: el costo por unidad con el flete repartido. Es el que
   * queda como costo del producto (ver db/ingresoMercaderia.ts). Sin
   * flete, o en las compras de antes, no esta y vale costoUnitario.
   */
  costoConFlete?: number | null
}

/** Como se reparte el flete entre los productos del ingreso. */
export type CriterioFlete = 'costo' | 'unidades'

export interface FleteCompra {
  monto: number
  criterio: CriterioFlete
  /** Quien lo trajo, si se sabe. */
  transportista: string | null
}

export type TipoMovimientoProveedor = 'compra' | 'pago'

/**
 * Cuenta corriente con un proveedor: una "compra" suma a lo que se le
 * debe (y ademas actualiza stock y costo de cada producto), un "pago"
 * lo descuenta (y ademas genera un gasto de caja grande, categoria
 * PROVEEDORES, para que aparezca en Gastos y en el margen del mes).
 */
export interface MovimientoProveedor {
  id: string
  proveedorId: string
  tipo: TipoMovimientoProveedor
  /** Fecha en formato yyyy-mm-dd. */
  fecha: string
  /** Total de la compra, o monto del pago. */
  monto: number
  /** Solo en pagos. */
  medioPago: MedioPago | null
  /** Solo en compras: que productos y cuanto de cada uno. */
  items: ItemCompra[] | null
  /** Solo en compras, desde el 06/11: el flete, repartido en el costo de los productos. */
  flete?: FleteCompra | null
  /** Solo en compras: el numero del remito o de la factura. */
  comprobante?: string | null
  notas: string | null
  /**
   * Solo en pagos: el gasto que se genero en Gastos por este pago. Se
   * guarda para poder borrar los dos juntos si el pago se cargo mal, y
   * que no quede un gasto huerfano inflando el mes.
   */
  movimientoGastoId?: string | null
  /**
   * Solo en pagos (11/12, COD-029): el gasto ya estaba cargado en Gastos y
   * se paso a la cuenta corriente despues. Borrar el pago saca solo el
   * pago: el gasto queda como estaba.
   */
  pasadoDesdeGasto?: boolean
  creadoPor?: string | null
  creadoEn?: number
  actualizadoEn?: number
}

/**
 * El dueño miro una diferencia de caja y la dio por buena.
 *
 * No es una correccion: la diferencia queda como fue. Es la constancia
 * de que alguien con responsabilidad la vio y la acepto, con quien y
 * cuando, para que no quede flotando sin dueño.
 */
export interface VistoBuenoCierre {
  por: string
  porNombre: string
  /**
   * Con que rol se firmo. Un encargado autoriza de verdad, pero la
   * constancia tiene que decir que fue un encargado y no dar a entender
   * que lo miro un dueño: para eso sirve una constancia.
   *
   * Opcional porque las firmas anteriores a esto no lo tienen.
   */
  porRol?: Rol
  cuando: number
  comentario: string | null
}

/**
 * Un pedido para cerrar un turno tarde: quien atendio se olvido de
 * cerrar y lo quiere hacer despues, cuando ya arranco otro turno o ya
 * paso el dia.
 *
 * Guarda el conteo tal como lo hizo esa persona en el momento de pedir.
 * Cuando el dueño autoriza, el turno se cierra con EXACTAMENTE ese
 * conteo: si el dueño pudiera retocarlo, el pedido dejaria de ser una
 * constancia de lo que se conto y pasaria a ser una negociacion.
 */
export interface SolicitudCierre {
  /** El conteo de billetes que hizo quien pide, congelado. */
  arqueo: Arqueo
  /** Por que se cierra tarde. Obligatorio: es lo que el dueño lee. */
  motivo: string
  por: string
  porNombre: string
  cuando: number
  estado: 'pendiente' | 'rechazada'
  /** Solo cuando el dueño rechaza: quien y por que. */
  respuestaPorNombre?: string | null
  respuestaCuando?: number | null
  respuestaComentario?: string | null
}

/**
 * La constancia de que algo se borro a proposito.
 *
 * Existe por un motivo muy concreto: la subida inicial de cada
 * dispositivo manda al servidor TODO lo que el servidor no tenga. Es lo
 * que permite que un celular que estuvo sin señal ponga al dia lo suyo
 * --y tambien, sin esto, lo que hace que algo borrado vuelva a
 * aparecer--. Si alguien borra un turno desde la PC y en otro celular
 * todavia quedaba la copia local, al abrir la app ese celular lo ve
 * "faltando" en el servidor y lo vuelve a subir. El borrado se deshace
 * solo, sin que nadie toque nada.
 *
 * Con esta tabla, el que sube pregunta primero que fue borrado a
 * proposito y no lo resucita. Se lee del servidor, no de la copia
 * local, porque es justamente el caso en que la copia local esta
 * atrasada.
 */
export interface Borrado {
  /** `tabla/clave` de lo que se borro. */
  id: string
  tabla: NombreTabla
  clave: string
  cuando: number
  quien: string | null
  motivo: string | null
}

export interface Jornada {
  id: string
  /** Fecha en formato yyyy-mm-dd. */
  fecha: string
  turno: Turno
  estado: 'abierto' | 'cerrado'
  vendedor: string | null
  /** Efectivo con el que arranca la caja. */
  cajaInicial: number
  horaApertura: string | null
  horaCierre: string | null
  /** Conteo de billetes al abrir y al cerrar. */
  arqueoApertura: Arqueo | null
  arqueoCierre: Arqueo | null
  /**
   * Lo que anoto quien cerro, cuando la caja no dio justa: "le di mal
   * el vuelto a un cliente", "faltaba plata desde la mañana". Sirve
   * para que el dueño entienda antes de preguntar.
   */
  notaCierre?: string | null
  /**
   * A que se debio la diferencia, elegido de una lista al cerrar (06/11).
   * Con esto sale cuantas diferencias fueron de conteo, de vuelto, de
   * ventas mal cargadas... y no solo un texto libre.
   */
  motivoDiferencia?: MotivoDiferencia | null
  /**
   * Lo contado ANTES de ver cuanto deberia haber (conteo ciego, 06/11).
   * Si despues se reconto y cambio, el dueño ve los dos numeros.
   */
  primerConteo?: number | null
  /**
   * El visto bueno del dueño sobre la diferencia de este cierre.
   * Mientras esta en null, el cierre figura pendiente de revisar.
   * Solo un dueño lo puede escribir (ver firestore.rules).
   */
  cierreAutorizado?: VistoBuenoCierre | null
  /**
   * Pedido de cierre tardio esperando --o rechazado por-- el dueño.
   * Mientras hay uno pendiente, el turno sigue abierto: la app no lo
   * cierra sola. Solo un dueño lo puede resolver (ver firestore.rules).
   */
  solicitudCierre?: SolicitudCierre | null
  /**
   * Cerrado sin conteo por ser un turno viejo que quedó abierto (16/12,
   * COD-042): quién, cuándo y por qué. No tiene arqueo de cierre, así que
   * no cuenta como cierre con diferencia ni pide visto bueno.
   */
  cerradoSinConteo?: { por: string | null; porNombre: string | null; cuando: number; motivo: string } | null
  notas: string | null
  creadoEn?: number
  actualizadoEn?: number
}

/** A que se debio una diferencia de caja (ver lib/diferenciaCaja.ts). */
export type MotivoDiferencia =
  | 'conteo'
  | 'vuelto'
  | 'venta-mal-cargada'
  | 'egreso-sin-cargar'
  | 'pase-sin-cargar'
  | 'no-se'

/** En que anda un pedido de insumos. */
export type EstadoPedido = 'pendiente' | 'pedido' | 'recibido' | 'descartado'

/**
 * Algo que falta en el local: bolsas, papel, articulos de limpieza (punto
 * 14 del pedido del 06/11). Lo anota cualquiera; quien esta al mando lo
 * marca pedido, recibido o descartado (ver lib/pedidos.ts).
 */
export interface PedidoInsumo {
  id: string
  que: string
  /** Texto libre: «2 rollos», «una caja». */
  cantidad: string | null
  nota: string | null
  estado: EstadoPedido
  /** Quien lo anoto y cuando (ms). */
  pidio: string | null
  pidioNombre: string | null
  cuando: number
  /** Quien lo paso al ultimo estado, y cuando (ms). */
  resolvio: string | null
  resolvioNombre: string | null
  resueltoEn: number | null
  creadoEn?: number
  actualizadoEn?: number
}

/**
 * Un pago que se repite todos los meses: alquiler, luz, internet,
 * contador, monotributo, el resumen de la tarjeta (punto 18 del pedido
 * del 06/11). Se carga una vez; la app avisa antes de que venza y, al
 * marcarlo pagado, carga el gasto (ver lib/vencimientos.ts).
 */
export interface Vencimiento {
  id: string
  concepto: string
  /** Dia del mes, de 1 a 31. En un mes mas corto vence el ultimo dia. */
  dia: number
  montoAproximado: number | null
  categoria: CategoriaGasto
  /** De donde sale normalmente la plata. */
  cuenta: CuentaDePago
  esVariable: boolean
  /** Cuantos dias antes avisa. */
  avisarDiasAntes: number
  /**
   * Desde que fecha (yyyy-mm-dd) se controla. Un mes que vencio antes no se
   * reclama: no tiene sentido avisar que no se pago algo que la app
   * todavia no conocia.
   */
  desde: string
  activo: boolean
  notas: string | null
  /**
   * Si es una deuda en cuotas (20/11): cuántas son y desde cuál paga el
   * local. Antes de la primera no se reclama nada y después de la última
   * queda terminada. null: se repite todos los meses, sin fin.
   */
  cuotas?: CuotasVencimiento | null
  /**
   * A quién se le debe, si es alguien de la lista (20/11): por ejemplo, un
   * dueño que pagó algo del local con su tarjeta y se le devuelve en
   * cuotas. El gasto de cada pago lleva esa persona (`Movimiento.persona`).
   */
  aQuien?: string | null
  creadoEn?: number
  creadoPor?: string | null
  actualizadoEn?: number
}

/** Una deuda en cuotas (ver Vencimiento.cuotas). */
export interface CuotasVencimiento {
  /** Cuántas cuotas tiene la deuda en total. */
  total: number
  /** La primera que paga el local: 2 si la primera la pagó otro. */
  primera: number
  /** El mes (yyyy-mm) en que vence esa primera cuota. */
  periodo: string
}

/**
 * Un conteo de una cuenta del negocio, por ahora la caja grande (06/11).
 * Es el punto de partida del saldo: lo que se conto, mas lo que entro y
 * menos lo que salio despues (ver lib/cajaGrande.ts).
 */
export interface ArqueoCuenta {
  id: string
  cuenta: CuentaDePago
  fecha: string
  hora: string
  /** Momento exacto del conteo: separa lo que entra en el saldo de lo que ya estaba. */
  cuando: number
  contado: number
  /** Lo que la app calculaba que habia, o null si fue el primer conteo. */
  esperado: number | null
  quien: string | null
  quienNombre: string | null
  nota: string | null
  creadoEn?: number
  actualizadoEn?: number
}

/** Cantidad de billetes por denominacion + un monto suelto de monedas. */
export interface Arqueo {
  billetes: Record<string, number>
  monedas: number
}

export interface Venta {
  id: string
  jornadaId: string
  fecha: string
  hora: string
  codigo: string
  descripcion: string
  cantidad: number
  precioUnitario: number
  /**
   * Con descuento por pago en efectivo (COD-050): el precio por unidad sin
   * el descuento y el porcentaje. precioUnitario y total ya son lo cobrado.
   */
  precioSinDescuento?: number | null
  descuentoPct?: number | null
  /**
   * Costo unitario congelado en el momento de la venta.
   * Es la clave para que el margen historico no cambie
   * cuando despues se actualiza el precio de compra.
   */
  costoUnitario: number | null
  /**
   * Lo que costaba la bolsa de regalo que lleva cada unidad, congelado en
   * el momento de la venta (30/11, COD-001). Cuenta como costo de la venta
   * en el margen y en el resultado (ver costoDeLaVenta). Las ventas de
   * antes, y el renglon del recargo de tarjeta, no lo tienen.
   */
  costoBolsa?: number | null
  medioPago: MedioPago
  total: number
  vendedor: string | null
  /**
   * Si este renglon es parte de un cambio de producto (ver
   * cambioProducto.ts): los dos renglones de un cambio comparten el id.
   * El que vuelve va en negativo, el que se lleva en positivo.
   */
  cambioId?: string | null
  cambio?: 'vuelve' | 'lleva' | null
  /**
   * Se vendio en liquidacion (7/12, COD-012): el producto tenia un precio
   * de liquidacion vigente. `precioLista` es el precio de venta de ese dia,
   * para que el margen del reporte se entienda.
   */
  liquidacion?: boolean | null
  precioLista?: number | null
  /**
   * Si este renglon es parte de un ticket con varios productos (06/11, ver
   * ticket.ts): todos los renglones del ticket comparten el id.
   */
  ticketId?: string | null
  /**
   * Como se pago ESTE renglon, cuando no fue con un solo medio, o cuando
   * fue con una tarjeta y un plan. La suma da el total del renglon. Sin
   * esto, el renglon se pago entero con `medioPago` (ver cobrosDe).
   */
  pagos?: PagoDeVenta[] | null
  creadoEn?: number
  actualizadoEn?: number
}

/** Una parte del pago de un renglon de venta. */
export interface PagoDeVenta {
  medio: MedioPago
  monto: number
  /** Con tarjeta: cual y en que plan, como se cobro. */
  tarjeta?: string | null
  plan?: string | null
  cuotas?: number | null
  recargoPct?: number | null
  /**
   * Del plan, en el momento del cobro (30/11, COD-007): lo que se queda la
   * procesadora, en cuántos días acredita y en qué cuenta. Es lo que usa
   * «Tarjetas a cobrar». Los cobros de antes no lo tienen.
   */
  comisionPct?: number | null
  diasAcreditacion?: number | null
  cuenta?: string | null
  /**
   * En un pago mixto con el % de cada medio (24/12, COD-068): el % de SU
   * medio (0 si no tenía). Es para que Reportes reparta lo descontado del
   * ticket entre los medios según lo que descontó cada uno. Los cobros de
   * antes no lo tienen.
   */
  descuentoPct?: number | null
}

/**
 * Lo que se cobro por un renglon, por medio de pago. Es lo que usan las
 * cuentas de plata (el efectivo esperado del turno, lo que va al banco):
 * con un ticket pagado con dos medios, el medio del renglon no alcanza.
 */
export function cobrosDe(v: Pick<Venta, 'medioPago' | 'total' | 'pagos'>): PagoDeVenta[] {
  return v.pagos && v.pagos.length > 0 ? v.pagos : [{ medio: v.medioPago, monto: v.total }]
}

/** El codigo de los renglones de recargo por pagar con tarjeta. */
export const CODIGO_RECARGO = 'REC-TARJETA'

/** El renglon del recargo de una tarjeta: no es un producto, no va en los rankings. */
export function esRecargo(v: Pick<Venta, 'codigo'>): boolean {
  return v.codigo === CODIGO_RECARGO
}

export type TipoMovimiento =
  /** Plata que sale de la caja del turno (gastos chicos del dia). */
  | 'EGRESO_CAJA'
  /** Efectivo que se pasa de la caja del turno a la caja grande. */
  | 'A_CAJA_GRANDE'
  /** Gasto pagado desde la caja grande (alquiler, proveedores, servicios). */
  | 'GASTO_CAJA_GRANDE'
  /** Aporte de plata a la caja grande que no viene de ventas. */
  | 'INGRESO_CAJA_GRANDE'
  /**
   * Plata que pasa de una cuenta del negocio a otra: un deposito de la
   * caja grande al banco, una transferencia del banco a Mercado Pago. No
   * es gasto ni ingreso: sale de `cuenta` y entra en `cuentaDestino`
   * (06/11, ver lib/cajaGrande.ts).
   */
  | 'PASE_ENTRE_CUENTAS'

export const CATEGORIAS_GASTO = [
  'ALQUILER',
  'SERVICIOS',
  'PROVEEDORES',
  'SUELDOS',
  'IMPUESTOS',
  'CONTADOR',
  'MANTENIMIENTO',
  // Compras de equipamiento o inversión (20/11): la compu del local, una
  // heladera. Algo que queda, no algo que se consume. Hasta el 20/11 se
  // cargaba como OTROS.
  'EQUIPAMIENTO',
  'RETIRO SOCIOS',
  // Las compras de bolsas de regalo (30/11, COD-001): no restan en el
  // resultado del mes, porque el costo de la bolsa ya entra en cada venta.
  'BOLSAS DE REGALO',
  'OTROS',
] as const

export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number]

/**
 * De que cuenta del negocio sale (o entra) la plata.
 *
 * Es otra pregunta que `tipo`, y las dos hacen falta.
 *
 * `tipo` decide la ARITMETICA: EGRESO_CAJA sale del cajon del turno y
 * el cierre lo descuenta del efectivo esperado; GASTO_CAJA_GRANDE no
 * toca ese cajon. La app no lleva un saldo de caja grande: ese tipo
 * significa "es un gasto del negocio que no sale del cajon", nada mas.
 *
 * `cuenta` dice DE DONDE salio de verdad. Un pago por transferencia
 * desde el banco y uno desde Mercado Pago son los dos "no sale del
 * cajon", pero no son la misma plata, y a fin de mes hay que poder
 * conciliar cada cuenta con su resumen.
 *
 * Por eso el tipo se deriva de la cuenta --cajon es lo unico que toca
 * el turno-- y no al reves.
 */
// Desde el 30/11 (COD-008) las cuentas se editan en Ajustes (ver
// lib/cuentas.ts): las cuatro de siempre ('cajon', 'cajaGrande', 'banco',
// 'mercadoPago') y las que se agreguen, con id propio. Lo cargado guarda el
// id, que no cambia; el nombre que se ve sale de la lista.
export type CuentaDePago = string

/** Las cuentas que no tocan la caja del turno. */
export function tipoSegunCuenta(cuenta: CuentaDePago): TipoMovimiento {
  return cuenta === 'cajon' ? 'EGRESO_CAJA' : 'GASTO_CAJA_GRANDE'
}

export interface Movimiento {
  id: string
  fecha: string
  tipo: TipoMovimiento
  /**
   * De que cuenta salio la plata. Opcional: los movimientos cargados
   * antes del 21/10/2026 no la tienen, y los de la planilla vieja
   * tampoco. Sin esto no habia forma de decir "esto se pago por
   * Mercado Pago", que es por lo que quedaron tres movimientos sin
   * clasificar.
   */
  cuenta?: CuentaDePago | null
  /** Solo en PASE_ENTRE_CUENTAS: a que cuenta entra la plata. */
  cuentaDestino?: CuentaDePago | null
  /**
   * Si es el pago de un vencimiento de la agenda (06/11): cual, y de que
   * mes. Un vencimiento esta pagado en un mes si hay un gasto que lo dice;
   * si ese gasto se borra, vuelve a figurar sin pagar.
   */
  vencimiento?: { id: string; periodo: string } | null
  /**
   * De quien es (19/11): en un pago de sueldo (categoria SUELDOS), la
   * persona que cobra; en un retiro de socios (RETIRO SOCIOS), el dueño
   * que retira. El id de su usuario. Sin esto se sabia cuanto se pago de
   * sueldos o se retiro en el mes, pero no quien (ver lib/sueldos.ts).
   */
  persona?: string | null
  /**
   * En un pago de sueldo: a que mes corresponde ('yyyy-mm'), cuando no es
   * el de la fecha. El saldo de noviembre pagado el 3 de diciembre es
   * sueldo de noviembre. Para el resultado del mes sigue contando la fecha.
   */
  periodoSueldo?: string | null
  /**
   * En un pago de sueldo: qué es (18/12, COD-061). Sin nada, sueldo: es lo
   * que era todo lo cargado antes. El aguinaldo y los otros extras no
   * cuentan contra lo acordado; el adelanto sí (es sueldo cobrado antes).
   * Ver lib/sueldos.ts.
   */
  tipoSueldo?: 'sueldo' | 'adelanto' | 'aguinaldo' | 'extra' | null
  concepto: string
  monto: number
  categoria: CategoriaGasto | null
  jornadaId: string | null
  /**
   * Un gasto fijo (alquiler, luz) no se descuenta del margen de contribucion:
   * se descuenta despues, para llegar al resultado del mes.
   * Un gasto variable (comisiones, packaging, flete) si afecta el margen.
   */
  esVariable: boolean
  creadoEn?: number
  actualizadoEn?: number
}

export interface Ajuste {
  clave: string
  valor: string
}

/**
 * Un valor del negocio que comparten todos los aparatos (30/11, COD-001).
 * A diferencia de `ajustes`, que es de cada aparato, esta tabla viaja por
 * el servidor. Por ahora tiene un solo documento: el costo de la bolsa de
 * regalo (ver lib/bolsa.ts).
 */
export interface Configuracion {
  id: string
  /** Lo que cuesta la bolsa de regalo que lleva cada artículo vendido. */
  costoPorArticulo?: number | null
  /**
   * Bolsa de regalo (24/12, COD-069): los productos de lista por debajo de
   * esto no la llevan. Vacío: todos la llevan.
   */
  sinBolsaDebajoDe?: number | null
  /** Desde qué día rige (yyyy-mm-dd). */
  desde?: string | null
  /** Las cuentas del negocio (documento `cuentas`, COD-008, ver lib/cuentas.ts). */
  lista?: import('../lib/cuentas').CuentaDelNegocio[]
  /** Dónde acredita cada medio de pago que no es efectivo. */
  acreditaEn?: Partial<Record<MedioPago, string>>
  /** Las tarjetas y sus planes (documento `tarjetas`, COD-007, ver lib/tarjetas.ts). */
  planes?: import('../lib/tarjetas').PlanTarjeta[]
  /**
   * El descuento por medio de pago (documento `descuento-efectivo`, ver
   * lib/descuentoEfectivo.ts): el % de cada medio, desde el 19/12 (COD-062).
   */
  porMedio?: Partial<Record<MedioPago, number | null>>
  /**
   * Como era hasta el 19/12 (COD-050): un solo % y a qué medios aplica. Se
   * sigue escribiendo para los aparatos que todavía no se actualizaron.
   */
  porcentaje?: number | null
  medios?: MedioPago[]
  /**
   * Cuántos pesos por debajo de lo que da con los % puede cobrar quien no
   * está al mando, para redondear (24/12, COD-068). Sin esto, nada.
   */
  redondeo?: number | null
  creadoEn?: number
  actualizadoEn?: number
}

/**
 * "owner" ve y maneja todo el negocio. "empleado" (Gabriela) opera la caja
 * del dia a dia y mantiene los costos al dia, pero no ve numeros de
 * ganancia ni puede borrar cosas sin autorizacion.
 */
/**
 * owner    : dueño. Ademas de todo lo del encargado, es el unico que
 *            puede borrar los datos, importar un respaldo y decidir
 *            quien mas es dueño.
 * encargado: maneja la operacion completa --ganancias, autorizaciones,
 *            precios, proveedores, gastos y el equipo-- sin poder
 *            destruir el negocio ni repartirlo.
 * empleado : el dia a dia del mostrador, con las secciones que se le
 *            habiliten.
 *
 * Quien puede hacer que esta en src/sync/permisos.ts, en un solo lugar.
 */
/**
 * 'socio' (20/11): un dueño que entra solo a mirar el Panel y los
 * Reportes. No carga, no edita ni borra nada, y el servidor tampoco se lo
 * deja (ver puedoCargar en firestore.rules).
 */
export type Rol = 'owner' | 'socio' | 'encargado' | 'empleado'

/**
 * Secciones que un owner puede prender o apagar para un empleado en
 * particular (ademas de Caja/Productos/Proveedores/Gastos, que trae
 * habilitadas por defecto). "Mi dia" y "Ajustes" no entran aca: la
 * primera siempre esta disponible para un empleado, la segunda nunca.
 */
export const SECCIONES_CONFIGURABLES = [
  'panel',
  'caja',
  'productos',
  'proveedores',
  'gastos',
  'reportes',
] as const

export type SeccionId = (typeof SECCIONES_CONFIGURABLES)[number]

/** Lo que ve un empleado si nadie le toco nunca las secciones (comportamiento de siempre). */
export const SECCIONES_POR_DEFECTO_EMPLEADO: SeccionId[] = [
  'panel',
  'caja',
  'productos',
  'proveedores',
  'gastos',
]

/**
 * Una persona del equipo. Casi siempre con su propio login: el id es el
 * uid de Firebase Auth. La excepción es un dueño que no usa la app
 * (`sinCuenta`, 19/11): está para anotarle los retiros, sin mail ni clave.
 */
export interface Usuario {
  id: string
  /** Vacío en un dueño sin cuenta. */
  email: string
  nombre: string
  rol: Rol
  activo: boolean
  /**
   * Solo se usa si rol es "empleado". null/undefined = todavia nadie
   * los toco: se usan las secciones por defecto (asi una cuenta ya
   * creada antes de que existiera esto no pierde acceso a nada).
   */
  secciones?: SeccionId[] | null
  /**
   * Con que otros nombres figura en los conceptos de los gastos, separados
   * por coma («Gabi, Gaby»). Sirve para reconocer de quien es un sueldo o
   * un retiro anotado a mano (19/11, ver lib/sueldos.ts). No es un dato
   * reservado: lo ven todos, como el nombre.
   */
  apodos?: string | null
  /**
   * Un dueño que no usa la app (19/11): no tiene cuenta, así que no puede
   * entrar. Está para anotarle los retiros. Una cuenta de dueño que nadie
   * usa sería un acceso total de más; esto no da acceso a nada. Lo agrega
   * solo un dueño (lo dice también la regla de `usuarios`).
   */
  sinCuenta?: boolean
  creadoEn?: number
  actualizadoEn?: number
}

/** Nombre de tabla tal como se usa en Firestore y en los ganchos de sync. */
export type NombreTabla =
  | 'productos'
  | 'jornadas'
  | 'ventas'
  | 'movimientos'
  | 'proveedores'
  | 'usuarios'
  | 'historialProductos'
  | 'movimientosProveedor'
  | 'historial'
  | 'borrados'
  | 'arqueosCuenta'
  | 'vencimientos'
  | 'pedidos'
  | 'configuracion'

/**
 * 'guardar' manda el documento entero (altas y la subida inicial).
 * 'actualizar' manda solo los campos que cambiaron, y el servidor los
 * mezcla con lo que ya tiene. Hasta el 31/10 toda edicion mandaba el
 * documento entero, y eso hacia que la copia atrasada de un dispositivo
 * pisara --o intentara pisar-- lo que otro habia cambiado: la venta de
 * Gabriela descontaba stock mandando tambien el precio viejo que su
 * celular todavia tenia, y como un empleado no puede tocar el precio, el
 * servidor rechazaba el descuento entero.
 */
export type AccionCambio = 'guardar' | 'actualizar' | 'borrar'

/**
 * El motor de sincronizacion (src/sync/motor.ts) se engancha aca en vez
 * de que db.ts dependa de el. Asi la base de datos funciona sola, sin
 * Firebase, y el motor se activa solamente si esta vinculado.
 */
/**
 * Lo que el motor necesita saber además del documento: si el stock de un
 * producto cambió por una diferencia (una venta, un ingreso) y no por un
 * número escrito a mano (18/12, COD-054, ver moverStock).
 */
export interface ExtraDelCambio {
  stockDiferencia?: number
}

type AlCambiar = (tabla: NombreTabla, accion: AccionCambio, clave: string, doc: unknown, extra?: ExtraDelCambio) => void

let alCambiar: AlCambiar | null = null

export function engancharSync(callback: AlCambiar): void {
  alCambiar = callback
}

/** Quien esta usando la app ahora mismo, segun el modulo de sesion (src/auth). */
export interface Autor {
  email: string
  nombre: string
  /** Con que rol hizo el cambio. Lo guarda el historial. */
  rol?: Rol
}

let obtenerAutor: (() => Autor | null) | null = null

/**
 * El modulo de sesion se engancha aca (igual que engancharSync) para que
 * db.ts pueda anotar quien crea/edita cada producto sin depender de
 * Firebase Auth directamente. Sin sesion iniciada (o sin nube configurada),
 * obtenerAutor() no esta enganchado y esos campos quedan sin anotar.
 */
export function engancharAutor(callback: () => Autor | null): void {
  obtenerAutor = callback
}

/**
 * Lo que llega DESDE la nube se guarda en este dispositivo sin que los
 * ganchos de escritura lo tomen por algo hecho a mano: si no, cada dato
 * que baja volveria a subir (un eco infinito entre dispositivos) y
 * quedaria en el historial a nombre de quien tenga la app abierta.
 *
 * Como se marca "esto vino del servidor" cambio dos veces, y las dos por
 * un error grave. Queda contado porque es la parte mas delicada de la
 * app.
 *
 * 1. Era un booleano global (hasta el 14/10). comoRemoto es asincrono y
 *    se llama desde varios lados a la vez: los listeners de Firestore, la
 *    lista de precios, los meses historicos. El PRIMERO que terminaba lo
 *    apagaba mientras los demas seguian escribiendo, y desde ese instante
 *    lo que bajaba del servidor se registraba como edicion a mano. En el
 *    primer login de Sandra quedaron 1.506 cambios de productos a su
 *    nombre. No habia tocado nada.
 *
 * 2. Paso a ser un contador global (hasta el 19/11): "remoto" duraba
 *    hasta que terminaba el ULTIMO. Eso arreglo lo de arriba y dejo el
 *    problema inverso, que se anoto como chico y no lo era: TODO lo que
 *    la persona escribia mientras el contador estaba prendido se tomaba
 *    por remoto. No se subia y no dejaba historial. Y el contador queda
 *    prendido cada vez que se abre la app, mientras se guarda el primer
 *    snapshot de cada tabla, documento por documento: segundos en una
 *    base de prueba, bastante mas con la base real y en un celular.
 *    Abrir la app y abrir el turno enseguida dejaba el turno sin subir;
 *    cerrar la caja en ese rato, el cierre. Las altas las rescataba mas
 *    tarde la revision de pendientes; las ediciones y los borrados, nadie.
 *    Se encontro en la auditoria del 19/11, midiendo cuanto tardaba en
 *    llegar al servidor un gasto cargado despues de recargar.
 *
 * 3. Ahora la marca va en la TRANSACCION que escribe (desde el 19/11).
 *    comoRemoto abre una transaccion sobre las tablas que va a tocar y la
 *    anota; los ganchos reciben la transaccion de cada escritura y miran
 *    si es una de esas. Lo que la persona hace mientras tanto va en otra
 *    transaccion: es suyo, se sube y queda en el historial, pase lo que
 *    pase alrededor. No hay nada global que prender ni apagar.
 *
 * Lo que eso le pide a quien la use: adentro de `fn` solo se escribe en
 * la base local (operaciones de Dexie sobre las tablas declaradas). No se
 * puede esperar otra cosa ahi adentro --un fetch, un setTimeout, una
 * lectura de Firestore--: la transaccion se cerraria sola y la escritura
 * siguiente fallaria. Lo que venga de afuera se busca antes y se pasa ya
 * resuelto.
 */
const transaccionesRemotas = new WeakSet<object>()

export function comoRemoto<T>(
  tablas: Table | Table[],
  fn: () => PromiseLike<T> | T,
): Promise<T> {
  // 'rw?': si esto se llama desde adentro de otra transaccion que sirve,
  // se suma a ella como una parte (y la marca queda solo en esa parte);
  // si no hay ninguna, o la que hay no sirve, abre una propia.
  return db.transaction('rw?', Array.isArray(tablas) ? tablas : [tablas], (transaccion) => {
    transaccionesRemotas.add(transaccion)
    return fn()
  })
}

/**
 * Si esa escritura es de algo que vino del servidor. Mira la transaccion
 * en la que va, y las que la contienen: una transaccion abierta adentro
 * de un comoRemoto sigue siendo remota.
 */
function esCambioRemoto(transaccion: Transaction | null | undefined): boolean {
  for (let t = transaccion; t; t = t.parent) {
    if (transaccionesRemotas.has(t)) return true
  }
  return false
}

/**
 * Las diferencias de stock anotadas en cada transacción, por código
 * (18/12, COD-054). Las anota moverStock justo antes de escribir, y las
 * toma (y borra) el gancho de la base al ver ese cambio de stock.
 */
const diferenciasDeStock = new WeakMap<Transaction, Map<string, number>>()

function tomarDiferenciaDeStock(transaccion: Transaction | null | undefined, codigo: string): number | undefined {
  for (let t = transaccion; t; t = t.parent) {
    const marcadas = diferenciasDeStock.get(t)
    if (marcadas?.has(codigo)) {
      const diferencia = marcadas.get(codigo)
      marcadas.delete(codigo)
      return diferencia
    }
  }
  return undefined
}

/**
 * Mueve el stock de un producto en una diferencia: una venta lo baja, un
 * ingreso lo sube, borrar una venta lo devuelve (18/12, COD-054).
 *
 * Lee el stock de la base en el momento, adentro de la transacción, y no
 * el que tenía el producto cuando se eligió en la pantalla. Y deja anotada
 * la diferencia: el motor la manda al servidor como diferencia
 * (`increment`), no como el número final. Así dos aparatos que venden lo
 * mismo, o uno que estuvo sin conexión, no se pisan: el servidor suma las
 * dos. Lo que se escribe a mano (el stock contado, en Productos) sigue
 * yendo como número.
 *
 * Un producto que no lleva stock (null) no se toca. Devuelve el stock
 * nuevo, o null si no lleva.
 */
export async function moverStock(codigo: string, diferencia: number): Promise<number | null> {
  const mover = async (): Promise<number | null> => {
    const producto = await db.productos.get(codigo)
    if (!producto || producto.stock === null || producto.stock === undefined) return null
    if (diferencia === 0) return producto.stock
    const nuevo = producto.stock + diferencia
    const transaccion = Dexie.currentTransaction
    if (transaccion) {
      const marcadas = diferenciasDeStock.get(transaccion) ?? new Map<string, number>()
      marcadas.set(codigo, diferencia)
      diferenciasDeStock.set(transaccion, marcadas)
    }
    await db.productos.update(codigo, { stock: nuevo })
    return nuevo
  }
  return Dexie.currentTransaction ? mover() : db.transaction('rw', db.productos, mover)
}

class BaseECDM extends Dexie {
  productos!: Table<Producto, string>
  jornadas!: Table<Jornada, string>
  ventas!: Table<Venta, string>
  movimientos!: Table<Movimiento, string>
  ajustes!: Table<Ajuste, string>
  proveedores!: Table<Proveedor, string>
  usuarios!: Table<Usuario, string>
  historialProductos!: Table<HistorialProducto, string>
  historial!: Table<EntradaHistorial, string>
  movimientosProveedor!: Table<MovimientoProveedor, string>
  borrados!: Table<Borrado, string>
  arqueosCuenta!: Table<ArqueoCuenta, string>
  vencimientos!: Table<Vencimiento, string>
  pedidos!: Table<PedidoInsumo, string>
  configuracion!: Table<Configuracion, string>

  constructor() {
    super('el-club-del-mate')

    // v1 uso ids autoincrementales (numero). v2 pasa a ids propios (uuid),
    // necesarios para que dos dispositivos puedan crear datos sin internet
    // al mismo tiempo sin pisarse. Como la app recien se esta empezando a
    // usar, la migracion simplemente reconstruye los indices.
    this.version(1).stores({
      productos: 'codigo, descripcion, proveedor, busqueda, activo',
      jornadas: '++id, [fecha+turno], fecha, estado',
      ventas: '++id, jornadaId, fecha, codigo, medioPago',
      movimientos: '++id, fecha, tipo, categoria, jornadaId',
      ajustes: 'clave',
    })

    this.version(2)
      .stores({
        productos: 'codigo, descripcion, proveedor, busqueda, activo',
        jornadas: 'id, [fecha+turno], fecha, estado',
        ventas: 'id, jornadaId, fecha, codigo, medioPago',
        movimientos: 'id, fecha, tipo, categoria, jornadaId',
        ajustes: 'clave',
      })
      .upgrade(async (tx) => {
        // Los ids viejos eran numeros autoincrementales; los pasamos a
        // texto y actualizamos las referencias cruzadas (jornadaId).
        const mapaJornadas = new Map<number, string>()
        await tx
          .table('jornadas')
          .toCollection()
          .modify((j: Jornada & { id: unknown }) => {
            const idViejo = j.id as unknown as number
            const idNuevo = nuevoId()
            mapaJornadas.set(idViejo, idNuevo)
            j.id = idNuevo as unknown as string
          })
        await tx
          .table('ventas')
          .toCollection()
          .modify((v: Venta & { id: unknown }) => {
            v.id = nuevoId() as unknown as string
            v.jornadaId = (mapaJornadas.get(v.jornadaId as unknown as number) ??
              String(v.jornadaId)) as unknown as string
          })
        await tx
          .table('movimientos')
          .toCollection()
          .modify((m: Movimiento & { id: unknown }) => {
            m.id = nuevoId() as unknown as string
            if (m.jornadaId !== null && m.jornadaId !== undefined) {
              m.jornadaId = (mapaJornadas.get(m.jornadaId as unknown as number) ??
                String(m.jornadaId)) as unknown as string
            }
          })
      })

    // v3 agrega el modulo de Proveedores: un proveedor real (con su propio
    // id) en vez de un texto suelto en cada producto. Migra los nombres de
    // proveedor que ya estaban cargados (texto libre, con alguna variante
    // de mayusculas/espacios) a proveedores propiamente dichos, agrupando
    // los que tienen el mismo nombre normalizado.
    this.version(3)
      .stores({
        productos: 'codigo, descripcion, proveedor, proveedorId, busqueda, activo',
        jornadas: 'id, [fecha+turno], fecha, estado',
        ventas: 'id, jornadaId, fecha, codigo, medioPago',
        movimientos: 'id, fecha, tipo, categoria, jornadaId',
        ajustes: 'clave',
        proveedores: 'id, nombre, activo',
      })
      .upgrade(async (tx) => {
        const porNombre = new Map<string, Proveedor>()
        const ahora = Date.now()

        await tx
          .table('productos')
          .toCollection()
          .modify((p: Producto) => {
            const nombreCrudo = (p.proveedor ?? '').trim()
            if (!nombreCrudo) {
              p.proveedorId = null
              return
            }
            // El id sale del nombre, no de nuevoId(): asi dos
            // dispositivos que migran por separado llegan al mismo id
            // para el mismo proveedor. Con el id al azar, cada celular
            // creaba su propia copia de cada proveedor y despues los
            // cinco sincronizaban.
            const clave = idDeProveedor(nombreCrudo)
            let proveedor = porNombre.get(clave)
            if (!proveedor) {
              proveedor = {
                id: clave,
                nombre: nombreCrudo,
                contacto: null,
                notas: null,
                activo: true,
                creadoEn: ahora,
                actualizadoEn: ahora,
              }
              porNombre.set(clave, proveedor)
            }
            p.proveedorId = proveedor.id
          })

        await tx.table('proveedores').bulkAdd([...porNombre.values()])
      })

    // v4 agrega usuarios (roles) e historial de productos, para el reparto
    // de permisos entre dueños y empleados.
    this.version(4).stores({
      productos: 'codigo, descripcion, proveedor, proveedorId, busqueda, activo, archivado',
      jornadas: 'id, [fecha+turno], fecha, estado',
      ventas: 'id, jornadaId, fecha, codigo, medioPago',
      movimientos: 'id, fecha, tipo, categoria, jornadaId',
      ajustes: 'clave',
      proveedores: 'id, nombre, activo',
      usuarios: 'id, email, rol',
      historialProductos: 'id, codigo, cuando',
    })

    // v5 agrega el modulo de compras: cuenta corriente por proveedor
    // (compras que suman deuda + pagos que la descuentan).
    this.version(5).stores({
      productos: 'codigo, descripcion, proveedor, proveedorId, busqueda, activo, archivado',
      jornadas: 'id, [fecha+turno], fecha, estado',
      ventas: 'id, jornadaId, fecha, codigo, medioPago',
      movimientos: 'id, fecha, tipo, categoria, jornadaId',
      ajustes: 'clave',
      proveedores: 'id, nombre, activo',
      usuarios: 'id, email, rol',
      historialProductos: 'id, codigo, cuando',
      movimientosProveedor: 'id, proveedorId, fecha, tipo',
    })

    // v6: el historial pasa a cubrir las ocho entidades y no solo
    // productos. Tabla nueva en vez de ensanchar la vieja, porque
    // "historialProductos" con ventas y turnos adentro es un nombre que
    // miente, y los nombres que mienten se pagan despues.
    //
    // Indices: cuando (para ordenar y filtrar por fecha), quien (filtro
    // por usuario), tabla (filtro por tipo) y [tabla+clave] para ver la
    // historia de un producto o un turno puntual.
    this.version(6)
      .stores({
        productos: 'codigo, descripcion, proveedor, proveedorId, busqueda, activo, archivado',
        jornadas: 'id, [fecha+turno], fecha, estado',
        ventas: 'id, jornadaId, fecha, codigo, medioPago',
        movimientos: 'id, fecha, tipo, categoria, jornadaId',
        ajustes: 'clave',
        proveedores: 'id, nombre, activo',
        usuarios: 'id, email, rol',
        historialProductos: 'id, codigo, cuando',
        movimientosProveedor: 'id, proveedorId, fecha, tipo',
        historial: 'id, cuando, quien, tabla, [tabla+clave]',
      })
      .upgrade(async (tx) => {
        // Lo que haya en la tabla vieja se pasa a la nueva, para no
        // perder lo poco que alcanzo a grabarse desde que se arreglo.
        const viejas = await tx.table('historialProductos').toArray()
        if (viejas.length === 0) return
        await tx.table('historial').bulkPut(
          viejas.map((v: HistorialProducto) => ({
            id: v.id,
            tabla: 'productos' as NombreTabla,
            clave: v.codigo,
            accion: 'edito' as AccionHistorial,
            queEs: v.codigo,
            campo: v.campo,
            valorAnterior: v.valorAnterior,
            valorNuevo: v.valorNuevo,
            quien: v.quien,
            quienNombre: v.quienNombre,
            quienRol: null,
            cuando: v.cuando,
            motivo: null,
          })),
        )
      })

    // v7: la tabla de borrados. Sirve para que un dispositivo que
    // estuvo desconectado no resucite lo que se borro a proposito
    // mientras no miraba (ver la interfaz Borrado, arriba).
    this.version(7).stores({
      productos: 'codigo, descripcion, proveedor, proveedorId, busqueda, activo, archivado',
      jornadas: 'id, [fecha+turno], fecha, estado',
      ventas: 'id, jornadaId, fecha, codigo, medioPago',
      movimientos: 'id, fecha, tipo, categoria, jornadaId',
      ajustes: 'clave',
      proveedores: 'id, nombre, activo',
      usuarios: 'id, email, rol',
      historialProductos: 'id, codigo, cuando',
      movimientosProveedor: 'id, proveedorId, fecha, tipo',
      historial: 'id, cuando, quien, tabla, [tabla+clave]',
      borrados: 'id, cuando, tabla',
    })

    // Los conteos de las cuentas del negocio (la caja grande, 06/11).
    this.version(8).stores({
      arqueosCuenta: 'id, cuenta, cuando',
    })

    // La agenda de pagos que se repiten (06/11).
    this.version(9).stores({
      vencimientos: 'id, activo, dia',
    })

    // Los pedidos de insumos del local (06/11).
    this.version(10).stores({
      pedidos: 'id, estado, cuando',
    })

    // Lo que comparten todos los aparatos: el costo de la bolsa (30/11).
    this.version(11).stores({
      configuracion: 'id',
    })

    // Que campos se anotan cuando cambian, por tabla. El resto
    // (busqueda, actualizadoEn, los derivados) son ruido: ya se ven en
    // otro lado o no los decidio una persona.
    //
    // En jornadas estan los tres momentos que importan: estado cubre el
    // cierre, cierreAutorizado la autorizacion, y la apertura queda como
    // un 'creo'.
    const CAMPOS_POR_TABLA: Record<NombreTabla, readonly string[]> = {
      productos: [
        'descripcion',
        'precioCompra',
        'fechaCompra',
        'precioVenta',
        'fechaPrecioVenta',
        'rentabilidad',
        'proveedorId',
        'stock',
        'activo',
        'archivado',
        'descontinuado',
        'solicitudBorrado',
        // El precio de liquidacion y hasta cuando (7/12, COD-012).
        'precioLiquidacion',
        'liquidacionHasta',
        // Si lleva la bolsa de regalo (24/12, COD-069).
        'llevaBolsa',
      ],
      // turno entra porque un turno abierto en el horario equivocado se
      // puede corregir (cambiarTurno.ts), y eso cambia en que caja del
      // dia cuenta: tiene que quedar escrito.
      jornadas: [
        'turno',
        'estado',
        'cajaInicial',
        'arqueoApertura',
        'arqueoCierre',
        'vendedor',
        'notaCierre',
        'cierreAutorizado',
        'solicitudCierre',
      ],
      // jornadaId entra porque una venta se puede pasar de un turno al
      // otro cuando se cargo en el equivocado, y eso mueve plata de una
      // caja a la otra: tiene que quedar escrito. pagos entra porque quien
      // esta al mando puede corregir a que cuenta entro un QR o una
      // transferencia (9/12, COD-025).
      ventas: ['codigo', 'descripcion', 'cantidad', 'precioUnitario', 'medioPago', 'jornadaId', 'pagos'],
      movimientos: [
        'tipo',
        'concepto',
        'monto',
        'categoria',
        'esVariable',
        'cuenta',
        'cuentaDestino',
        'vencimiento',
        // De quien es un pago de sueldo y a que mes corresponde (19/11).
        'persona',
        'periodoSueldo',
        // Qué es un pago de sueldo: sueldo, adelanto, aguinaldo u otro extra (18/12, COD-061).
        'tipoSueldo',
        // A qué turno va: que un pase de ventas y egresos se pueda deshacer (17/12, COD-052).
        'jornadaId',
      ],
      proveedores: [
        'nombre',
        'contacto',
        'activo',
        'notas',
        'alias',
        'comoSeCompra',
        'web',
        'aliasCbu',
        'titular',
        'ciudad',
      ],
      // proveedorId esta en la lista porque mover una compra o un pago
      // de un proveedor a otro es mover PLATA de una cuenta corriente a
      // otra. Sin esto, unir dos fichas movia los saldos sin dejar
      // rastro, que es justo lo que el historial existe para evitar.
      movimientosProveedor: ['tipo', 'monto', 'fecha', 'concepto', 'proveedorId'],
      usuarios: ['nombre', 'email', 'rol', 'activo', 'secciones', 'apodos', 'sinCuenta'],
      // Las dos tablas de historial no se registran a si mismas: un
      // registro del registro no agrega nada y crece sin freno.
      historialProductos: [],
      historial: [],
      // La constancia de un borrado no se edita: el renglon del
      // historial ya lo deja escrito el borrado en si.
      borrados: [],
      // Un conteo no se edita: se cuenta otra vez. El alta queda como 'creo'.
      arqueosCuenta: ['contado', 'nota'],
      vencimientos: [
        'concepto',
        'dia',
        'montoAproximado',
        'categoria',
        'cuenta',
        'esVariable',
        'avisarDiasAntes',
        'activo',
        'notas',
        'cuotas',
        'aQuien',
      ],
      // El alta queda como 'creo'; lo que importa despues es quien lo paso
      // de estado.
      pedidos: ['que', 'cantidad', 'nota', 'estado'],
      configuracion: ['costoPorArticulo', 'sinBolsaDebajoDe', 'desde', 'lista', 'acreditaEn', 'planes', 'porMedio', 'porcentaje', 'medios', 'redondeo'],
    }

    /**
     * Que es el documento, en palabras. Se guarda en el renglon, no se
     * resuelve despues: si el documento se borro, ya no hay de donde
     * sacarle el nombre.
     */
    function describir(tabla: NombreTabla, clave: string, fila: Record<string, unknown>): string {
      const texto = (k: string) => (fila[k] == null ? '' : String(fila[k]))
      switch (tabla) {
        case 'productos':
          return texto('descripcion') || clave
        case 'jornadas': {
          const turno = texto('turno') === 'M' ? 'mañana' : 'tarde'
          return `Turno del ${texto('fecha')} a la ${turno}`
        }
        case 'ventas':
          return `Venta de ${texto('descripcion') || texto('codigo') || 'algo'}`
        case 'movimientos':
          return texto('concepto') || texto('tipo') || clave
        case 'proveedores':
          return texto('nombre') || clave
        case 'movimientosProveedor':
          return `${texto('tipo') === 'PAGO' ? 'Pago a' : 'Compra a'} proveedor`
        case 'usuarios':
          return texto('nombre') || texto('email') || clave
        case 'arqueosCuenta':
          return `Conteo de ${texto('cuenta') === 'cajaGrande' ? 'la caja grande' : texto('cuenta')} del ${texto('fecha')}`
        case 'vencimientos':
          return `Vencimiento: ${texto('concepto') || clave}`
        case 'pedidos':
          return `Pedido de insumos: ${texto('que') || clave}`
        case 'configuracion':
          return clave === 'bolsa-de-regalo'
            ? 'Costo de la bolsa de regalo'
            : clave === 'cuentas'
              ? 'Cuentas del negocio'
              : clave === 'tarjetas'
                ? 'Tarjetas y planes'
                : clave === 'descuento-efectivo'
                  ? 'Descuento por medio de pago'
                  : clave
        default:
          return clave
      }
    }

    // Estos ganchos son el corazon de la sincronizacion: cada vez que se
    // crea, edita o borra un producto/jornada/venta/movimiento/proveedor/
    // usuario en CUALQUIER parte de la app, quedan registrados aca una sola
    // vez, sin tener que acordarse de llamar a nada especial desde cada
    // pantalla. Usamos this.onsuccess (no el cuerpo del hook) para que el
    // aviso de sync salga recien cuando la escritura local ya se confirmo.
    //
    // `borrados` va aca desde el 22/10. Antes no estaba: la constancia de
    // un borrado quedaba en el dispositivo que borraba y recien subia la
    // proxima vez que ese dispositivo iniciaba sesion (empujarTodoLocal).
    // Mientras tanto, cualquier otro que arrancara no la veia, y la
    // constancia existe justamente para esos otros.
    //
    // Las tablas que ya son una constancia no llevan historial propio:
    // seria anotar que se anoto.
    const sinHistorialPropio = new Set<string>(['historialProductos', 'historial', 'borrados'])
    for (const nombre of [
      'productos',
      'jornadas',
      'ventas',
      'movimientos',
      'proveedores',
      'usuarios',
      'historialProductos',
      'movimientosProveedor',
      'historial',
      'borrados',
      'arqueosCuenta',
      'vencimientos',
      'pedidos',
      'configuracion',
    ] as const) {
      const tabla: Table<Record<string, unknown>, string> = this.table(nombre)

      tabla.hook('creating', function (
        this: CreatingHookContext<Record<string, unknown>, string>,
        _clave,
        obj,
        transaccion,
      ) {
        // Si vino del servidor se decide por la transaccion de ESTA
        // escritura, no por lo que este pasando alrededor (ver comoRemoto).
        const remoto = esCambioRemoto(transaccion)
        const registro = obj
        const ahora = Date.now()
        if (!registro.creadoEn) registro.creadoEn = ahora
        registro.actualizadoEn = ahora
        if (nombre === 'productos' && !remoto) {
          const autor = obtenerAutor?.()
          if (autor && !registro.creadoPor) registro.creadoPor = autor.email
        }

        const autorCrea = remoto ? null : (obtenerAutor?.() ?? null)
        const avisarSyncCrea = !remoto && Boolean(alCambiar)

        if (autorCrea || avisarSyncCrea) {
          this.onsuccess = (claveFinal) => {
            if (autorCrea && !sinHistorialPropio.has(nombre)) {
              anotarEnHistorial([
                {
                  id: nuevoId(),
                  tabla: nombre,
                  clave: String(claveFinal),
                  accion: 'creo',
                  queEs: describir(nombre, String(claveFinal), registro),
                  campo: null,
                  valorAnterior: null,
                  valorNuevo: null,
                  quien: autorCrea.email,
                  quienNombre: autorCrea.nombre,
                  quienRol: autorCrea.rol ?? null,
                  cuando: Date.now(),
                  motivo: motivoActual,
                },
              ])
            }
            if (avisarSyncCrea) alCambiar!(nombre, 'guardar', String(claveFinal), registro)
          }
        }
      })

      tabla.hook('updating', function (
        this: UpdatingHookContext<Record<string, unknown>, string>,
        mods,
        clave,
        obj,
        transaccion,
      ) {
        const remoto = esCambioRemoto(transaccion)
        const combinados: Record<string, unknown> = {
          ...(mods as Record<string, unknown>),
          actualizadoEn: Date.now(),
        }
        // Guardar un formulario entero (put) reemplaza el objeto, y el
        // formulario no lleva creadoEn ni creadoPor: Dexie los informa
        // como "borrados" y hasta el 31/10 se borraban de verdad, aca y
        // en el servidor. Quien creo el producto no tiene por que
        // perderse con la primera edicion: se conservan.
        for (const campo of ['creadoEn', 'creadoPor'] as const) {
          if (campo in combinados && combinados[campo] === undefined) {
            combinados[campo] = (obj as Record<string, unknown>)[campo]
          }
        }
        // Un campo suelto con punto que ya estaba en el registro (bajado
        // del servidor antes de que se limpiara al recibir) no es una
        // ruta: no se toca ni se manda (COD-066).
        for (const campo of Object.keys(combinados)) {
          if (campo.includes('.') && Object.prototype.hasOwnProperty.call(obj, campo)) delete combinados[campo]
        }

        // Anotamos quien edito y guardamos un renglon de historial por cada
        // campo que cambio, para poder responder "quien tocó esto y cuándo"
        // sin ambigüedad.
        const entradasHistorial: EntradaHistorial[] = []
        if (!remoto && !sinHistorialPropio.has(nombre)) {
          const autor = obtenerAutor?.()
          if (autor) {
            if (nombre === 'productos') combinados.actualizadoPor = autor.email
            // Un cambio adentro de un objeto viene como «porMedio.QR»: va el
            // campo de arriba entero, ya modificado (COD-066, ver rutasConPunto.ts).
            const cambios = subirRutasConPunto(obj as Record<string, unknown>, combinados)
            const antesTodo = obj as Record<string, unknown>
            // Archivar no es borrar, pero tampoco es una edicion mas: en
            // esta app es la forma de sacar algo de circulacion, asi que
            // se marca distinto para que se lea de un vistazo.
            const archivando =
              ('archivado' in cambios && cambios.archivado === true) ||
              ('activo' in cambios && cambios.activo === false)

            for (const campo of CAMPOS_POR_TABLA[nombre]) {
              if (!(campo in cambios)) continue
              const antes = antesTodo[campo]
              const despues = cambios[campo]
              // Lo que se lee igual no es un cambio: «— → no» en descontinuado
              // era 1 de cada 6 renglones del 16/12 (COD-040).
              if (mismoValorDelCampo(campo, antes, despues)) continue
              entradasHistorial.push({
                id: nuevoId(),
                tabla: nombre,
                clave: String(clave),
                accion: archivando ? 'archivo' : 'edito',
                queEs: describir(nombre, String(clave), antesTodo),
                campo,
                valorAnterior: antes ?? null,
                valorNuevo: despues ?? null,
                quien: autor.email,
                quienNombre: autor.nombre,
                quienRol: autor.rol ?? null,
                cuando: Date.now(),
                motivo: motivoActual,
              })
            }
          }
        }

        const avisarSync = !remoto && Boolean(alCambiar)
        // El stock movido por una diferencia (COD-054): se manda como
        // diferencia, para que dos aparatos que venden lo mismo no se pisen.
        const stockDiferencia =
          nombre === 'productos' && !remoto && 'stock' in (mods as Record<string, unknown>)
            ? tomarDiferenciaDeStock(transaccion, String(clave))
            : undefined
        if (avisarSync || entradasHistorial.length > 0) {
          // Solo lo que cambio (ver AccionCambio), con los objetos de
          // adentro enteros: el servidor reemplaza cada campo nombrado. Se
          // arma aca, despues de anotar quien edito (actualizadoPor).
          const enviar = subirRutasConPunto(obj as Record<string, unknown>, combinados)
          this.onsuccess = () => {
            anotarEnHistorial(entradasHistorial)
            if (avisarSync) {
              alCambiar!(
                nombre,
                'actualizar',
                String(clave),
                enviar,
                stockDiferencia !== undefined ? { stockDiferencia } : undefined,
              )
            }
          }
        }
        return combinados
      })

      tabla.hook('deleting', function (
        this: DeletingHookContext<Record<string, unknown>, string>,
        clave,
        obj,
        transaccion,
      ) {
        const remoto = esCambioRemoto(transaccion)
        const autorBorra = remoto ? null : (obtenerAutor?.() ?? null)
        const avisarSyncBorra = !remoto && Boolean(alCambiar)

        if (autorBorra || avisarSyncBorra) {
          this.onsuccess = () => {
            if (autorBorra && !sinHistorialPropio.has(nombre)) {
              // Lo que se guarda es el documento ENTERO como estaba, no
              // solo su clave: una vez borrado no hay de donde sacarlo, y
              // "se borro la venta a3f9" sin mas no le sirve a nadie.
              anotarEnHistorial([
                {
                  id: nuevoId(),
                  tabla: nombre,
                  clave: String(clave),
                  accion: 'borro',
                  queEs: describir(nombre, String(clave), obj as Record<string, unknown>),
                  campo: null,
                  valorAnterior: obj ?? null,
                  valorNuevo: null,
                  quien: autorBorra.email,
                  quienNombre: autorBorra.nombre,
                  quienRol: autorBorra.rol ?? null,
                  cuando: Date.now(),
                  motivo: motivoActual,
                },
              ])
            }
            if (avisarSyncBorra) alCambiar!(nombre, 'borrar', String(clave), null)
          }
        }
      })
    }
  }
}

export const db = new BaseECDM()

/**
 * Guarda renglones de historial sin pelearse con la transaccion en curso.
 *
 * El problema que arregla: `db.productos.update(...)` abre una
 * transaccion que incluye SOLO la tabla productos. Escribir desde ahi en
 * historialProductos --que no esta en el alcance-- hace que Dexie tire
 * NotFoundError. El gancho lo intentaba igual y el error terminaba en un
 * console.warn, asi que la edicion se guardaba, el historial no, y nadie
 * se enteraba. La tabla estuvo dos meses en la app con cero registros
 * por esto.
 *
 * La solucion no es declarar las dos tablas en cada uno de los diez
 * lugares que editan un producto: alcanza con que alguien agregue el
 * once y vuelve el agujero. Se espera a que la transaccion commitee y
 * recien ahi se escribe, en una transaccion aparte.
 *
 * Esperar al commit tambien es lo correcto por otro motivo: si la
 * edicion se termina revirtiendo, no queda un renglon de historial
 * diciendo que paso algo que no paso.
 */
/**
 * De que operacion vienen los cambios que se estan haciendo ahora.
 *
 * Una edicion a mano no tiene motivo. Una importacion si: los 800
 * renglones que deja tienen que poder leerse como un bloque y no como
 * 800 ediciones sueltas de la misma persona en el mismo segundo.
 */
let motivoActual: string | null = null

/**
 * Corre algo dejando anotado en el historial de donde vinieron los
 * cambios.
 *
 * Se restaura en un finally: si la operacion falla, el motivo no queda
 * pegado contaminando las ediciones que vengan despues.
 */
export async function conMotivo<T>(motivo: string, fn: () => Promise<T>): Promise<T> {
  const anterior = motivoActual
  motivoActual = motivo
  try {
    return await fn()
  } finally {
    motivoActual = anterior
  }
}

/**
 * Id fijo del renglon que marca desde cuando el historial registra de
 * verdad. Fijo a proposito: todos los dispositivos escriben el mismo, y
 * al ser la misma clave no se duplica ni queda uno por aparato.
 */
export const ID_ARRANQUE_HISTORIAL = 'historial-arranca-2026-10-11'

/**
 * El dia en que el historial empezo a funcionar.
 *
 * Es una constante y no Date.now() porque cada dispositivo escribe el
 * mismo renglon: con la hora de cada uno, la fecha del arranque
 * cambiaria segun quien abrio la app ultimo.
 *
 * Y es la MEDIANOCHE de ese dia, no una hora cualquiera: el renglon
 * tiene que quedar ordenado antes que todos los cambios reales. Con el
 * mediodia, una edicion hecha a la mañana del mismo dia aparecia antes
 * del arranque, que es justo la confusion que este renglon viene a
 * evitar.
 */
const CUANDO_ARRANCO_EL_HISTORIAL = Date.parse('2026-10-11T00:00:00-03:00')

/**
 * Deja constancia de que el historial arranca en una fecha, y que antes
 * de eso no hay registro.
 *
 * Hace falta porque la tabla existio dos meses sin grabar nada (ver
 * anotarEnHistorial): sin este renglon, dentro de unos meses el silencio
 * anterior se lee como "no se toco nada", que es lo contrario de lo que
 * paso. Un registro que miente por omision es peor que no tenerlo.
 *
 * Se usa put y no add: si dos dispositivos lo escriben, la clave es la
 * misma y queda un solo renglon.
 */
export async function marcarArranqueDelHistorial(): Promise<void> {
  await comoRemoto(db.historial, async () => {
    await db.historial.put({
      id: ID_ARRANQUE_HISTORIAL,
      tabla: 'historial',
      clave: ID_ARRANQUE_HISTORIAL,
      accion: 'creo',
      queEs: 'Arranque del historial',
      campo: null,
      valorAnterior: 'Antes de esta fecha no hay registro de cambios.',
      valorNuevo: 'Desde acá queda registrado quién cambió qué, y cuándo.',
      quien: 'sistema',
      quienNombre: 'El Club del Mate',
      quienRol: null,
      cuando: CUANDO_ARRANCO_EL_HISTORIAL,
      motivo: null,
    })
  })
}

/**
 * Cuantas escrituras de historial estan en el aire.
 *
 * Se incrementa SINCRONICAMENTE cuando el gancho decide anotar algo
 * --todavia dentro de la transaccion-- y se decrementa cuando la
 * escritura termino. Asi, para cuando el `await` de la edicion vuelve,
 * el contador ya refleja lo que falta.
 */
let historialPendiente = 0

/**
 * Espera a que terminen de aterrizar los renglones de historial.
 *
 * Hace falta porque el historial se escribe a proposito DESPUES de que
 * la transaccion que lo genero haya commiteado, asi que entre la edicion
 * y el renglon hay un salto. Quien necesite leer el historial
 * inmediatamente despues de editar --las pruebas, y el importador
 * cuando informa cuantos cambios dejo-- tiene que esperar esto.
 */
export async function historialAlDia(): Promise<void> {
  for (let vueltas = 0; vueltas < 200 && historialPendiente > 0; vueltas++) {
    await new Promise((listo) => setTimeout(listo, 0))
  }
}

function anotarEnHistorial(entradas: EntradaHistorial[]): void {
  if (entradas.length === 0) return

  historialPendiente++
  const guardar = () => {
    db.historial
      .bulkAdd(entradas)
      .catch((e) => console.warn('No se pudo guardar el historial:', e))
      .finally(() => {
        historialPendiente--
      })
  }

  // Se espera a la transaccion de MAS AFUERA. Una transaccion abierta
  // adentro de otra "termina" cuando termina su parte, con la de afuera
  // todavia en curso: guardar ahi era escribir en `historial` desde una
  // transaccion que no lo incluye, y el renglon se perdia con un
  // console.warn (encontrado el 19/11; ninguna pantalla anidaba
  // transacciones, asi que no llego a pasar).
  let transaccion = Dexie.currentTransaction
  while (transaccion?.parent) transaccion = transaccion.parent
  if (transaccion) {
    transaccion.on('complete', guardar)
  } else {
    guardar()
  }
}

/**
 * La ficha que corresponde a este nombre, mirando el nombre propio y
 * tambien los alias.
 *
 * Compara por id derivado y no por texto, asi que encuentra igual a
 * "Mohicano " cuando la ficha se llama "MOHICANO".
 */
export function buscarPorNombreOAlias(
  nombre: string,
  proveedores: Proveedor[],
): Proveedor | undefined {
  const buscado = idDeProveedor(nombre)
  return proveedores.find(
    (p) =>
      idDeProveedor(p.nombre) === buscado ||
      p.id === buscado ||
      (p.alias ?? []).some((a) => idDeProveedor(a) === buscado),
  )
}

/**
 * Si se vuelve a crear un proveedor con un id que se borro a proposito (una
 * union de fichas, 10/11), la constancia ya no habla de este: sin sacarla,
 * la revision de lo que no sube lo trataria como borrado y lo sacaria de
 * los aparatos.
 */
export async function olvidarBorradoDeProveedor(id: string): Promise<void> {
  const clave = `proveedores/${id}`
  if (await db.borrados.get(clave)) await db.borrados.delete(clave)
}

/**
 * Devuelve el id del proveedor que se llama asi, creandolo si no esta.
 *
 * Es el unico lugar por donde se crea un proveedor a partir de un
 * nombre: lo usan el alta de Proveedores, el "+ Proveedor nuevo..." de
 * Productos y la importacion del Excel, que trae el proveedor por
 * nombre y va a pasar por aca varias decenas de veces.
 *
 * Que sea uno solo es lo que garantiza que los tres caminos lleguen al
 * mismo id para el mismo nombre. Si la importacion creara los suyos por
 * su cuenta, dejaria una segunda copia de cada proveedor que ya existe,
 * que es exactamente el lio que estamos limpiando.
 *
 * Busca primero por id --que ya es buscar por nombre, porque el id sale
 * del nombre-- y despues por el texto, para encontrar tambien a las
 * fichas viejas que todavia tienen un id al azar.
 */
export async function asegurarProveedor(nombreCrudo: string): Promise<string | null> {
  const nombre = nombreCrudo.trim()
  if (!nombre) return null

  const id = idDeProveedor(nombre)
  // Primero por id, que es lo barato. Si no esta, se recorren las
  // fichas: son algunas decenas, y ahi se miran los alias y los
  // nombres de las que todavia tienen un id al azar.
  const existente =
    (await db.proveedores.get(id)) ?? buscarPorNombreOAlias(nombre, await db.proveedores.toArray())
  if (existente) return existente.id

  await olvidarBorradoDeProveedor(id)
  await db.proveedores.add({
    id,
    nombre,
    contacto: null,
    notas: null,
    activo: true,
    creadoEn: Date.now(),
    actualizadoEn: Date.now(),
  })
  return id
}

/**
 * Agrupa por nombre (normalizado) los productos que todavia no tienen
 * proveedorId y crea un Proveedor por cada nombre distinto. Se usa la
 * primera vez que se siembra el catalogo en un dispositivo nuevo: la
 * migracion de Dexie (version 3) solo corre en dispositivos que ya
 * tenian datos, no cuando el catalogo se carga de cero desde el JSON.
 * No hace nada si ya existe algun proveedor (evita duplicar).
 */
export async function derivarProveedoresDesdeProductos(): Promise<number> {
  if ((await db.proveedores.count()) > 0) return 0

  const productos = await db.productos.toArray()
  const porNombre = new Map<string, Proveedor>()
  const ahora = Date.now()

  for (const p of productos) {
    const nombreCrudo = (p.proveedor ?? '').trim()
    if (!nombreCrudo) continue
    // Mismo criterio que la migracion: el id lo decide el nombre.
    const clave = idDeProveedor(nombreCrudo)
    let proveedor = porNombre.get(clave)
    if (!proveedor) {
      proveedor = {
        id: clave,
        nombre: nombreCrudo,
        contacto: null,
        notas: null,
        activo: true,
        creadoEn: ahora,
        actualizadoEn: ahora,
      }
      porNombre.set(clave, proveedor)
    }
    if (p.proveedorId !== proveedor.id) {
      await db.productos.update(p.codigo, { proveedorId: proveedor.id })
    }
  }

  if (porNombre.size > 0) await db.proveedores.bulkAdd([...porNombre.values()])
  return porNombre.size
}

/** Un producto archivado no deberia aparecer en listados ni en la busqueda de Caja. */
export function productoVisible(p: Producto): boolean {
  return p.archivado !== true
}

export async function leerAjuste(clave: string, porDefecto = ''): Promise<string> {
  const fila = await db.ajustes.get(clave)
  return fila?.valor ?? porDefecto
}

export async function guardarAjuste(clave: string, valor: string): Promise<void> {
  await db.ajustes.put({ clave, valor })
}
