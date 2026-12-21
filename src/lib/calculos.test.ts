import { describe, expect, it } from 'vitest'
import type { Movimiento, Producto, Venta } from '../db/db'
import {
  arqueoVacio,
  costoDesactualizado,
  costoSospechoso,
  desglosarGastos,
  esCierreTardio,
  margenPorcentual,
  margenUnitario,
  perdidaPorUnidad,
  precioBajoCosto,
  precioSugerido,
  redondearPrecio,
  resumirJornada,
  precioAtrasado,
  precioDesactualizado,
  IMPUESTO_DEBITOS_CREDITOS_PCT,
  resumirAnio,
  resumirMes,
  sinStock,
  totalArqueo,
} from './calculos'

function venta(parcial: Partial<Venta>): Venta {
  return {
    id: 'v1',
    jornadaId: 'j1',
    fecha: '2026-07-01',
    hora: '10:00',
    codigo: 'COD1',
    descripcion: 'Producto',
    cantidad: 1,
    precioUnitario: 1000,
    costoUnitario: 500,
    medioPago: 'EFECTIVO',
    total: 1000,
    vendedor: null,
    ...parcial,
  }
}

function movimiento(parcial: Partial<Movimiento>): Movimiento {
  return {
    id: 'm1',
    fecha: '2026-07-01',
    tipo: 'EGRESO_CAJA',
    concepto: 'Gasto',
    monto: 100,
    categoria: null,
    jornadaId: 'j1',
    esVariable: true,
    ...parcial,
  }
}

function producto(parcial: Partial<Producto>): Producto {
  return {
    codigo: 'COD1',
    descripcion: 'Producto',
    proveedor: null,
    proveedorId: null,
    fechaCompra: null,
    precioCompra: null,
    rentabilidad: null,
    precioVenta: null,
    fechaPrecioVenta: null,
    busqueda: 'producto',
    stock: null,
    activo: true,
    ...parcial,
  }
}

describe('totalArqueo', () => {
  it('suma billetes por denominacion mas monedas', () => {
    const total = totalArqueo({ billetes: { '2000': 3, '500': 2 }, monedas: 150 })
    expect(total).toBe(2000 * 3 + 500 * 2 + 150)
  })

  it('un arqueo vacio da cero', () => {
    expect(totalArqueo(arqueoVacio())).toBe(0)
  })

  it('null o undefined dan cero, no explotan', () => {
    expect(totalArqueo(null)).toBe(0)
    expect(totalArqueo(undefined)).toBe(0)
  })
})

describe('redondearPrecio', () => {
  it('redondea siempre para arriba, al multiplo de 100 mas cercano', () => {
    expect(redondearPrecio(8819.2)).toBe(8900)
    expect(redondearPrecio(8801)).toBe(8900)
    expect(redondearPrecio(8800)).toBe(8800)
  })
})

describe('precioSugerido', () => {
  it('aplica el markup sobre el costo', () => {
    expect(precioSugerido(producto({ precioCompra: 1000, rentabilidad: 0.3 }))).toBe(1300)
  })

  it('redondea para arriba a un numero facil de cobrar, sin decimales', () => {
    // 3328 * 2.65 = 8819.2 -> nunca se cobra de menos, y sin sueltos.
    expect(precioSugerido(producto({ precioCompra: 3328, rentabilidad: 1.65 }))).toBe(8900)
  })

  it('sin costo o sin rentabilidad cargados, no sugiere nada', () => {
    expect(precioSugerido(producto({ precioCompra: null, rentabilidad: 0.3 }))).toBeNull()
    expect(precioSugerido(producto({ precioCompra: 1000, rentabilidad: null }))).toBeNull()
  })
})

describe('margenUnitario y margenPorcentual', () => {
  it('calculan la diferencia y el porcentaje sobre la venta', () => {
    expect(margenUnitario(1000, 600)).toBe(400)
    expect(margenPorcentual(1000, 600)).toBeCloseTo(40)
  })

  it('sin costo cargado, no hay margen calculable', () => {
    expect(margenUnitario(1000, null)).toBeNull()
    expect(margenPorcentual(1000, null)).toBeNull()
  })
})

