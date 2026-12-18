import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Arqueo, type EntradaHistorial, type Jornada, type Venta } from './db'
import { deshacerPase, leerPasesHechos, leerTurnosParaRearmar, marcarComoCopias, pasarAlTurnoDelServidor, rearmarTurnos } from './rearmarTurnos'
import { MOTIVO_REARMADO, motivoDeCopias, motivoDeDeshacer, motivoDelPase } from '../lib/rearmarTurnos'

// Montos inventados. Falta el turno de la mañana del 03/11; está el de
// la tarde del 02/11, que cerró con 30.000.
const arqueo = (billetes: Record<string, number>): Arqueo => ({ billetes, monedas: 0 })
const jornada = (id: string, fecha: string, turno: 'M' | 'T', cierra: Arqueo | null): Jornada => ({
  id, fecha, turno, estado: 'cerrado', vendedor: 'Sandra', cajaInicial: 0, horaApertura: '16:00', horaCierre: '20:00',
  arqueoApertura: null, arqueoCierre: cierra, notas: null,
})
const venta = (id: string, jornadaId: string, fecha: string): Venta => ({
  id, jornadaId, fecha, hora: '10:00', codigo: 'TM015', descripcion: 'MATE', cantidad: 1, precioUnitario: 5000,
  costoUnitario: null, medioPago: 'EFECTIVO', total: 5000, vendedor: 'Gabriela',
})
const lineaDelHistorial = (clave: string, extra: Pick<EntradaHistorial, 'accion' | 'cuando'> & Partial<EntradaHistorial>): EntradaHistorial => ({
  id: `h-${clave}-${Math.random()}`, tabla: 'jornadas' as const, clave, queEs: '', campo: null, valorAnterior: null,
  valorNuevo: null, quien: 'gabi@prueba.test', quienNombre: 'Gabriela', quienRol: 'empleado' as const, motivo: null, ...extra,
})

beforeEach(async () => {
  await Promise.all([db.jornadas.clear(), db.ventas.clear(), db.movimientos.clear(), db.borrados.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'dueno@prueba.test', nombre: 'Emmanuel', rol: 'owner' }))
  await db.jornadas.add(jornada('02T', '2026-11-02', 'T', arqueo({ '10000': 3 })))
  await db.ventas.bulkAdd([venta('v1', 'falta', '2026-11-03'), venta('v2', 'falta', '2026-11-03')])
  await db.historial.bulkAdd([
    lineaDelHistorial('falta', { accion: 'creo', queEs: 'Turno del 2026-11-03 a la mañana', cuando: new Date('2026-11-03T09:02:00').getTime() }),
    lineaDelHistorial('falta', { accion: 'edito', campo: 'arqueoCierre', valorNuevo: arqueo({ '10000': 4 }), cuando: new Date('2026-11-03T13:05:00').getTime() }),
  ])
  await historialAlDia()
})

