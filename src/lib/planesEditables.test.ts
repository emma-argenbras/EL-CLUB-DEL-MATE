import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CODIGO_RECARGO, db, engancharAutor, historialAlDia, type Producto, type Venta } from '../db/db'
import { fijarPlanes, PLANES_DE_ENTRADA, planesDe, planPorId, problemaDeLosPlanes, type PlanTarjeta } from './tarjetas'
import { tarjetasACobrar } from './tarjetasACobrar'
import { guardarPlanesDeTarjeta } from '../db/tarjetas'
import { armarTicket, registrarCobro } from '../db/ticket'

// Porcentajes, días y montos inventados.
const plan = (id: string, extra: Partial<PlanTarjeta> = {}): PlanTarjeta => ({
  id, tarjeta: 'Tarjeta X', nombre: id, medio: 'CREDITO', cuotas: 1, recargoPct: 0, activo: true, ...extra,
})
const prod: Producto = {
  codigo: 'M1', descripcion: 'MATE', proveedor: null, proveedorId: null, fechaCompra: null, precioCompra: 1000,
  rentabilidad: null, precioVenta: 2000, fechaPrecioVenta: null, busqueda: 'm1', stock: null, activo: true,
}
const JORNADA = { id: 'j1', fecha: '2026-11-30', vendedor: 'Gabriela' }

afterEach(() => fijarPlanes(null))

describe('las tarjetas y sus planes, editables (30/11, COD-007)', () => {
  it('sin lista guardada valen los de entrada; con lista, la guardada', () => {
    expect(planesDe('CREDITO').map((p) => p.id)).toEqual(PLANES_DE_ENTRADA.filter((p) => p.medio === 'CREDITO').map((p) => p.id))
    fijarPlanes([plan('a'), plan('b', { activo: false }), plan('c', { medio: 'DEBITO' })])
    expect(planesDe('CREDITO').map((p) => p.id)).toEqual(['a'])
    // Uno apagado no se ofrece, pero se lo encuentra por su id.
    expect(planPorId('b')?.id).toBe('b')
    expect(planPorId('consumax-3')).toBeNull()
    fijarPlanes([])
    expect(planPorId('consumax-3')).not.toBeNull()
  })

  it('no se guarda una lista con datos que no cierran', () => {
    expect(problemaDeLosPlanes([plan('a'), plan('b', { nombre: 'a' })])).toBe('«Tarjeta X a» está dos veces.')
    expect(problemaDeLosPlanes([plan('a', { tarjeta: ' ' })])).toMatch(/sin el nombre/)
    expect(problemaDeLosPlanes([plan('a', { cuotas: 0 })])).toMatch(/cuotas tienen que ser 1 o más/)
    expect(problemaDeLosPlanes([plan('a', { recargoPct: Number.NaN })])).toMatch(/el recargo tiene que ser un porcentaje/)
    expect(problemaDeLosPlanes([plan('a', { comisionPct: 120 })])).toMatch(/lo que se queda la procesadora/)
    expect(problemaDeLosPlanes([plan('a', { diasAcreditacion: -1 })])).toMatch(/días de acreditación/)
    expect(problemaDeLosPlanes([plan('a', { comisionPct: 3.5, diasAcreditacion: 10 })])).toBeNull()
  })

  it('cada cobro con tarjeta guarda comisión, días y cuenta del plan; el recargo también', () => {
    fijarPlanes([plan('p3', { cuotas: 3, recargoPct: 10, comisionPct: 4, diasAcreditacion: 18, cuenta: 'cuenta-1' })])
    const filas = armarTicket(JORNADA, [{ producto: prod, descripcion: 'MATE', cantidad: 1, precioUnitario: 2000 }], [{ medio: 'CREDITO', monto: 2000, planId: 'p3' }], '10:00', { ticketId: 't', renglones: ['r'], recargos: ['rec'] })
    expect(filas.map((f) => [f.codigo, f.total, f.pagos?.[0]])).toEqual([
      ['M1', 2000, { medio: 'CREDITO', monto: 2000, tarjeta: 'Tarjeta X', plan: 'p3', cuotas: 3, recargoPct: 10, comisionPct: 4, diasAcreditacion: 18, cuenta: 'cuenta-1' }],
      [CODIGO_RECARGO, 200, { medio: 'CREDITO', monto: 200, tarjeta: 'Tarjeta X', plan: 'p3', cuotas: 3, recargoPct: 10, comisionPct: 4, diasAcreditacion: 18, cuenta: 'cuenta-1' }],
    ])
  })
})