describe('resumirJornada', () => {
  it('separa efectivo de banco y calcula el cierre esperado', () => {
    const resumen = resumirJornada(
      10000,
      [
        venta({ id: 'v1', medioPago: 'EFECTIVO', total: 1000, cantidad: 1, costoUnitario: 600 }),
        venta({ id: 'v2', medioPago: 'TRANSFERENCIA', total: 2000, cantidad: 1, costoUnitario: 1200 }),
      ],
      [
        movimiento({ id: 'm1', tipo: 'EGRESO_CAJA', monto: 300 }),
        movimiento({ id: 'm2', tipo: 'A_CAJA_GRANDE', monto: 5000 }),
      ],
    )

    expect(resumen.efectivo).toBe(1000)
    expect(resumen.banco).toBe(2000)
    expect(resumen.totalVentas).toBe(3000)
    expect(resumen.costoMercaderia).toBe(1800)
    expect(resumen.margenBruto).toBe(1200)
    expect(resumen.egresosCaja).toBe(300)
    expect(resumen.aCajaGrande).toBe(5000)
    // Caja inicial + efectivo vendido - egresos - lo pasado a caja grande.
    expect(resumen.cierreEsperado).toBe(10000 + 1000 - 300 - 5000)
  })

  it('cuenta las ventas sin costo cargado, para poder avisar', () => {
    const resumen = resumirJornada(0, [venta({ costoUnitario: null })], [])
    expect(resumen.ventasSinCosto).toBe(1)
    expect(resumen.costoMercaderia).toBe(0)
  })
})

describe('resumirMes', () => {
  it('separa gastos fijos de variables para el margen de contribucion', () => {
    const resumen = resumirMes(
      [venta({ fecha: '2026-07-01', total: 1000, cantidad: 1, costoUnitario: 400, medioPago: 'EFECTIVO' })],
      [
        movimiento({ tipo: 'GASTO_CAJA_GRANDE', monto: 200, esVariable: true }),
        movimiento({ tipo: 'GASTO_CAJA_GRANDE', monto: 300, esVariable: false }),
      ],
    )

    // Ventas (1000) - costo mercaderia (400) - gastos variables (200).
    expect(resumen.margenContribucion).toBe(400)
    expect(resumen.gastosVariables).toBe(200)
    expect(resumen.gastosFijos).toBe(300)
    // Margen de contribucion (400) - gastos fijos (300).
    expect(resumen.resultado).toBe(100)
  })

  it('cuenta dias distintos con ventas, no ventas', () => {
    const resumen = resumirMes(
      [
        venta({ id: 'v1', fecha: '2026-07-01' }),
        venta({ id: 'v2', fecha: '2026-07-01' }),
        venta({ id: 'v3', fecha: '2026-07-02' }),
      ],
      [],
    )
    expect(resumen.diasConVentas).toBe(2)
    expect(resumen.operaciones).toBe(3)
  })

  it('sin ventas, el porcentaje de margen no divide por cero', () => {
    const resumen = resumirMes([], [])
    expect(resumen.margenContribucionPorcentual).toBe(0)
  })
})

describe('costoDesactualizado', () => {
  it('sin precio de compra o sin fecha, se considera desactualizado', () => {
    expect(costoDesactualizado(producto({ precioCompra: null, fechaCompra: '2026-07-01' }))).toBe(true)
    expect(costoDesactualizado(producto({ precioCompra: 100, fechaCompra: null }))).toBe(true)
  })

  it('una compra reciente no esta desactualizada', () => {
    const hoy = new Date().toISOString().slice(0, 10)
    expect(costoDesactualizado(producto({ precioCompra: 100, fechaCompra: hoy }))).toBe(false)
  })

  it('una compra de hace mas de 6 meses si esta desactualizada', () => {
    const vieja = new Date()
    vieja.setMonth(vieja.getMonth() - 7)
    expect(
      costoDesactualizado(producto({ precioCompra: 100, fechaCompra: vieja.toISOString().slice(0, 10) })),
    ).toBe(true)
  })

  it('un producto descontinuado nunca se marca como desactualizado, aunque le falte todo', () => {
    expect(
      costoDesactualizado(
        producto({ precioCompra: null, fechaCompra: null, descontinuado: true }),
      ),
    ).toBe(false)
    const vieja = new Date()
    vieja.setMonth(vieja.getMonth() - 24)
    expect(
      costoDesactualizado(
        producto({
          precioCompra: 100,
          fechaCompra: vieja.toISOString().slice(0, 10),
          descontinuado: true,
        }),
      ),
    ).toBe(false)
  })
})

