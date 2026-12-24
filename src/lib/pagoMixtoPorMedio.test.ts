import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, historialAlDia, type Producto } from '../db/db'
import { armarTicket, problemaDelTicket, totalesDelTicket, type PagoTicket, type RenglonTicket } from '../db/ticket'
import { guardarDescuentoPorMedio, leerDescuentoEfectivo } from '../db/configuracion'
import { comoSeLee, ETIQUETA_CAMPO } from './historialLegible'
import {
  cambioConDescuento,
  cobroConDescuento,
  descontadoEn,
  descuentoDeLaConfiguracion,
  esMixtoPorMedio,
  repartoPorMedio,
  SIN_ESCRIBIR,
  type ParteDelCobro,
} from './descuentoEfectivo'

// COD-068 (24/12): en un pago mixto, cada parte con el % de su medio, y el
// redondeo permitido. Precios, montos y porcentajes inventados.
const MIXTO = { porMedio: { EFECTIVO: 25, TRANSFERENCIA: 15 } }
const CON_REDONDEO = { ...MIXTO, redondeo: 1000 }
const prod = (codigo: string, precio: number): Producto => ({
  codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: null,
  precioCompra: 1000, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: null, busqueda: codigo, stock: null, activo: true,
})
const renglon = (p: Producto, cantidad = 1): RenglonTicket => ({ producto: p, descripcion: p.descripcion, cantidad, precioUnitario: p.precioVenta! })
// De lista: 30.000 + 20.000 = 50.000.
const LISTA = [renglon(prod('A', 30000)), renglon(prod('B', 20000))]
const total = (rs: { precioUnitario: number; cantidad: number }[]) => Math.round(rs.reduce((s, r) => s + r.precioUnitario * r.cantidad, 0) * 100) / 100
const parte = (medio: ParteDelCobro['medio'], monto: number | null): ParteDelCobro => ({ medio, monto })
const pago = (medio: PagoTicket['medio'], monto: number): PagoTicket => ({ medio, monto, planId: null, cuenta: null })
const cobro = (d: typeof MIXTO | typeof CON_REDONDEO, partes: ParteDelCobro[], escrito = SIN_ESCRIBIR, alMando = false, cuales?: boolean[]) =>
  cobroConDescuento(d, partes.map((p) => p.medio), LISTA, cuales, escrito, alMando, partes)

