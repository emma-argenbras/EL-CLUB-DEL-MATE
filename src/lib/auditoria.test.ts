import { describe, expect, it } from 'vitest'
import type { Jornada, Movimiento, MovimientoProveedor, PedidoInsumo, Producto, Vencimiento, Venta } from '../db/db'
import {
  auditar,
  CONTROLES,
  diferenciasDeLosCierres,
  hallazgosVisibles,
  revisionCompleta,
  puntajeSalud,
  type DatosAuditoria,
  type Hallazgo,
} from './auditoria'

function producto(parcial: Partial<Producto>): Producto {
  return {
    codigo: 'COD1',
    descripcion: 'Producto',
    proveedor: null,
    proveedorId: 'prov1',
    fechaCompra: new Date().toISOString().slice(0, 10),
    precioCompra: 1000,
    rentabilidad: 1.3,
    precioVenta: 2300,
    fechaPrecioVenta: new Date().toISOString().slice(0, 10),
    busqueda: 'producto',
    stock: null,
    activo: true,
    ...parcial,
  }
}

function jornada(parcial: Partial<Jornada>): Jornada {
  return {
    id: 'j1',
    fecha: '2026-08-01',
    turno: 'M',
    estado: 'cerrado',
    vendedor: null,
    cajaInicial: 0,
    horaApertura: null,
    horaCierre: null,
    arqueoApertura: null,
    arqueoCierre: null,
    notas: null,
    ...parcial,
  }
}

function venta(parcial: Partial<Venta>): Venta {
  return {
    id: 'v1',
    jornadaId: 'j1',
    fecha: '2026-08-01',
    hora: '10:00',
    codigo: 'COD1',
    descripcion: 'Producto',
    cantidad: 1,
    precioUnitario: 2300,
    costoUnitario: 1000,
    medioPago: 'EFECTIVO',
    total: 2300,
    vendedor: null,
    ...parcial,
  }
}

function movimiento(parcial: Partial<Movimiento>): Movimiento {
  return {
    id: 'm1',
    fecha: '2026-08-01',
    tipo: 'GASTO_CAJA_GRANDE',
    concepto: 'Gasto',
    monto: 1000,
    categoria: 'OTROS',
    jornadaId: null,
    esVariable: true,
    ...parcial,
  }
}

/** Un negocio sano: todos los dias del mes cargados y sin nada pendiente. */
function datos(parcial: Partial<DatosAuditoria> = {}): DatosAuditoria {
  const jornadas: Jornada[] = []
  for (let dia = 1; dia <= 10; dia++) {
    jornadas.push(
      jornada({ id: `j${dia}`, fecha: `2026-08-${String(dia).padStart(2, '0')}` }),
    )
  }
  return {
    productos: [producto({})],
    proveedores: [{ id: 'prov1', nombre: 'MOHICANO', contacto: null, notas: null, activo: true }],
    jornadas,
    ventas: [venta({})],
    movimientos: [],
    movimientosMesAnterior: [],
    ventasPorJornada: new Map(),
    movimientosPorJornada: new Map(),
    cuentaCorriente: [],
    estadoNube: 'sincronizado',
    errorNube: null,
    // Sincronizo hoy mismo: un negocio sano no tiene el aviso de atraso.
    ultimaSync: Date.parse('2026-08-11T12:00:00'),
    hoy: '2026-08-11',
    mes: '2026-08',
    ...parcial,
  }
}

function buscar(hallazgos: Hallazgo[], id: string): Hallazgo | undefined {
  return hallazgos.find((h) => h.id === id)
}

describe('auditar: un negocio al dia', () => {
  it('no encuentra nada para reportar', () => {
    expect(auditar(datos())).toEqual([])
  })
})

describe('auditar: caja', () => {
  it('avisa de los turnos que quedaron abiertos de dias anteriores', () => {
    const h = buscar(
      auditar(datos({ jornadas: [jornada({ fecha: '2026-08-05', estado: 'abierto' })] })),
      'caja-turnos-abiertos',
    )
    expect(h?.nivel).toBe('critico')
    expect(h?.cantidad).toBe(1)
  })

  it('el turno de hoy todavia abierto no es un problema', () => {
    const hallazgos = auditar(
      datos({ jornadas: [jornada({ fecha: '2026-08-11', estado: 'abierto' })] }),
    )
    expect(buscar(hallazgos, 'caja-turnos-abiertos')).toBeUndefined()
  })

  it('marca los dias del mes que quedaron sin caja cargada', () => {
    const h = buscar(
      auditar(datos({ jornadas: [jornada({ fecha: '2026-08-01' })] })),
      'caja-dias-sin-cargar',
    )
    // Del 2 al 10: el dia de hoy (11) no cuenta, todavia puede cargarse.
    // Son 9 dias, pero el 2 y el 9 de agosto de 2026 son domingo.
    expect(h?.cantidad).toBe(7)
  })

  it('no reclama la caja de un feriado (20/11), y sí la del día de al lado', () => {
    // Noviembre de 2026, mirado el martes 24: hay caja de lunes a sábado,
    // menos el lunes 9 (visita del papa) y el lunes 23 (Soberanía Nacional).
    const conCaja = ['02', '03', '04', '05', '06', '07', '10', '11', '12', '13', '14', '16', '17', '18', '19', '20', '21']
    const jornadas = conCaja.map((d) => jornada({ fecha: `2026-11-${d}`, estado: 'cerrado' }))
    const enNoviembre = (j: Jornada[]) => auditar({ ...datos({ jornadas: j }), mes: '2026-11', hoy: '2026-11-24' })
    expect(buscar(enNoviembre(jornadas), 'caja-dias-sin-cargar')).toBeUndefined()
    // Sin la del viernes 20 sí avisa, y solo de ese día.
    const sinEl20 = enNoviembre(jornadas.filter((j) => j.fecha !== '2026-11-20'))
    expect(buscar(sinEl20, 'caja-dias-sin-cargar')?.cantidad).toBe(1)
    expect(buscar(sinEl20, 'caja-dias-sin-cargar')?.detalle).toMatch(/2026-11-20/)
  })

  it('en un mes que ya pasó no reclama días que no existen (29, 30 y 31 de febrero)', () => {
    const febrero = ['02', '03', '04', '05', '06', '07', '09', '10', '11', '12', '13', '14', '18', '19', '20', '21', '23', '24', '25', '26', '27', '28']
    const jornadas = febrero.map((d) => jornada({ fecha: `2026-02-${d}`, estado: 'cerrado' }))
    // El 16 y el 17 fueron carnaval; los domingos no cuentan.
    const h = auditar({ ...datos({ jornadas }), mes: '2026-02', hoy: '2026-03-10' })
    expect(buscar(h, 'caja-dias-sin-cargar')).toBeUndefined()
  })

  it('detecta las diferencias de caja de los cierres del mes', () => {
    const cerrada = jornada({
      id: 'jx',
      fecha: '2026-08-02',
      cajaInicial: 10000,
      arqueoCierre: { billetes: { '1000': 12 }, monedas: 0 },
    })
    const hallazgos = auditar(
      datos({
        jornadas: [cerrada],
        // Vendio 1000 en efectivo: deberia cerrar con 11000, y conto 12000.
        ventasPorJornada: new Map([['jx', [venta({ total: 1000, medioPago: 'EFECTIVO' })]]]),
      }),
    )
    const h = buscar(hallazgos, 'caja-diferencias')
    expect(h?.cantidad).toBe(1)
    expect(h?.monto).toBe(1000)
  })
})