describe('sinStock', () => {
  it('un producto sin control de stock nunca esta agotado', () => {
    expect(sinStock(producto({ stock: null }))).toBe(false)
  })

  it('con stock disponible no esta agotado', () => {
    expect(sinStock(producto({ stock: 3 }))).toBe(false)
  })

  it('en cero esta agotado', () => {
    expect(sinStock(producto({ stock: 0 }))).toBe(true)
  })

  it('en negativo tambien avisa: se vendio mas de lo que habia cargado', () => {
    expect(sinStock(producto({ stock: -2 }))).toBe(true)
  })

  it('un producto archivado no molesta con avisos de stock', () => {
    expect(sinStock(producto({ stock: 0, archivado: true }))).toBe(false)
  })
})

describe('precioBajoCosto', () => {
  it('cuenta la bolsa de regalo que lleva cada artículo (COD-059)', () => {
    // Montos inventados: un producto barato que pasa el costo del proveedor pero no con la bolsa.
    const barato = producto({ precioCompra: 250, precioVenta: 500 })
    expect(precioBajoCosto(barato)).toBe(false)
    expect(precioBajoCosto(barato, 300)).toBe(true)
    expect(perdidaPorUnidad(barato, 300)).toBe(50)
    // Justo en costo + bolsa también cuenta: no deja nada.
    expect(precioBajoCosto(barato, 250)).toBe(true)
    expect(perdidaPorUnidad(barato, 250)).toBe(0)
    expect(precioBajoCosto(barato, 200)).toBe(false)
    expect(perdidaPorUnidad(barato, 200)).toBe(0)
  })

  it('avisa cuando el precio de venta no llega a cubrir el costo', () => {
    expect(precioBajoCosto(producto({ precioCompra: 12500, precioVenta: 8750 }))).toBe(true)
  })

  it('vender justo al costo tambien cuenta: no deja nada', () => {
    expect(precioBajoCosto(producto({ precioCompra: 2700, precioVenta: 2700 }))).toBe(true)
  })

  it('con margen normal no avisa', () => {
    expect(precioBajoCosto(producto({ precioCompra: 1000, precioVenta: 2300 }))).toBe(false)
  })

  it('sin costo o sin precio de venta cargado no se puede saber, y no avisa', () => {
    expect(precioBajoCosto(producto({ precioCompra: null, precioVenta: 2300 }))).toBe(false)
    expect(precioBajoCosto(producto({ precioCompra: 1000, precioVenta: null }))).toBe(false)
  })

  it('un producto archivado no molesta mas', () => {
    expect(
      precioBajoCosto(producto({ precioCompra: 12500, precioVenta: 8750, archivado: true })),
    ).toBe(false)
  })
})

describe('desglosarGastos', () => {
  it('separa fijos de variables y agrupa por categoria', () => {
    const d = desglosarGastos([
      movimiento({ id: 'a', categoria: 'ALQUILER', monto: 1150000, esVariable: false }),
      movimiento({ id: 'b', categoria: 'SERVICIOS', monto: 64000, esVariable: false }),
      movimiento({ id: 'c', categoria: 'OTROS', monto: 200000, esVariable: true }),
      movimiento({ id: 'd', categoria: 'OTROS', monto: 100000, esVariable: true }),
    ])

    expect(d.fijos.total).toBe(1214000)
    expect(d.variables.total).toBe(300000)
    expect(d.total).toBe(1514000)
    // Los dos gastos de la misma categoria quedan juntos.
    expect(d.variables.categorias).toHaveLength(1)
    expect(d.variables.categorias[0].categoria).toBe('OTROS')
    expect(d.variables.categorias[0].movimientos).toHaveLength(2)
  })

  it('ordena las categorias de mayor a menor', () => {
    const d = desglosarGastos([
      movimiento({ id: 'a', categoria: 'SERVICIOS', monto: 64000, esVariable: false }),
      movimiento({ id: 'b', categoria: 'ALQUILER', monto: 1150000, esVariable: false }),
    ])
    expect(d.fijos.categorias.map((c) => c.categoria)).toEqual(['ALQUILER', 'SERVICIOS'])
  })

  it('calcula cuanto pesa cada categoria dentro de su grupo', () => {
    const d = desglosarGastos([
      movimiento({ id: 'a', categoria: 'ALQUILER', monto: 750, esVariable: false }),
      movimiento({ id: 'b', categoria: 'SERVICIOS', monto: 250, esVariable: false }),
    ])
    expect(d.fijos.categorias[0].porcentaje).toBe(75)
    expect(d.fijos.categorias[1].porcentaje).toBe(25)
  })

  it('un pase a caja grande no es un gasto: es plata que cambia de lugar', () => {
    const d = desglosarGastos([
      movimiento({ id: 'a', tipo: 'A_CAJA_GRANDE', monto: 400000, categoria: null }),
      movimiento({ id: 'b', tipo: 'INGRESO_CAJA_GRANDE', monto: 50000, categoria: null }),
    ])
    expect(d.total).toBe(0)
  })

  it('distingue el egreso de la caja del turno del gasto de caja grande', () => {
    const d = desglosarGastos([
      movimiento({ id: 'a', tipo: 'EGRESO_CAJA', categoria: 'OTROS', monto: 3000, esVariable: true }),
    ])
    expect(d.variables.categorias[0].movimientos[0].deLaCaja).toBe(true)
  })

  it('un gasto sin categoria cae en OTROS y no se pierde', () => {
    const d = desglosarGastos([movimiento({ id: 'a', categoria: null, monto: 500 })])
    expect(d.variables.categorias[0].categoria).toBe('OTROS')
    expect(d.total).toBe(500)
  })

  it('sin gastos, no divide por cero', () => {
    const d = desglosarGastos([])
    expect(d.total).toBe(0)
    expect(d.fijos.categorias).toEqual([])
  })
})