describe('tarjetas a cobrar', () => {
  const venta = (fecha: string, pagos: Venta['pagos'], medio: Venta['medioPago'] = 'CREDITO'): Pick<Venta, 'fecha' | 'medioPago' | 'total' | 'pagos'> => ({
    fecha, medioPago: medio, total: (pagos ?? []).reduce((s, p) => s + p.monto, 0), pagos,
  })
  it('por día y cuenta, con lo que se queda la procesadora; sin días o ya acreditado no entra', () => {
    const r = tarjetasACobrar(
      [
        venta('2026-11-25', [{ medio: 'CREDITO', monto: 10000, comisionPct: 4, diasAcreditacion: 10, cuenta: 'cuenta-1' }]),
        venta('2026-11-25', [{ medio: 'CREDITO', monto: 5000, comisionPct: 4, diasAcreditacion: 10, cuenta: 'cuenta-1' }]),
        venta('2026-11-29', [{ medio: 'DEBITO', monto: 3000, comisionPct: 1, diasAcreditacion: 1 }], 'DEBITO'),
        venta('2026-11-10', [{ medio: 'CREDITO', monto: 7000, comisionPct: 4, diasAcreditacion: 10 }]),
        venta('2026-11-29', [{ medio: 'CREDITO', monto: 9000 }]),
        venta('2026-11-30', [{ medio: 'TRANSFERENCIA', monto: 9000, diasAcreditacion: 0 }], 'TRANSFERENCIA'),
      ],
      { DEBITO: 'banco', CREDITO: 'banco' },
      '2026-11-30',
    )
    expect(r).toEqual([
      { fecha: '2026-11-30', cuenta: 'banco', bruto: 3000, comision: 30, neto: 2970, cobros: 1 },
      { fecha: '2026-12-05', cuenta: 'cuenta-1', bruto: 15000, comision: 600, neto: 14400, cobros: 2 },
    ])
  })
})

describe('guardar los planes', () => {
  beforeEach(async () => {
    await Promise.all([db.configuracion.clear(), db.ventas.clear(), db.productos.clear()])
    await historialAlDia()
    await db.historial.clear()
    engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  })

  it('la lista guardada es la que usa la Caja al cobrar, aunque otro aparato la haya cambiado', async () => {
    await guardarPlanesDeTarjeta([plan('nuevo', { recargoPct: 10, diasAcreditacion: 2 })])
    fijarPlanes(null) // como un aparato que todavía no la leyó
    await registrarCobro(JORNADA, [{ producto: prod, descripcion: 'MATE', cantidad: 1, precioUnitario: 2000 }], [{ medio: 'CREDITO', monto: 2000, planId: 'nuevo' }], '10:00')
    const ventas = await db.ventas.toArray()
    expect(ventas.map((v) => [v.codigo, v.total]).sort()).toEqual([['M1', 2000], [CODIGO_RECARGO, 200]])
    expect(ventas.find((v) => v.codigo === 'M1')?.pagos?.[0]).toMatchObject({ plan: 'nuevo', diasAcreditacion: 2 })
    await expect(guardarPlanesDeTarjeta([plan('a', { cuotas: 0 })])).rejects.toThrow(/cuotas/)
  })
})
