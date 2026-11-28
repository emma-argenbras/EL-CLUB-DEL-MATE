/**
 * El control automático del negocio, calculado una sola vez para toda la
 * app (28/11, COD-011).
 *
 * Con la sesión de la empleada, la PC del local iba lenta en todo y en el
 * local volvían al Excel. Una de las causas: el control automático (los 29
 * controles del Panel, la campana y «Mi día») lo corría cada pantalla por
 * su cuenta, y la campana está en todas. Cada vez que cambiaba algo —una
 * venta, el stock, cada tanda que bajaba del servidor— cada una volvía a
 * leer los 1.400 productos, todos los turnos, las ventas del mes y dos meses
 * de gastos, y a recalcular todo, adentro del dibujado de la pantalla. Y
 * también cada vez que cambiaba el estado de la nube, aunque los datos
 * fueran los mismos. Medido con una base del tamaño de la del local y una
 * PC común: casi 11 segundos de navegador trabado en 38.
 *
 * Ahora:
 * - Se calcula una vez y lo comparten todas las pantallas.
 * - Una ráfaga de cambios es una sola lectura: espera a que se calme
 *   (`espera`), pero nunca deja pasar más de `maximo` sin actualizar.
 * - Los cambios en tablas que el control no mira (el historial, por
 *   ejemplo) no lo despiertan.
 * - Del estado de la nube, solo lo que el control usa.
 * - Se calcula fuera del dibujado de la pantalla.
 */

export interface Programador {
  pedir(): void
  /** Corre ya lo pedido, sin esperar. */
  ahora(): void
  cancelar(): void
}

export interface Reloj {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (id: unknown) => void
  ahora: () => number
}

const relojDeVerdad: Reloj = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  ahora: () => Date.now(),
}

/**
 * Junta pedidos: corre `tarea` cuando pasan `espera` ms sin pedidos nuevos,
 * y nunca deja pasar más de `maximo` ms desde el primer pedido sin correrla.
 */
export function juntarPedidos(tarea: () => void, espera: number, maximo: number, reloj: Reloj = relojDeVerdad): Programador {
  let temporizador: unknown = null
  let primerPedido: number | null = null

  const correr = () => {
    if (temporizador !== null) reloj.clearTimeout(temporizador)
    temporizador = null
    primerPedido = null
    tarea()
  }

  return {
    pedir() {
      const ahora = reloj.ahora()
      if (primerPedido === null) primerPedido = ahora
      if (temporizador !== null) reloj.clearTimeout(temporizador)
      const resta = Math.max(0, Math.min(espera, primerPedido + maximo - ahora))
      temporizador = reloj.setTimeout(correr, resta)
    },
    ahora: correr,
    cancelar() {
      if (temporizador !== null) reloj.clearTimeout(temporizador)
      temporizador = null
      primerPedido = null
    },
  }
}

/**
 * Avisa cuando cambia el día (lo mira cada `cada` ms). Devuelve cómo dejar
 * de mirar.
 */
export function alCambiarElDia(
  alCambiar: () => void,
  { hoy = () => new Date().toDateString(), cada = 60_000, reloj = relojDeVerdad }: { hoy?: () => string; cada?: number; reloj?: Reloj } = {},
): () => void {
  let antes = hoy()
  let temporizador: unknown = null
  const mirar = () => {
    const ahora = hoy()
    if (ahora !== antes) {
      antes = ahora
      alCambiar()
    }
    temporizador = reloj.setTimeout(mirar, cada)
  }
  temporizador = reloj.setTimeout(mirar, cada)
  return () => {
    if (temporizador !== null) reloj.clearTimeout(temporizador)
    temporizador = null
  }
}

/**
 * Si un cambio de la base toca alguna de esas tablas. Las claves que manda
 * Dexie son `idb://<base>/<tabla>/<índice>`.
 */
export function tocaLasTablas(partes: Record<string, unknown>, base: string, tablas: readonly string[]): boolean {
  return Object.keys(partes).some((clave) => tablas.some((t) => clave.startsWith(`idb://${base}/${t}/`)))
}

export interface FuenteDeLaAuditoria<L, R> {
  /** Lee de la base lo que el control necesita. */
  leer: () => Promise<L>
  /** Corre los controles con lo leído (y lo que haga falta del momento). */
  calcular: (leidos: L) => R
  /** Avisa cuando cambian los datos que mira el control. Devuelve cómo dejar de escuchar. */
  escucharDatos: (alCambiar: () => void) => () => void
  /** Avisa cuando cambia algo que el control usa sin estar en la base (el estado de la nube). */
  escucharOtros: (alCambiar: () => void) => () => void
}

export interface AuditoriaCompartida<R> {
  suscribir: (oyente: () => void) => () => void
  obtener: () => R | undefined
  /** Vuelve a leer ya, sin esperar (después de posponer un aviso, por ejemplo). */
  refrescarYa: () => void
}

export function crearAuditoriaCompartida<L, R>(
  fuente: FuenteDeLaAuditoria<L, R>,
  { espera, maximo, reloj = relojDeVerdad }: { espera: number; maximo: number; reloj?: Reloj },
): AuditoriaCompartida<R> {
  let leidos: L | undefined
  let resultado: R | undefined
  const oyentes = new Set<() => void>()
  let dejarDeEscuchar: (() => void)[] = []
  let leyendo = false
  let releerAlTerminar = false

  const avisar = () => {
    for (const oyente of [...oyentes]) oyente()
  }

  const recalcular = () => {
    if (leidos === undefined) return
    resultado = fuente.calcular(leidos)
    avisar()
  }

  // Una lectura por vez: lo que cambie mientras se lee pide otra al terminar.
  const releer = async () => {
    if (leyendo) {
      releerAlTerminar = true
      return
    }
    leyendo = true
    try {
      leidos = await fuente.leer()
      recalcular()
    } finally {
      leyendo = false
      if (releerAlTerminar) {
        releerAlTerminar = false
        lectura.pedir()
      }
    }
  }

  const lectura = juntarPedidos(() => void releer(), espera, maximo, reloj)
  const calculo = juntarPedidos(recalcular, espera, maximo, reloj)

  return {
    suscribir(oyente) {
      oyentes.add(oyente)
      if (oyentes.size === 1) {
        dejarDeEscuchar = [fuente.escucharDatos(() => lectura.pedir()), fuente.escucharOtros(() => calculo.pedir())]
        void releer()
      }
      return () => {
        oyentes.delete(oyente)
        if (oyentes.size === 0) {
          for (const dejar of dejarDeEscuchar) dejar()
          dejarDeEscuchar = []
          lectura.cancelar()
          calculo.cancelar()
        }
      }
    },
    obtener: () => resultado,
    refrescarYa: () => lectura.ahora(),
  }
}
