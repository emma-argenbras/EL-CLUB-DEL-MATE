import { describe, expect, it } from 'vitest'

// La hora del local, pase lo que pase donde corra la prueba.
process.env.TZ = 'America/Argentina/Cordoba'

import type { Arqueo, EntradaHistorial, Jornada, Movimiento, Venta } from '../db/db'
import { totalArqueo } from './calculos'
import {
  esTurnoCompleto,
  hora24,
  horaQueSirve,
  jornadaRearmada,
  MOTIVO_REARMADO,
  motivoDeCopias,
  motivoDeDeshacer,
  motivoDelPase,
  parecenCopias,
  pasesHechos,
  preguntaDeCopias,
  preguntaDeDeshacer,
  preguntaDelPase,
  textoDeConfirmacion,
  turnosParaRearmar,
  type DatosParaRearmar,
} from './rearmarTurnos'

// Montos inventados. El caso, como el real: faltan el 03/11 mañana, el
// 03/11 tarde y el 04/11 tarde; están el 02/11 tarde, el 04/11 mañana y
// el 05/11 mañana.
const arqueo = (billetes: Record<string, number>, monedas = 0): Arqueo => ({ billetes, monedas })
const CIERRA_02T = arqueo({ '10000': 3 }) // 30.000
const CIERRA_03M = arqueo({ '10000': 3, '1000': 4 }) // 34.000
const CIERRA_03T = arqueo({ '10000': 4 }, 50) // 40.050
const CIERRA_04M = arqueo({ '10000': 2, '1000': 5 }) // 25.000
const CIERRA_04T = arqueo({ '10000': 2, '2000': 1 }) // 22.000