describe('auditar: productos', () => {
  it('lo mas grave es vender por debajo del costo', () => {
    const hallazgos = auditar(
      datos({ productos: [producto({ precioCompra: 12500, precioVenta: 8750 })] }),
    )
    const h = buscar(hallazgos, 'productos-bajo-costo')
    expect(h?.nivel).toBe('critico')
    expect(h?.monto).toBe(3750)
    // Y por ser lo mas grave, encabeza la lista.
    expect(hallazgos[0].id).toBe('productos-bajo-costo')
  })

  it('vender por debajo del costo cuenta la bolsa, y lo dice (COD-059)', () => {
    const barato = producto({ precioCompra: 250, precioVenta: 500 })
    expect(buscar(auditar(datos({ productos: [barato] })), 'productos-bajo-costo')).toBeUndefined()
    const h = buscar(auditar(datos({ productos: [barato], bolsa: 300 })), 'productos-bajo-costo')
    expect(h?.monto).toBe(50)
    expect(h?.detalle).toMatch(/contando la bolsa de regalo de \$\s300/)
  })

  it('avisa de los productos agotados', () => {
    const h = buscar(auditar(datos({ productos: [producto({ stock: 0 })] })), 'productos-sin-stock')
    expect(h?.cantidad).toBe(1)
  })

  it('avisa de los costos vencidos', () => {
    const vieja = new Date()
    vieja.setMonth(vieja.getMonth() - 8)
    const h = buscar(
      auditar(datos({ productos: [producto({ fechaCompra: vieja.toISOString().slice(0, 10) })] })),
      'productos-costo-vencido',
    )
    expect(h?.cantidad).toBe(1)
  })

  it('un producto archivado no ensucia ninguna cuenta', () => {
    const hallazgos = auditar(
      datos({
        productos: [producto({ archivado: true, precioCompra: 12500, precioVenta: 100, stock: 0 })],
      }),
    )
    expect(hallazgos).toEqual([])
  })

  it('avisa de las ventas del mes sin costo cargado, con el monto', () => {
    const h = buscar(
      auditar(datos({ ventas: [venta({ costoUnitario: null, total: 5000 })] })),
      'ventas-sin-costo',
    )
    expect(h?.monto).toBe(5000)
    expect(h?.soloOwner).toBe(true)
  })

  it('no promete que cargando el costo se corrige solo (28/11, COD-006): las ventas hechas guardan el suyo', () => {
    const h = buscar(auditar(datos({ ventas: [venta({ costoUnitario: null, total: 5000 })] })), 'ventas-sin-costo')
    expect(h?.comoSeResuelve).not.toMatch(/se corrige solo/)
    expect(h?.comoSeResuelve).toContain('las próximas ventas')
  })
})

describe('auditar: proveedores y gastos', () => {
  function movProv(parcial: Partial<MovimientoProveedor>): MovimientoProveedor {
    return {
      id: 'mp1',
      proveedorId: 'prov1',
      tipo: 'compra',
      fecha: '2026-08-01',
      monto: 5000,
      medioPago: null,
      items: null,
      notas: null,
      ...parcial,
    }
  }

  it('suma lo que se le debe a cada proveedor', () => {
    const h = buscar(
      auditar(
        datos({
          cuentaCorriente: [
            movProv({ monto: 5000 }),
            movProv({ id: 'mp2', tipo: 'pago', monto: 2000 }),
          ],
        }),
      ),
      'proveedores-saldo',
    )
    expect(h?.monto).toBe(3000)
    expect(h?.detalle).toContain('MOHICANO')
  })

  it('un proveedor ya pagado no aparece', () => {
    const hallazgos = auditar(
      datos({
        cuentaCorriente: [movProv({ monto: 5000 }), movProv({ id: 'mp2', tipo: 'pago', monto: 5000 })],
      }),
    )
    expect(buscar(hallazgos, 'proveedores-saldo')).toBeUndefined()
  })

  it('avisa si falta cargar un gasto que se pago el mes pasado', () => {
    const h = buscar(
      auditar(
        datos({
          movimientosMesAnterior: [movimiento({ categoria: 'ALQUILER', esVariable: false })],
        }),
      ),
      'gastos-habituales-faltantes',
    )
    expect(h?.detalle).toContain('ALQUILER')
  })

  it('no reclama un gasto que este negocio nunca tuvo', () => {
    const hallazgos = auditar(datos({ movimientosMesAnterior: [] }))
    expect(buscar(hallazgos, 'gastos-habituales-faltantes')).toBeUndefined()
  })

  it('UN GASTO PAGADO DEL CAJÓN DEL TURNO TAMBIÉN CUENTA (28/11, COD-006): un sueldo, por ejemplo', () => {
    // Hasta el 28/11 miraba solo la caja grande, y el aviso no se iba.
    const hallazgos = auditar(
      datos({
        movimientos: [movimiento({ tipo: 'EGRESO_CAJA', categoria: 'SUELDOS', jornadaId: 'j1' })],
        movimientosMesAnterior: [movimiento({ categoria: 'SUELDOS' })],
      }),
    )
    expect(buscar(hallazgos, 'gastos-habituales-faltantes')).toBeUndefined()
    // Y lo que el mes pasado se pagó del cajón también se espera este mes.
    const otro = auditar(datos({ movimientosMesAnterior: [movimiento({ tipo: 'EGRESO_CAJA', categoria: 'SUELDOS' })] }))
    expect(buscar(otro, 'gastos-habituales-faltantes')?.detalle).toContain('SUELDOS')
  })

  it('si ya se cargo este mes, no molesta', () => {
    const hallazgos = auditar(
      datos({
        movimientos: [movimiento({ categoria: 'ALQUILER' })],
        movimientosMesAnterior: [movimiento({ categoria: 'ALQUILER' })],
      }),
    )
    expect(buscar(hallazgos, 'gastos-habituales-faltantes')).toBeUndefined()
  })
})