describe('pago mixto: cada parte con el % de su medio (COD-068)', () => {
  it('el caso de la caja: efectivo escrito y la transferencia completa lo que falta con su %', () => {
    const c = cobro(MIXTO, [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', null)])
    // 30.000 en efectivo cubren 40.000 de lista; faltan 10.000 de lista, que con el 15 % son 8.500.
    expect(c.porMedio).toEqual([
      { medio: 'EFECTIVO', pct: 25, monto: 30000, cubre: 40000, descontado: 10000 },
      { medio: 'TRANSFERENCIA', pct: 15, monto: 8500, cubre: 10000, descontado: 1500 },
    ])
    expect(total(c.renglones)).toBe(38500)
    expect([c.pct, c.tope, c.conElTope, c.mixto, c.porque, c.problema]).toEqual([23, 23, 38500, true, null, null])
    // Cada renglón guarda el precio de lista y el % que resulta.
    expect(c.renglones.map((r) => [r.precioSinDescuento, r.descuentoPct])).toEqual([[30000, 23], [20000, 23]])
    // Con lo que la caja pone sola en la transferencia, el ticket cierra justo.
    expect(totalesDelTicket(c.renglones, [pago('EFECTIVO', 30000), pago('TRANSFERENCIA', 8500)]).falta).toBe(0)
    expect(problemaDelTicket(c.renglones, [pago('EFECTIVO', 30000), pago('TRANSFERENCIA', 8500)])).toBeNull()
    // Antes iba el más chico (15 %) sobre todo: 42.500, y no se podía cerrar en lo que pagó el cliente.
    expect(total(cobroConDescuento(MIXTO, ['EFECTIVO', 'TRANSFERENCIA'], LISTA, undefined, SIN_ESCRIBIR, false).renglones)).toBe(42500)
  })

  it('«Poner lo que falta» en el último medio da lo que falta de lista con el % de ese medio', () => {
    const c = cobro(MIXTO, [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', 0)])
    expect(total(c.renglones)).toBe(38500)
    const falta = totalesDelTicket(c.renglones, [pago('EFECTIVO', 30000), pago('TRANSFERENCIA', 0)]).falta
    expect(falta).toBe(8500)
    // Al poner lo que falta, el total no cambia y cierra.
    const despues = cobro(MIXTO, [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', falta)])
    expect(total(despues.renglones)).toBe(38500)
    expect(despues.porMedio![1]).toEqual({ medio: 'TRANSFERENCIA', pct: 15, monto: 8500, cubre: 10000, descontado: 1500 })
  })

  it('un medio sin descuento paga su parte a precio de lista y no le saca el descuento a los otros', () => {
    const soloEfectivo = { porMedio: { EFECTIVO: 25 } }
    const c = cobroConDescuento(soloEfectivo, ['EFECTIVO', 'CREDITO'], LISTA, undefined, SIN_ESCRIBIR, false, [parte('EFECTIVO', 30000), parte('CREDITO', null)])
    expect(c.porMedio).toEqual([
      { medio: 'EFECTIVO', pct: 25, monto: 30000, cubre: 40000, descontado: 10000 },
      { medio: 'CREDITO', pct: 0, monto: 10000, cubre: 10000, descontado: 0 },
    ])
    expect([total(c.renglones), c.pct, c.porque]).toEqual([40000, 20, null])
    // En el otro orden da lo mismo.
    const alReves = cobroConDescuento(soloEfectivo, ['CREDITO', 'EFECTIVO'], LISTA, undefined, SIN_ESCRIBIR, false, [parte('CREDITO', 10000), parte('EFECTIVO', null)])
    expect(total(alReves.renglones)).toBe(40000)
    // Antes: con un medio sin descuento, ninguno.
    expect(cobroConDescuento(soloEfectivo, ['EFECTIVO', 'CREDITO'], LISTA, undefined, SIN_ESCRIBIR, false).porque).toBe('mixto')
  })

  it('con el mismo % en todos los medios, o uno solo, es como siempre', () => {
    const iguales = { porMedio: { EFECTIVO: 10, DEBITO: 10 } }
    expect(esMixtoPorMedio(iguales, ['EFECTIVO', 'DEBITO'])).toBe(false)
    expect(esMixtoPorMedio(MIXTO, ['EFECTIVO', 'EFECTIVO'])).toBe(false)
    expect(esMixtoPorMedio(MIXTO, ['EFECTIVO', 'TRANSFERENCIA'])).toBe(true)
    expect(esMixtoPorMedio({ porMedio: {} }, ['EFECTIVO', 'CREDITO'])).toBe(false)
    const c = cobroConDescuento(iguales, ['EFECTIVO', 'DEBITO'], LISTA, undefined, SIN_ESCRIBIR, false, [parte('EFECTIVO', 9000), parte('DEBITO', null)])
    expect([total(c.renglones), c.pct, c.mixto, c.porMedio]).toEqual([45000, 10, undefined, undefined])
  })

  it('un producto sin descuento va a precio de lista; lo que sobra de una parte lo cubre peso por peso', () => {
    // B (20.000) sin descuento. 15.000 en efectivo cubren 20.000 de A; lo que falta de A (10.000) con el 15 % y B entero.
    const c = cobro(MIXTO, [parte('EFECTIVO', 15000), parte('TRANSFERENCIA', null)], SIN_ESCRIBIR, false, [true, false])
    expect(c.porMedio![1]).toEqual({ medio: 'TRANSFERENCIA', pct: 15, monto: 28500, cubre: 30000, descontado: 1500 })
    expect(total(c.renglones)).toBe(43500)
    expect(c.renglones[1]).toEqual(LISTA[1])
    expect(c.renglones[0]).toMatchObject({ precioUnitario: 23500, precioSinDescuento: 30000, descuentoPct: 21.67 })
    // Si el efectivo alcanza para A y sobra, lo que sobra paga B a precio de lista.
    const r = repartoPorMedio(MIXTO, 3000000, 2000000, [parte('EFECTIVO', 25000), parte('TRANSFERENCIA', null)])
    expect(r.porParte[0]).toEqual({ medio: 'EFECTIVO', pct: 25, monto: 25000, cubre: 32500, descontado: 7500 })
    expect(r.porParte[1]).toEqual({ medio: 'TRANSFERENCIA', pct: 15, monto: 17500, cubre: 17500, descontado: 0 })
    expect(r.total).toBe(4250000)
  })

  it('si una parte se escribe de más, el ticket avisa que sobra', () => {
    const c = cobro(MIXTO, [parte('EFECTIVO', 40000), parte('TRANSFERENCIA', null)])
    // 37.500 en efectivo ya cubren los 50.000: la transferencia queda en 0 y sobran 2.500.
    expect(total(c.renglones)).toBe(37500)
    expect(c.porMedio![1].monto).toBe(0)
    expect(problemaDelTicket(c.renglones, [pago('EFECTIVO', 40000), pago('TRANSFERENCIA', 0)])).toMatch(/Cada medio de pago tiene que tener un monto|de más/)
    expect(totalesDelTicket(c.renglones, [pago('EFECTIVO', 40000)]).falta).toBe(-2500)
  })

  it('un % escrito va sobre todo el cobro; más que el que resulta, solo quien está al mando', () => {
    const partes = [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', null)]
    expect(total(cobro(MIXTO, partes, { pct: '23', total: null }).renglones)).toBe(38500)
    expect(cobro(MIXTO, partes, { pct: '24', total: null }).problema).toMatch(/llega hasta 23 %: más, solo quien está al mando/)
    expect(cobro(MIXTO, partes, { pct: '24', total: null }, true)).toMatchObject({ pct: 24, problema: null })
    expect(cobro(MIXTO, partes, { pct: '0', total: null })).toMatchObject({ pct: 0, porque: 'sacado' })
    expect(total(cobro(MIXTO, partes, { pct: '0', total: null }).renglones)).toBe(50000)
  })
})

describe('lo descontado por medio, en Reportes (COD-068)', () => {
  const JORNADA = { id: 'j', fecha: '2026-12-24', vendedor: 'Gabriela' }
  const ids = { ticketId: 't1', renglones: ['r0', 'r1'], recargos: [] }

  it('cada cobro guarda el % de su medio y lo descontado se reparte con eso', () => {
    const c = cobro(MIXTO, [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', null)])
    const pagos = [{ ...pago('EFECTIVO', 30000), descuentoPct: 25 }, { ...pago('TRANSFERENCIA', 8500), descuentoPct: 15 }]
    const filas = armarTicket(JORNADA, c.renglones, pagos, '10:00', ids)
    expect(filas.reduce((s, f) => s + f.total, 0)).toBe(38500)
    // El primer renglón, pagado entero en efectivo, igual guarda el % de su medio.
    expect(filas[0].pagos).toEqual([expect.objectContaining({ medio: 'EFECTIVO', descuentoPct: 25 })])
    expect(filas[1].pagos!.map((p) => [p.medio, p.descuentoPct])).toEqual([['EFECTIVO', 25], ['TRANSFERENCIA', 15]])
    const d = descontadoEn(filas)
    expect(d).toEqual({ monto: 11500, ventas: 2, porMedio: { EFECTIVO: 10000, TRANSFERENCIA: 1500 } })
    // Con crédito (0 %): todo lo descontado es del efectivo, y el crédito no aparece.
    const soloEfectivo = { porMedio: { EFECTIVO: 25 } }
    const cc = cobroConDescuento(soloEfectivo, ['EFECTIVO', 'CREDITO'], LISTA, undefined, SIN_ESCRIBIR, false, [parte('EFECTIVO', 30000), parte('CREDITO', null)])
    const conCredito = armarTicket(JORNADA, cc.renglones, [{ ...pago('EFECTIVO', 30000), descuentoPct: 25 }, { ...pago('CREDITO', 10000), descuentoPct: 0 }], '10:00', ids)
    expect(descontadoEn(conCredito).porMedio).toEqual({ EFECTIVO: 10000 })
    // Los tickets de antes, sin el % en el cobro, como siempre: según lo pagado.
    const deAntes = armarTicket(JORNADA, c.renglones, [pago('EFECTIVO', 30000), pago('TRANSFERENCIA', 8500)], '10:00', ids)
    expect(deAntes[0].pagos ?? null).toBeNull()
    expect(descontadoEn(deAntes).porMedio.TRANSFERENCIA).not.toBe(1500)
  })
})

describe('el redondeo permitido (COD-068)', () => {
  const partes = [parte('EFECTIVO', 30000), parte('TRANSFERENCIA', null)]

  it('en el pago mixto, la empleada redondea hasta el permitido por debajo; más abajo, solo al mando', () => {
    const dentro = cobro(CON_REDONDEO, partes, { pct: null, total: '38000' })
    expect([dentro.problema, dentro.redondeadoA, total(dentro.renglones), dentro.minimo]).toEqual([null, 38000, 38000, 37500])
    expect(cobro(CON_REDONDEO, partes, { pct: null, total: '37500' }).problema).toBeNull()
    const fuera = cobro(CON_REDONDEO, partes, { pct: null, total: '37400' })
    expect(fuera.problema).toMatch(/llega hasta \$\s?38\.500, y redondeando hasta \$\s?37\.500: menos, solo quien está al mando/)
    expect(fuera.redondeadoA).toBeNull()
    expect(cobro(CON_REDONDEO, partes, { pct: null, total: '37400' }, true)).toMatchObject({ problema: null, redondeadoA: 37400 })
    // Sin redondeo permitido, no baja de lo que da cada medio.
    expect(cobro(MIXTO, partes, { pct: null, total: '38000' }).problema).toMatch(/llega hasta \$\s?38\.500: menos/)
    expect(cobro(MIXTO, partes).minimo).toBe(38500)
  })

  it('con un solo medio y en un cambio, igual', () => {
    const d = { porMedio: { EFECTIVO: 25, DEBITO: 10 }, redondeo: 500 }
    const uno = [renglon(prod('C', 2000))]
    const escribir = (t: string, alMando = false) => cobroConDescuento(d, ['EFECTIVO'], uno, undefined, { pct: null, total: t }, alMando)
    expect(escribir('1000')).toMatchObject({ problema: null, redondeadoA: 1000, conElTope: 1500, minimo: 1000 })
    expect(escribir('999').problema).toMatch(/Con el 25 % el total llega hasta \$\s?1\.500, y redondeando hasta \$\s?1\.000/)
    expect(escribir('999', true).problema).toBeNull()
    const a = { producto: prod('A', 2000), cantidad: 1, precioUnitario: 2000 }
    const b = { producto: prod('B', 3000), cantidad: 1, precioUnitario: 3000 }
    // Diferencia de lista 1.000; con débito 10 %, 900; con el redondeo, hasta 400.
    expect(cambioConDescuento(d, 'DEBITO', a, b, { pct: null, total: '400' }, false)).toMatchObject({ problema: null, redondeadoA: 400, minimo: 400 })
    expect(cambioConDescuento(d, 'DEBITO', a, b, { pct: null, total: '399' }, false).problema).toMatch(/la diferencia llega hasta \$\s?900, y redondeando hasta \$\s?400/)
  })

  it('se lee de Ajustes; vacío, negativo o raro es nada', () => {
    expect(descuentoDeLaConfiguracion({ id: 'descuento-efectivo', porMedio: { EFECTIVO: 20 }, redondeo: 500 })).toEqual({ porMedio: { EFECTIVO: 20 }, redondeo: 500 })
    expect(descuentoDeLaConfiguracion({ id: 'descuento-efectivo', porMedio: { EFECTIVO: 20 }, redondeo: -3 })).toEqual({ porMedio: { EFECTIVO: 20 } })
    expect(descuentoDeLaConfiguracion({ id: 'descuento-efectivo', porMedio: { EFECTIVO: 20 }, redondeo: null })).toEqual({ porMedio: { EFECTIVO: 20 } })
    // Como era antes del 19/12, también.
    expect(descuentoDeLaConfiguracion({ id: 'descuento-efectivo', porcentaje: 20, medios: ['EFECTIVO'], redondeo: 300 })).toEqual({ porMedio: { EFECTIVO: 20 }, redondeo: 300 })
  })
})

describe('el redondeo permitido en Ajustes (COD-068)', () => {
  beforeEach(async () => {
    await db.configuracion.clear()
    await historialAlDia()
    await db.historial.clear()
    engancharAutor(() => ({ email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado' }))
  })

  it('se guarda con los %, se puede sacar, y queda en el historial', async () => {
    await guardarDescuentoPorMedio({ EFECTIVO: 25 }, 1000)
    expect(await leerDescuentoEfectivo()).toEqual({ porMedio: { EFECTIVO: 25 }, redondeo: 1000 })
    // Sin decir nada del redondeo, queda como estaba.
    await guardarDescuentoPorMedio({ EFECTIVO: 20 })
    expect(await leerDescuentoEfectivo()).toEqual({ porMedio: { EFECTIVO: 20 }, redondeo: 1000 })
    await guardarDescuentoPorMedio({ EFECTIVO: 20 }, 500)
    const cambio = await db.historial.filter((h) => h.tabla === 'configuracion' && h.campo === 'redondeo').toArray()
    expect(cambio.map((h) => [h.valorAnterior, h.valorNuevo])).toEqual([[1000, 500]])
    expect(ETIQUETA_CAMPO.redondeo).toBe('redondeo permitido')
    expect(comoSeLee(500, 'redondeo')).toMatch(/^\$\s?500$/)
    await guardarDescuentoPorMedio({ EFECTIVO: 20 }, 0)
    expect(await leerDescuentoEfectivo()).toEqual({ porMedio: { EFECTIVO: 20 } })
    await expect(guardarDescuentoPorMedio({ EFECTIVO: 20 }, -1)).rejects.toThrow(/redondeo permitido/)
  })
})