describe('resumirAnio', () => {
  const ventasDelAnio = [
    venta({ id: 'a', fecha: '2026-07-05', total: 1000, cantidad: 1, costoUnitario: 400 }),
    venta({ id: 'b', fecha: '2026-07-20', total: 2000, cantidad: 1, costoUnitario: 800 }),
    venta({ id: 'c', fecha: '2026-08-03', total: 500, cantidad: 1, costoUnitario: 200 }),
  ]

  // Se le pasa la fecha de hoy a mano: si no, el resultado cambiaria
  // segun el dia en que se corren las pruebas.
  const YA_CERRADO = '2026-12-15'

  it('arma un renglon por mes con movimiento, del mas viejo al mas nuevo', () => {
    const a = resumirAnio('2026', ventasDelAnio, [], YA_CERRADO)
    expect(a.meses.map((m) => m.mes)).toEqual(['2026-07', '2026-08'])
    expect(a.meses[0].ventasTotales).toBe(3000)
    expect(a.meses[1].ventasTotales).toBe(500)
  })

  it('el total del año es la suma de todo, no de los renglones', () => {
    const a = resumirAnio(
      '2026',
      ventasDelAnio,
      [
        movimiento({ id: 'g', fecha: '2026-07-10', tipo: 'GASTO_CAJA_GRANDE', monto: 300, esVariable: false }),
      ],
      YA_CERRADO,
    )
    expect(a.total.ventasTotales).toBe(3500)
    expect(a.total.costoMercaderia).toBe(1400)
    expect(a.total.gastosFijos).toBe(300)
    // Ventas 3500 - costo 1400 - variables 0 - fijos 300.
    expect(a.total.resultado).toBe(1800)
  })

  it('marca el mejor mes y el mas flojo', () => {
    const a = resumirAnio('2026', ventasDelAnio, [], YA_CERRADO)
    expect(a.mejorMes?.mes).toBe('2026-07')
    expect(a.peorMes?.mes).toBe('2026-08')
  })

  it('con un solo mes no hay "mes mas flojo" que comparar', () => {
    const a = resumirAnio('2026', [venta({ fecha: '2026-07-01' })], [], YA_CERRADO)
    expect(a.mejorMes?.mes).toBe('2026-07')
    expect(a.peorMes).toBeNull()
  })

  it('el promedio mensual solo cuenta los meses que vendieron', () => {
    const a = resumirAnio(
      '2026',
      ventasDelAnio,
      [
        // Un mes con un gasto pero sin ventas no baja el promedio.
        movimiento({ id: 'g', fecha: '2026-09-01', tipo: 'GASTO_CAJA_GRANDE', monto: 100 }),
      ],
      YA_CERRADO,
    )
    expect(a.meses.map((m) => m.mes)).toContain('2026-09')
    expect(a.promedioMensual).toBe(1750)
  })

  it('el mes que todavia corre no compite con los cerrados', () => {
    // Agosto lleva vendido menos que julio solo porque va por la mitad.
    const a = resumirAnio('2026', ventasDelAnio, [], '2026-08-10')
    expect(a.meses.find((m) => m.mes === '2026-08')?.enCurso).toBe(true)
    expect(a.meses.find((m) => m.mes === '2026-07')?.enCurso).toBe(false)
    // No sale elegido "el mas flojo" ni baja el promedio...
    expect(a.peorMes).toBeNull()
    expect(a.promedioMensual).toBe(3000)
    // ...pero lo vendido igual suma al total del año.
    expect(a.total.ventasTotales).toBe(3500)
  })

  it('un año sin nada cargado no explota', () => {
    const a = resumirAnio('2020', [], [], YA_CERRADO)
    expect(a.meses).toEqual([])
    expect(a.mejorMes).toBeNull()
    expect(a.promedioMensual).toBe(0)
  })
})