describe('la agenda de vencimientos (06/11)', () => {
  const venc = (parcial: Partial<Vencimiento> = {}): Vencimiento => ({
    id: 'alq', concepto: 'Alquiler', dia: 10, montoAproximado: 350000, categoria: 'ALQUILER', cuenta: 'cajaGrande',
    esVariable: false, avisarDiasAntes: 3, desde: '2026-08-01', activo: true, notas: null, ...parcial,
  })
  const pagado = (id: string, periodo: string, fecha: string) =>
    movimiento({ id: `p-${id}-${periodo}`, fecha, categoria: 'ALQUILER', vencimiento: { id, periodo } })

  it('vencido: para hoy, solo para quien está al mando', () => {
    const h = buscar(auditar(datos({ hoy: '2026-08-11', vencimientos: [venc()] })), 'vencimientos-hoy')
    expect([h?.nivel, h?.soloOwner, h?.ruta, h?.monto]).toEqual(['critico', true, '/vencimientos', 350000])
    expect(h?.titulo).toBe('Alquiler: venció ayer')
  })

  it('vence en dos días: para esta semana, no para hoy', () => {
    const hallazgos = auditar(datos({ hoy: '2026-08-08', vencimientos: [venc()] }))
    const h = buscar(hallazgos, 'vencimientos-proximos')
    expect([h?.nivel, h?.titulo]).toEqual(['importante', 'Alquiler: vence en 2 días'])
    expect(buscar(hallazgos, 'vencimientos-hoy')).toBeUndefined()
  })

  it('pagado: no avisa', () => {
    const hallazgos = auditar(
      datos({ hoy: '2026-08-11', vencimientos: [venc()], movimientos: [pagado('alq', '2026-08', '2026-08-09')] }),
    )
    expect(buscar(hallazgos, 'vencimientos-hoy')).toBeUndefined()
    expect(buscar(hallazgos, 'vencimientos-proximos')).toBeUndefined()
  })

  it('lo que está en la agenda no se avisa dos veces como gasto habitual faltante', () => {
    const hallazgos = auditar(
      datos({
        hoy: '2026-08-08',
        vencimientos: [venc()],
        movimientosMesAnterior: [movimiento({ categoria: 'ALQUILER', esVariable: false })],
      }),
    )
    expect(buscar(hallazgos, 'gastos-habituales-faltantes')).toBeUndefined()
    expect(buscar(hallazgos, 'vencimientos-proximos')).toBeDefined()
  })
})

describe('los pedidos de insumos (06/11)', () => {
  const pedido = (id: string, estado: 'pendiente' | 'pedido' | 'recibido', cuando: number): PedidoInsumo => ({
    id, que: id, cantidad: null, nota: null, estado, pidio: null, pidioNombre: 'Gabriela', cuando,
    resolvio: null, resolvioNombre: null, resueltoEn: null,
  })

  it('lo que falta y nadie pidió: para esta semana, a quien compra, lo más viejo primero', () => {
    const h = buscar(
      auditar(
        datos({
          hoy: '2026-08-11',
          pedidos: [
            pedido('Bolsas', 'pendiente', Date.parse('2026-08-11T10:00:00')),
            pedido('Papel', 'pendiente', Date.parse('2026-08-08T10:00:00')),
            pedido('Lavandina', 'pedido', Date.parse('2026-08-01T10:00:00')),
          ],
        }),
      ),
      'pedidos-insumos',
    )
    expect([h?.nivel, h?.soloOwner, h?.titulo, h?.cantidad]).toEqual(['importante', true, 'Faltan 2 cosas en el local', 2])
    expect(h?.detalle).toBe('Papel: lo anotó Gabriela hace 3 días · Bolsas: lo anotó Gabriela hoy.')
  })

  it('si todo está pedido o recibido, no avisa', () => {
    const hallazgos = auditar(datos({ pedidos: [pedido('Papel', 'pedido', 1), pedido('Bolsas', 'recibido', 2)] }))
    expect(buscar(hallazgos, 'pedidos-insumos')).toBeUndefined()
  })
})

describe('hallazgosVisibles', () => {
  const todos = auditar(
    datos({
      productos: [producto({ stock: 0 })],
      ventas: [venta({ costoUnitario: null })],
    }),
  )

  it('un dueño ve todo', () => {
    expect(hallazgosVisibles(todos, true, []).length).toBe(todos.length)
  })

  it('un empleado no ve los numeros de ganancia del negocio', () => {
    const suyos = hallazgosVisibles(todos, false, ['caja', 'productos'])
    expect(suyos.some((h) => h.soloOwner)).toBe(false)
    expect(suyos.some((h) => h.id === 'productos-sin-stock')).toBe(true)
  })

  it('un empleado no ve lo de una seccion que tiene apagada', () => {
    const suyos = hallazgosVisibles(todos, false, ['caja'])
    expect(suyos.some((h) => h.id === 'productos-sin-stock')).toBe(false)
  })
})

