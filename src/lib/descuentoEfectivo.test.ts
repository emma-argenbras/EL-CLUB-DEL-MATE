import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Producto } from '../db/db'
import { armarTicket, comoVentaSola, totalesDelTicket, type RenglonTicket } from '../db/ticket'
import { armarCambio, diferenciaCambio } from '../db/cambioProducto'
import { guardarDescuentoEfectivo, leerDescuentoEfectivo } from '../db/configuracion'
import { resumirJornada } from './calculos'
import {
  conDescuento,
  descontadoEn,
  descuentoDeLaConfiguracion,
  descuentoDelCobro,
  porcentajeDelCobro,
  precioConDescuento,
} from './descuentoEfectivo'

// Precios y porcentajes inventados: el de verdad lo carga Sandra en Ajustes.
const SOLO_EFECTIVO = { porcentaje: 10, medios: ['EFECTIVO' as const] }
const prod = (codigo: string, precio: number): Producto => ({
  codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
  precioCompra: 1000, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: null, busqueda: codigo, stock: null, activo: true,
})
const renglon = (p: Producto, cantidad: number): RenglonTicket => ({
  producto: p, descripcion: p.descripcion, cantidad, precioUnitario: p.precioVenta!,
})
const JORNADA = { id: 'j', fecha: '2026-12-17', vendedor: 'Gabriela' }
const ids = (n: number) => ({ ticketId: 't', renglones: Array.from({ length: n }, (_, i) => `r${i}`), recargos: ['x', 'y'] })

describe('el descuento que corresponde a un cobro (COD-050)', () => {
  it('sin porcentaje en Ajustes, no hay descuento; de entrada aplica solo a EFECTIVO', () => {
    expect(descuentoDeLaConfiguracion(undefined)).toEqual({ porcentaje: null, medios: ['EFECTIVO'] })
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 0 }).porcentaje).toBeNull()
    expect(descuentoDelCobro(descuentoDeLaConfiguracion(undefined), ['EFECTIVO'], false)).toEqual({ pct: 0, porque: 'sin-configurar' })
  })

  it('en efectivo va; con otro medio no; con pago mixto no, y dice por qué; sacado a mano, no', () => {
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], false)).toEqual({ pct: 10, porque: null })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['DEBITO'], false)).toEqual({ pct: 0, porque: 'otro-medio' })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO', 'CREDITO'], false)).toEqual({ pct: 0, porque: 'mixto' })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], true)).toEqual({ pct: 0, porque: 'sacado' })
    // Dos medios que tienen descuento no son «mixto».
    expect(descuentoDelCobro({ porcentaje: 10, medios: ['EFECTIVO', 'TRANSFERENCIA'] }, ['EFECTIVO', 'TRANSFERENCIA'], false).pct).toBe(10)
  })

  it('el precio con descuento se redondea al peso; cada renglón guarda el de antes y el porcentaje', () => {
    expect(precioConDescuento(1250, 10)).toBe(1125)
    expect(precioConDescuento(1255, 10)).toBe(1130)
    expect(precioConDescuento(1000, 0)).toBe(1000)
    const r = conDescuento([{ precioUnitario: 2000 }], 10)
    expect(r).toEqual([{ precioUnitario: 1800, precioSinDescuento: 2000, descuentoPct: 10 }])
    expect(conDescuento([{ precioUnitario: 2000 }], 0)).toEqual([{ precioUnitario: 2000 }])
  })
})

describe('cobrar con el descuento (COD-050)', () => {
  it('un ticket de varios productos en efectivo: cada renglón con su precio con descuento, el de lista y el %', () => {
    const lista = [renglon(prod('A', 2000), 2), renglon(prod('B', 1500), 1)]
    const cobrados = conDescuento(lista, 10)
    expect(totalesDelTicket(lista, []).subtotal).toBe(5500)
    expect(totalesDelTicket(cobrados, []).subtotal).toBe(4950)
    const filas = armarTicket(JORNADA, cobrados, [{ medio: 'EFECTIVO', monto: 4950, planId: null, cuenta: null }], '10:00', ids(2))
    expect(filas.map((f) => [f.codigo, f.precioUnitario, f.total, f.precioSinDescuento, f.descuentoPct])).toEqual([
      ['A', 1800, 3600, 2000, 10],
      ['B', 1350, 1350, 1500, 10],
    ])
    expect(descontadoEn(filas)).toEqual({ monto: 550, ventas: 2 })
    // Las que no tienen el porcentaje no cuentan, aunque traigan otro precio guardado.
    expect(descontadoEn([...filas, { precioSinDescuento: 999, precioUnitario: 500, cantidad: 1, descuentoPct: null }, { precioUnitario: 700, cantidad: 2 }])).toEqual({ monto: 550, ventas: 2 })
  })

  it('un solo producto queda como venta común, con el descuento guardado', () => {
    const filas = armarTicket(JORNADA, conDescuento([renglon(prod('A', 2000), 1)], 10), [{ medio: 'EFECTIVO', monto: 1800, planId: null, cuenta: null }], '10:00', ids(1))
    const sola = comoVentaSola(filas)!
    expect([sola.precioUnitario, sola.total, sola.precioSinDescuento, sola.descuentoPct, sola.ticketId]).toEqual([1800, 1800, 2000, 10, undefined])
  })

  it('sin descuento (con tarjeta, mixto o sacado), los renglones quedan como siempre, sin los campos nuevos', () => {
    const filas = armarTicket(JORNADA, conDescuento([renglon(prod('A', 2000), 1)], 0), [{ medio: 'DEBITO', monto: 2000, planId: null, cuenta: null }], '10:00', ids(1))
    expect(filas[0].precioUnitario).toBe(2000)
    expect('precioSinDescuento' in filas[0]).toBe(false)
    expect('descuentoPct' in filas[0]).toBe(false)
  })

  it('el efectivo esperado del cierre cuenta lo cobrado, con el descuento', () => {
    const filas = armarTicket(JORNADA, conDescuento([renglon(prod('A', 2000), 2)], 10), [{ medio: 'EFECTIVO', monto: 3600, planId: null, cuenta: null }], '10:00', ids(1))
    const sola = comoVentaSola(filas)!
    expect(resumirJornada(10000, [sola], []).cierreEsperado).toBe(13600)
  })

  it('en un cambio, el descuento va sobre los dos lados: la diferencia baja en el mismo %', () => {
    const vuelve = { producto: prod('A', 2000), cantidad: 1, precioUnitario: 2000 }
    const lleva = { producto: prod('B', 3000), cantidad: 1, precioUnitario: 3000 }
    const [v, l] = conDescuento([vuelve, lleva], 10)
    expect(diferenciaCambio(v, l)).toBe(900)
    const filas = armarCambio(JORNADA, v, l, 'EFECTIVO', '10:00', { cambioId: 'c', vuelve: 'v', lleva: 'l' })
    expect(filas.map((f) => [f.cambio, f.total, f.precioSinDescuento, f.descuentoPct])).toEqual([
      ['vuelve', -1800, 2000, 10],
      ['lleva', 2700, 3000, 10],
    ])
  })
})

