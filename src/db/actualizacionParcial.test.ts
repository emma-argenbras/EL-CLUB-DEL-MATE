import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, engancharAutor, engancharSync, historialAlDia, type AccionCambio, type Jornada, type Producto } from './db'

function prod(codigo: string): Producto {
  return {
    codigo, descripcion: 'MATE IMPERIAL', proveedor: 'MOHICANO', proveedorId: 'mohicano', fechaCompra: null,
    precioCompra: 20000, rentabilidad: 1.3, precioVenta: 45000, fechaPrecioVenta: null,
    busqueda: codigo.toLowerCase(), stock: 3, activo: true,
  }
}

interface Enviado { tabla: string; accion: AccionCambio; clave: string; doc: Record<string, unknown> | null }

let todos: Enviado[] = []
/** Lo que viajo de esa tabla (el historial tambien viaja, y no es lo que se mira aca). */
const enviadosDe = (tabla: string) => todos.filter((e) => e.tabla === tabla)

beforeEach(async () => {
  await Promise.all([db.productos.clear(), db.jornadas.clear(), db.configuracion.clear(), db.historial.clear()])
  engancharAutor(() => ({ email: 'sucursalconcordia@elclubdelmate.com', nombre: 'Gabriela', rol: 'empleado' }))
  todos = []
  engancharSync((tabla, accion, clave, doc) =>
    todos.push({ tabla, accion, clave, doc: doc as Record<string, unknown> | null }),
  )
})

function jornada(parcial: Partial<Jornada> = {}): Jornada {
  return {
    id: 'j1', fecha: '2026-10-31', turno: 'M', estado: 'abierto', vendedor: null, cajaInicial: 0,
    horaApertura: '09:00', horaCierre: null, arqueoApertura: null, arqueoCierre: null, notas: null,
    ...parcial,
  }
}

/** Ningun nombre de campo con punto: Firestore lo guardaria como un campo suelto. */
function sinCamposConPunto(doc: Record<string, unknown> | null) {
  expect(Object.keys(doc ?? {}).filter((k) => k.includes('.'))).toEqual([])
}

describe('lo que viaja al servidor en cada edicion', () => {
  it('UNA VENTA DESCUENTA STOCK Y MANDA SOLO EL STOCK: el precio viejo del celular no viaja', async () => {
    await db.productos.put(prod('TM015'))
    todos = []
    await db.productos.update('TM015', { stock: 2 })
    const enviados = enviadosDe('productos')
    expect(enviados).toHaveLength(1)
    expect(enviados[0].accion).toBe('actualizar')
    expect(Object.keys(enviados[0].doc!).sort()).toEqual(['actualizadoEn', 'actualizadoPor', 'stock'])
    expect(enviados[0].doc!.stock).toBe(2)
    expect(enviados[0].doc!.actualizadoPor).toBe('sucursalconcordia@elclubdelmate.com')
  })

  it('guardar el formulario entero manda solo lo que cambio', async () => {
    await db.productos.put(prod('TM015'))
    todos = []
    await db.productos.put({ ...prod('TM015'), descripcion: 'MATE IMPERIAL ALPACA', stock: 1 })
    const enviados = enviadosDe('productos')
    expect(enviados[0].accion).toBe('actualizar')
    expect(Object.keys(enviados[0].doc!).sort()).toEqual([
      'actualizadoEn', 'actualizadoPor', 'creadoEn', 'creadoPor', 'descripcion', 'stock',
    ])
  })

  it('guardar el formulario no borra quien creo el producto ni cuando', async () => {
    await db.productos.put(prod('TM015'))
    const antes = await db.productos.get('TM015')
    expect(antes?.creadoPor).toBe('sucursalconcordia@elclubdelmate.com')
    todos = []
    // El formulario arma el objeto de cero, sin creadoEn ni creadoPor.
    await db.productos.put({ ...prod('TM015'), descripcion: 'MATE IMPERIAL ALPACA' })
    const despues = await db.productos.get('TM015')
    expect(despues?.creadoPor).toBe('sucursalconcordia@elclubdelmate.com')
    expect(despues?.creadoEn).toBe(antes?.creadoEn)
    const enviado = enviadosDe('productos')[0].doc!
    expect(enviado.creadoPor).toBe('sucursalconcordia@elclubdelmate.com')
    expect(enviado.creadoEn).toBe(antes?.creadoEn)
  })

  it('un alta sigue mandando el documento entero', async () => {
    await db.productos.put(prod('TM015'))
    const enviados = enviadosDe('productos')
    expect(enviados[0].accion).toBe('guardar')
    expect(enviados[0].doc!.precioVenta).toBe(45000)
    expect(enviados[0].doc!.creadoPor).toBe('sucursalconcordia@elclubdelmate.com')
  })

  it('un campo que se vacia viaja como vacio, no desaparece', async () => {
    // Asi la regla "no se pisa con vacio" lo sigue viendo.
    await db.productos.put(prod('TM015'))
    todos = []
    await db.productos.update('TM015', { proveedor: null })
    expect(enviadosDe('productos')[0].doc).toHaveProperty('proveedor', null)
  })

  it('una ruta con punto viaja como su campo de arriba, entero y con el valor nuevo', async () => {
    await db.jornadas.put(jornada({ arqueoApertura: { billetes: { '1000': 1 }, monedas: 0 } }))
    todos = []
    // Dexie acepta rutas con punto aunque el tipo no las declare.
    await db.jornadas.update('j1', { 'arqueoApertura.monedas': 500 } as never)
    const enviado = enviadosDe('jornadas')[0]
    expect(enviado.accion).toBe('actualizar')
    expect(Object.keys(enviado.doc!).sort()).toEqual(['actualizadoEn', 'arqueoApertura'])
    expect(enviado.doc!.arqueoApertura).toEqual({ billetes: { '1000': 1 }, monedas: 500 })
  })

  it('en las tablas sin autor tambien va parcial', async () => {
    await db.jornadas.put({
      id: 'j1', fecha: '2026-10-31', turno: 'M', estado: 'abierto', vendedor: null, cajaInicial: 0,
      horaApertura: '09:00', horaCierre: null, arqueoApertura: null, arqueoCierre: null, notas: null,
    })
    todos = []
    await db.jornadas.update('j1', { turno: 'T' })
    const enviados = enviadosDe('jornadas')
    expect(enviados[0].accion).toBe('actualizar')
    expect(Object.keys(enviados[0].doc!).sort()).toEqual(['actualizadoEn', 'turno'])
  })
})

