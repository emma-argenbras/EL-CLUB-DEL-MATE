import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, nuevoId } from '../db/db'
import { unaSolaVez, type Traba } from './unaVez'

describe('guardar una sola vez (COD-046)', () => {
  it('dos toques seguidos, antes de que termine el primero: un solo registro', async () => {
    await db.movimientos.clear()
    const traba: Traba = { ocupada: false }
    // Como el pase a caja grande: espera algo y recién después guarda.
    const guardarPase = async () => {
      await new Promise((r) => setTimeout(r, 20))
      await db.movimientos.add({
        id: nuevoId(), fecha: '2026-12-17', tipo: 'EGRESO_CAJA', concepto: 'Pase a caja grande', monto: 1000,
        categoria: 'PASE A CAJA GRANDE', jornadaId: 'j', esVariable: false,
      } as never)
      return 'guardado'
    }
    const [uno, dos] = await Promise.all([unaSolaVez(traba, guardarPase), unaSolaVez(traba, guardarPase)])
    expect([uno, dos]).toEqual(['guardado', undefined])
    expect(await db.movimientos.count()).toBe(1)
  })

  it('cuando termina, se puede guardar otra vez', async () => {
    const traba: Traba = { ocupada: false }
    let veces = 0
    await unaSolaVez(traba, async () => veces++)
    await unaSolaVez(traba, async () => veces++)
    expect(veces).toBe(2)
    expect(traba.ocupada).toBe(false)
  })

  it('si falla, la traba se libera igual y el error llega a la pantalla', async () => {
    const traba: Traba = { ocupada: false }
    await expect(unaSolaVez(traba, async () => Promise.reject(new Error('sin señal')))).rejects.toThrow('sin señal')
    expect(traba.ocupada).toBe(false)
    expect(await unaSolaVez(traba, () => 'de nuevo')).toBe('de nuevo')
  })
})
