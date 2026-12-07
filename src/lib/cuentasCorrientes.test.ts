import { describe, expect, it } from 'vitest'
import type { MovimientoProveedor } from '../db/db'
import { ingresosRecientes, resumenDeCuentas, saldoDeMovimientos } from './cuentasCorrientes'

// Proveedores y montos inventados.
const proveedores = [
  { id: 'a', nombre: 'ALFA' },
  { id: 'b', nombre: 'BETA' },
  { id: 'c', nombre: 'GAMA' },
  { id: 'd', nombre: 'DELTA' },
]
let n = 0
const mov = (proveedorId: string, tipo: 'compra' | 'pago', monto: number, fecha: string, extra: Partial<MovimientoProveedor> = {}): MovimientoProveedor => ({
  id: `m${++n}`, proveedorId, tipo, fecha, monto, medioPago: tipo === 'pago' ? 'EFECTIVO' : null,
  items: tipo === 'compra' ? [{ codigo: 'X', descripcion: 'X', cantidad: 1, costoUnitario: monto }] : null, notas: null, ...extra,
})

describe('las cuentas corrientes juntas (COD-023)', () => {
  it('el saldo se calcula como en la ficha: las compras suman, los pagos restan', () => {
    expect(saldoDeMovimientos([mov('a', 'compra', 1000, '2026-12-01'), mov('a', 'pago', 300, '2026-12-02')])).toBe(700)
  })

  const movimientos = [
    mov('a', 'compra', 1000, '2026-11-20'),
    mov('a', 'pago', 400, '2026-12-01'),
    mov('b', 'compra', 5000, '2026-12-03'),
    mov('c', 'compra', 200, '2026-11-01'),
    mov('c', 'pago', 500, '2026-11-15'),
    mov('d', 'compra', 800, '2026-10-01'),
    mov('d', 'pago', 800, '2026-10-05'),
    mov('z', 'compra', 100, '2026-09-01'),
  ]
  const r = resumenDeCuentas(movimientos, proveedores)

  it('lista los que tienen saldo: primero a quién le debemos, de mayor a menor, después los a favor nuestro', () => {
    expect(r.conSaldo.map((c) => [c.nombre, c.saldo])).toEqual([
      ['BETA', 5000],
      ['ALFA', 600],
      ['Proveedor sin ficha', 100],
      ['GAMA', -300],
    ])
  })

  it('los saldos a favor nuestro también van de mayor a menor', () => {
    const dos = resumenDeCuentas([mov('a', 'pago', 300, '2026-12-01'), mov('b', 'pago', 800, '2026-12-01')], proveedores)
    expect(dos.conSaldo.map((c) => [c.nombre, c.saldo])).toEqual([
      ['BETA', -800],
      ['ALFA', -300],
    ])
  })

  it('el total que se les debe suma solo los saldos a favor de ellos; lo a favor nuestro va aparte', () => {
    expect(r.debemos).toBe(5700)
    expect(r.aFavor).toBe(300)
  })

  it('cada uno con la fecha de su último movimiento, y si tiene ficha para abrir', () => {
    expect(r.conSaldo.find((c) => c.nombre === 'ALFA')?.ultimoMovimiento).toBe('2026-12-01')
    expect(r.conSaldo.find((c) => c.nombre === 'ALFA')?.tieneFicha).toBe(true)
    expect(r.conSaldo.find((c) => c.proveedorId === 'z')?.tieneFicha).toBe(false)
  })

  it('un saldo en cero, o con restos de centavos, no aparece', () => {
    expect(r.conSaldo.some((c) => c.nombre === 'DELTA')).toBe(false)
    const centavos = resumenDeCuentas([mov('a', 'compra', 0.1 + 0.2, '2026-12-01'), mov('a', 'pago', 0.3, '2026-12-02')], proveedores)
    expect(centavos.conSaldo).toEqual([])
    expect(resumenDeCuentas([], proveedores)).toEqual({ debemos: 0, aFavor: 0, conSaldo: [] })
  })

  it('los ingresos recientes: solo compras, la más nueva primero, y el mismo día la última cargada', () => {
    const lista = ingresosRecientes(
      [
        mov('a', 'compra', 100, '2026-12-01', { creadoEn: 1, comprobante: ' R-1 ' }),
        mov('b', 'compra', 200, '2026-12-03', { creadoEn: 5 }),
        mov('a', 'pago', 50, '2026-12-04'),
        mov('c', 'compra', 300, '2026-12-03', { creadoEn: 9, comprobante: '  ' }),
        mov('z', 'compra', 400, '2026-11-30'),
      ],
      proveedores,
    )
    expect(lista.map((i) => [i.fecha, i.nombre, i.monto])).toEqual([
      ['2026-12-03', 'GAMA', 300],
      ['2026-12-03', 'BETA', 200],
      ['2026-12-01', 'ALFA', 100],
      ['2026-11-30', 'Proveedor sin ficha', 400],
    ])
    expect(lista.map((i) => i.comprobante)).toEqual([null, null, 'R-1', null])
    expect(lista[0]).toMatchObject({ proveedorId: 'c', tieneFicha: true, productos: 1 })
    expect(lista[3].tieneFicha).toBe(false)
  })

  it('muestra las últimas, no todas', () => {
    const muchas = Array.from({ length: 30 }, (_, i) => mov('a', 'compra', 10, `2026-11-${String(i + 1).padStart(2, '0')}`))
    expect(ingresosRecientes(muchas, proveedores)).toHaveLength(20)
    expect(ingresosRecientes(muchas, proveedores)[0].fecha).toBe('2026-11-30')
    expect(ingresosRecientes(muchas, proveedores, 5)).toHaveLength(5)
  })
})