const jornada = (id: string, fecha: string, turno: 'M' | 'T', abre: Arqueo | null, cierra: Arqueo | null): Jornada => ({
  id, fecha, turno, estado: 'cerrado', vendedor: 'Sandra', cajaInicial: totalArqueo(abre), horaApertura: '09:00',
  horaCierre: '13:00', arqueoApertura: abre, arqueoCierre: cierra, notas: null,
})
const venta = (id: string, jornadaId: string, fecha: string, total: number, medioPago: Venta['medioPago'] = 'EFECTIVO', hora = '10:00'): Venta => ({
  id, jornadaId, fecha, hora, codigo: 'TM015', descripcion: 'MATE', cantidad: 1, precioUnitario: total,
  costoUnitario: null, medioPago, total, vendedor: 'Gabriela',
})
const egreso = (id: string, jornadaId: string, monto: number): Movimiento => ({
  id, fecha: '2026-11-03', tipo: 'EGRESO_CAJA', concepto: 'Bolsas', monto, categoria: 'OTROS', jornadaId, esVariable: true,
})
/** Un momento de ese día, en la hora del local. */
const a = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00`).getTime()
let n = 0
const renglon = (clave: string, accion: EntradaHistorial['accion'], cuando: number, extra: Partial<EntradaHistorial> = {}): EntradaHistorial => ({
  id: `h${n++}`, tabla: 'jornadas', clave, accion, queEs: '', campo: null, valorAnterior: null, valorNuevo: null,
  quien: 'gabi@prueba.test', quienNombre: 'Gabriela', quienRol: 'empleado', cuando, motivo: null, ...extra,
})
/** Lo que el historial guarda de un turno que se abrió y se cerró con conteo. */
const historialDe = (clave: string, fecha: string, turno: 'mañana' | 'tarde', abre: string, cierra: string, conteo: Arqueo) => [
  renglon(clave, 'creo', a(fecha, abre), { queEs: `Turno del ${fecha} a la ${turno}` }),
  renglon(clave, 'edito', a(fecha, cierra), { campo: 'arqueoCierre', valorNuevo: conteo }),
  renglon(clave, 'edito', a(fecha, cierra) + 1000, { campo: 'estado', valorAnterior: 'abierto', valorNuevo: 'cerrado' }),
]

function elCaso(): DatosParaRearmar {
  return {
    jornadas: [
      jornada('02T', '2026-11-02', 'T', arqueo({ '10000': 2 }), CIERRA_02T),
      jornada('04M', '2026-11-04', 'M', CIERRA_03T, CIERRA_04M),
      jornada('05M', '2026-11-05', 'M', CIERRA_04T, null),
    ],
    ventas: [
      venta('v1', 'id-03m', '2026-11-03', 5000),
      venta('v2', 'id-03m', '2026-11-03', 2000, 'TRANSFERENCIA'),
      venta('v3', 'id-03t', '2026-11-03', 6000, 'EFECTIVO', '17:00'),
      venta('v4', 'id-04t', '2026-11-04', 3000, 'EFECTIVO', '18:00'),
      venta('v5', '04M', '2026-11-04', 9000), // de un turno que está: no cuenta
    ],
    movimientos: [egreso('e1', 'id-03m', 1000), egreso('e2', '04M', 500)],
    historial: [
      ...historialDe('id-03m', '2026-11-03', 'mañana', '09:02', '13:05', CIERRA_03M),
      ...historialDe('id-03t', '2026-11-03', 'tarde', '16:01', '20:10', CIERRA_03T),
      ...historialDe('id-04t', '2026-11-04', 'tarde', '16:03', '20:15', CIERRA_04T),
      renglon('id-03t', 'edito', a('2026-11-03', '20:09'), { campo: 'notaCierre', valorNuevo: 'Sobraron monedas' }),
      renglon('04M', 'creo', a('2026-11-04', '09:00'), { queEs: 'Turno del 2026-11-04 a la mañana' }),
    ],
  }
}

describe('rearmar los turnos que no llegaron al servidor (20/11)', () => {
  it('encuentra los tres, en el orden en que pasaron, con la fecha, el horario y las horas del historial', () => {
    const turnos = turnosParaRearmar(elCaso())
    expect(turnos.map((t) => `${t.id} ${t.fecha} ${t.turno} ${t.horaApertura}-${t.horaCierre}`)).toEqual([
      'id-03m 2026-11-03 M 09:02-13:05',
      'id-03t 2026-11-03 T 16:01-20:10',
      'id-04t 2026-11-04 T 16:03-20:15',
    ])
    expect(turnos.every((t) => t.problema === null && !t.turnoPorLaHora)).toBe(true)
    expect(turnos[1].notaCierre).toBe('Sobraron monedas')
    expect(turnos[0].vendedor).toBe('Gabriela')
  })

  it('abre con lo que contó el anterior al cerrar, aunque el anterior también se rearme', () => {
    const [m03, t03, t04] = turnosParaRearmar(elCaso())
    expect([m03.cajaInicial, t03.cajaInicial, t04.cajaInicial]).toEqual([30000, 34000, 25000])
    expect(m03.arqueoApertura).toEqual(CIERRA_02T)
    expect(m03.deDondeAbre).toMatch(/cerrar el turno anterior \(02\/11 tarde\)$/)
    expect(t03.deDondeAbre).toMatch(/\(03\/11 mañana, que también se rearma\)$/)
    expect(t04.deDondeAbre).toMatch(/\(04\/11 mañana\)$/)
    // Y cierra con el conteo del historial, billete por billete.
    expect(t03.arqueoCierre).toEqual(CIERRA_03T)
    expect(t03.deDondeCierra).toMatch(/^el conteo del cierre, del historial \(Gabriela, 03\/11 a las 20:10\)$/)
  })

  it('la caja esperada y la diferencia salen de las ventas en efectivo y los egresos del turno', () => {
    const [m03, t03] = turnosParaRearmar(elCaso())
    expect([m03.ventas, m03.totalVendido, m03.efectivo, m03.egresos]).toEqual([2, 7000, 5000, 1000])
    expect(m03.esperado).toBe(34000) // 30.000 + 5.000 - 1.000
    expect(m03.diferencia).toBe(0)
    expect(t03.esperado).toBe(40000) // 34.000 + 6.000
    expect(t03.diferencia).toBe(50)
  })

  it('dice si el turno que sigue, que sí está, abrió con lo que este contó al cerrar', () => {
    const [m03, t03, t04] = turnosParaRearmar(elCaso())
    expect(m03.engancha).toBeNull() // el que sigue también se rearma
    expect(t03.engancha).toEqual({ con: '04/11 mañana', abrio: 40050, cerro: 40050, igual: true })
    expect(t04.engancha).toEqual({ con: '05/11 mañana', abrio: 22000, cerro: 22000, igual: true })
    const caso = elCaso()
    caso.jornadas[2] = { ...caso.jornadas[2], cajaInicial: 21000 }
    expect(turnosParaRearmar(caso)[2].engancha?.igual).toBe(false)
  })

  it('la fecha es la del historial aunque las ventas se hayan pasado otro día, y la hora de cierre es la del último cierre', () => {
    const caso = elCaso()
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-03m' ? { ...v, fecha: '2026-11-04' } : v))
    // Se reabrió y se volvió a cerrar más tarde.
    caso.historial.push(
      renglon('id-03m', 'edito', a('2026-11-03', '13:20'), { campo: 'estado', valorAnterior: 'cerrado', valorNuevo: 'abierto' }),
      renglon('id-03m', 'edito', a('2026-11-03', '13:40'), { campo: 'estado', valorAnterior: 'abierto', valorNuevo: 'cerrado' }),
    )
    const m03 = turnosParaRearmar(caso).find((t) => t.id === 'id-03m')!
    expect(m03.fecha).toBe('2026-11-03')
    expect(m03.horaCierre).toBe('13:40')
  })

  it('un conteo del historial que no tiene billetes no se toma como conteo', () => {
    const caso = elCaso()
    caso.historial = caso.historial.map((h) =>
      h.clave === 'id-04t' && h.campo === 'arqueoCierre' ? { ...h, valorNuevo: { total: 22000 } } : h,
    )
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.deDondeCierra).toMatch(/^lo que se contó al abrir el turno siguiente/)
  })

  it('si el horario se corrigió, vale el corregido', () => {
    const caso = elCaso()
    caso.historial.push(renglon('id-04t', 'edito', a('2026-11-04', '16:30'), { campo: 'turno', valorAnterior: 'T', valorNuevo: 'M' }))
    caso.jornadas = caso.jornadas.filter((j) => j.id !== '04M')
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.turno).toBe('M')
  })

  it('sin historial: el horario por la hora de las ventas y el cierre por la apertura del turno siguiente', () => {
    const caso = elCaso()
    caso.historial = caso.historial.filter((h) => h.clave !== 'id-04t')
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.turno).toBe('T') // la venta es de las 18
    expect(t04.turnoPorLaHora).toBe(true)
    expect(t04.horaApertura).toBeNull()
    expect(t04.arqueoCierre).toEqual(CIERRA_04T)
    expect(t04.deDondeCierra).toMatch(/^lo que se contó al abrir el turno siguiente \(05\/11 mañana\)/)
    expect(t04.problema).toBeNull()
    // A la mañana, mañana.
    // (sin el turno del 04/11 a la mañana, ni sus ventas: si no, ese también faltaría)
    caso.ventas = caso.ventas.filter((v) => v.jornadaId !== '04M').map((v) => (v.id === 'v4' ? { ...v, hora: '9:40' } : v))
    caso.jornadas = caso.jornadas.filter((j) => j.id !== '04M')
    expect(turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!.turno).toBe('M')
  })

  it('lo que no se sabe no se inventa: sin anterior o sin conteo, no se rearma y dice por qué', () => {
    const sinAnterior = elCaso()
    sinAnterior.jornadas = sinAnterior.jornadas.filter((j) => j.id !== '02T')
    const [m03, t03] = turnosParaRearmar(sinAnterior)
    expect(m03.problema).toBe('No se sabe con cuánto abrió: el turno anterior no tiene el conteo del cierre.')
    expect(t03.problema).toBeNull() // el de la tarde abre con lo que contó la mañana

    const sinConteo = elCaso()
    sinConteo.historial = sinConteo.historial.filter((h) => !(h.clave === 'id-04t' && h.campo === 'arqueoCierre'))
    sinConteo.jornadas = sinConteo.jornadas.filter((j) => j.id !== '05M')
    expect(turnosParaRearmar(sinConteo)[2].problema).toMatch(/^No se sabe cuánto se contó al cerrar/)
  })

  it('si ya hay otro turno con esa fecha y ese horario, no arma otro', () => {
    const caso = elCaso()
    caso.jornadas.push(jornada('otro', '2026-11-04', 'T', CIERRA_04M, CIERRA_04T))
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.problema).toMatch(/^Ya hay un turno del 04\/11 tarde en el servidor/)
    // Y dice cuál es, para poder pasarle las ventas (COD-049).
    expect(t04.turnoDelServidor).toBe('otro')
  })

  it('la pregunta antes de pasar las ventas: cuántas, a qué turno y qué cambia en su cierre (COD-049)', () => {
    const t = { fecha: '2026-10-20', turno: 'T' as const, ventas: 2, totalVendido: 3500, efectivo: 2000, egresos: 0 }
    // La plata va con espacio duro después del «$»: se compara sin eso.
    const llano = (s: string) => s.replace(/\u00a0/g, ' ')
    const cerrado = llano(preguntaDelPase(t, { estado: 'cerrado' }))
    expect(cerrado).toContain('Vas a pasar 2 ventas por $ 3.500 al turno del 20/10 tarde que ya está en el servidor.')
    expect(cerrado).toContain('Ese turno ya está cerrado: lo que tendría que haber dado sube $ 2.000')
    expect(cerrado).toContain(motivoDelPase(t))
    expect(preguntaDelPase(t, { estado: 'abierto' })).toContain('Ese turno sigue abierto')
    expect(llano(preguntaDelPase({ ...t, ventas: 1, egresos: 300 }, null))).toContain('1 venta por $ 3.500 y sus egresos ($ 300)')
  })

  it('si no falta ninguno, no hay nada que rearmar', () => {
    const caso = elCaso()
    caso.ventas = caso.ventas.filter((v) => v.jornadaId === '04M')
    expect(turnosParaRearmar(caso)).toEqual([])
  })

  it('el turno se guarda con su mismo id, cerrado, sin visto bueno y con una nota que dice de dónde salió', () => {
    const [m03] = turnosParaRearmar(elCaso())
    const j = jornadaRearmada(m03, '2026-11-20')
    expect(j).toMatchObject({
      id: 'id-03m', fecha: '2026-11-03', turno: 'M', estado: 'cerrado', vendedor: 'Gabriela',
      cajaInicial: 30000, arqueoApertura: CIERRA_02T, arqueoCierre: CIERRA_03M, horaApertura: '09:02', horaCierre: '13:05',
      cierreAutorizado: null, solicitudCierre: null, motivoDiferencia: null, primerConteo: null,
      creadoEn: a('2026-11-03', '09:02'),
    })
    expect(j.notas).toMatch(/^Rearmado el 20\/11\/2026: no había llegado al servidor\. El horario sale del historial\. Con cuánto abrió sale de lo que se contó al cerrar el turno anterior/)
    const sinAnterior = elCaso()
    sinAnterior.jornadas = sinAnterior.jornadas.filter((x) => x.id !== '02T')
    expect(() => jornadaRearmada(turnosParaRearmar(sinAnterior)[0], '2026-11-20')).toThrow(/con cuánto abrió/)
  })

  it('la pregunta dice cuántos, cuáles y con qué motivo queda en el historial', () => {
    const texto = textoDeConfirmacion(turnosParaRearmar(elCaso()))
    expect(texto).toMatch(/^Se van a rearmar 3 turnos en el servidor/)
    expect(texto).toContain('• 03/11 mañana (Gabriela): cerrado\n• 03/11 tarde (Gabriela): cerrado\n• 04/11 tarde (Gabriela): cerrado')
    expect(texto).toContain(`«${MOTIVO_REARMADO}»`)
    const sinAnterior = elCaso()
    sinAnterior.jornadas = sinAnterior.jornadas.filter((x) => x.id !== '02T')
    expect(textoDeConfirmacion(turnosParaRearmar(sinAnterior))).toMatch(/^Se van a rearmar 2 turnos/)
  })
})

/**
 * Como estaban de verdad el 21/11 (COD-003, montos inventados): los tres
 * turnos SÍ están en el servidor, a medias (sin fecha ni horario), y el
 * historial no tiene su «creó». Uno quedó con el pedido de cierre pendiente.
 */
describe('turnos a medias en el servidor (30/11, COD-003)', () => {
  const pedido = (conteo: Arqueo) => ({
    arqueo: conteo, motivo: 'FALTA DE TIEMPO', por: 'gabi@prueba.test', porNombre: 'Gabriela',
    cuando: a('2026-11-04', '09:10'), estado: 'pendiente' as const,
  })
  const aMedias = (id: string, campos: Partial<Jornada>) => ({ id, ...campos }) as Jornada
  function elCasoReal(): DatosParaRearmar {
    const caso = elCaso()
    caso.historial = []
    caso.jornadas.push(
      aMedias('id-03m', { arqueoCierre: CIERRA_03M, horaCierre: '11:53' }),
      aMedias('id-03t', { solicitudCierre: pedido(CIERRA_03T) }),
      aMedias('id-04t', { arqueoCierre: CIERRA_04T, horaCierre: '18:41' }),
    )
    // Las ventas de la tarde del 03/11 sin hora: por la hora de las ventas
    // quedaba como mañana.
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-03t' ? { ...v, hora: '' } : v))
    return caso
  }

  it('un documento sin fecha o sin horario no cuenta como turno: es uno a medias', () => {
    expect(esTurnoCompleto({ fecha: '2026-11-03', turno: 'M' })).toBe(true)
    expect(esTurnoCompleto({ arqueoCierre: CIERRA_03M })).toBe(false)
    expect(esTurnoCompleto({ fecha: '2026-11-03' })).toBe(false)
    expect(esTurnoCompleto({ turno: 'T' })).toBe(false)
  })

  it('encuentra los tres aunque estén a medias, con el horario de la hora del cierre y por el orden del día', () => {
    const ts = turnosParaRearmar(elCasoReal())
    expect(ts.map((t) => `${t.id} ${t.fecha} ${t.turno} ${t.incompletoEnElServidor}`)).toEqual([
      'id-03m 2026-11-03 M true',
      'id-03t 2026-11-03 T true',
      'id-04t 2026-11-04 T true',
    ])
    expect(ts[0].deDondeElHorario).toBe('la hora del cierre (11:53): el historial no lo tiene')
    expect(ts[1].deDondeElHorario).toBe('el orden del día: faltan los dos turnos del 03/11 y el otro cerró a la mañana')
    expect(ts[2].deDondeElHorario).toBe('la hora del cierre (18:41): el historial no lo tiene')
    expect(ts.every((t) => t.problema === null)).toBe(true)
  })

  it('el conteo y la hora del cierre que ya están en el servidor mandan sobre el historial', () => {
    const caso = elCasoReal()
    caso.historial = historialDe('id-04t', '2026-11-04', 'tarde', '16:03', '20:15', CIERRA_02T)
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.arqueoCierre).toEqual(CIERRA_04T)
    expect(t04.horaCierre).toBe('18:41')
    expect(t04.deDondeCierra).toBe('el conteo del cierre que ya está en el servidor')
  })

  it('el que tiene el pedido de cierre pendiente queda abierto con su pedido, y su conteo sigue la cadena', () => {
    const [m03, t03, t04] = turnosParaRearmar(elCasoReal())
    expect([t03.estado, t03.horaCierre]).toEqual(['abierto', null])
    expect(t03.solicitudCierre).toMatchObject({ estado: 'pendiente', motivo: 'FALTA DE TIEMPO', arqueo: CIERRA_03T })
    expect(t03.deDondeCierra).toMatch(/pedido de cierre .*«FALTA DE TIEMPO»\)\. Queda abierto, con ese pedido, para que lo autorice el dueño$/)
    // Abre con lo que cerró la mañana, y con su pedido abre el 04/11 a la mañana.
    expect(t03.cajaInicial).toBe(totalArqueo(CIERRA_03M))
    expect(t03.engancha).toEqual({ con: '04/11 mañana', abrio: totalArqueo(CIERRA_03T), cerro: totalArqueo(CIERRA_03T), igual: true })
    expect(m03.estado).toBe('cerrado')
    expect(t04.cajaInicial).toBe(totalArqueo(CIERRA_04M))

    const j = jornadaRearmada(t03, '2026-11-30')
    expect(j).toMatchObject({ id: 'id-03t', fecha: '2026-11-03', turno: 'T', estado: 'abierto', arqueoCierre: null, horaCierre: null, cierreAutorizado: null })
    expect(j.solicitudCierre).toMatchObject({ estado: 'pendiente', motivo: 'FALTA DE TIEMPO' })
    expect(jornadaRearmada(m03, '2026-11-30')).toMatchObject({ estado: 'cerrado', horaCierre: '11:53', arqueoCierre: CIERRA_03M, solicitudCierre: null })
  })

  it('la pregunta dice cuál queda abierto con su pedido y cuáles se completan sobre lo que está a medias', () => {
    const texto = textoDeConfirmacion(turnosParaRearmar(elCasoReal()))
    expect(texto).toContain('• 03/11 tarde (Gabriela): queda abierto con su pedido de cierre, para que lo autorice el dueño (se completa el que está a medias en el servidor)')
    expect(texto).toContain('• 03/11 mañana (Gabriela): cerrado (se completa el que está a medias en el servidor)')
  })

  it('uno a medias sin ventas, sin fecha y sin historial no se rearma: no se sabe de qué día es', () => {
    const caso = elCaso()
    caso.jornadas.push(aMedias('suelto', { arqueoCierre: CIERRA_03M }))
    const t = turnosParaRearmar(caso).find((x) => x.id === 'suelto')!
    expect(t.problema).toMatch(/^No se sabe de qué día es/)
  })

  it('la fecha que tiene en el servidor manda sobre la de las ventas', () => {
    const caso = elCaso()
    caso.historial = []
    caso.jornadas.push(aMedias('id-04t', { fecha: '2026-11-04' }))
    // Una venta del turno anotada con el día siguiente (pasada la medianoche).
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-04t' ? { ...v, fecha: '2026-11-05' } : v))
    expect(turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!.fecha).toBe('2026-11-04')
  })

  it('con el pedido pendiente no queda hora de cierre, aunque en el servidor haya una', () => {
    const caso = elCasoReal()
    caso.jornadas = caso.jornadas.map((j) => (j.id === 'id-03t' ? { ...j, horaCierre: '20:05' } : j))
    const t03 = turnosParaRearmar(caso).find((t) => t.id === 'id-03t')!
    expect([t03.estado, t03.horaCierre]).toEqual(['abierto', null])
    expect(jornadaRearmada(t03, '2026-11-30').horaCierre).toBeNull()
  })

  it('el orden del día compara las horas bien: las 9:40 van antes que las 10:30', () => {
    const caso = elCaso()
    caso.historial = []
    // Sin historial y con las dos de mañana por la hora de sus ventas…
    caso.ventas = caso.ventas.map((v) =>
      v.jornadaId === 'id-03m' ? { ...v, hora: '10:30' } : v.jornadaId === 'id-03t' ? { ...v, hora: '9:40' } : v,
    )
    const delDia = (c: DatosParaRearmar) =>
      turnosParaRearmar(c).filter((t) => t.fecha === '2026-11-03').map((t) => `${t.id} ${t.turno}`)
    expect(delDia(caso)).toEqual(['id-03t M', 'id-03m T'])
    // …o por la hora de apertura que quedó en el servidor.
    caso.jornadas.push(aMedias('id-03m', { horaApertura: '10:30' }), aMedias('id-03t', { horaApertura: '9:40' }))
    expect(delDia(caso)).toEqual(['id-03t M', 'id-03m T'])
  })

  it('lo que el documento a medias ya tenía del cierre (el visto bueno, las notas) se conserva', () => {
    const caso = elCasoReal()
    const vistoBueno = { por: 'emma@prueba.test', porNombre: 'Emmanuel', cuando: a('2026-11-05', '10:00'), comentario: null }
    caso.jornadas = caso.jornadas.map((j) =>
      j.id === 'id-04t' ? { ...j, cierreAutorizado: vistoBueno, motivoDiferencia: 'vuelto', notas: 'Nota de antes' } as Jornada : j,
    )
    const [, t03, t04] = turnosParaRearmar(caso)
    const j = jornadaRearmada(t04, '2026-11-30')
    expect(j).toMatchObject({ cierreAutorizado: vistoBueno, motivoDiferencia: 'vuelto' })
    expect(j.notas).toMatch(/^Nota de antes\nRearmado el /)
    expect(jornadaRearmada(t03, '2026-11-30')).toMatchObject({ cierreAutorizado: null, motivoDiferencia: null })
  })
})

/**
 * Lo que vio Claude el 30/11 con la versión publicada (COD-019): en el
 * servidor las horas están en 12 horas («06:41 p. m.», con espacios que no
 * son espacios), y la herramienta las leía como de 24.
 */
describe('las horas de 12 horas del servidor (1/12, COD-019)', () => {
  it('lee las horas de los dos formatos y las deja en 24 horas', () => {
    expect(hora24('06:41 p. m.')).toBe('18:41')
    expect(hora24('06:41\u202fp.\u00a0m.')).toBe('18:41')
    expect(hora24('11:53 a. m.')).toBe('11:53')
    expect(hora24('12:05 a. m.')).toBe('00:05')
    expect(hora24('12:30 p. m.')).toBe('12:30')
    expect(hora24('6:41 PM')).toBe('18:41')
    expect(hora24('9:05')).toBe('09:05')
    expect(hora24('18:41:22')).toBe('18:41')
    expect([hora24('13:00 p. m.'), hora24('25:00'), hora24('10:75'), hora24(''), hora24('tarde'), hora24(null)]).toEqual([null, null, null, null, null, null])
  })

  function elCasoDe12Horas(): DatosParaRearmar {
    const caso = elCaso()
    caso.historial = []
    caso.jornadas.push(
      { id: 'id-03m', arqueoCierre: CIERRA_03M, horaCierre: '11:53 a. m.' } as Jornada,
      {
        id: 'id-03t',
        solicitudCierre: { arqueo: CIERRA_03T, motivo: 'FALTA DE TIEMPO', por: 'gabi@prueba.test', porNombre: 'Gabriela', cuando: a('2026-11-04', '09:10'), estado: 'pendiente' },
      } as Jornada,
      { id: 'id-04t', arqueoCierre: CIERRA_04T, horaCierre: '06:41\u202fp.\u00a0m.' } as Jornada,
    )
    const horas: Record<string, string> = { 'id-03m': '10:15 a. m.', 'id-03t': '05:30 p. m.', 'id-04t': '06:02 p. m.' }
    caso.ventas = caso.ventas.map((v) => (horas[v.jornadaId] ? { ...v, hora: horas[v.jornadaId] } : v))
    return caso
  }

  it('el 03/11 a la mañana y a la tarde y el 04/11 a la tarde, en ese orden, y engancha todo', () => {
    const ts = turnosParaRearmar(elCasoDe12Horas())
    expect(ts.map((t) => `${t.id} ${t.fecha} ${t.turno} ${t.horaCierre} ${t.estado}`)).toEqual([
      'id-03m 2026-11-03 M 11:53 cerrado',
      'id-03t 2026-11-03 T null abierto',
      'id-04t 2026-11-04 T 18:41 cerrado',
    ])
    expect(ts.every((t) => t.problema === null)).toBe(true)
    expect(ts[2].deDondeElHorario).toBe('la hora del cierre (18:41): el historial no lo tiene')
    expect(ts[1].deDondeElHorario).toBe('la hora de las ventas: el historial no lo tiene')
    // La cadena: la mañana abre con lo que cerró el 02/11 tarde y cierra justo;
    // la tarde abre con eso y su pedido engancha con el 04/11 mañana.
    expect(ts[0]).toMatchObject({ cajaInicial: totalArqueo(CIERRA_02T), engancha: null })
    expect(ts[1].cajaInicial).toBe(totalArqueo(CIERRA_03M))
    expect(ts[1].engancha?.igual).toBe(true)
    expect(ts[2]).toMatchObject({ cajaInicial: totalArqueo(CIERRA_04M), engancha: { igual: true } })
    // Y se guarda en 24 horas, como el resto.
    expect(jornadaRearmada(ts[2], '2026-12-01').horaCierre).toBe('18:41')
  })

  it('el orden del día compara horas de 12 horas bien: 05:30 p. m. va después de 10:15 a. m.', () => {
    const caso = elCasoDe12Horas()
    // Sin hora de cierre en el servidor, las dos quedan por la hora de las ventas…
    caso.jornadas = caso.jornadas.map((j) => (j.id === 'id-03m' ? ({ id: 'id-03m', arqueoCierre: CIERRA_03M } as Jornada) : j))
    // …y las dos antes de las 14, para que decida el orden del día. Como texto,
    // «01:30 p. m.» va antes que «10:15 a. m.».
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-03t' ? { ...v, hora: '01:30 p. m.' } : v))
    const del03 = turnosParaRearmar(caso).filter((t) => t.fecha === '2026-11-03')
    expect(del03.map((t) => `${t.id} ${t.turno}`)).toEqual(['id-03m M', 'id-03t T'])
  })

  it('el horario por las ventas sale de la primera de verdad, no de la primera como texto', () => {
    const caso = elCaso()
    caso.historial = []
    // La tarde del 03/11 ya está; falta la mañana, que vendió a las 11:50 y a las 14:10.
    caso.jornadas.push(jornada('03T', '2026-11-03', 'T', CIERRA_03M, CIERRA_03T))
    caso.ventas = caso.ventas
      .filter((v) => v.jornadaId !== 'id-03t')
      .map((v, i) => (v.jornadaId === 'id-03m' ? { ...v, hora: i === 0 ? '02:10 p. m.' : '11:50 a. m.' } : v))
    const m03 = turnosParaRearmar(caso).find((t) => t.id === 'id-03m')!
    expect([m03.turno, m03.problema]).toEqual(['M', null])
  })

  it('un turno borrado a propósito (con su constancia) no se ofrece: sería revivirlo', () => {
    const caso = elCasoDe12Horas()
    caso.borrados = new Set(['id-04t', 'id-03t'])
    expect(turnosParaRearmar(caso).map((t) => t.id)).toEqual(['id-03m'])
  })
})

/**
 * Lo que vio Claude el 1/12 con #117 (COD-020): las ventas de la tarde del
 * 03/11 se cargaron a la mañana siguiente desde el cuaderno, con la hora de
 * la carga («09:06 a. m.»). Montos inventados.
 */
describe('ventas cargadas otro día (1/12, COD-020)', () => {
  const el = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00`).getTime()

  function elCasoDelCuaderno(): DatosParaRearmar {
    const caso = elCaso()
    caso.historial = []
    caso.jornadas.push(
      { id: 'id-03m', arqueoCierre: CIERRA_03M, horaCierre: '11:53 a. m.' } as Jornada,
      {
        id: 'id-03t',
        solicitudCierre: { arqueo: CIERRA_03T, motivo: 'FALTA DE TIEMPO', por: 'gabi@prueba.test', porNombre: 'Gabriela', cuando: el('2026-11-04', '09:10'), estado: 'pendiente' },
      } as Jornada,
      { id: 'id-04t', arqueoCierre: CIERRA_04T, horaCierre: '06:41 p. m.' } as Jornada,
    )
    caso.ventas = caso.ventas.map((v) =>
      v.jornadaId === 'id-03m'
        ? { ...v, hora: '11:36 a. m.', creadoEn: el('2026-11-03', '11:36') }
        : v.jornadaId === 'id-03t'
          ? // La tarde, cargada el 04/11 a las 9: la hora es la de la carga.
            { ...v, hora: '09:06 a. m.', creadoEn: el('2026-11-04', '09:06') }
          : v.jornadaId === 'id-04t'
            ? { ...v, hora: '06:02 p. m.', creadoEn: el('2026-11-04', '18:02') }
            : v,
    )
    return caso
  }

  it('la hora de una venta cargada otro día no sirve para el horario', () => {
    expect(horaQueSirve({ fecha: '2026-11-03', hora: '09:06 a. m.', creadoEn: el('2026-11-04', '09:06') })).toBeNull()
    expect(horaQueSirve({ fecha: '2026-11-03', hora: '11:36 a. m.', creadoEn: el('2026-11-03', '11:36') })).toBe('11:36')
    // Las de antes, sin creadoEn, valen como siempre.
    expect(horaQueSirve({ fecha: '2026-11-03', hora: '05:30 p. m.' })).toBe('17:30')
  })

  it('el 03/11 a la mañana (cerró 11:53) y a la tarde (cargada al otro día), y engancha todo', () => {
    const ts = turnosParaRearmar(elCasoDelCuaderno())
    expect(ts.map((t) => `${t.id} ${t.turno} ${t.problema === null}`)).toEqual(['id-03m M true', 'id-03t T true', 'id-04t T true'])
    expect(ts[1].deDondeElHorario).toBe('el orden del día: faltan los dos turnos del 03/11 y el otro cerró a la mañana')
    expect([ts[0].diferencia, ts[1].engancha?.igual, ts[2].engancha?.igual]).toEqual([0, true, true])
    expect(textoDeConfirmacion(ts)).toMatch(/^Se van a rearmar 3 turnos/)
  })

  it('sin hora del cierre, decide la caja: el orden en que la tarde engancha con el turno siguiente', () => {
    const caso = elCasoDelCuaderno()
    // Ninguno tiene hora de cierre, y las horas de las ventas dicen al revés.
    caso.jornadas = caso.jornadas.map((j) => (j.id === 'id-03m' ? ({ id: 'id-03m', arqueoCierre: CIERRA_03M } as Jornada) : j))
    caso.ventas = caso.ventas.map((v) =>
      v.jornadaId === 'id-03m' ? { ...v, hora: '10:00 a. m.', creadoEn: el('2026-11-03', '10:00') } : v.jornadaId === 'id-03t' ? { ...v, hora: '09:00 a. m.', creadoEn: el('2026-11-03', '09:00') } : v,
    )
    const del03 = turnosParaRearmar(caso).filter((t) => t.fecha === '2026-11-03')
    expect(del03.map((t) => `${t.id} ${t.turno}`)).toEqual(['id-03m M', 'id-03t T'])
    expect(del03[1].deDondeElHorario).toBe('la caja: faltan los dos turnos del 03/11 y así engancha con el 04/11 mañana')
  })

  it('si no queda ninguna hora que sirva ni otro turno del día con quien ordenarse, no se rearma', () => {
    const caso = elCasoDelCuaderno()
    caso.ventas = caso.ventas.filter((v) => v.jornadaId !== 'id-03m')
    caso.jornadas = caso.jornadas.filter((j) => j.id !== 'id-03m')
    caso.jornadas.push(jornada('03M', '2026-11-03', 'M', CIERRA_02T, CIERRA_03M))
    const t03 = turnosParaRearmar(caso).find((t) => t.id === 'id-03t')!
    expect(t03.problema).toMatch(/^No se sabe si fue a la mañana o a la tarde/)
  })

  /** El 03/11 solo, sin turnos después: la caja no puede desempatar. */
  function soloEl03(caso: DatosParaRearmar): DatosParaRearmar {
    caso.jornadas = caso.jornadas.filter((j) => !['04M', '05M', 'id-04t'].includes(j.id))
    caso.ventas = caso.ventas.filter((v) => v.jornadaId === 'id-03m' || v.jornadaId === 'id-03t')
    return caso
  }

  it('sin cierre ni caja que decida, el orden del día no usa la hora de carga', () => {
    const caso = soloEl03(elCasoDelCuaderno())
    caso.jornadas = caso.jornadas.map((j) => (j.id === 'id-03m' ? ({ id: 'id-03m', arqueoCierre: CIERRA_03M } as Jornada) : j))
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-03m' ? { ...v, hora: '10:00 a. m.', creadoEn: el('2026-11-03', '10:00') } : v))
    const ts = turnosParaRearmar(caso)
    expect(ts.map((t) => `${t.id} ${t.turno}`)).toEqual(['id-03m M', 'id-03t T'])
  })

  it('el que cerró a la mañana es la mañana, aunque el otro tenga una hora más temprana', () => {
    const caso = soloEl03(elCasoDelCuaderno())
    caso.ventas = caso.ventas.map((v) => (v.jornadaId === 'id-03t' ? { ...v, hora: '08:50 a. m.', creadoEn: el('2026-11-03', '08:50') } : v))
    const ts = turnosParaRearmar(caso)
    expect(ts.map((t) => `${t.id} ${t.turno}`)).toEqual(['id-03m M', 'id-03t T'])
  })

  it('la caja es un control: no da vuelta lo que dice la hora del cierre', () => {
    const caso = elCasoDelCuaderno()
    // El 04/11 mañana abre con lo que contó la mañana del 03: la caja diría al revés.
    caso.jornadas = caso.jornadas.map((j) => (j.id === '04M' ? { ...j, cajaInicial: totalArqueo(CIERRA_03M) } : j))
    const del03 = turnosParaRearmar(caso).filter((t) => t.fecha === '2026-11-03')
    expect(del03.map((t) => `${t.id} ${t.turno}`)).toEqual(['id-03m M', 'id-03t T'])
    expect(del03[1].engancha?.igual).toBe(false)
  })
})

