import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Jornada } from './db'
import { corregirApertura } from './corregirApertura'

// Montos inventados.
const MOTIVO = (a: number, d: number) => `Apertura corregida: de ${a} a ${d}. Motivo: contó mal`

beforeEach(async () => {
  await db.jornadas.clear()
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  await db.jornadas.add({
    id: 'j', fecha: '2026-12-12', turno: 'M', estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 3000, horaApertura: '09:00',
    horaCierre: null, arqueoApertura: { billetes: { 1000: 3 }, monedas: 0 }, arqueoCierre: null, notaCierre: null,
    cierreAutorizado: null, solicitudCierre: null, notas: null,
  } as Jornada)
})

describe('corregir la apertura (COD-030)', () => {
  it('guarda el conteo nuevo y la caja inicial, con el antes y el después en el historial', async () => {
    const r = await corregirApertura('j', { billetes: { 1000: 2 }, monedas: 0 }, 'contó mal', MOTIVO)
    expect(r).toEqual({ antes: 3000, despues: 2000 })
    const j = await db.jornadas.get('j')
    expect(j?.cajaInicial).toBe(2000)
    expect(j?.arqueoApertura).toEqual({ billetes: { 1000: 2 }, monedas: 0 })
    const historial = await db.historial.filter((h) => h.tabla === 'jornadas' && h.accion === 'edito').toArray()
    // El conteo (un objeto) Dexie lo informa billete por billete y el
    // historial no lo anota aparte: la caja inicial y el motivo dicen el antes y el después.
    expect(historial.map((h) => h.campo)).toContain('cajaInicial')
    expect(historial.find((h) => h.campo === 'cajaInicial')).toMatchObject({ valorAnterior: 3000, valorNuevo: 2000 })
    expect(historial.every((h) => h.motivo === 'Apertura corregida: de 3000 a 2000. Motivo: contó mal')).toBe(true)
  })

  it('sin motivo, sin cambios o con el turno cerrado, no guarda nada', async () => {
    await expect(corregirApertura('j', { billetes: { 1000: 2 }, monedas: 0 }, '', MOTIVO)).rejects.toThrow(/motivo/)
    await expect(corregirApertura('j', { billetes: { 1000: 3 }, monedas: 0 }, 'contó mal', MOTIVO)).rejects.toThrow(/mismo/)
    await db.jornadas.update('j', { estado: 'cerrado' })
    await db.historial.clear()
    await expect(corregirApertura('j', { billetes: { 1000: 2 }, monedas: 0 }, 'contó mal', MOTIVO)).rejects.toThrow(/cerrado/)
    expect((await db.jornadas.get('j'))?.cajaInicial).toBe(3000)
    expect(await db.historial.count()).toBe(0)
  })
})