describe('puntajeSalud', () => {
  it('sin hallazgos da 100', () => {
    expect(puntajeSalud([])).toBe(100)
  })

  it('baja segun la gravedad y nunca es negativo', () => {
    const critico = auditar(datos({ productos: [producto({ precioVenta: 500 })] }))
    expect(puntajeSalud(critico)).toBeLessThan(100)
    expect(puntajeSalud(Array(20).fill(critico[0]))).toBe(0)
  })
})

describe('las dos fechas de la planilla dan avisos distintos', () => {
  const haceDosAnios = new Date()
  haceDosAnios.setFullYear(haceDosAnios.getFullYear() - 2)
  const viejo = haceDosAnios.toISOString().slice(0, 10)

  it('costo viejo con precio remarcado: avisa del reporte, no del precio', () => {
    const hallazgos = auditar(datos({ productos: [producto({ fechaCompra: viejo })] }))
    const ids = hallazgos.map((h) => h.id)
    expect(ids).toContain('productos-costo-vencido')
    expect(ids).not.toContain('productos-precio-vencido')
  })

  it('precio sin remarcar con costo al dia: avisa del precio, no del reporte', () => {
    const hallazgos = auditar(datos({ productos: [producto({ fechaPrecioVenta: viejo })] }))
    const ids = hallazgos.map((h) => h.id)
    expect(ids).toContain('productos-precio-vencido')
    expect(ids).not.toContain('productos-costo-vencido')
  })

  it('el precio por debajo de su rentabilidad aparece aunque las dos fechas sean de hoy', () => {
    // Costo 1.000 con 130 % -> deberia venderse a 2.300, y esta a 1.500.
    const h = buscar(
      auditar(datos({ productos: [producto({ precioVenta: 1500 })] })),
      'productos-precio-atrasado',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.monto).toBe(800)
  })

  it('un producto bien puesto no dispara ninguno de los tres', () => {
    const ids = auditar(datos()).map((h) => h.id)
    expect(ids).not.toContain('productos-precio-atrasado')
    expect(ids).not.toContain('productos-precio-vencido')
    expect(ids).not.toContain('productos-costo-vencido')
  })
})

describe('controles nuevos', () => {
  it('un producto sin precio de venta no se puede vender: avisa', () => {
    const h = buscar(
      auditar(datos({ productos: [producto({ precioVenta: null })] })),
      'productos-sin-precio',
    )
    expect(h?.cantidad).toBe(1)
  })

  it('un descontinuado sin precio no molesta: ya no se vende', () => {
    const hallazgos = auditar(
      datos({ productos: [producto({ precioVenta: null, descontinuado: true })] }),
    )
    expect(hallazgos.map((h) => h.id)).not.toContain('productos-sin-precio')
  })

  it('stock en negativo: se vendio mas de lo que habia', () => {
    const h = buscar(auditar(datos({ productos: [producto({ stock: -3 })] })), 'productos-stock-negativo')
    expect(h?.cantidad).toBe(1)
    // Y no se confunde con "sin stock", que es stock exactamente en cero.
    expect(buscar(auditar(datos({ productos: [producto({ stock: 0 })] })), 'productos-sin-stock')).toBeTruthy()
  })

  it('un producto que figura solo con su codigo', () => {
    const h = buscar(
      auditar(datos({ productos: [producto({ codigo: 'AB12', descripcion: 'AB12' })] })),
      'productos-sin-nombre',
    )
    expect(h?.cantidad).toBe(1)
  })
})

describe('la plata se engancha entre turnos', () => {
  const arqueo = (total: number) => ({ billetes: { '1000': total / 1000 }, monedas: 0 })

  const turno = (fecha: string, t: 'M' | 'T', abre: number, cierra: number): Jornada => ({
    id: `${fecha}-${t}`,
    fecha,
    turno: t,
    estado: 'cerrado',
    cajaInicial: abre,
    arqueoApertura: arqueo(abre),
    arqueoCierre: arqueo(cierra),
    notas: null,
    vendedor: null,
    horaApertura: null,
    horaCierre: null,
  })

  it('si la tarde abre con lo que cerro la mañana, no dice nada', () => {
    const hallazgos = auditar(
      datos({
        jornadas: [turno('2026-08-03', 'M', 10000, 25000), turno('2026-08-03', 'T', 25000, 40000)],
      }),
    )
    expect(hallazgos.map((h) => h.id)).not.toContain('caja-no-engancha')
  })

  it('si falta plata entre un turno y el otro, avisa cuanta', () => {
    const h = buscar(
      auditar(
        datos({
          jornadas: [turno('2026-08-03', 'M', 10000, 25000), turno('2026-08-03', 'T', 5000, 40000)],
        }),
      ),
      'caja-no-engancha',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.monto).toBe(20000)
  })

  it('entre dos turnos que no son seguidos no se compara: la plata pudo ir a caja grande', () => {
    const hallazgos = auditar(
      datos({
        jornadas: [turno('2026-08-03', 'M', 10000, 25000), turno('2026-08-20', 'T', 5000, 40000)],
      }),
    )
    expect(hallazgos.map((h) => h.id)).not.toContain('caja-no-engancha')
  })
})

