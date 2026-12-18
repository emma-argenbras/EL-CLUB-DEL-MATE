import type { Arqueo, EntradaHistorial, Jornada, Movimiento, SolicitudCierre, Turno, Venta } from '../db/db'
import { resumirJornada, totalArqueo } from './calculos'
import { fechaLinda, hora24, plata } from './formato'
import { HORA_CAMBIO_DE_TURNO } from './turnoSegunHora'

/**
 * Rearmar en el servidor un turno que no llegó (20/11).
 *
 * El 03/11 y el 04/11 tres turnos de Gabriela quedaron en su aparato y
 * nunca subieron: sus ventas y sus egresos sí están, el turno no. Caja no
 * los muestra y falta con cuánto abrieron, el conteo del cierre y la
 * diferencia (ver «Lo que pasó el 07/11» en el README).
 *
 * Todo lo que hace falta para completarlos ya está en el servidor:
 * - La fecha, el horario y la hora de apertura: el renglón «creó» del
 *   historial («Turno del 2026-11-03 a la mañana»).
 * - El conteo del cierre, con sus billetes, y la hora: los renglones del
 *   historial de cuando se cerró.
 * - Con cuánto abrió: lo que se contó al cerrar el turno anterior. La
 *   cadena de caja cierra (lo revisó el soporte de Emmanuel): lo que queda
 *   en el cajón al cerrar es con lo que abre el turno que sigue.
 * - Las ventas y los egresos: tienen el id del turno.
 *
 * Se rearma con el MISMO id: si un día aparece el aparato que lo tiene y
 * lo sube, es el mismo turno y no queda repetido.
 *
 * Lo que no se sabe no se inventa: el motivo de la diferencia y el primer
 * conteo quedan vacíos, y si la caja no dio justa el cierre espera el
 * visto bueno como cualquier otro.
 *
 * Corregido el 30/11 (Bandeja Code, COD-003), después de que el 21/11 no
 * sirvió con los datos de verdad:
 * - Se lee del servidor, no del aparato: en un aparato con copias viejas
 *   aparecían 23 turnos «que faltaban», casi todos de esas copias.
 * - Esos tres turnos SÍ están en el servidor, a medias: un documento con
 *   su id y algunos campos (el conteo y la hora del cierre, el pedido de
 *   cierre) pero sin la fecha ni el horario. Pasa cuando un aparato manda
 *   una edición de un turno que el servidor no tiene: se guarda solo lo
 *   editado. Esos campos son lo más directo que hay y mandan sobre el
 *   historial; el turno se completa sobre ese mismo documento.
 * - El horario: si el historial no lo dice, sale de la hora de apertura o
 *   de cierre del turno antes que de la hora de las ventas (marcaba la
 *   tarde como mañana).
 * - Un turno que quedó con el pedido de cierre pendiente se rearma así,
 *   abierto y con su pedido, para que lo autorice el dueño como cualquier
 *   cierre tardío. Para la cadena, su conteo es el del pedido.
 */

export const MOTIVO_REARMADO = 'Turno rearmado: no había llegado al servidor'

export interface DatosParaRearmar {
  jornadas: Jornada[]
  ventas: Venta[]
  movimientos: Movimiento[]
  historial: EntradaHistorial[]
  /**
   * Los turnos que se borraron a propósito (tienen su constancia en
   * `borrados`, ver borrarJornada.ts): no se ofrecen para rearmar, sería
   * revivirlos (1/12, COD-019).
   */
  borrados?: Set<string>
}

export interface TurnoParaRearmar {
  id: string
  fecha: string
  turno: Turno
  /** El horario salió de la hora de las ventas, no del historial. */
  turnoPorLaHora: boolean
  vendedor: string | null
  ventas: number
  totalVendido: number
  efectivo: number
  /** Egresos de la caja chica y pases a caja grande del turno. */
  egresos: number
  /** De dónde sale el horario, en palabras. */
  deDondeElHorario: string
  /** Si ya hay un documento a medias de este turno en el servidor (se completa ese). */
  incompletoEnElServidor: boolean
  /** 'abierto' si queda con su pedido de cierre pendiente, para que lo autorice el dueño. */
  estado: 'cerrado' | 'abierto'
  solicitudCierre: SolicitudCierre | null
  /**
   * Lo del cierre que ya está en el documento a medias (el visto bueno, el
   * motivo de la diferencia, las notas): se conserva al completarlo.
   */
  loQueYaTenia: Partial<Pick<Jornada, 'cierreAutorizado' | 'motivoDiferencia' | 'primerConteo' | 'notas'>>
  cajaInicial: number | null
  arqueoApertura: Arqueo | null
  /** De dónde sale la caja inicial, en palabras. */
  deDondeAbre: string
  arqueoCierre: Arqueo | null
  /** De dónde sale el conteo del cierre, en palabras. */
  deDondeCierra: string
  horaApertura: string | null
  horaCierre: string | null
  notaCierre: string | null
  creadoEn: number | null
  /** Lo que tendría que haber dado el cierre, y la diferencia con lo contado. */
  esperado: number | null
  diferencia: number | null
  /**
   * Si el turno que sigue, ya en el servidor, abrió con lo que este contó
   * al cerrar. null si el que sigue también se rearma o no hay ninguno.
   */
  engancha: { con: string; abrio: number; cerro: number; igual: boolean } | null
  /** Por qué no se puede rearmar; null si se puede. */
  problema: string | null
  /**
   * Si ya hay en el servidor un turno de esa fecha y horario: su id. Sus
   * ventas no se rearman en otro turno, se pasan a ese (17/12, COD-049).
   */
  turnoDelServidor?: string | null
  /**
   * Cuántas de sus ventas ya parecen estar en ese turno del servidor: mismo
   * producto, cantidad y precio (la hora puede ser otra). Pasa cuando
   * alguien volvió a cargarlas a mano (17/12, COD-052).
   */
  copias?: number
}