describe('precioDesactualizado', () => {
  const base = { fechaPrecioVenta: '2026-08-01', precioVenta: 5000 }

  it('un precio tocado el mes pasado esta al dia', () => {
    expect(precioDesactualizado(producto(base))).toBe(false)
  })

  it('un precio que no se toca hace dos años esta vencido', () => {
    expect(precioDesactualizado(producto({ ...base, fechaPrecioVenta: '2024-01-10' }))).toBe(true)
  })

  it('sin fecha de precio se considera vencido: nadie sabe de cuando es', () => {
    expect(precioDesactualizado(producto({ ...base, fechaPrecioVenta: null }))).toBe(true)
  })

  it('un producto sin precio de venta no cuenta como "precio viejo"', () => {
    // Ese caso ya se avisa por otro lado; sumarlo aca seria ruido.
    expect(precioDesactualizado(producto({ ...base, precioVenta: null }))).toBe(false)
  })

  it('un archivado no molesta mas', () => {
    expect(
      precioDesactualizado(producto({ ...base, fechaPrecioVenta: '2020-01-01', archivado: true })),
    ).toBe(false)
  })

  it('es independiente de la fecha del costo', () => {
    // Costo viejisimo pero precio remarcado ayer: el precio NO esta vencido.
    const p = producto({ ...base, fechaCompra: '2021-01-01', fechaPrecioVenta: '2026-08-15' })
    expect(precioDesactualizado(p)).toBe(false)
    expect(costoDesactualizado(p)).toBe(true)
  })
})

describe('precioAtrasado', () => {
  it('avisa cuanto le falta al precio para llegar a su rentabilidad', () => {
    // 510 de costo con 165 % de markup -> 1.351,5, redondeado para arriba 1.400.
    const r = precioAtrasado(producto({ precioCompra: 510, rentabilidad: 1.65, precioVenta: 500 }))
    expect(r).toEqual({ actual: 500, sugerido: 1400, falta: 900 })
  })

  it('un precio que ya esta donde tiene que estar no aparece', () => {
    expect(
      precioAtrasado(producto({ precioCompra: 510, rentabilidad: 1.65, precioVenta: 1400 })),
    ).toBeNull()
  })

  it('cobrar de mas tampoco es un problema para este aviso', () => {
    expect(
      precioAtrasado(producto({ precioCompra: 510, rentabilidad: 1.65, precioVenta: 2000 })),
    ).toBeNull()
  })

  it('una diferencia chica se deja pasar: es redondeo, no un olvido', () => {
    // Sugerido 1.400; a 1.360 le falta menos del 5 %.
    expect(
      precioAtrasado(producto({ precioCompra: 510, rentabilidad: 1.65, precioVenta: 1360 })),
    ).toBeNull()
  })

  it('sin costo o sin rentabilidad no se puede calcular', () => {
    expect(precioAtrasado(producto({ precioCompra: null, rentabilidad: 1.3 }))).toBeNull()
    expect(precioAtrasado(producto({ precioCompra: 500, rentabilidad: null }))).toBeNull()
  })

  it('no depende de las fechas: costo y precio recientes y aun asi atrasado', () => {
    const p = producto({
      precioCompra: 10000,
      rentabilidad: 1.3,
      precioVenta: 15000,
      fechaCompra: '2026-08-01',
      fechaPrecioVenta: '2026-08-01',
    })
    expect(costoDesactualizado(p)).toBe(false)
    expect(precioDesactualizado(p)).toBe(false)
    expect(precioAtrasado(p)).toEqual({ actual: 15000, sugerido: 23000, falta: 8000 })
  })
})