describe('el mismo turno cargado dos veces', () => {
  it('dos turnos para la misma fecha y horario, con distinto id: avisa', () => {
    // El caso del 31/10: el celular de Gabriela y la Mac de Sandra con
    // el mismo turno, cada uno con su id.
    const h = buscar(
      auditar(
        datos({ jornadas: [...datos().jornadas, jornada({ id: 'gabi-3m', fecha: '2026-08-03', turno: 'M' })] }),
      ),
      'caja-turnos-repetidos',
    )
    expect(h).toBeDefined()
    expect(h?.cantidad).toBe(1)
    expect(h?.detalle).toContain('03/08/2026 mañana')
    expect(h?.ruta).toBe('/turnos')
    expect(h?.soloOwner).toBe(true)
  })

  it('mañana y tarde del mismo dia no son un turno repetido', () => {
    const h = buscar(
      auditar(datos({ jornadas: [...datos().jornadas, jornada({ id: 'j3t', fecha: '2026-08-03', turno: 'T' })] })),
      'caja-turnos-repetidos',
    )
    expect(h).toBeUndefined()
  })

  it('cuenta los de cualquier mes, no solo el actual, y dice cuantas copias de mas hay', () => {
    const h = buscar(
      auditar(
        datos({
          jornadas: [
            ...datos().jornadas,
            jornada({ id: 'a', fecha: '2026-07-10', turno: 'T' }),
            jornada({ id: 'b', fecha: '2026-07-10', turno: 'T' }),
            jornada({ id: 'c', fecha: '2026-07-10', turno: 'T' }),
          ],
        }),
      ),
      'caja-turnos-repetidos',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.detalle).toContain('10/07/2026 tarde')
    expect(h?.detalle).toContain('las 2 copias de más')
  })
})

describe('los turnos repetidos de la importación de la planilla (COD-026)', () => {
  const IMPORTADO = 'Importado desde la planilla de Google Sheets.'
  const conImportados = () =>
    datos({
      jornadas: [
        ...datos().jornadas,
        // Dos copias del mismo turno, las dos de la importación.
        jornada({ id: 'imp-a', fecha: '2026-07-30', turno: 'T', notas: IMPORTADO }),
        jornada({ id: 'imp-b', fecha: '2026-07-30', turno: 'T', notas: IMPORTADO }),
        // Uno cargado a mano y su copia de la importación.
        jornada({ id: 'mano', fecha: '2026-07-31', turno: 'M', notas: null }),
        jornada({ id: 'imp-c', fecha: '2026-07-31', turno: 'M', notas: IMPORTADO }),
      ],
    })

  it('no van a «Por resolver»: el aviso cuenta solo los cargados desde la app', () => {
    expect(buscar(auditar(conImportados()), 'caja-turnos-repetidos')).toBeUndefined()
    const conUnoDeVerdad = conImportados()
    conUnoDeVerdad.jornadas.push(jornada({ id: 'gabi-3m', fecha: '2026-08-03', turno: 'M' }))
    const h = buscar(auditar(conUnoDeVerdad), 'caja-turnos-repetidos')
    expect(h?.cantidad).toBe(1)
    expect(h?.detalle).toContain('03/08/2026 mañana')
    expect(h?.detalle).not.toContain('30/07/2026')
  })

  it('dos cargados a mano y una copia importada siguen siendo un repetido de verdad', () => {
    const d = datos({
      jornadas: [
        ...datos().jornadas,
        jornada({ id: 'x1', fecha: '2026-07-20', turno: 'M', notas: null }),
        jornada({ id: 'x2', fecha: '2026-07-20', turno: 'M', notas: null }),
        jornada({ id: 'x3', fecha: '2026-07-20', turno: 'M', notas: IMPORTADO }),
      ],
    })
    expect(buscar(auditar(d), 'caja-turnos-repetidos')?.detalle).toContain('20/07/2026 mañana')
  })

  it('quien está al mando los ve en una línea de la revisión completa, con hasta cuándo', () => {
    const entrada = conImportados()
    const control = revisionCompleta(auditar(entrada), true, undefined, entrada).find((c) => c.id === 'caja-turnos-repetidos')
    expect(control?.estado).toBe('bien')
    expect(control?.resultado).toContain('2 turnos repetidos de la importación')
    expect(control?.resultado).toContain('hasta el 31/07/2026')
    expect(control?.resultado).toContain('un dueño los limpia de una vez desde Turnos del día')
    // Sin repetidos de la importación, dice lo de siempre.
    const limpio = datos()
    expect(revisionCompleta(auditar(limpio), true, undefined, limpio).find((c) => c.id === 'caja-turnos-repetidos')?.resultado).toBe(
      'Cada fecha y horario tiene un solo turno',
    )
    // Un empleado no ve ese control.
    expect(revisionCompleta(auditar(entrada), false, ['caja'], entrada).some((c) => c.id === 'caja-turnos-repetidos')).toBe(false)
  })

  it('una copia retenida en este aparato no cuenta en la línea', () => {
    const entrada = { ...conImportados(), idsRetenidos: new Set(['imp-b']) }
    const control = revisionCompleta(auditar(entrada), true, undefined, entrada).find((c) => c.id === 'caja-turnos-repetidos')
    expect(control?.resultado).toContain('1 turno repetido de la importación')
  })
})

describe('pagos a proveedores cargados como gasto (COD-029)', () => {
  const gastoProv = (id: string, fecha: string, extra: Partial<Movimiento> = {}): Movimiento =>
    ({ id, tipo: 'GASTO_CAJA_GRANDE', fecha, concepto: 'PAGO TITO', monto: 100, categoria: 'PROVEEDORES', jornadaId: null, esVariable: true, cuenta: 'cajaGrande', ...extra }) as Movimiento

  it('avisa a quien está al mando cuántos hay, del mes y del anterior, y lleva al mes del más reciente', () => {
    const d = datos({
      movimientos: [...datos().movimientos, gastoProv('g1', '2026-08-02', { monto: 300 })],
      movimientosMesAnterior: [gastoProv('g2', '2026-07-20', { tipo: 'EGRESO_CAJA', cuenta: 'cajon' }), gastoProv('g3', '2026-07-21')],
      cuentaCorriente: [{ id: 'p', proveedorId: 'tito', tipo: 'pago', fecha: '2026-07-21', monto: 100, medioPago: 'EFECTIVO', items: null, notas: null, movimientoGastoId: 'g3' }],
    })
    const h = buscar(auditar(d), 'proveedores-pagos-como-gasto')
    expect(h?.cantidad).toBe(2)
    expect(h?.monto).toBe(400)
    expect(h?.titulo).toBe('2 pagos a proveedores cargados como gasto, sin pasar a la cuenta corriente')
    expect(h?.ruta).toBe('/gastos?mes=2026-08')
    expect(h?.soloOwner).toBe(true)
  })

  it('si los de este mes ya están, lleva al mes anterior', () => {
    const d = datos({ movimientosMesAnterior: [gastoProv('g2', '2026-07-20')] })
    expect(buscar(auditar(d), 'proveedores-pagos-como-gasto')?.ruta).toBe('/gastos?mes=2026-07')
  })

  it('sin ninguno sin pasar, no avisa, y la revisión completa lo da por bien', () => {
    const d = datos({ movimientos: [...datos().movimientos, gastoProv('g1', '2026-08-02', { categoria: 'SERVICIOS' })] })
    expect(buscar(auditar(d), 'proveedores-pagos-como-gasto')).toBeUndefined()
    expect(revisionCompleta(auditar(d), true, undefined, d).find((c) => c.id === 'proveedores-pagos-como-gasto')?.estado).toBe('bien')
  })
})

