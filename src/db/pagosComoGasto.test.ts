import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Movimiento } from './db'
import { deshacerPase, pasarACuentaCorriente } from './pagosComoGasto'

beforeEach(async () => {
  await Promise.all([db.movimientos.clear(), db.movimientosProveedor.clear(), db.proveedores.clear()])
  await historialAlDia()
  await db.historial.clear()
  engancharAutor(() => ({ email: 'ventas@elclubdelmate.com', nombre: 'Sandra', rol: 'encargado' }))
  await db.proveedores.add({ id: 'tito', nombre: 'Tito Mates', contacto: null, notas: null, activo: true })
  await db.movimientos.add({
    id: 'g1', tipo: 'EGRESO_CAJA', fecha: '2026-12-02', concepto: 'TITO MATES', monto: 100, categoria: 'PROVEEDORES',
    jornadaId: 'j1', esVariable: true, cuenta: 'cajon',
  } as Movimiento)
})

describe('pasar un gasto a la cuenta corriente (COD-029)', () => {
  it('crea un pago enganchado al gasto, sin otro gasto, y una sola vez', async () => {
    const id = await pasarACuentaCorriente('g1', 'tito', 'sandra@x')
    expect(id).not.toBeNull()
    const pago = await db.movimientosProveedor.get(id!)
    expect(pago).toMatchObject({ proveedorId: 'tito', tipo: 'pago', monto: 100, medioPago: 'EFECTIVO', movimientoGastoId: 'g1', pasadoDesdeGasto: true })
    expect(await db.movimientos.count()).toBe(1)
    expect((await db.movimientos.get('g1'))?.jornadaId).toBe('j1')
    // Dos veces el mismo gasto no: ya está en una cuenta corriente.
    expect(await pasarACuentaCorriente('g1', 'tito', 'sandra@x')).toBeNull()
    expect(await db.movimientosProveedor.count()).toBe(1)
  })

  it('deshacer saca solo el pago: el gasto queda como estaba', async () => {
    const id = await pasarACuentaCorriente('g1', 'tito', 'sandra@x')
    await deshacerPase(id!)
    expect(await db.movimientosProveedor.count()).toBe(0)
    expect(await db.movimientos.get('g1')).toMatchObject({ monto: 100, cuenta: 'cajon' })
  })

  it('un pago registrado desde el proveedor no se deshace por acá', async () => {
    await db.movimientosProveedor.add({ id: 'p1', proveedorId: 'tito', tipo: 'pago', fecha: '2026-12-02', monto: 100, medioPago: 'EFECTIVO', items: null, notas: null, movimientoGastoId: 'g1' })
    await expect(deshacerPase('p1')).rejects.toThrow(/no se pasó desde Gastos/)
    expect(await db.movimientosProveedor.count()).toBe(1)
  })
})