describe('un producto descontinuado deja de reclamar mantenimiento', () => {
  // Es lo que pasaba en el local: Gabriela marcaba productos como
  // descontinuados y le seguian apareciendo en la lista de pendientes,
  // porque el unico aviso que la respetaba era el del costo.
  const viejo = '2023-02-27'
  const muerto = producto({
    descontinuado: true,
    stock: 0,
    fechaCompra: viejo,
    fechaPrecioVenta: viejo,
    precioCompra: 1000,
    rentabilidad: 1.3,
    precioVenta: 1500, // por debajo de los 2.300 que dice su markup
  })

  it('no pide reponer stock de algo que no se repone', () => {
    expect(sinStock(muerto)).toBe(false)
    expect(sinStock({ ...muerto, descontinuado: false })).toBe(true)
  })

  it('no reclama remarcar el precio', () => {
    expect(precioDesactualizado(muerto)).toBe(false)
    expect(precioDesactualizado({ ...muerto, descontinuado: false })).toBe(true)
  })

  it('no reclama subirlo al markup: se esta liquidando', () => {
    expect(precioAtrasado(muerto)).toBeNull()
    expect(precioAtrasado({ ...muerto, descontinuado: false })).not.toBeNull()
  })

  it('no reclama actualizar el costo', () => {
    expect(costoDesactualizado(muerto)).toBe(false)
  })

  it('pero si se vende por debajo del costo sigue avisando: eso es plata que sale hoy', () => {
    expect(precioBajoCosto({ ...muerto, precioCompra: 2000, precioVenta: 1500 })).toBe(true)
  })
})

describe('esCierreTardio', () => {
  const HOY = '2026-08-22'

  it('el turno de hoy que todavia no tiene turno siguiente no es tardio', () => {
    expect(esCierreTardio({ fecha: HOY, turno: 'M' }, [{ turno: 'M' }], HOY)).toBe(false)
  })

  it('el turno de la tarde de hoy nunca es tardio: no hay turno despues', () => {
    expect(esCierreTardio({ fecha: HOY, turno: 'T' }, [{ turno: 'M' }, { turno: 'T' }], HOY)).toBe(
      false,
    )
  })

  it('cerrar la mañana cuando la tarde ya arranco es tardio', () => {
    expect(esCierreTardio({ fecha: HOY, turno: 'M' }, [{ turno: 'M' }, { turno: 'T' }], HOY)).toBe(
      true,
    )
  })

  it('cualquier turno de un dia anterior es tardio', () => {
    expect(esCierreTardio({ fecha: '2026-08-21', turno: 'T' }, [{ turno: 'T' }], HOY)).toBe(true)
    expect(esCierreTardio({ fecha: '2026-07-30', turno: 'M' }, [{ turno: 'M' }], HOY)).toBe(true)
  })

  it('un turno con fecha futura no es tardio', () => {
    // Puede pasar si alguien se equivoca de fecha al abrir. Es un error,
    // pero no es una correccion sobre el pasado: no va por autorizacion.
    expect(esCierreTardio({ fecha: '2026-08-23', turno: 'M' }, [{ turno: 'M' }], HOY)).toBe(false)
  })
})