describe('un cambio adentro de un objeto llega al servidor (22/12, COD-066)', () => {
  // Numeros inventados. El caso real: el % de QR en Ajustes, con los otros
  // medios ya cargados. La pantalla decia «Listo» y el servidor quedaba
  // con el valor viejo y un campo suelto «porMedio.QR».
  const descuento = (porMedio: Record<string, number | null>) => ({
    id: 'descuento-efectivo', porcentaje: 12, medios: ['EFECTIVO' as const], porMedio,
  })

  it('cambiar un solo % del descuento manda el descuento entero, con el % nuevo', async () => {
    await db.configuracion.put(descuento({ EFECTIVO: 12, DEBITO: 7, TRANSFERENCIA: 7, QR: null }))
    todos = []
    // Ajustes guarda el documento entero, como el formulario.
    await db.configuracion.put(descuento({ EFECTIVO: 12, DEBITO: 7, TRANSFERENCIA: 7, QR: 7 }))
    const enviado = enviadosDe('configuracion')[0]
    expect(enviado.accion).toBe('actualizar')
    sinCamposConPunto(enviado.doc)
    expect(enviado.doc!.porMedio).toEqual({ EFECTIVO: 12, DEBITO: 7, TRANSFERENCIA: 7, QR: 7 })
    // Lo que no cambio no viaja (la lista de medios va siempre: Dexie
    // compara las listas por referencia, y el formulario arma una nueva).
    expect(enviado.doc).not.toHaveProperty('porcentaje')
  })

  it('dos % que cambian a la vez, y uno que se saca, van juntos en el mismo objeto', async () => {
    await db.configuracion.put(descuento({ EFECTIVO: 12, DEBITO: 7, QR: 3 }))
    todos = []
    await db.configuracion.put({ ...descuento({ EFECTIVO: 15, DEBITO: 8 }), porcentaje: 15 })
    const enviado = enviadosDe('configuracion')[0]
    sinCamposConPunto(enviado.doc)
    expect(enviado.doc!.porMedio).toEqual({ EFECTIVO: 15, DEBITO: 8 })
    expect(enviado.doc!.porcentaje).toBe(15)
  })

  it('el historial anota el cambio del descuento, con el de antes y el de ahora', async () => {
    await db.configuracion.put(descuento({ EFECTIVO: 12, QR: null }))
    await historialAlDia()
    await db.historial.clear()
    await db.configuracion.put(descuento({ EFECTIVO: 12, QR: 7 }))
    await historialAlDia()
    const renglones = await db.historial.where('tabla').equals('configuracion').toArray()
    expect(renglones.map((r) => r.campo)).toEqual(['porMedio'])
    expect(renglones[0].valorAnterior).toEqual({ EFECTIVO: 12, QR: null })
    expect(renglones[0].valorNuevo).toEqual({ EFECTIVO: 12, QR: 7 })
  })

  it('los billetes de un arqueo: cambia uno y se saca otro', async () => {
    await db.jornadas.put(jornada({ arqueoCierre: { billetes: { '1000': 2, '500': 1, '100': 4 }, monedas: 30 } }))
    todos = []
    await db.jornadas.update('j1', { arqueoCierre: { billetes: { '1000': 3, '100': 4 }, monedas: 30 } })
    const enviado = enviadosDe('jornadas')[0]
    expect(enviado.accion).toBe('actualizar')
    sinCamposConPunto(enviado.doc)
    expect(enviado.doc!.arqueoCierre).toEqual({ billetes: { '1000': 3, '100': 4 }, monedas: 30 })
  })

  it('lo de este aparato queda igual que lo que viaja', async () => {
    await db.jornadas.put(jornada({ arqueoCierre: { billetes: { '1000': 2 }, monedas: 0 } }))
    todos = []
    await db.jornadas.put(jornada({ arqueoCierre: { billetes: { '1000': 2, '200': 5 }, monedas: 0 }, turno: 'T' }))
    const local = await db.jornadas.get('j1')
    const enviado = enviadosDe('jornadas')[0].doc!
    expect(enviado.arqueoCierre).toEqual(local!.arqueoCierre)
    expect(enviado.turno).toBe('T')
  })

  it('no se pisa el registro de antes al armar lo que viaja', async () => {
    await db.jornadas.put(jornada({ arqueoCierre: { billetes: { '1000': 2 }, monedas: 0 } }))
    const antes = await db.jornadas.get('j1')
    await db.jornadas.put(jornada({ arqueoCierre: { billetes: { '1000': 9 }, monedas: 0 } }))
    expect(antes!.arqueoCierre).toEqual({ billetes: { '1000': 2 }, monedas: 0 })
  })
})