const COMO_DICE_EL_HISTORIAL = /^Turno del (\d{4}-\d{2}-\d{2}) a la (mañana|tarde)$/

export const nombreDelTurno = (turno: Turno) => (turno === 'M' ? 'mañana' : 'tarde')
const elTurno = (fecha: string, turno: Turno) => `${fechaLinda(fecha).slice(0, 5)} ${nombreDelTurno(turno)}`

/**
 * «09:05», como guarda la hora la pantalla de Caja en el navegador. A mano
 * y no con toLocaleTimeString: según dónde corra, es-AR sale «09:05 a. m.».
 */
export function horaDelMomento(cuando: number): string {
  const d = new Date(cuando)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function esArqueo(valor: unknown): valor is Arqueo {
  if (!valor || typeof valor !== 'object') return false
  const billetes = (valor as { billetes?: unknown }).billetes
  return Boolean(billetes) && typeof billetes === 'object'
}

const copiar = (a: Arqueo): Arqueo => ({ billetes: { ...a.billetes }, monedas: a.monedas || 0 })

const orden = (j: Pick<Jornada, 'fecha' | 'turno'>) => `${j.fecha}|${j.turno}`

/** Lo último que el historial dice de un campo del turno. */
function ultimo(renglones: EntradaHistorial[], campo: string): EntradaHistorial | undefined {
  return renglones.filter((h) => h.accion === 'edito' && h.campo === campo).at(-1)
}

/**
 * Un turno completo: con su fecha y su horario. Los que no los tienen son
 * documentos a medias (ver arriba) y se tratan como turnos que faltan.
 */
export function esTurnoCompleto(j: Partial<Jornada>): boolean {
  return typeof j.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.fecha) && (j.turno === 'M' || j.turno === 'T')
}

export { hora24 } from './formato'