describe('rearmar los turnos que no llegaron (20/11)', () => {
  it('crea el turno con su mismo id, deja el motivo en el historial y no toca las ventas', async () => {
    const turnos = await leerTurnosParaRearmar()
    expect(turnos.map((t) => [t.id, t.cajaInicial, t.problema])).toEqual([['falta', 30000, null]])

    expect(await rearmarTurnos(turnos, '2026-11-20')).toEqual({ creados: ['falta'], yaEstaban: [] })
    const j = await db.jornadas.get('falta')
    expect(j).toMatchObject({ fecha: '2026-11-03', turno: 'M', estado: 'cerrado', cajaInicial: 30000, vendedor: 'Gabriela' })
    expect((await db.ventas.where('jornadaId').equals('falta').toArray()).map((v) => v.id).sort()).toEqual(['v1', 'v2'])

    await historialAlDia()
    const alta = (await db.historial.where('[tabla+clave]').equals(['jornadas', 'falta']).toArray()).filter((h) => h.quien === 'dueno@prueba.test')
    expect(alta.map((h) => [h.accion, h.motivo])).toEqual([['creo', MOTIVO_REARMADO]])

    // Ya no falta nada.
    expect(await leerTurnosParaRearmar()).toEqual([])
  })

  it('si mientras tanto llegó del aparato que lo tenía, no lo pisa ni lo repite', async () => {
    const turnos = await leerTurnosParaRearmar()
    // Llega con su mismo id, aunque allá le hayan corregido el horario.
    await db.jornadas.add({ ...jornada('falta', '2026-11-03', 'T', arqueo({ '10000': 4 })), vendedor: 'Desde el aparato' })
    expect(await rearmarTurnos(turnos, '2026-11-20')).toEqual({ creados: [], yaEstaban: ['falta'] })
    expect((await db.jornadas.get('falta'))?.vendedor).toBe('Desde el aparato')
    // Tampoco si llegó otro turno para la misma mañana.
    await db.jornadas.delete('falta')
    await db.jornadas.add(jornada('otro', '2026-11-03', 'M', null))
    expect(await rearmarTurnos(turnos, '2026-11-20')).toEqual({ creados: [], yaEstaban: ['falta'] })
    expect(await db.jornadas.get('falta')).toBeUndefined()
  })

  it('lo que tiene un problema no se crea', async () => {
    await db.jornadas.delete('02T')
    const turnos = await leerTurnosParaRearmar()
    expect(turnos[0].problema).toMatch(/con cuánto abrió/)
    expect(await rearmarTurnos(turnos, '2026-11-20')).toEqual({ creados: [], yaEstaban: [] })
    expect(await db.jornadas.count()).toBe(0)
  })

  it('uno a medias en este aparato (sin fecha ni horario) se completa sobre ese mismo, con lo que ya tenía (30/11)', async () => {
    await db.jornadas.put({ id: 'falta', horaCierre: '13:20' } as Jornada)
    const turnos = await leerTurnosParaRearmar()
    expect(turnos.map((t) => [t.id, t.incompletoEnElServidor, t.horaCierre])).toEqual([['falta', true, '13:20']])
    expect(await rearmarTurnos(turnos, '2026-11-30')).toEqual({ creados: ['falta'], yaEstaban: [] })
    expect(await db.jornadas.get('falta')).toMatchObject({ fecha: '2026-11-03', turno: 'M', estado: 'cerrado', horaCierre: '13:20', cajaInicial: 30000 })
    expect(await db.jornadas.count()).toBe(2)
  })

  it('si el turno se borró a propósito en este aparato, sus ventas que quedaron no lo reviven (1/12)', async () => {
    await db.borrados.put({ id: 'jornadas/falta', tabla: 'jornadas', clave: 'falta', cuando: Date.now(), quien: null, motivo: 'Turno repetido' })
    expect(await leerTurnosParaRearmar()).toEqual([])
    await db.borrados.clear()
  })
})

