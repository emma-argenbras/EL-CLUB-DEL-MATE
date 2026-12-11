import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Jornada, type Venta } from './db'
import { limpiarTurnosDeLaImportacion, listaDeLaLimpieza } from './limpiezaImportacion'
import { MOTIVO_LIMPIEZA_IMPORTACION } from '../lib/limpiezaImportacion'
import { NOTA_DE_LA_IMPORTACION } from '../lib/turnosRepetidos'

// Montos inventados.
const jornada = (id: string, fecha: string, extra: Partial<Jornada> = {}): Jornada => ({
  id, fecha, turno: 'M', estado: 'cerrado', vendedor: null, cajaInicial: 1000, horaApertura: null, horaCierre: null,
  arqueoApertura: null, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null,
  notas: NOTA_DE_LA_IMPORTACION, ...extra,
}) as Jornada
const venta = (id: string, j: Jornada, total = 500): Venta => ({
  id, jornadaId: j.id, fecha: j.fecha, hora: '', codigo: 'A', descripcion: 'MATE A', cantidad: 1, precioUnitario: total,
  costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: null,
}) as Venta

beforeEach(async () => {
  await Promise.all([db.jornadas.clear(), db.ventas.clear(), db.movimientos.clear(), db.borrados.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner' }))
  const a1 = jornada('a1', '2026-08-01'), a2 = jornada('a2', '2026-08-01')
  const b1 = jornada('b1', '2026-08-02'), b2 = jornada('b2', '2026-08-02')
  const real = jornada('real', '2026-11-03', { notas: null }), real2 = jornada('real2', '2026-11-03', { notas: null })
  await db.jornadas.bulkAdd([a1, a2, b1, b2, real, real2])
  await db.ventas.bulkAdd([
    venta('a1v', a1), venta('a2v', a2), // iguales
    venta('b1v', b1, 500), venta('b2v', b2, 700), // distintas
    venta('rv', real), venta('r2v', real2), // repetido de verdad: no es de la importación
  ])
})

describe('la limpieza de los turnos de la importación (COD-027)', () => {
  it('la lista no toca nada y solo trae los grupos de la importación', async () => {
    const plan = await listaDeLaLimpieza()
    expect(plan.map((g) => `${g.fecha} ${g.decision.tipo}`)).toEqual(['2026-08-01 iguales', '2026-08-02 distintas'])
    expect(await db.jornadas.count()).toBe(6)
    // Lo retenido en el aparato no entra.
    expect((await listaDeLaLimpieza(new Set(['a2']))).map((g) => g.fecha)).toEqual(['2026-08-02'])
  })

  it('borra la copia igual con sus ventas, deja constancia y el motivo en el historial, y no toca las distintas', async () => {
    const r = await limpiarTurnosDeLaImportacion(await listaDeLaLimpieza(), 'emma@prueba.test')
    expect(r).toEqual({ borrados: ['a2'], ventas: 1, movimientos: 0, salteados: [] })
    expect((await db.jornadas.toArray()).map((j) => j.id).sort()).toEqual(['a1', 'b1', 'b2', 'real', 'real2'])
    expect(await db.ventas.get('a2v')).toBeUndefined()
    expect(await db.ventas.get('a1v')).toBeDefined()
    expect((await db.borrados.toArray()).map((b) => b.id).sort()).toEqual(['jornadas/a2', 'ventas/a2v'])
    expect((await db.borrados.toArray()).every((b) => b.motivo === MOTIVO_LIMPIEZA_IMPORTACION)).toBe(true)
    const historial = await db.historial.filter((h) => h.accion === 'borro').toArray()
    expect(historial.length).toBeGreaterThan(0)
    expect(historial.every((h) => h.motivo === MOTIVO_LIMPIEZA_IMPORTACION)).toBe(true)
  })

  it('si un grupo cambió desde que se armó la lista, lo saltea', async () => {
    const plan = await listaDeLaLimpieza()
    await db.ventas.add(venta('nueva', jornada('a2', '2026-08-01'), 300))
    const r = await limpiarTurnosDeLaImportacion(plan, 'emma@prueba.test')
    expect(r.borrados).toEqual([])
    expect(r.salteados).toEqual(['2026-08-01 mañana'])
    expect(await db.jornadas.count()).toBe(6)
  })
})