describe('el descuento en Ajustes (COD-050)', () => {
  beforeEach(async () => {
    await db.configuracion.clear()
    await historialAlDia()
    await db.historial.clear()
    engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  })

  it('se guarda, se lee, y el cambio queda en el historial', async () => {
    await guardarDescuentoEfectivo(10, ['EFECTIVO'])
    expect(await leerDescuentoEfectivo()).toEqual({ porcentaje: 10, medios: ['EFECTIVO'] })
    await guardarDescuentoEfectivo(15, ['EFECTIVO'])
    const renglones = await db.historial.filter((h) => h.tabla === 'configuracion' && h.campo === 'porcentaje').toArray()
    expect(renglones.map((h) => [h.valorAnterior, h.valorNuevo])).toEqual([[10, 15]])
    await guardarDescuentoEfectivo(null, ['EFECTIVO'])
    expect((await leerDescuentoEfectivo()).porcentaje).toBeNull()
  })

  it('no acepta un porcentaje imposible ni quedarse sin medios', async () => {
    await expect(guardarDescuentoEfectivo(100, ['EFECTIVO'])).rejects.toThrow(/entre 0 y 99/)
    await expect(guardarDescuentoEfectivo(-5, ['EFECTIVO'])).rejects.toThrow(/entre 0 y 99/)
    await expect(guardarDescuentoEfectivo(10, [])).rejects.toThrow(/al menos un medio/)
  })
})

describe('el % de cada cobro, y sin descuento en un producto (COD-051)', () => {
  it('sin tocar, viene el de Ajustes; se puede bajar, o poner 0 o vacío para cobrar sin descuento', () => {
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], null, false)).toEqual({ pct: 10, porque: null, problema: null })
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '5', false)).toEqual({ pct: 5, porque: null, problema: null })
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '7,5', false).pct).toBe(7.5)
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '10', false).pct).toBe(10)
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '0', false)).toEqual({ pct: 0, porque: 'sacado', problema: null })
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], ' ', false)).toEqual({ pct: 0, porque: 'sacado', problema: null })
  })

  it('pasar el de Ajustes, solo quien está al mando; un número imposible no se cobra', () => {
    const empleada = porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '15', false)
    expect(empleada.pct).toBe(0)
    expect(empleada.problema).toMatch(/hasta 10 %/)
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], '15', true)).toEqual({ pct: 15, porque: null, problema: null })
    for (const malo of ['abc', '-5', '100', '120']) {
      expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], malo, true).problema).toMatch(/entre 0 y 99/)
    }
  })

  it('con otro medio o pago mixto no hay descuento, escriba lo que escriba', () => {
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['DEBITO'], '5', true)).toEqual({ pct: 0, porque: 'otro-medio', problema: null })
    expect(porcentajeDelCobro(SOLO_EFECTIVO, ['EFECTIVO', 'CREDITO'], '5', true)).toEqual({ pct: 0, porque: 'mixto', problema: null })
  })

  it('un producto sin descuento queda a precio de lista y sin los campos; los demás, con el %', () => {
    const lista = [renglon(prod('A', 2000), 2), renglon(prod('B', 1500), 1)]
    const cobrados = conDescuento(lista, 10, [true, false])
    expect(totalesDelTicket(cobrados, []).subtotal).toBe(3600 + 1500)
    expect(cobrados[1]).toEqual(lista[1])
    expect(cobrados[1]).not.toHaveProperty('descuentoPct')
    const filas = armarTicket(JORNADA, cobrados, [{ medio: 'EFECTIVO', monto: 5100, planId: null, cuenta: null }], '10:00', ids(2))
    expect(filas.map((f) => [f.total, f.precioSinDescuento, f.descuentoPct])).toEqual([
      [3600, 2000, 10],
      [1500, undefined, undefined],
    ])
  })
})
