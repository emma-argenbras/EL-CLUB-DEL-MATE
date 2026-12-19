import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Producto } from '../db/db'
import { armarTicket, comoVentaSola, totalesDelTicket, type RenglonTicket } from '../db/ticket'
import { armarCambio, diferenciaCambio } from '../db/cambioProducto'
import { guardarDescuentoPorMedio, leerDescuentoEfectivo } from '../db/configuracion'
import { resumirJornada } from './calculos'
import { comoSeLee } from './historialLegible'
import {
  cambioConDescuento,
  cobroConDescuento,
  conDescuento,
  conTotal,
  descontadoEn,
  SIN_ESCRIBIR,
  descuentoDeLaConfiguracion,
  descuentoDelCobro,
  porcentajeDelCobro,
  precioConDescuento,
} from './descuentoEfectivo'

// Precios y porcentajes inventados: el de verdad lo carga Sandra en Ajustes.
const SOLO_EFECTIVO = { porMedio: { EFECTIVO: 10 } }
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
    expect(descuentoDeLaConfiguracion(undefined)).toEqual({ porMedio: {} })
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 0 })).toEqual({ porMedio: {} })
    // Como estaba guardado hasta el 19/12: sin medios tildados, solo EFECTIVO.
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 10 })).toEqual({ porMedio: { EFECTIVO: 10 } })
    expect(descuentoDelCobro(descuentoDeLaConfiguracion(undefined), ['EFECTIVO'], false)).toEqual({ pct: 0, porque: 'sin-configurar' })
  })

  it('en efectivo va; con otro medio no; con pago mixto no, y dice por qué; sacado a mano, no', () => {
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], false)).toEqual({ pct: 10, porque: null })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['DEBITO'], false)).toEqual({ pct: 0, porque: 'otro-medio' })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO', 'CREDITO'], false)).toEqual({ pct: 0, porque: 'mixto' })
    expect(descuentoDelCobro(SOLO_EFECTIVO, ['EFECTIVO'], true)).toEqual({ pct: 0, porque: 'sacado' })
    // Dos medios que tienen descuento no son «mixto».
    expect(descuentoDelCobro({ porMedio: { EFECTIVO: 10, TRANSFERENCIA: 10 } }, ['EFECTIVO', 'TRANSFERENCIA'], false).pct).toBe(10)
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
    expect(descontadoEn(filas)).toEqual({ monto: 550, ventas: 2, porMedio: { EFECTIVO: 550 } })
    // Las que no tienen el porcentaje no cuentan, aunque traigan otro precio guardado.
    expect(descontadoEn([...filas, { precioSinDescuento: 999, precioUnitario: 500, cantidad: 1, descuentoPct: null }, { precioUnitario: 700, cantidad: 2 }])).toEqual({ monto: 550, ventas: 2, porMedio: { EFECTIVO: 550 } })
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
    await guardarDescuentoPorMedio({ EFECTIVO: 10 })
    expect(await leerDescuentoEfectivo()).toEqual({ porMedio: { EFECTIVO: 10 } })
    await guardarDescuentoPorMedio({ EFECTIVO: 15 })
    const renglones = await db.historial.filter((h) => h.tabla === 'configuracion' && h.campo === 'porcentaje').toArray()
    expect(renglones.map((h) => [h.valorAnterior, h.valorNuevo])).toEqual([[10, 15]])
    await guardarDescuentoPorMedio({ EFECTIVO: null })
    expect(await leerDescuentoEfectivo()).toEqual({ porMedio: {} })
  })

  it('no acepta un porcentaje imposible', async () => {
    await expect(guardarDescuentoPorMedio({ EFECTIVO: 100 })).rejects.toThrow(/efectivo tiene que ser un porcentaje entre 0 y 99/)
    await expect(guardarDescuentoPorMedio({ DEBITO: -5 })).rejects.toThrow(/débito tiene que ser un porcentaje entre 0 y 99/)
    await expect(guardarDescuentoPorMedio({ QR: Number.NaN })).rejects.toThrow(/entre 0 y 99/)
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

// Porcentajes y precios inventados (COD-062): los de verdad los carga Sandra en Ajustes.
const POR_MEDIO = { porMedio: { EFECTIVO: 20, DEBITO: 10, TRANSFERENCIA: 10 } }
const total = (rs: { cantidad: number; precioUnitario: number }[]) => totalesDelTicket(rs as RenglonTicket[], []).subtotal

describe('un % por medio de pago (19/12, COD-062)', () => {
  it('lo guardado hasta hoy se lee solo: el % para los medios tildados; el nuevo manda sobre el viejo', () => {
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 20, medios: ['EFECTIVO'] })).toEqual({ porMedio: { EFECTIVO: 20 } })
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 20, medios: ['EFECTIVO', 'QR'] })).toEqual({ porMedio: { EFECTIVO: 20, QR: 20 } })
    expect(
      descuentoDeLaConfiguracion({ id: 'x', porcentaje: 20, medios: ['EFECTIVO'], porMedio: { EFECTIVO: 20, DEBITO: 10, CREDITO: null, QR: 0, TRANSFERENCIA: 150 } }),
    ).toEqual({ porMedio: { EFECTIVO: 20, DEBITO: 10 } })
    // Con el nuevo guardado y todo vacío, no hay descuento aunque el viejo diga otra cosa.
    expect(descuentoDeLaConfiguracion({ id: 'x', porcentaje: 20, medios: ['EFECTIVO'], porMedio: { EFECTIVO: null } })).toEqual({ porMedio: {} })
  })

  it('cada medio con el suyo; sin %, no hay; mixto con todos con %, el más chico; si a uno le falta, ninguno', () => {
    expect(descuentoDelCobro(POR_MEDIO, ['EFECTIVO'], false)).toEqual({ pct: 20, porque: null })
    expect(descuentoDelCobro(POR_MEDIO, ['DEBITO'], false)).toEqual({ pct: 10, porque: null })
    expect(descuentoDelCobro(POR_MEDIO, ['CREDITO'], false)).toEqual({ pct: 0, porque: 'otro-medio' })
    expect(descuentoDelCobro(POR_MEDIO, ['EFECTIVO', 'DEBITO'], false)).toEqual({ pct: 10, porque: null })
    expect(descuentoDelCobro(POR_MEDIO, ['EFECTIVO', 'CREDITO'], false)).toEqual({ pct: 0, porque: 'mixto' })
    // El tope es el del medio: con débito, una empleada no pasa del 10.
    expect(porcentajeDelCobro(POR_MEDIO, ['DEBITO'], '15', false).problema).toMatch(/hasta 10 %/)
    expect(porcentajeDelCobro(POR_MEDIO, ['EFECTIVO'], '15', false)).toEqual({ pct: 15, porque: null, problema: null })
  })

  it('al guardar, también deja el % de antes para los aparatos sin actualizar: el del efectivo y los medios que tienen ese', async () => {
    await db.configuracion.clear()
    await guardarDescuentoPorMedio({ EFECTIVO: 20, DEBITO: 10, TRANSFERENCIA: 10 })
    let doc = await db.configuracion.get('descuento-efectivo')
    expect([doc?.porcentaje, doc?.medios]).toEqual([20, ['EFECTIVO']])
    expect(await leerDescuentoEfectivo()).toEqual(POR_MEDIO)
    await guardarDescuentoPorMedio({ DEBITO: 10, TRANSFERENCIA: 10 })
    doc = await db.configuracion.get('descuento-efectivo')
    expect([doc?.porcentaje, doc?.medios]).toEqual([10, ['DEBITO', 'TRANSFERENCIA']])
    await guardarDescuentoPorMedio({})
    doc = await db.configuracion.get('descuento-efectivo')
    expect([doc?.porcentaje, doc?.medios]).toEqual([null, ['EFECTIVO']])
  })

  it('en el historial se lee qué % tiene cada medio', () => {
    expect(comoSeLee({ EFECTIVO: 20, DEBITO: 10, CREDITO: null }, 'porMedio')).toBe('efectivo 20 % · débito 10 %')
    expect(comoSeLee({ EFECTIVO: 7.5 }, 'porMedio')).toBe('efectivo 7,5 %')
    expect(comoSeLee({ EFECTIVO: null }, 'porMedio')).toBe('sin descuento')
  })
})

