import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Jornada } from './db'
import { cerrarTurnosSinConteo } from './cerrarTurnosViejos'
import { MOTIVO_CIERRE_SIN_CONTEO } from '../lib/turnosViejos'

// Montos inventados.
const turno = (id: string, fecha: string, otros: Partial<Jornada> = {}): Jornada =>
  ({
    id, fecha, turno: 'M', estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 3000, horaApertura: '09:00',
    horaCierre: null, arqueoApertura: { billetes: { 1000: 3 }, monedas: 0 }, arqueoCierre: null, notaCierre: null,
    cierreAutorizado: null, solicitudCierre: null, notas: null, ...otros,
  }) as Jornada

const DUENO = { email: 'dueno@prueba.test', nombre: 'Emmanuel' }

beforeEach(async () => {
  await db.jornadas.clear()
  await db.ventas.clear()
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: DUENO.email, nombre: DUENO.nombre, rol: 'owner' }))
  await db.jornadas.bulkAdd([
    turno('agosto', '2026-08-18'),
    turno('septiembre', '2026-09-02'),
    turno('con-pedido', '2026-09-10', {
      solicitudCierre: { estado: 'pendiente', arqueo: { billetes: { 1000: 5 }, monedas: 0 } } as unknown as Jornada['solicitudCierre'],
    }),
    turno('ya-cerrado', '2026-09-20', { estado: 'cerrado', horaCierre: '20:30', arqueoCierre: { billetes: { 1000: 4 }, monedas: 0 } }),
  ])
  await db.ventas.add({ id: 'v1', jornadaId: 'agosto', fecha: '2026-08-18', hora: '10:00', total: 2000, medioPago: 'EFECTIVO' } as never)
  await db.historial.clear()
})

describe('cerrar sin conteo los turnos viejos (COD-042)', () => {
  it('los deja cerrados con la marca, sin arqueo ni hora de cierre, y no toca sus ventas', async () => {
    const n = await cerrarTurnosSinConteo(['agosto', 'septiembre'], DUENO)
    expect(n).toBe(2)
    for (const id of ['agosto', 'septiembre']) {
      const j = await db.jornadas.get(id)
      expect(j).toMatchObject({ estado: 'cerrado', arqueoCierre: null, horaCierre: null, cierreAutorizado: null })
      expect(j?.cerradoSinConteo).toMatchObject({ por: DUENO.email, porNombre: 'Emmanuel', motivo: MOTIVO_CIERRE_SIN_CONTEO })
      expect(typeof j?.cerradoSinConteo?.cuando).toBe('number')
    }
    expect(await db.ventas.get('v1')).toMatchObject({ jornadaId: 'agosto', total: 2000 })
  })

  it('queda en el historial, cada turno con el motivo', async () => {
    await cerrarTurnosSinConteo(['agosto', 'septiembre'], DUENO)
    const renglones = await db.historial.filter((h) => h.tabla === 'jornadas' && h.campo === 'estado').toArray()
    expect(renglones.map((h) => h.clave).sort()).toEqual(['agosto', 'septiembre'])
    expect(renglones.every((h) => h.motivo === MOTIVO_CIERRE_SIN_CONTEO && h.valorNuevo === 'cerrado')).toBe(true)
  })

  it('se saltea el que tiene un pedido de cierre esperando, el que ya estaba cerrado y el que no existe', async () => {
    const n = await cerrarTurnosSinConteo(['con-pedido', 'ya-cerrado', 'no-existe', 'agosto'], DUENO)
    expect(n).toBe(1)
    const conPedido = await db.jornadas.get('con-pedido')
    expect(conPedido?.estado).toBe('abierto')
    expect(conPedido?.cerradoSinConteo).toBeUndefined()
    const cerrado = await db.jornadas.get('ya-cerrado')
    expect(cerrado).toMatchObject({ estado: 'cerrado', horaCierre: '20:30', arqueoCierre: { billetes: { 1000: 4 }, monedas: 0 } })
    expect(cerrado?.cerradoSinConteo).toBeUndefined()
  })
})