describe('costoSospechoso', () => {
  it('el caso de TM051: costo al que le falta un cero', () => {
    // Numeros inventados, con la forma del caso real: costo 2.000 y venta
    // 50.400 con 150% de markup. El precio que esa rentabilidad pide seria
    // 5.000, o sea diez veces menos.
    const r = costoSospechoso(
      producto({ precioCompra: 2000, precioVenta: 50400, rentabilidad: 1.5 }),
    )
    expect(r).not.toBeNull()
    expect(r!.veces).toBeCloseTo(10.08, 1)
    expect(r!.segun).toBe('rentabilidad')
    expect(r!.costoProbable).toBe(20000)
  })

  it('un producto normal no salta', () => {
    expect(
      costoSospechoso(producto({ precioCompra: 20000, precioVenta: 50400, rentabilidad: 1.5 })),
    ).toBeNull()
  })

  it('una oferta fuerte tampoco salta', () => {
    // se vende al doble de lo que pide su rentabilidad: caro, no absurdo
    expect(
      costoSospechoso(producto({ precioCompra: 10000, precioVenta: 46000, rentabilidad: 1.3 })),
    ).toBeNull()
  })

  it('justo en el limite no salta, y apenas pasado si', () => {
    const casi = producto({ precioCompra: 1000, precioVenta: 2300 * 5.9, rentabilidad: 1.3 })
    const pasado = producto({ precioCompra: 1000, precioVenta: 2300 * 6.1, rentabilidad: 1.3 })
    expect(costoSospechoso(casi)).toBeNull()
    expect(costoSospechoso(pasado)).not.toBeNull()
  })

  it('sin rentabilidad se mira el precio pelado, y con la vara mas alta', () => {
    expect(costoSospechoso(producto({ precioCompra: 1000, precioVenta: 12000 }))).toBeNull()
    const r = costoSospechoso(producto({ precioCompra: 1000, precioVenta: 23000 }))
    expect(r).not.toBeNull()
    expect(r!.segun).toBe('precio')
  })

  it('no sugiere un cero de mas cuando el numero no cierra', () => {
    // 20 veces desviado: con un cero mas quedaria vendiendo a 2 veces
    // menos de lo que costo, asi que el cero no es la explicacion.
    const r = costoSospechoso(
      producto({ precioCompra: 300, precioVenta: 300 * 2.65 * 20, rentabilidad: 1.65 }),
    )
    expect(r).not.toBeNull()
    expect(r!.costoProbable).toBeUndefined()
  })

  it('vender bajo costo es el problema opuesto y no entra acá', () => {
    expect(
      costoSospechoso(producto({ precioCompra: 12500, precioVenta: 8750, rentabilidad: 1.3 })),
    ).toBeNull()
  })

  it('sin costo o sin precio no se puede decir nada', () => {
    expect(costoSospechoso(producto({ precioVenta: 50400, rentabilidad: 1.5 }))).toBeNull()
    expect(costoSospechoso(producto({ precioCompra: 2000, rentabilidad: 1.5 }))).toBeNull()
  })

  it('un archivado no molesta', () => {
    expect(
      costoSospechoso(
        producto({ precioCompra: 2000, precioVenta: 50400, rentabilidad: 1.5, archivado: true }),
      ),
    ).toBeNull()
  })
})

describe('un ticket pagado con dos medios (06/11)', () => {
  // Un mate de $ 40.000 y una bombilla de $ 10.000: $ 30.000 en efectivo
  // y $ 20.000 con débito. El mate quedo partido entre los dos medios.
  const ticket = [
    venta({
      id: 'r0', ticketId: 't1', total: 40000, cantidad: 1, medioPago: 'EFECTIVO',
      pagos: [{ medio: 'EFECTIVO', monto: 30000 }, { medio: 'DEBITO', monto: 10000 }],
    }),
    venta({ id: 'r1', ticketId: 't1', total: 10000, cantidad: 1, medioPago: 'DEBITO', pagos: [{ medio: 'DEBITO', monto: 10000 }] }),
  ]

  it('el efectivo esperado del turno cuenta solo lo cobrado en efectivo', () => {
    const r = resumirJornada(0, ticket, [])
    expect(r.efectivo).toBe(30000)
    expect(r.banco).toBe(20000)
    expect(r.unidades).toBe(2)
  })

  it('en el mes, un ticket es una operación aunque tenga dos productos', () => {
    const r = resumirMes([...ticket, venta({ id: 'suelta', total: 5000 })], [])
    expect(r.operaciones).toBe(2)
    expect(r.ventasEfectivo).toBe(35000)
    expect(r.ventasBanco).toBe(20000)
  })

  it('el recargo de tarjeta suma plata pero no unidades', () => {
    const r = resumirJornada(
      0,
      [
        venta({ id: 'm', ticketId: 't2', total: 40000, cantidad: 1, medioPago: 'CREDITO' }),
        venta({ id: 'rec', ticketId: 't2', codigo: 'REC-TARJETA', total: 6000, cantidad: 1, costoUnitario: 0, medioPago: 'CREDITO' }),
      ],
      [],
    )
    expect(r.banco).toBe(46000)
    expect(r.unidades).toBe(1)
  })
})