describe('el total a cobrar, redondeado (19/12, COD-062)', () => {
  it('un producto: se cobra justo lo escrito y el % sale de la cuenta, con decimales', () => {
    const r = conTotal([renglon(prod('A', 2000), 1)], 1850)!
    expect(r.pct).toBe(7.5)
    expect(r.renglones.map((x) => [x.precioUnitario, x.precioSinDescuento, x.descuentoPct])).toEqual([[1850, 2000, 7.5]])
    expect(conTotal([renglon(prod('A', 2000), 1)], 1777)!.pct).toBe(11.15)
  })

  it('varios productos: la suma da justo, con precios enteros cuando se puede; el que va sin descuento no se toca', () => {
    const lista = [renglon(prod('A', 2000), 2), renglon(prod('B', 1500), 1), renglon(prod('C', 999), 1)]
    const r = conTotal(lista, 5000, [true, true, false])!
    expect(total(r.renglones)).toBe(5000)
    expect(r.renglones[2]).toEqual(lista[2])
    expect(r.renglones.slice(0, 2).every((x) => Number.isInteger(x.precioUnitario) && x.descuentoPct === r.pct)).toBe(true)
    for (const t of [4321, 4400.5, 5498, 4001]) expect(total(conTotal(lista, t)!.renglones)).toBe(t)
    // Lo que sobra al redondear se reparte de a un peso: cada precio queda a menos de un peso de lo que da el %.
    const cinco = [1, 2, 3, 4, 5].map((i) => renglon(prod(`P${i}`, 999), 1))
    const repartido = conTotal(cinco, 4003)!
    expect(total(repartido.renglones)).toBe(4003)
    for (const x of repartido.renglones) expect(Math.abs(x.precioUnitario - (999 * (100 - repartido.pct)) / 100)).toBeLessThan(1)
    // 3 unidades por un total que no se divide por 3: el precio lleva centavos y el renglón da justo.
    const tres = conTotal([renglon(prod('D', 1000), 3)], 2800)!
    expect(total(tres.renglones)).toBe(2800)
    const filas = armarTicket(JORNADA, tres.renglones, [{ medio: 'EFECTIVO', monto: 2800, planId: null, cuenta: null }], '10:00', ids(1))
    expect(filas[0].total).toBe(2800)
  })

  it('el total va entre lo que da con el tope y el de lista; menos, solo al mando; lo de lista, sin descuento', () => {
    const lista = [renglon(prod('A', 2000), 1)]
    const conTotalEscrito = (t: string, alMando = false, medio: 'EFECTIVO' | 'DEBITO' | 'CREDITO' = 'DEBITO') =>
      cobroConDescuento(POR_MEDIO, [medio], lista, undefined, { pct: null, total: t }, alMando)
    expect(conTotalEscrito('1850')).toMatchObject({ pct: 7.5, redondeadoA: 1850, problema: null, conElTope: 1800, deLista: 2000, tope: 10 })
    expect(conTotalEscrito('1.800').problema).toBeNull()
    expect(conTotalEscrito('1700').problema).toMatch(/Con el 10 % el total llega hasta \$\s?1\.800: menos, solo quien está al mando/)
    expect(conTotalEscrito('1700', true)).toMatchObject({ pct: 15, problema: null, redondeadoA: 1700 })
    expect(conTotalEscrito('1700', false, 'EFECTIVO')).toMatchObject({ pct: 15, problema: null })
    expect(conTotalEscrito('2100').problema).toMatch(/no puede pasar el precio de lista/)
    expect(conTotalEscrito('2000')).toMatchObject({ pct: 0, porque: 'sacado', problema: null })
    expect(conTotalEscrito('abc').problema).toMatch(/Escribí el total/)
    expect(conTotalEscrito('0', true).problema).toMatch(/Escribí el total/)
    // Con un medio sin descuento, lo escrito no cuenta: precio de lista.
    expect(conTotalEscrito('1850', true, 'CREDITO')).toMatchObject({ pct: 0, porque: 'otro-medio', redondeadoA: null })
    expect(total(conTotalEscrito('1850', true, 'CREDITO').renglones)).toBe(2000)
    // Sin escribir nada, el del medio.
    expect(cobroConDescuento(POR_MEDIO, ['DEBITO'], lista, undefined, SIN_ESCRIBIR, false)).toMatchObject({ pct: 10, redondeadoA: null })
  })

  it('el ticket redondeado se registra con el pago justo, y lo descontado por medio se reparte en un pago mixto', () => {
    const lista = [renglon(prod('A', 2000), 2), renglon(prod('B', 1500), 1)]
    const cobro = cobroConDescuento(POR_MEDIO, ['EFECTIVO', 'DEBITO'], lista, undefined, { pct: null, total: '5000' }, false)
    expect([cobro.tope, cobro.problema, total(cobro.renglones)]).toEqual([10, null, 5000])
    const pagos = [
      { medio: 'EFECTIVO' as const, monto: 3000, planId: null, cuenta: null },
      { medio: 'DEBITO' as const, monto: 2000, planId: null, cuenta: null },
    ]
    const filas = armarTicket(JORNADA, cobro.renglones, pagos, '10:00', ids(2))
    expect(filas.reduce((s, f) => s + f.total, 0)).toBe(5000)
    const d = descontadoEn(filas)
    expect(d.monto).toBe(500)
    expect((d.porMedio.EFECTIVO ?? 0) + (d.porMedio.DEBITO ?? 0)).toBeCloseTo(500, 1)
    expect(d.porMedio.DEBITO).toBeGreaterThan(0)
    // Un renglón pagado con dos medios reparte lo descontado según lo que se pagó con cada uno.
    expect(descontadoEn([{ precioSinDescuento: 1000, precioUnitario: 900, cantidad: 1, descuentoPct: 10, medioPago: 'EFECTIVO', pagos: [{ medio: 'EFECTIVO', monto: 600 }, { medio: 'DEBITO', monto: 300 }] }]).porMedio).toEqual({ EFECTIVO: 66.67, DEBITO: 33.33 })
    // Un renglón pagado con un solo medio va entero a ese medio.
    expect(descontadoEn([{ precioSinDescuento: 1000, precioUnitario: 900, cantidad: 1, descuentoPct: 10, medioPago: 'TRANSFERENCIA' }]).porMedio).toEqual({ TRANSFERENCIA: 100 })
  })

  it('en un cambio, lo escrito es la diferencia: se cobra o se devuelve justo eso', () => {
    const a = { producto: prod('A', 2000), cantidad: 1, precioUnitario: 2000 }
    const b = { producto: prod('B', 3000), cantidad: 1, precioUnitario: 3000 }
    const paga = cambioConDescuento(POR_MEDIO, 'DEBITO', a, b, { pct: null, total: '950' }, false)
    expect([paga.problema, paga.conElTope, paga.deLista, paga.redondeadoA]).toEqual([null, 900, 1000, 950])
    expect(diferenciaCambio(paga.renglones[0], paga.renglones[1])).toBe(950)
    const filas = armarCambio(JORNADA, paga.renglones[0], paga.renglones[1], 'DEBITO', '10:00', { cambioId: 'c', vuelve: 'v', lleva: 'l' })
    expect(filas.reduce((s, f) => s + f.total, 0)).toBe(950)
    expect(filas.every((f) => f.descuentoPct === paga.pct)).toBe(true)
    const devuelve = cambioConDescuento(POR_MEDIO, 'DEBITO', b, a, { pct: null, total: '950' }, false)
    expect(diferenciaCambio(devuelve.renglones[0], devuelve.renglones[1])).toBe(-950)
    expect(cambioConDescuento(POR_MEDIO, 'DEBITO', a, b, { pct: null, total: '800' }, false).problema).toMatch(/llega hasta/)
    expect(cambioConDescuento(POR_MEDIO, 'DEBITO', a, b, { pct: null, total: '1200' }, false).problema).toMatch(/no puede pasar/)
    // Sin escribir, el % del medio sobre los dos lados, como antes.
    expect(diferenciaCambio(...(cambioConDescuento(POR_MEDIO, 'DEBITO', a, b, SIN_ESCRIBIR, false).renglones as [typeof a, typeof a]))).toBe(900)
  })
})