describe('el pase avisa si las ventas parecen copias, y se puede deshacer (17/12, COD-052)', () => {
  it('copias: mismo producto, cantidad y precio, aunque cambie la hora; cada una empareja con una sola', () => {
    const origen = [venta('o1', 'colgado', '2026-10-20', 900, 'EFECTIVO', '17:36'), venta('o2', 'colgado', '2026-10-20', 2600, 'EFECTIVO', '17:36')]
    const destino = [venta('d1', 'srv', '2026-10-20', 900, 'EFECTIVO', '20:15'), venta('d2', 'srv', '2026-10-20', 2600, 'EFECTIVO', '20:15')]
    expect(parecenCopias(origen, destino).map((v) => v.id)).toEqual(['o1', 'o2'])
    // Otro precio, otra cantidad u otro producto: no es copia.
    expect(parecenCopias(origen, [{ ...destino[0], precioUnitario: 950 }])).toEqual([])
    expect(parecenCopias(origen, [{ ...destino[0], cantidad: 2 }])).toEqual([])
    expect(parecenCopias(origen, [{ ...destino[0], codigo: 'OTRO' }])).toEqual([])
    // Dos iguales que no llegaron y una en el servidor: una copia, no dos.
    expect(parecenCopias([origen[0], { ...origen[0], id: 'o3' }], [destino[0]]).map((v) => v.id)).toEqual(['o1'])
  })

  it('la lista dice cuántas parecen copias del turno del servidor, y la pregunta del pase lo avisa primero', () => {
    const caso = elCaso()
    caso.jornadas.push(jornada('otro', '2026-11-04', 'T', CIERRA_04M, CIERRA_04T))
    caso.ventas.push(venta('copia', 'otro', '2026-11-04', 3000, 'EFECTIVO', '20:30'))
    const t04 = turnosParaRearmar(caso).find((t) => t.id === 'id-04t')!
    expect(t04.copias).toBe(1)
    expect(preguntaDelPase(t04, { estado: 'cerrado' })).toMatch(/^OJO: esta venta ya parece estar en ese turno .*Son copias: no pasarlas/)
    // Sin la copia en el servidor, no avisa.
    const sinCopia = elCaso()
    sinCopia.jornadas.push(jornada('otro', '2026-11-04', 'T', CIERRA_04M, CIERRA_04T))
    const limpio = turnosParaRearmar(sinCopia).find((t) => t.id === 'id-04t')!
    expect(limpio.copias).toBe(0)
    expect(preguntaDelPase(limpio, { estado: 'cerrado' })).not.toMatch(/OJO/)
  })

  it('«son copias» no pasa ni borra nada, y dice que en Reportes siguen contando', () => {
    const t = { fecha: '2026-10-20', turno: 'T' as const, ventas: 2 }
    expect(motivoDeCopias(t)).toBe('Ventas del turno que no llegó (20/10 tarde) que ya estaban en el turno del servidor: son copias, no se pasan')
    expect(preguntaDeCopias(t)).toMatch(/No se pasa ni se borra nada/)
    expect(preguntaDeCopias(t)).toMatch(/Reportes/)
  })

  it('los pases hechos salen del historial, con lo que sigue en el turno del servidor', () => {
    const motivo = motivoDelPase({ fecha: '2026-10-20', turno: 'T' })
    const pase = (clave: string, tabla: 'ventas' | 'movimientos', extra: Partial<EntradaHistorial> = {}) =>
      renglon(clave, 'edito', a('2026-12-17', '21:50'), { tabla, campo: 'jornadaId', valorAnterior: 'colgado', valorNuevo: 'srv', motivo, quien: 'dueno@prueba.test', ...extra })
    const historial = [
      pase('o1', 'ventas'),
      pase('o2', 'ventas'),
      pase('e1', 'movimientos'),
      // Otro cambio de turno que no es un pase: no cuenta.
      pase('x1', 'ventas', { motivo: 'Venta pasada al otro turno' }),
    ]
    const dondeEstan = (o2: string) => ({
      ventas: new Map<string, string>([['o1', 'srv'], ['o2', o2], ['x1', 'srv']]),
      movimientos: new Map<string, string>([['e1', 'srv']]),
    })
    const [p] = pasesHechos(historial, dondeEstan('srv'))
    expect(p).toMatchObject({ origen: 'colgado', destino: 'srv', motivo, quien: 'dueno@prueba.test', ventas: ['o1', 'o2'], movimientos: ['e1'] })
    // Una que alguien ya movió a otro lado no se vuelve.
    expect(pasesHechos(historial, dondeEstan('otro-turno'))[0].ventas).toEqual(['o1'])
    // Deshecho del todo (nada sigue en el turno del servidor): ya no aparece.
    expect(pasesHechos(historial, { ventas: new Map([['o1', 'colgado'], ['o2', 'colgado']]), movimientos: new Map([['e1', 'colgado']]) })).toEqual([])
    expect(motivoDeDeshacer(p)).toBe('Se deshace el pase: ventas del turno que no llegó (20/10 tarde) pasadas al turno que ya está en el servidor')
    const pregunta = preguntaDeDeshacer(p, { estado: 'cerrado' })
    expect(pregunta).toMatch(/^Vas a deshacer el pase: 2 ventas y 1 egreso vuelven/)
    expect(pregunta).toMatch(/sigue cerrado, con su hora de cierre/)
    expect(pregunta).toMatch(/No se reabre nada/)
  })
})