describe('lo retenido en este aparato no cuenta en el Panel', () => {
  it('una copia retenida no es un turno repetido: esta solo aca, con su propio cartel', () => {
    const conCopia = datos({
      jornadas: [...datos().jornadas, jornada({ id: 'copia-3m', fecha: '2026-08-03', turno: 'M' })],
    })
    expect(buscar(auditar(conCopia), 'caja-turnos-repetidos')).toBeDefined()
    expect(
      buscar(auditar({ ...conCopia, idsRetenidos: new Set(['copia-3m']) }), 'caja-turnos-repetidos'),
    ).toBeUndefined()
  })

  it('tampoco cuenta como turno abierto ni sus ventas en los avisos del mes', () => {
    const abierta = jornada({ id: 'copia-abierta', fecha: '2026-08-02', turno: 'T', estado: 'abierto' })
    const conCopia = datos({ jornadas: [...datos().jornadas, abierta] })
    expect(buscar(auditar(conCopia), 'caja-turnos-abiertos')).toBeDefined()
    expect(
      buscar(auditar({ ...conCopia, idsRetenidos: new Set(['copia-abierta']) }), 'caja-turnos-abiertos'),
    ).toBeUndefined()
  })
})

describe('los domingos no se reclaman como dias sin caja', () => {
  it('noviembre 2026: el domingo 1 no falta, el martes 3 si', () => {
    const h = buscar(
      auditar(
        datos({
          mes: '2026-11',
          hoy: '2026-11-05',
          ultimaSync: Date.parse('2026-11-05T12:00:00'),
          jornadas: [
            jornada({ id: 'a', fecha: '2026-11-02' }),
            jornada({ id: 'b', fecha: '2026-11-04' }),
          ],
          ventas: [],
        }),
      ),
      'caja-dias-sin-cargar',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.detalle).toContain('2026-11-03')
    expect(h?.detalle).not.toContain('2026-11-01')
  })
})

describe('revisionCompleta', () => {
  it('lista todos los controles, tambien los que pasaron', () => {
    const hallazgos = auditar(datos())
    const revision = revisionCompleta(hallazgos)
    // Menos los del equipo: quien está al mando los ve en otro control (28/11).
    expect(revision.length).toBe(CONTROLES.filter((c) => !c.soloEquipo).length)
    expect(revision.every((c) => c.estado === 'bien')).toBe(true)
  })

  it('el control que fallo queda marcado con su nivel y su titulo', () => {
    const hallazgos = auditar(datos({ productos: [producto({ precioVenta: null })] }))
    const control = revisionCompleta(hallazgos).find((c) => c.id === 'productos-sin-precio')
    expect(control?.estado).toBe('importante')
    expect(control?.resultado).toContain('no tiene precio de venta')
    expect(control?.hallazgo).toBeTruthy()
  })

  it('a un empleado no se le muestran los controles de ganancia del negocio', () => {
    const revision = revisionCompleta(auditar(datos()), false)
    expect(revision.map((c) => c.id)).not.toContain('ventas-sin-costo')
    expect(revision.map((c) => c.id)).not.toContain('gastos-habituales-faltantes')
  })

  it('sin una seccion habilitada, sus controles no aparecen', () => {
    const revision = revisionCompleta(auditar(datos()), true, ['caja'])
    expect(revision.every((c) => c.modulo === 'caja' || c.modulo === 'sistema')).toBe(true)
  })

  it('cada hallazgo que produce el motor tiene su control declarado', () => {
    // Si alguien agrega un aviso nuevo y se olvida de sumarlo al
    // catalogo, la revision completa lo dejaria afuera sin avisar.
    const todos = auditar(
      datos({
        productos: [producto({ precioVenta: null, stock: -1, descripcion: 'COD1', proveedorId: null })],
        jornadas: [...datos().jornadas, jornada({ id: 'otro', fecha: '2026-08-01' })],
      }),
    )
    const declarados = new Set(CONTROLES.map((c) => c.id))
    for (const h of todos) expect(declarados.has(h.id)).toBe(true)
  })
})

describe('un control que no se pudo correr no cuenta como aprobado', () => {
  it('sin la nube configurada, los controles de respaldo quedan sin revisar', () => {
    const entrada = datos({ estadoNube: 'sin-configurar' })
    const revision = revisionCompleta(auditar(entrada), true, undefined, entrada)
    const sync = revision.filter((c) => c.modulo === 'sistema')
    expect(sync.length).toBe(3)
    expect(sync.every((c) => c.estado === 'no-corrio')).toBe(true)
    // Ninguno se puede revisar y todos dicen el mismo motivo real.
    expect(sync.every((c) => c.resultado.includes('todavía no está activado'))).toBe(true)
  })

  it('con la nube andando, esos mismos controles dan bien', () => {
    const entrada = datos({ estadoNube: 'sincronizado' })
    const revision = revisionCompleta(auditar(entrada), true, undefined, entrada)
    const sync = revision.filter((c) => c.modulo === 'sistema')
    expect(sync.every((c) => c.estado === 'bien')).toBe(true)
  })

  it('sin pasarle los datos no inventa: los da por buenos, como antes', () => {
    const revision = revisionCompleta(auditar(datos({ estadoNube: 'sin-configurar' })))
    expect(revision.filter((c) => c.estado === 'no-corrio').length).toBe(0)
  })
})