describe('el resultado del mes: proveedores, retiros, comisiones e impuesto (18/12, COD-034 y COD-047)', () => {
  // Montos inventados.
  const ventaCon = (id: string, total: number, pagos: Venta['pagos']) =>
    venta({ id, total, precioUnitario: total, costoUnitario: 0, medioPago: pagos![0].medio, pagos })

  it('los pagos a proveedores no restan: la mercadería ya restó al venderse; se informan aparte', () => {
    const r = resumirMes(
      [venta({ total: 10000, precioUnitario: 10000, costoUnitario: 4000 })],
      [
        movimiento({ id: 'p', categoria: 'PROVEEDORES', monto: 3000, esVariable: true }),
        movimiento({ id: 'o', categoria: 'OTROS', monto: 500, esVariable: true }),
      ],
    )
    expect(r.costoMercaderia).toBe(4000)
    expect(r.gastosVariables).toBe(500)
    expect(r.margenContribucion).toBe(5500)
    expect(r.pagosProveedores).toBe(3000)
    expect(desglosarGastos([movimiento({ id: 'p', categoria: 'PROVEEDORES', monto: 3000 })]).total).toBe(0)
  })

  it('los retiros de los dueños no son gasto: van abajo del resultado', () => {
    const r = resumirMes(
      [venta({ total: 10000, precioUnitario: 10000, costoUnitario: 4000 })],
      [
        movimiento({ id: 'f', tipo: 'GASTO_CAJA_GRANDE', categoria: 'ALQUILER', monto: 2000, esVariable: false }),
        movimiento({ id: 'r', tipo: 'GASTO_CAJA_GRANDE', categoria: 'RETIRO SOCIOS', monto: 1500, esVariable: false }),
      ],
    )
    expect(r.gastosFijos).toBe(2000)
    expect(r.resultado).toBe(4000)
    expect(r.retirosDuenos).toBe(1500)
    expect(r.despuesDeRetiros).toBe(2500)
  })

  it('las comisiones de tarjeta restan después del margen, con el % de cada cobro; los que no lo tienen, se cuentan', () => {
    const r = resumirMes(
      [
        ventaCon('a', 10000, [{ medio: 'CREDITO', monto: 10000, comisionPct: 10 }]),
        ventaCon('b', 2000, [{ medio: 'DEBITO', monto: 2000, comisionPct: 1.5 }]),
        ventaCon('c', 3000, [{ medio: 'CREDITO', monto: 3000 }]),
        ventaCon('d', 5000, [{ medio: 'EFECTIVO', monto: 5000 }]),
        ventaCon('e', 1000, [{ medio: 'QR', monto: 1000 }]),
      ],
      [],
    )
    expect(r.margenContribucion).toBe(21000)
    expect(r.comisionesTarjeta).toBe(1000 + 30)
    expect(r.cobrosSinComision).toBe(1)
    expect(r.montoSinComision).toBe(3000)
    expect(r.resultado).toBe(21000 - 1030)
  })

  it('un cobro mixto: la comisión va solo sobre la parte con tarjeta', () => {
    const r = resumirMes([ventaCon('m', 4000, [{ medio: 'EFECTIVO', monto: 1000 }, { medio: 'CREDITO', monto: 3000, comisionPct: 10 }])], [])
    expect(r.comisionesTarjeta).toBe(300)
  })

  it('el impuesto a los débitos y créditos: solo lo que entra en las cuentas marcadas, nunca el efectivo', () => {
    const ventas = [
      ventaCon('q', 10000, [{ medio: 'QR', monto: 10000, cuenta: 'banco' }]),
      ventaCon('t', 20000, [{ medio: 'TRANSFERENCIA', monto: 20000, cuenta: 'mercadoPago' }]),
      // Sin cuenta guardada: la de Ajustes para ese medio.
      ventaCon('c', 5000, [{ medio: 'CREDITO', monto: 5000, comisionPct: 0 }]),
      ventaCon('e', 7000, [{ medio: 'EFECTIVO', monto: 7000 }]),
    ]
    const sin = resumirMes(ventas, [])
    expect(sin.impuestoDebitosCreditos).toBe(0)
    // Aunque el efectivo apuntara a una cuenta marcada, no paga: no entra en ningún banco.
    const con = resumirMes(ventas, [], { acreditaEn: { CREDITO: 'banco', EFECTIVO: 'banco' }, cuentasConImpuesto: new Set(['banco']) })
    expect(IMPUESTO_DEBITOS_CREDITOS_PCT).toBe(0.6)
    expect(con.impuestoDebitosCreditos).toBe(60 + 30)
    expect(con.resultado).toBe(sin.resultado - 90)
  })

  it('el año pasa las mismas opciones a cada mes', () => {
    const a = resumirAnio('2026', [ventaCon('q', 10000, [{ medio: 'QR', monto: 10000, cuenta: 'banco' }])], [], '2026-12-18', {
      cuentasConImpuesto: new Set(['banco']),
    })
    expect(a.meses[0].impuestoDebitosCreditos).toBe(60)
    expect(a.total.impuestoDebitosCreditos).toBe(60)
  })
})