describe('pasar las ventas al turno que ya está en el servidor (COD-049)', () => {
  const turnoDelServidor = {
    id: 'j-servidor', fecha: '2026-10-20', turno: 'T', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 1000,
    horaApertura: '16:30', horaCierre: '20:30', arqueoApertura: null, arqueoCierre: { billetes: { 1000: 3 }, monedas: 0 },
    notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null,
  } as Jornada
  const venta = (id: string, jornadaId: string, total: number) =>
    ({ id, jornadaId, fecha: '2026-10-20', hora: '17:00', codigo: 'A', descripcion: 'MATE TITO', cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: 'Gabriela' }) as Venta

  it('pasa las ventas y los egresos de ese turno, y nada más, con el motivo en el historial', async () => {
    await db.jornadas.put(turnoDelServidor)
    await db.ventas.bulkPut([venta('v1', 'colgado', 1500), venta('v2', 'colgado', 500), venta('otra', 'j-servidor', 700)])
    await db.movimientos.put({ id: 'm1', fecha: '2026-10-20', tipo: 'EGRESO_CAJA', concepto: 'LIMPIEZA', monto: 100, categoria: 'OTROS', jornadaId: 'colgado', esVariable: true } as never)
    await db.historial.clear()
    const t = { id: 'colgado', fecha: '2026-10-20', turno: 'T' as const, turnoDelServidor: 'j-servidor' }
    expect(await pasarAlTurnoDelServidor(t)).toEqual({ ventas: 2, movimientos: 1 })
    expect((await db.ventas.toArray()).map((v) => [v.id, v.jornadaId]).sort()).toEqual([
      ['otra', 'j-servidor'],
      ['v1', 'j-servidor'],
      ['v2', 'j-servidor'],
    ])
    expect((await db.movimientos.get('m1'))?.jornadaId).toBe('j-servidor')
    // El historial anota las ventas que cambiaron de turno.
    const renglones = await db.historial.filter((h) => h.tabla === 'ventas' && h.campo === 'jornadaId').toArray()
    expect(renglones.map((h) => h.clave).sort()).toEqual(['v1', 'v2'])
    expect(renglones.every((h) => h.motivo === motivoDelPase(t))).toBe(true)
  })

  it('sin el turno del servidor en el aparato, o si no es del mismo día y horario, no toca nada', async () => {
    await db.ventas.put(venta('v1', 'colgado', 1500))
    await expect(pasarAlTurnoDelServidor({ id: 'colgado', fecha: '2026-10-20', turno: 'T', turnoDelServidor: 'j-servidor' })).rejects.toThrow(/todavía no tiene/)
    await db.jornadas.put({ ...turnoDelServidor, turno: 'M' })
    await expect(pasarAlTurnoDelServidor({ id: 'colgado', fecha: '2026-10-20', turno: 'T', turnoDelServidor: 'j-servidor' })).rejects.toThrow(/mismo día y horario/)
    expect((await db.ventas.get('v1'))?.jornadaId).toBe('colgado')
    await expect(pasarAlTurnoDelServidor({ id: 'colgado', fecha: '2026-10-20', turno: 'T', turnoDelServidor: null })).rejects.toThrow(/no tiene uno igual/)
  })

  it('«son copias»: deja la constancia del turno, sale de la lista y no toca ninguna venta (COD-052)', async () => {
    await db.jornadas.put(turnoDelServidor)
    await db.ventas.bulkPut([venta('v1', 'colgado', 1500), venta('copia', 'j-servidor', 1500)])
    const antes = await db.ventas.toArray()
    const t = { id: 'colgado', fecha: '2026-10-20', turno: 'T' as const, turnoDelServidor: 'j-servidor' }
    await marcarComoCopias(t, 'dueno@prueba.test')
    expect(await db.borrados.get('jornadas/colgado')).toMatchObject({ tabla: 'jornadas', clave: 'colgado', quien: 'dueno@prueba.test', motivo: motivoDeCopias(t) })
    expect(await db.ventas.toArray()).toEqual(antes)
    expect((await leerTurnosParaRearmar()).map((x) => x.id)).not.toContain('colgado')
    await expect(marcarComoCopias({ ...t, turnoDelServidor: null }, null)).rejects.toThrow(/no tiene uno igual/)
  })

  it('deshacer un pase: lo pasado vuelve al turno que no llegó, sin tocar el turno del servidor (COD-052)', async () => {
    await db.jornadas.put(turnoDelServidor)
    await db.ventas.bulkPut([venta('v1', 'colgado', 1500), venta('v2', 'colgado', 500), venta('otra', 'j-servidor', 700)])
    await db.movimientos.put({ id: 'm1', fecha: '2026-10-20', tipo: 'EGRESO_CAJA', concepto: 'LIMPIEZA', monto: 100, categoria: 'OTROS', jornadaId: 'colgado', esVariable: true } as never)
    const t = { id: 'colgado', fecha: '2026-10-20', turno: 'T' as const, turnoDelServidor: 'j-servidor' }
    await pasarAlTurnoDelServidor(t)
    await historialAlDia()
    const turnoAntes = await db.jornadas.get('j-servidor')

    const [p] = await leerPasesHechos()
    expect(p).toMatchObject({ origen: 'colgado', destino: 'j-servidor', motivo: motivoDelPase(t), ventas: ['v1', 'v2'], movimientos: ['m1'] })
    // Con la pantalla abierta, alguien movió una a otro turno: esa no se toca.
    await db.ventas.update('v2', { jornadaId: 'otro-turno' })
    await historialAlDia()
    expect(await deshacerPase(p)).toEqual({ ventas: 1, movimientos: 1 })
    expect((await db.ventas.toArray()).map((v) => [v.id, v.jornadaId]).sort()).toEqual([
      ['otra', 'j-servidor'],
      ['v1', 'colgado'],
      ['v2', 'otro-turno'],
    ])
    expect((await db.movimientos.get('m1'))?.jornadaId).toBe('colgado')
    // El turno del servidor, igual: no se reabre ni cambia su hora de cierre.
    expect(await db.jornadas.get('j-servidor')).toEqual(turnoAntes)
    await historialAlDia()
    const vuelta = await db.historial.filter((h) => h.campo === 'jornadaId' && h.motivo === motivoDeDeshacer(p)).toArray()
    expect(vuelta.map((h) => [h.tabla, h.clave, h.valorAnterior, h.valorNuevo]).sort()).toEqual([
      ['movimientos', 'm1', 'j-servidor', 'colgado'],
      ['ventas', 'v1', 'j-servidor', 'colgado'],
    ])
    // Deshecho, ya no se ofrece.
    expect(await leerPasesHechos()).toEqual([])
  })
})