describe('visto bueno del dueño sobre las diferencias de caja', () => {
  const arqueo = (total: number) => ({ billetes: { '1000': total / 1000 }, monedas: 0 })

  const cierre = (fecha: string, sobra: number, autorizado = false): Jornada => ({
    id: fecha,
    fecha,
    turno: 'M',
    estado: 'cerrado',
    cajaInicial: 10000,
    arqueoApertura: arqueo(10000),
    // Sin ventas ni movimientos, lo esperado es la caja inicial.
    arqueoCierre: arqueo(10000 + sobra),
    notas: null,
    vendedor: null,
    horaApertura: null,
    horaCierre: null,
    cierreAutorizado: autorizado
      ? { por: 'e@x.com', porNombre: 'Emma', cuando: Date.now(), comentario: null }
      : null,
  })

  it('una diferencia sin revisar se reclama, con su monto', () => {
    const h = buscar(
      auditar(datos({ jornadas: [cierre('2026-08-05', 3000)] })),
      'caja-cierres-sin-visto-bueno',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.monto).toBe(3000)
  })

  it('con el visto bueno dado deja de reclamarse', () => {
    const hallazgos = auditar(datos({ jornadas: [cierre('2026-08-05', 3000, true)] }))
    expect(hallazgos.map((h) => h.id)).not.toContain('caja-cierres-sin-visto-bueno')
  })

  it('CON EL VISTO BUENO DEJA DE RECLAMARSE TAMBIÉN AL EQUIPO (28/11, COD-006): pasa a «Resueltas»', () => {
    // Hasta el 28/11 «N cierres con diferencia este mes» seguía todo el mes
    // aunque el dueño ya hubiera dado el visto bueno. La diferencia no se
    // borra: queda en «Resueltas», con quién y cuándo (avisosResueltos.ts).
    const hallazgos = auditar(datos({ jornadas: [cierre('2026-08-05', 3000, true), cierre('2026-08-06', -2000)] }))
    const h = buscar(hallazgos, 'caja-diferencias')
    expect([h?.cantidad, h?.monto]).toEqual([1, 2000])
    expect(h?.titulo).toContain('sin revisar')
    const todasRevisadas = auditar(datos({ jornadas: [cierre('2026-08-05', 3000, true)] }))
    expect(buscar(todasRevisadas, 'caja-diferencias')).toBeUndefined()
  })

  it('quien está al mando no lo ve dos veces: le queda el del visto bueno, con la más grande', () => {
    const todos = auditar(datos({ jornadas: [cierre('2026-08-05', 3000), cierre('2026-08-06', -5000)] }))
    const delDueno = hallazgosVisibles(todos, true, ['caja'])
    expect(delDueno.map((h) => h.id)).not.toContain('caja-diferencias')
    expect(buscar(delDueno, 'caja-cierres-sin-visto-bueno')?.detalle).toContain('La más grande fue el 2026-08-06')
    const delEquipo = hallazgosVisibles(todos, false, ['caja'])
    expect(delEquipo.map((h) => h.id)).toContain('caja-diferencias')
    expect(buscar(delEquipo, 'caja-diferencias')?.detalle).toContain('La más grande fue el 2026-08-06')
    // Y en la revisión completa tampoco figura dos veces para el dueño.
    expect(revisionCompleta(todos, true, ['caja']).map((c) => c.id)).not.toContain('caja-diferencias')
    expect(revisionCompleta(todos, false, ['caja']).map((c) => c.id)).toContain('caja-diferencias')
  })

  it('las diferencias de los cierres: cada turno cerrado del mes que no dio justo, con su diferencia', () => {
    const d = diferenciasDeLosCierres(datos({ jornadas: [cierre('2026-08-05', 3000, true), cierre('2026-08-06', 0), cierre('2026-08-07', -500)] }))
    expect(d.map((x) => [x.jornada.id, x.diferencia])).toEqual([['2026-08-05', 3000], ['2026-08-07', -500]])
  })

  it('un cierre que dio justo no necesita visto bueno de nadie', () => {
    const hallazgos = auditar(datos({ jornadas: [cierre('2026-08-05', 0)] }))
    expect(hallazgos.map((h) => h.id)).not.toContain('caja-cierres-sin-visto-bueno')
    expect(hallazgos.map((h) => h.id)).not.toContain('caja-diferencias')
  })

  it('solo lo ve un dueño: no es algo que el empleado pueda resolver', () => {
    const todos = auditar(datos({ jornadas: [cierre('2026-08-05', 3000)] }))
    const deEmpleado = hallazgosVisibles(todos, false, ['caja'])
    expect(deEmpleado.map((h) => h.id)).not.toContain('caja-cierres-sin-visto-bueno')
  })
})

describe('sistema: un dispositivo que se quedo atras', () => {
  it('no avisa nada si sincronizo hoy', () => {
    expect(buscar(auditar(datos()), 'sistema-sync-atrasado')).toBeUndefined()
  })

  it('no avisa a los dos dias: puede ser un franco', () => {
    const hallazgos = auditar(datos({ ultimaSync: Date.parse('2026-08-09T12:00:00') }))
    expect(buscar(hallazgos, 'sistema-sync-atrasado')).toBeUndefined()
  })

  it('avisa a los tres dias, con cuantos son', () => {
    const hallazgos = auditar(datos({ ultimaSync: Date.parse('2026-08-08T12:00:00') }))
    const aviso = buscar(hallazgos, 'sistema-sync-atrasado')
    expect(aviso?.titulo).toContain('3 días')
  })

  it('aclara que los datos no se pierden', () => {
    const hallazgos = auditar(datos({ ultimaSync: Date.parse('2026-07-20T12:00:00') }))
    expect(buscar(hallazgos, 'sistema-sync-atrasado')?.detalle).toContain('no se pierden')
  })

  it('no avisa si el dispositivo nunca sincronizo: no hay con que comparar', () => {
    const hallazgos = auditar(datos({ ultimaSync: null }))
    expect(buscar(hallazgos, 'sistema-sync-atrasado')).toBeUndefined()
  })

  it('no avisa si la nube ni siquiera esta configurada', () => {
    const hallazgos = auditar(
      datos({ estadoNube: 'sin-configurar', ultimaSync: Date.parse('2026-01-01T12:00:00') }),
    )
    expect(buscar(hallazgos, 'sistema-sync-atrasado')).toBeUndefined()
  })

  it('el aviso lo ve tambien un empleado: el celular es el suyo', () => {
    const hallazgos = auditar(datos({ ultimaSync: Date.parse('2026-08-01T12:00:00') }))
    const aviso = buscar(hallazgos, 'sistema-sync-atrasado')
    expect(aviso?.soloOwner).toBeFalsy()
  })
})