describe('un producto con un cambio adentro de un objeto (COD-066)', () => {
  it('viaja con quien lo edito, como cualquier otra edicion', async () => {
    const solicitud = { por: 'a@prueba.test', porNombre: 'A', cuando: 1, motivo: 'Repetido' }
    await db.productos.put({ ...prod('TM015'), solicitudBorrado: solicitud })
    todos = []
    await db.productos.put({ ...prod('TM015'), solicitudBorrado: { ...solicitud, motivo: 'Es otro codigo' } })
    const enviado = enviadosDe('productos')[0]
    sinCamposConPunto(enviado.doc)
    expect(enviado.doc!.solicitudBorrado).toEqual({ ...solicitud, motivo: 'Es otro codigo' })
    expect(enviado.doc!.actualizadoPor).toBe('sucursalconcordia@elclubdelmate.com')
  })
})

describe('un registro que ya traia un campo suelto con punto (COD-066)', () => {
  // Asi bajaba del servidor antes de que se limpiara al recibir: el
  // descuento con «porMedio.QR» suelto. Ajustes guarda el documento
  // entero, sin ese campo, y Dexie lo informa como «porMedio.QR» borrado.
  it('cambiar otro medio no borra el QR de adentro, ni aca ni en lo que viaja', async () => {
    await db.configuracion.put({
      id: 'descuento-efectivo', porcentaje: 12, medios: ['EFECTIVO'],
      porMedio: { EFECTIVO: 12, DEBITO: 7, QR: 7 }, 'porMedio.QR': 3,
    } as never)
    todos = []
    await db.configuracion.put({
      id: 'descuento-efectivo', porcentaje: 12, medios: ['EFECTIVO'], porMedio: { EFECTIVO: 12, DEBITO: 8, QR: 7 },
    })
    const enviado = enviadosDe('configuracion')[0]
    sinCamposConPunto(enviado.doc)
    expect(enviado.doc!.porMedio).toEqual({ EFECTIVO: 12, DEBITO: 8, QR: 7 })
    expect((await db.configuracion.get('descuento-efectivo'))?.porMedio).toEqual({ EFECTIVO: 12, DEBITO: 8, QR: 7 })
  })
})
