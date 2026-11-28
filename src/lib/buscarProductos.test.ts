import { describe, expect, it } from 'vitest'
import type { Producto } from '../db/db'
import { normalizar } from './formato'
import { buscarEnCatalogo, prepararCatalogo } from './buscarProductos'

const prod = (codigo: string, descripcion: string, extra: Partial<Producto> = {}): Producto => ({
  codigo, descripcion, proveedor: null, proveedorId: null, fechaCompra: null, precioCompra: 100, rentabilidad: 1.3,
  precioVenta: 230, fechaPrecioVenta: null, busqueda: normalizar(`${codigo} ${descripcion}`), stock: 1, activo: true, ...extra,
})
const codigos = (lista: Producto[]) => lista.map((p) => p.codigo)

describe('el buscador de productos, en memoria (28/11)', () => {
  const catalogo = prepararCatalogo([
    prod('TM0150', 'MATE TORPEDO GRANDE'),
    prod('TM015', 'MATE TORPEDO'),
    prod('XTM015', 'BOMBILLA TM015 COMPATIBLE'),
    prod('B200', 'BOMBILLA ALPACA'),
    prod('C300', 'Mate calabaza Imperial'),
    prod('C301', 'Mate camionero ácido'),
    prod('V1', 'MATE VIEJO', { archivado: true }),
    prod('V2', 'MATE APAGADO', { activo: false }),
  ])

  it('no ofrece los archivados ni los inactivos', () => {
    expect(codigos(catalogo.map((x) => x.producto))).toEqual(['TM0150', 'TM015', 'XTM015', 'B200', 'C300', 'C301'])
  })

  it('el código exacto primero, después los códigos que empiezan igual y después el resto', () => {
    expect(codigos(buscarEnCatalogo(catalogo, 'tm015'))).toEqual(['TM015', 'TM0150', 'XTM015'])
  })

  it('el exacto gana aunque por nombre vaya después, y el nombre que empieza gana al que solo lo contiene', () => {
    const otro = prepararCatalogo([prod('TM0150', 'ALGO PRIMERO'), prod('TM015', 'ZAPALLO'), prod('Q1', 'MATE TORPEDO'), prod('Q2', 'TORPEDO ZETA')])
    expect(codigos(buscarEnCatalogo(otro, 'tm015'))).toEqual(['TM015', 'TM0150'])
    expect(codigos(buscarEnCatalogo(otro, 'torpedo'))).toEqual(['Q2', 'Q1'])
  })

  it('el código exacto aparece aunque haya muchos que coinciden antes en la lista', () => {
    const muchos = prepararCatalogo([
      ...Array.from({ length: 40 }, (_, i) => prod(`A${i}`, `ARTICULO ${i} PARA EL MATE`)),
      prod('MATE', 'EL QUE TIENE ESE CODIGO'),
    ])
    const r = buscarEnCatalogo(muchos, 'mate')
    expect(r).toHaveLength(25)
    expect(r[0].codigo).toBe('MATE')
  })

  it('todas las palabras, en cualquier orden, sin mayúsculas ni tildes', () => {
    expect(codigos(buscarEnCatalogo(catalogo, 'imperial calabaza'))).toEqual(['C300'])
    expect(codigos(buscarEnCatalogo(catalogo, 'ACIDO camionero'))).toEqual(['C301'])
    expect(codigos(buscarEnCatalogo(catalogo, 'mate torpedo xx'))).toEqual([])
  })

  it('los nombres que empiezan con lo escrito van antes; el resto por nombre', () => {
    expect(codigos(buscarEnCatalogo(catalogo, 'bombilla'))).toEqual(['B200', 'XTM015'])
    expect(codigos(buscarEnCatalogo(catalogo, 'mate'))).toEqual(['C300', 'C301', 'TM015', 'TM0150'])
  })

  it('con menos de dos letras no busca, y respeta el límite', () => {
    expect(buscarEnCatalogo(catalogo, 'm')).toEqual([])
    expect(buscarEnCatalogo(catalogo, '  m ')).toEqual([])
    expect(buscarEnCatalogo(catalogo, 'mate', 2)).toHaveLength(2)
  })

  it('si un producto no trae el texto de búsqueda, lo arma con el código y el nombre', () => {
    const sinBusqueda = prepararCatalogo([prod('Z9', 'YERBERA LATA', { busqueda: '' })])
    expect(codigos(buscarEnCatalogo(sinBusqueda, 'yerbera'))).toEqual(['Z9'])
  })
})