describe('ventas que no dicen que salio', () => {
  it('ventas sin codigo del mes: aviso con cuantas y por cuanto, que lleva a resolverlas', () => {
    const h = buscar(
      auditar(datos({ ventas: [venta({ codigo: '', fecha: '2026-10-24', total: 9000 }), venta({ fecha: '2026-10-24' })] })),
      'ventas-sin-codigo',
    )
    expect(h?.cantidad).toBe(1)
    expect(h?.monto).toBe(9000)
    expect(h?.ruta).toBe('/ventas-sin-codigo')
  })

  it('el caso del 26/10: SALDOS y DIF con ventas son comodines, y se nombran', () => {
    const SALDOS = producto({ codigo: 'SALDOS', descripcion: 'SALDOS – DE TODO', proveedor: null, proveedorId: null, precioCompra: null, precioVenta: null })
    const DIF = producto({ codigo: 'DIF', descripcion: 'DIF – Diferencia por cambio', proveedor: null, proveedorId: null, precioCompra: null, precioVenta: null })
    const h = buscar(
      auditar(
        datos({
          productos: [SALDOS, DIF],
          ventas: [
            venta({ codigo: 'DIF', total: 39700 }),
            venta({ codigo: 'SALDOS', total: 15000 }),
            venta({ codigo: 'SALDOS', total: 46000 }),
          ],
        }),
      ),
      'productos-comodin',
    )
    expect(h?.nivel).toBe('importante')
    expect(h?.cantidad).toBe(3)
    expect(h?.monto).toBe(100700)
    expect(h?.detalle).toContain('«SALDOS – DE TODO»: 2 ventas')
    expect(h?.detalle).toContain('«DIF – Diferencia por cambio»: 1 venta')
  })

  it('ni unas ni otras: no avisa', () => {
    const hallazgos = auditar(datos({ ventas: [venta({})] }))
    expect(hallazgos.map((h) => h.id)).not.toContain('ventas-sin-codigo')
    expect(hallazgos.map((h) => h.id)).not.toContain('productos-comodin')
  })
})

describe('las ventas cuyo turno no llegó al servidor (07/11)', () => {
  it('un negocio sano no tiene el aviso: cada venta tiene su turno', () => {
    expect(buscar(auditar(datos()), 'caja-turnos-sin-subir')).toBeUndefined()
  })

  it('agrupa por turno, con la fecha, quién lo cargó, cuántas ventas y cuánta plata', () => {
    const h = buscar(
      auditar(
        datos({
          ventas: [
            venta({}),
            // La primera venta del turno sin vendedor: se toma el de la que lo tenga.
            venta({ id: 'a1', jornadaId: 'a75ebe2e', fecha: '2026-08-03', total: 1000 }),
            venta({ id: 'a2', jornadaId: 'a75ebe2e', fecha: '2026-08-03', vendedor: 'Gabriela', total: 500 }),
            venta({ id: 'b1', jornadaId: 'bf387987', fecha: '2026-08-04', total: 200 }),
          ],
        }),
      ),
      'caja-turnos-sin-subir',
    )
    expect(h).toBeDefined()
    expect(h?.nivel).toBe('critico')
    expect(h?.titulo).toBe('2 turnos no llegaron al servidor: sus ventas sí')
    expect(h?.detalle).toContain('03/08/2026 (Gabriela), 04/08/2026')
    expect(h?.detalle).toContain('con 3 ventas')
    expect(h?.cantidad).toBe(2)
    expect(h?.monto).toBe(1700)
    expect(h?.soloOwner).toBe(true)
  })
})

describe('turnos viejos cerrados sin conteo (COD-042)', () => {
  it('dejan de reclamarse como abiertos y no piden visto bueno ni cuentan como diferencia', () => {
    const abierto = jornada({ id: 'viejo', fecha: '2026-08-02', estado: 'abierto', cajaInicial: 3000 })
    const ventasPorJornada = new Map([['viejo', [venta({ id: 'vv', jornadaId: 'viejo', fecha: '2026-08-02', total: 5000 })]]])
    const antes = auditar(datos({ jornadas: [...datos().jornadas.filter((j) => j.id !== 'j2'), abierto], ventasPorJornada }))
    expect(buscar(antes, 'caja-turnos-abiertos')).toBeDefined()

    // Como lo deja cerrarTurnosSinConteo: cerrado, sin arqueo de cierre, con la marca.
    const cerrado: Jornada = {
      ...abierto,
      estado: 'cerrado',
      arqueoCierre: null,
      horaCierre: null,
      cerradoSinConteo: { por: null, porNombre: 'Emmanuel', cuando: 1, motivo: 'Cerrado sin conteo: turno viejo' },
    }
    const despues = auditar(datos({ jornadas: [...datos().jornadas.filter((j) => j.id !== 'j2'), cerrado], ventasPorJornada }))
    expect(buscar(despues, 'caja-turnos-abiertos')).toBeUndefined()
    expect(buscar(despues, 'caja-cierres-sin-visto-bueno')).toBeUndefined()
    expect(buscar(despues, 'caja-diferencias')).toBeUndefined()
  })
})