/** El día (yyyy-mm-dd, hora del aparato) de un momento en ms. */
function diaDelMomento(cuando: number): string {
  const d = new Date(cuando)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * La hora de una venta, solo si sirve para saber el horario del turno: si
 * la venta se cargó otro día que el de su fecha (la tarde anotada en el
 * cuaderno y cargada a la mañana siguiente), su hora es la de la carga y
 * no dice nada del turno (1/12, COD-020).
 */
export function horaQueSirve(v: Pick<Venta, 'fecha' | 'hora' | 'creadoEn'>): string | null {
  if (typeof v.creadoEn === 'number' && diaDelMomento(v.creadoEn) !== v.fecha) return null
  return hora24(v.hora)
}

const horarioPorLaHora = (hora: string): Turno => (Number(hora.split(':')[0]) < HORA_CAMBIO_DE_TURNO ? 'M' : 'T')
/** «sale de» + «el historial» → «sale del historial». */
export const saleDe = (deDonde: string) => (deDonde.startsWith('el ') ? `del ${deDonde.slice(3)}` : `de ${deDonde}`)

/**
 * Los turnos que tienen ventas en el servidor pero no están (o están a
 * medias), con lo que se puede reconstruir de cada uno, en el orden en que
 * pasaron.
 */
export function turnosParaRearmar(datos: DatosParaRearmar): TurnoParaRearmar[] {
  const completos = datos.jornadas.filter(esTurnoCompleto)
  const existentes = new Map(completos.map((j) => [j.id, j]))
  const aMedias = new Map(datos.jornadas.filter((j) => !esTurnoCompleto(j)).map((j) => [j.id, j as Partial<Jornada>]))
  const faltan = new Map<string, { ventas: Venta[]; movimientos: Movimiento[] }>()
  const borrados = datos.borrados ?? new Set<string>()
  for (const v of datos.ventas) {
    if (!v.jornadaId || existentes.has(v.jornadaId) || borrados.has(v.jornadaId)) continue
    const t = faltan.get(v.jornadaId) ?? { ventas: [], movimientos: [] }
    t.ventas.push(v)
    faltan.set(v.jornadaId, t)
  }
  // Uno a medias sin ventas también es un turno que no llegó.
  for (const id of aMedias.keys()) if (!faltan.has(id) && !borrados.has(id)) faltan.set(id, { ventas: [], movimientos: [] })
  if (faltan.size === 0) return []
  for (const m of datos.movimientos) {
    if (m.jornadaId && faltan.has(m.jornadaId)) faltan.get(m.jornadaId)!.movimientos.push(m)
  }

  // Primero lo que dice el servidor de cada uno, y después el historial.
  const armados: TurnoParaRearmar[] = []
  for (const [id, { ventas, movimientos }] of faltan) {
    const p = aMedias.get(id) ?? null
    const renglones = datos.historial
      .filter((h) => h.tabla === 'jornadas' && h.clave === id)
      .sort((a, b) => a.cuando - b.cuando)
    const creo = renglones.find((h) => h.accion === 'creo')
    const dice = creo ? COMO_DICE_EL_HISTORIAL.exec(creo.queEs) : null
    const clave = (v: Venta) => v.fecha + (horaQueSirve(v) ?? '99:99')
    const primera = [...ventas].sort((a, b) => clave(a).localeCompare(clave(b)))[0]
    const horaDeLasVentas = primera ? horaQueSirve(primera) : null
    const fecha = (typeof p?.fecha === 'string' && p.fecha) || dice?.[1] || primera?.fecha || ''

    const cierre = ultimo(renglones, 'arqueoCierre')
    const cerro = renglones.filter((h) => h.accion === 'edito' && h.campo === 'estado' && h.valorNuevo === 'cerrado').at(-1)
    const horaApertura = hora24(p?.horaApertura) ?? (creo ? horaDelMomento(creo.cuando) : null)
    const horaCierre =
      hora24(p?.horaCierre) ?? (cerro ? horaDelMomento(cerro.cuando) : cierre ? horaDelMomento(cierre.cuando) : null)

    // El horario: lo que dice el servidor, lo corregido, lo que dice el
    // historial, y recién después las horas.
    const corregido = ultimo(renglones, 'turno')?.valorNuevo
    let turno: Turno
    let deDondeElHorario: string
    if (p?.turno === 'M' || p?.turno === 'T') {
      turno = p.turno
      deDondeElHorario = 'el turno en el servidor'
    } else if (corregido === 'M' || corregido === 'T') {
      turno = corregido
      deDondeElHorario = 'la corrección del historial'
    } else if (dice) {
      turno = dice[2] === 'mañana' ? 'M' : 'T'
      deDondeElHorario = 'el historial'
    } else if (horaApertura) {
      turno = horarioPorLaHora(horaApertura)
      deDondeElHorario = `la hora de apertura (${horaApertura}): el historial no lo tiene`
    } else if (horaCierre) {
      turno = horarioPorLaHora(horaCierre)
      deDondeElHorario = `la hora del cierre (${horaCierre}): el historial no lo tiene`
    } else if (horaDeLasVentas) {
      turno = horarioPorLaHora(horaDeLasVentas)
      deDondeElHorario = 'la hora de las ventas: el historial no lo tiene'
    } else {
      // Sin ninguna hora que sirva: lo decide el orden del día, si se puede.
      // Si no, no se rearma (ver abajo).
      turno = 'M'
      deDondeElHorario = ''
    }

    const vendedorCorregido = ultimo(renglones, 'vendedor')?.valorNuevo
    const nota = ultimo(renglones, 'notaCierre')?.valorNuevo
    const cajaCorregida = ultimo(renglones, 'cajaInicial')?.valorNuevo
    const aperturaCorregida = ultimo(renglones, 'arqueoApertura')?.valorNuevo
    const resumen = resumirJornada(0, ventas, movimientos)

    // Lo del servidor manda sobre el historial.
    const cajaDelServidor = typeof p?.cajaInicial === 'number' ? p.cajaInicial : null
    const aperturaDelServidor = esArqueo(p?.arqueoApertura) ? p!.arqueoApertura! : null
    const cierreDelServidor = esArqueo(p?.arqueoCierre) ? p!.arqueoCierre! : null
    const pedido =
      p?.solicitudCierre && p.solicitudCierre.estado === 'pendiente' && esArqueo(p.solicitudCierre.arqueo) ? p.solicitudCierre : null
    const cierreDelHistorial = cierre && esArqueo(cierre.valorNuevo) ? cierre.valorNuevo : null
    // Con un pedido de cierre pendiente y sin cierre, queda abierto con su pedido.
    const quedaConElPedido = !cierreDelServidor && !cierreDelHistorial && pedido !== null

    armados.push({
      id,
      fecha,
      turno,
      turnoPorLaHora: !(p?.turno === 'M' || p?.turno === 'T') && corregido !== 'M' && corregido !== 'T' && !dice,
      deDondeElHorario,
      incompletoEnElServidor: p !== null,
      estado: quedaConElPedido ? 'abierto' : 'cerrado',
      solicitudCierre: quedaConElPedido ? { ...pedido!, arqueo: copiar(pedido!.arqueo) } : null,
      loQueYaTenia: Object.fromEntries(
        (['cierreAutorizado', 'motivoDiferencia', 'primerConteo', 'notas'] as const)
          .filter((campo) => p?.[campo] !== undefined && p?.[campo] !== null && !(quedaConElPedido && campo !== 'notas'))
          .map((campo) => [campo, p![campo]]),
      ),
      vendedor:
        typeof p?.vendedor === 'string' && p.vendedor
          ? p.vendedor
          : typeof vendedorCorregido === 'string'
            ? vendedorCorregido
            : (ventas.find((v) => v.vendedor)?.vendedor ?? creo?.quienNombre ?? pedido?.porNombre ?? null),
      ventas: ventas.length,
      totalVendido: resumen.totalVentas,
      efectivo: resumen.efectivo,
      egresos: resumen.egresosCaja + resumen.aCajaGrande,
      cajaInicial:
        cajaDelServidor ??
        (aperturaDelServidor
          ? totalArqueo(aperturaDelServidor)
          : typeof cajaCorregida === 'number'
            ? cajaCorregida
            : esArqueo(aperturaCorregida)
              ? totalArqueo(aperturaCorregida)
              : null),
      arqueoApertura: aperturaDelServidor ? copiar(aperturaDelServidor) : esArqueo(aperturaCorregida) ? copiar(aperturaCorregida) : null,
      deDondeAbre:
        cajaDelServidor !== null || aperturaDelServidor
          ? 'lo que ya está en el servidor de este turno'
          : typeof cajaCorregida === 'number' || esArqueo(aperturaCorregida)
            ? 'lo que se corrigió en el turno, según el historial'
            : '',
      arqueoCierre: cierreDelServidor
        ? copiar(cierreDelServidor)
        : cierreDelHistorial
          ? copiar(cierreDelHistorial)
          : quedaConElPedido
            ? copiar(pedido!.arqueo)
            : null,
      deDondeCierra: cierreDelServidor
        ? 'el conteo del cierre que ya está en el servidor'
        : cierreDelHistorial
          ? `el conteo del cierre, del historial (${cierre!.quienNombre}, ${fechaLinda(fecha).slice(0, 5)} a las ${horaDelMomento(cierre!.cuando)})`
          : quedaConElPedido
            ? `el conteo del pedido de cierre que está en el servidor (${pedido!.porNombre}: «${pedido!.motivo}»). Queda abierto, con ese pedido, para que lo autorice el dueño`
            : '',
      horaApertura,
      horaCierre: quedaConElPedido ? null : horaCierre,
      notaCierre:
        typeof p?.notaCierre === 'string' && p.notaCierre.trim()
          ? p.notaCierre
          : typeof nota === 'string' && nota.trim()
            ? nota
            : null,
      creadoEn: typeof p?.creadoEn === 'number' ? p.creadoEn : (creo?.cuando ?? null),
      esperado: null,
      diferencia: null,
      engancha: null,
      problema: fecha ? null : 'No se sabe de qué día es: no tiene ventas, ni fecha en el servidor, ni historial.',
    })
  }

  // Dos que faltan del mismo día, los dos con el horario sacado de las
  // horas, que quedaron en el mismo horario: el que arrancó antes es la
  // mañana y el otro la tarde (así marcaba la tarde como mañana).
  const porLasHoras = (t: TurnoParaRearmar) => t.turnoPorLaHora
  const momentoDe = new Map(
    armados.map((t) => {
      const ventas = datos.ventas
        .filter((v) => v.jornadaId === t.id)
        .map(horaQueSirve)
        .filter((h): h is string => h !== null)
        .sort()
      const momento = t.horaApertura ?? ventas[0] ?? t.horaCierre
      return [t.id, momento ?? '99:99'] as const
    }),
  )
  // El que cerró antes del cambio de turno es la mañana, aunque sus horas
  // digan otra cosa (1/12, COD-020).
  const cerroDeManana = (t: TurnoParaRearmar) => t.horaCierre !== null && horarioPorLaHora(t.horaCierre) === 'M'
  /** Cuánto contó al cerrar (o en su pedido de cierre). */
  const contoAlCerrar = (t: TurnoParaRearmar) => (t.arqueoCierre ? totalArqueo(t.arqueoCierre) : null)
  const delDia = new Map<string, TurnoParaRearmar[]>()
  for (const t of armados) if (t.fecha && !t.problema) delDia.set(t.fecha, [...(delDia.get(t.fecha) ?? []), t])
  for (const [fecha, lista] of delDia) {
    if (lista.length !== 2 || lista[0].turno !== lista[1].turno || !lista.some(porLasHoras)) continue
    const libre = (turno: Turno) => !completos.some((j) => j.fecha === fecha && j.turno === turno)
    if (!libre('M') || !libre('T')) continue
    let [antes, despues] = [...lista].sort(
      (a, b) =>
        Number(cerroDeManana(b)) - Number(cerroDeManana(a)) || momentoDe.get(a.id)!.localeCompare(momentoDe.get(b.id)!),
    )
    let porque: 'cierre' | 'horas' | 'caja' | null =
      cerroDeManana(antes) !== cerroDeManana(despues)
        ? 'cierre'
        : momentoDe.get(antes.id) !== momentoDe.get(despues.id)
          ? 'horas'
          : null
    // El control de la caja: lo que contó al cerrar la tarde es con lo que
    // abrió el turno siguiente que ya está. Si con este orden no engancha y
    // al revés sí, va al revés (salvo que lo diga la hora del cierre).
    const siguiente = completos
      .filter((j) => orden(j) > orden({ fecha, turno: 'T' }))
      .sort((a, b) => orden(a).localeCompare(orden(b)))[0]
    if (siguiente && porque !== 'cierre') {
      const engancha = (t: TurnoParaRearmar) => {
        const conto = contoAlCerrar(t)
        return conto !== null && Math.abs(conto - siguiente.cajaInicial) < 1
      }
      if (!engancha(despues) && engancha(antes)) {
        ;[antes, despues] = [despues, antes]
        porque = 'caja'
      } else if (porque === null && engancha(despues)) {
        porque = 'caja'
      }
    }
    if (porque === null) continue
    for (const [t, turno] of [[antes, 'M'], [despues, 'T']] as const) {
      if (t.turno === turno && t.deDondeElHorario) continue
      if (!porLasHoras(t)) continue
      t.turno = turno
      t.deDondeElHorario =
        porque === 'cierre'
          ? `el orden del día: faltan los dos turnos del ${fechaLinda(fecha).slice(0, 5)} y ${turno === 'M' ? 'este cerró a la mañana' : 'el otro cerró a la mañana'}`
          : porque === 'caja'
            ? `la caja: faltan los dos turnos del ${fechaLinda(fecha).slice(0, 5)} y así engancha con el ${elTurno(siguiente!.fecha, siguiente!.turno)}`
            : `el orden del día: faltan los dos turnos del ${fechaLinda(fecha).slice(0, 5)} y este arrancó ${turno === 'M' ? 'primero' : 'después'}`
    }
  }

  // Sin ninguna hora que sirva y sin el orden del día, no se sabe el horario.
  for (const t of armados) {
    if (!t.problema && t.fecha && !t.deDondeElHorario) {
      t.problema = 'No se sabe si fue a la mañana o a la tarde: no tiene horas que sirvan (sus ventas se cargaron otro día). Hay que mirarlo con Claude.'
    }
  }

  // Dos que faltan no pueden quedar en el mismo día y horario.
  const porMomento = new Map<string, TurnoParaRearmar[]>()
  for (const t of armados) {
    if (t.problema) continue
    const lista = porMomento.get(orden(t)) ?? []
    lista.push(t)
    porMomento.set(orden(t), lista)
  }
  for (const lista of porMomento.values()) {
    if (lista.length < 2) continue
    for (const t of lista) {
      t.problema = `Hay ${lista.length} turnos que faltan que quedarían como el ${elTurno(t.fecha, t.turno)}: hay que mirarlos con Claude.`
    }
  }

  // Después, la cadena: con lo que cerró el anterior abre este, y con lo
  // que cerró este abrió el siguiente. En orden, porque dos seguidos que
  // faltan se apoyan uno en el otro.
  armados.sort((a, b) => orden(a).localeCompare(orden(b)))
  const ocupados = new Map(completos.map((j) => [orden(j), j]))
  type Eslabon = { fecha: string; turno: Turno; rearmado?: TurnoParaRearmar; jornada?: Jornada }
  const cadena: Eslabon[] = [
    ...completos.map((j): Eslabon => ({ fecha: j.fecha, turno: j.turno, jornada: j })),
    ...armados.filter((t) => t.fecha).map((t): Eslabon => ({ fecha: t.fecha, turno: t.turno, rearmado: t })),
  ].sort((a, b) => orden(a).localeCompare(orden(b)) || (a.rearmado ? 1 : 0) - (b.rearmado ? 1 : 0))

  for (const t of armados) {
    if (t.problema) continue
    const repetido = ocupados.get(orden(t))
    if (repetido) {
      t.problema = `Ya hay un turno del ${elTurno(t.fecha, t.turno)} en el servidor: sus ventas habría que pasarlas a ese, no armar otro.`
      t.turnoDelServidor = repetido.id
      t.copias = parecenCopias(
        faltan.get(t.id)?.ventas ?? [],
        datos.ventas.filter((v) => v.jornadaId === repetido.id),
      ).length
      continue
    }
    const pos = cadena.findIndex((e) => e.rearmado === t)
    const anterior = cadena[pos - 1]
    const siguiente = cadena[pos + 1]
    if (t.cajaInicial === null && anterior) {
      const cierreAnterior = anterior.jornada?.estado === 'cerrado' ? anterior.jornada.arqueoCierre : anterior.rearmado?.arqueoCierre
      if (cierreAnterior) {
        t.cajaInicial = totalArqueo(cierreAnterior)
        t.arqueoApertura = copiar(cierreAnterior)
        t.deDondeAbre = `lo que se contó al cerrar el turno anterior (${elTurno(anterior.fecha, anterior.turno)}${anterior.rearmado ? ', que también se rearma' : ''})`
      }
    }
    if (t.arqueoCierre === null && siguiente?.jornada?.arqueoApertura) {
      t.arqueoCierre = copiar(siguiente.jornada.arqueoApertura)
      t.deDondeCierra = `lo que se contó al abrir el turno siguiente (${elTurno(siguiente.fecha, siguiente.turno)}): el historial no tiene el conteo del cierre`
    }

    if (t.cajaInicial === null) {
      t.problema = 'No se sabe con cuánto abrió: el turno anterior no tiene el conteo del cierre.'
      continue
    }
    if (t.arqueoCierre === null) {
      t.problema = 'No se sabe cuánto se contó al cerrar: no está en el historial ni en la apertura del turno siguiente.'
      continue
    }
    const cerro = totalArqueo(t.arqueoCierre)
    t.esperado = t.cajaInicial + t.efectivo - t.egresos
    t.diferencia = cerro - t.esperado
    if (siguiente?.jornada) {
      t.engancha = {
        con: elTurno(siguiente.fecha, siguiente.turno),
        abrio: siguiente.jornada.cajaInicial,
        cerro,
        igual: Math.abs(siguiente.jornada.cajaInicial - cerro) < 1,
      }
    }
  }
  return armados
}

/**
 * El turno tal como se guarda, con el mismo id que tenía en el aparato. Si
 * quedó con su pedido de cierre pendiente, se guarda abierto y con el
 * pedido: lo cierra el dueño al autorizarlo, como cualquier cierre tardío.
 */
export function jornadaRearmada(t: TurnoParaRearmar, hoy: string): Jornada {
  if (t.problema || t.cajaInicial === null || !t.arqueoCierre) throw new Error(t.problema ?? 'Al turno le falta algo para rearmarlo.')
  const conPedido = t.estado === 'abierto' && t.solicitudCierre !== null
  return {
    id: t.id,
    fecha: t.fecha,
    turno: t.turno,
    estado: conPedido ? 'abierto' : 'cerrado',
    vendedor: t.vendedor,
    cajaInicial: t.cajaInicial,
    horaApertura: t.horaApertura,
    // Con el pedido pendiente ya viene sin hora de cierre.
    horaCierre: t.horaCierre,
    arqueoApertura: t.arqueoApertura,
    arqueoCierre: conPedido ? null : t.arqueoCierre,
    notaCierre: t.notaCierre,
    // El servidor no deja crear un turno con el visto bueno puesto. Si la
    // caja no dio justa, espera el del dueño como cualquier cierre. Si el
    // documento a medias ya lo tenía, se conserva (ahí no es crear).
    motivoDiferencia: t.loQueYaTenia.motivoDiferencia ?? null,
    primerConteo: t.loQueYaTenia.primerConteo ?? null,
    cierreAutorizado: t.loQueYaTenia.cierreAutorizado ?? null,
    solicitudCierre: conPedido ? t.solicitudCierre : null,
    notas:
      (t.loQueYaTenia.notas ? `${t.loQueYaTenia.notas}\n` : '') +
      `Rearmado el ${fechaLinda(hoy)}: no había llegado al servidor. El horario sale ${saleDe(t.deDondeElHorario)}. ` +
      `Con cuánto abrió sale de ${t.deDondeAbre}; el cierre, de ${t.deDondeCierra}.`,
    ...(t.creadoEn ? { creadoEn: t.creadoEn } : {}),
  }
}

/** La pregunta antes de escribir: cuántos turnos y cuáles. */
export function textoDeConfirmacion(turnos: TurnoParaRearmar[]): string {
  const listos = turnos.filter((t) => !t.problema)
  const cuales = listos
    .map(
      (t) =>
        `• ${elTurno(t.fecha, t.turno)}${t.vendedor ? ` (${t.vendedor})` : ''}` +
        (t.estado === 'abierto' ? ': queda abierto con su pedido de cierre, para que lo autorice el dueño' : ': cerrado') +
        (t.incompletoEnElServidor ? ' (se completa el que está a medias en el servidor)' : ''),
    )
    .join('\n')
  return (
    `Se van a rearmar ${listos.length} ${listos.length === 1 ? 'turno' : 'turnos'} en el servidor, con su caja inicial y su conteo del cierre:\n${cuales}\n\n` +
    `Las ventas y los egresos no se tocan. Queda en el historial con el motivo «${MOTIVO_REARMADO}». ¿Seguir?`
  )
}

/** El motivo con que queda en el historial pasar las ventas al turno que ya está en el servidor (COD-049). */
export function motivoDelPase(t: Pick<TurnoParaRearmar, 'fecha' | 'turno'>): string {
  return `Ventas del turno que no llegó (${elTurno(t.fecha, t.turno)}) pasadas al turno que ya está en el servidor`
}

/**
 * Las ventas de `origen` que ya parecen estar en `destino`: mismo producto,
 * cantidad y precio, la hora puede ser otra (17/12, COD-052). Cada una de
 * destino empareja con una sola de origen: dos iguales en origen y una en
 * destino son una copia, no dos.
 */
export function parecenCopias(origen: Venta[], destino: Venta[]): Venta[] {
  const clave = (v: Venta) => `${v.codigo}|${v.cantidad}|${v.precioUnitario}`
  const quedan = new Map<string, number>()
  for (const v of destino) quedan.set(clave(v), (quedan.get(clave(v)) ?? 0) + 1)
  const copias: Venta[] = []
  for (const v of origen) {
    const n = quedan.get(clave(v)) ?? 0
    if (n === 0) continue
    quedan.set(clave(v), n - 1)
    copias.push(v)
  }
  return copias
}

/** Lo que queda en la constancia cuando un dueño dice que son copias (COD-052). */
export function motivoDeCopias(t: Pick<TurnoParaRearmar, 'fecha' | 'turno'>): string {
  return `Ventas del turno que no llegó (${elTurno(t.fecha, t.turno)}) que ya estaban en el turno del servidor: son copias, no se pasan`
}

/** La pregunta antes de marcarlas como copias. */
export function preguntaDeCopias(t: Pick<TurnoParaRearmar, 'fecha' | 'turno' | 'ventas'>): string {
  const cuantas = t.ventas === 1 ? 'la venta' : `las ${t.ventas} ventas`
  return (
    `Vas a dejar constancia de que ${cuantas} del turno del ${elTurno(t.fecha, t.turno)} que no llegó ya estaban en el turno del servidor: son copias.\n\n` +
    `No se pasa ni se borra nada: el turno sale de esta lista y el del servidor queda como está. ` +
    `Las ventas sin turno siguen contando en Reportes por su fecha: si son copias, ese mes las cuenta dos veces, y sacarlas de ahí es borrarlas, que es aparte.\n\n` +
    `Queda el motivo «${motivoDeCopias(t)}». ¿Son copias?`
  )
}

/** La pregunta antes de pasarlas: cuántas, a qué turno, y qué cambia en su cierre. */
export function preguntaDelPase(
  t: Pick<TurnoParaRearmar, 'fecha' | 'turno' | 'ventas' | 'totalVendido' | 'efectivo' | 'egresos' | 'copias'>,
  destino: { estado: string } | null,
): string {
  const cuantas = t.ventas === 1 ? '1 venta' : `${t.ventas} ventas`
  const egresos = t.egresos > 0 ? ` y sus egresos (${plata(t.egresos)})` : ''
  const cierre =
    destino?.estado === 'cerrado'
      ? `Ese turno ya está cerrado: lo que tendría que haber dado sube ${plata(t.efectivo)} (lo cobrado en efectivo en estas ventas), así que su diferencia de caja se vuelve a calcular. Si esa plata ya estaba en el cajón cuando se contó, la diferencia mejora.`
      : 'Ese turno sigue abierto: su efectivo esperado suma lo de estas ventas.'
  const ojo = t.copias
    ? `OJO: ${t.copias === t.ventas ? (t.ventas === 1 ? 'esta venta ya parece estar' : `estas ${t.ventas} ventas ya parecen estar`) : `${t.copias} de estas ventas ya parecen estar`} en ese turno (mismo producto, cantidad y precio). Puede que sean copias: si lo son, no las pases, tocá «Son copias: no pasarlas».\n\n`
    : ''
  return (
    ojo +
    `Vas a pasar ${cuantas} por ${plata(t.totalVendido)}${egresos} al turno del ${elTurno(t.fecha, t.turno)} que ya está en el servidor.\n\n` +
    `${cierre}\n\nNo se crea ningún turno nuevo. Queda en el historial con el motivo «${motivoDelPase(t)}». ¿Pasarlas?`
  )
}


/** Un pase hecho (COD-049), armado del historial, para poder deshacerlo (COD-052). */
export interface PaseHecho {
  /** El turno que no llegó. */
  origen: string
  /** El turno del servidor al que se pasaron. */
  destino: string
  motivo: string
  cuando: number
  quien: string | null
  /** Las que siguen en el turno del servidor: las que se pueden volver. */
  ventas: string[]
  movimientos: string[]
}

const ES_UN_PASE = /^Ventas del turno que no llegó \(.+\) pasadas al turno que ya está en el servidor$/

/**
 * Los pases hechos que todavía se pueden deshacer: los renglones del
 * historial con el motivo del pase, agrupados por turno de origen y de
 * destino, con lo que todavía está en el de destino (`dondeEstan`: el turno
 * de cada venta y movimiento hoy). Uno ya deshecho no aparece, porque sus
 * ventas ya no están ahí.
 */
export function pasesHechos(
  historial: EntradaHistorial[],
  dondeEstan: { ventas: Map<string, string | null | undefined>; movimientos: Map<string, string | null | undefined> },
): PaseHecho[] {
  const pases = new Map<string, PaseHecho>()
  for (const h of historial) {
    if (h.campo !== 'jornadaId' || (h.tabla !== 'ventas' && h.tabla !== 'movimientos')) continue
    if (!h.motivo || !ES_UN_PASE.test(h.motivo)) continue
    const origen = String(h.valorAnterior ?? '')
    const destino = String(h.valorNuevo ?? '')
    if (!origen || !destino) continue
    const k = `${origen}|${destino}`
    const p = pases.get(k) ?? { origen, destino, motivo: h.motivo, cuando: h.cuando, quien: h.quien ?? null, ventas: [], movimientos: [] }
    p.cuando = Math.max(p.cuando, h.cuando)
    const hoyEsta = h.tabla === 'ventas' ? dondeEstan.ventas.get(h.clave) : dondeEstan.movimientos.get(h.clave)
    const lista = h.tabla === 'ventas' ? p.ventas : p.movimientos
    if (hoyEsta === destino && !lista.includes(h.clave)) lista.push(h.clave)
    pases.set(k, p)
  }
  return [...pases.values()]
    .filter((p) => p.ventas.length + p.movimientos.length > 0)
    .map((p) => ({ ...p, ventas: p.ventas.sort(), movimientos: p.movimientos.sort() }))
    .sort((a, b) => b.cuando - a.cuando)
}

/** El motivo del historial al deshacer un pase. */
export function motivoDeDeshacer(p: Pick<PaseHecho, 'motivo'>): string {
  return `Se deshace el pase: ${p.motivo.charAt(0).toLowerCase()}${p.motivo.slice(1)}`
}

/** La pregunta antes de deshacerlo: cuántas, y qué cambia. */
export function preguntaDeDeshacer(p: Pick<PaseHecho, 'motivo' | 'ventas' | 'movimientos'>, destino: { estado: string } | null): string {
  const cuantas = p.ventas.length === 1 ? '1 venta' : `${p.ventas.length} ventas`
  const egresos = p.movimientos.length > 0 ? ` y ${p.movimientos.length === 1 ? '1 egreso' : `${p.movimientos.length} egresos`}` : ''
  const cierre =
    destino?.estado === 'cerrado'
      ? 'Ese turno sigue cerrado, con su hora de cierre: deja de contarlas y su diferencia se vuelve a calcular.'
      : 'Ese turno deja de contarlas.'
  return (
    `Vas a deshacer el pase: ${cuantas}${egresos} vuelven al turno que no llegó, como estaban antes.\n\n${cierre} No se reabre nada.\n\n` +
    `Vuelven a aparecer en «Turnos que no llegaron al servidor»: si son copias, ahí está «Son copias: no pasarlas». ` +
    `Las ventas sin turno siguen contando en Reportes por su fecha.\n\n` +
    `Queda en el historial con el motivo «${motivoDeDeshacer(p)}». ¿Deshacer el pase?`
  )
}
