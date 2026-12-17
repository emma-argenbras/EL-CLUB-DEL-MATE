import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Producto } from '../db/db'
import { armarArchivoCatalogo, leerArchivoCatalogo, productosPublicos, textoDeLaFecha } from './archivoCatalogo'

// Productos y precios inventados.
const prod = (codigo: string, extra: Partial<Producto> = {}): Producto => ({
  codigo, descripcion: `MATE ${codigo}`, proveedor: 'TITO MATES', proveedorId: 'tito', fechaCompra: '2026-12-01',
  precioCompra: 1000, rentabilidad: 1, precioVenta: 2000.4, fechaPrecioVenta: null,
  busqueda: '', stock: 2, activo: true, ...extra,
})

describe('el catálogo público dice de cuándo son los precios (COD-043)', () => {
  it('lee la lista vieja sin fecha y la nueva con fecha', () => {
    const lista = [{ c: 'A', d: 'MATE A', p: 100, b: 'a mate a' }]
    expect(leerArchivoCatalogo(lista)).toEqual({ fecha: null, productos: lista })
    expect(leerArchivoCatalogo({ fecha: '2026-12-16', productos: lista })).toEqual({ fecha: '2026-12-16', productos: lista })
    expect(leerArchivoCatalogo({ fecha: 'cualquier cosa', productos: lista }).fecha).toBeNull()
    expect(() => leerArchivoCatalogo({ otra: 1 })).toThrow()
    expect(() => leerArchivoCatalogo(null)).toThrow()
  })

  it('arma el archivo con la fecha y solo código, descripción y precio, sin costos ni proveedores', () => {
    const archivo = armarArchivoCatalogo(
      [
        prod('B'),
        prod('A'),
        prod('SINPRECIO', { precioVenta: null }),
        prod('CERO', { precioVenta: 0 }),
        prod('INACT', { activo: false }),
        prod('ARCH', { archivado: true }),
        prod('DESC', { descontinuado: true }),
        prod('SINDESC', { descripcion: '  ' }),
      ],
      '2026-12-16',
    )
    expect(archivo.fecha).toBe('2026-12-16')
    expect(archivo.productos).toEqual([
      { c: 'A', d: 'MATE A', p: 2000, b: 'a mate a' },
      { c: 'B', d: 'MATE B', p: 2000, b: 'b mate b' },
    ])
    expect(JSON.stringify(archivo)).not.toMatch(/precioCompra|TITO|rentabilidad|stock/)
    expect(productosPublicos([prod('A')])).toEqual(archivo.productos.slice(0, 1))
  })

  it('el texto de la fecha', () => {
    expect(textoDeLaFecha('2026-08-21')).toBe('Precios al 21/08/2026')
    expect(textoDeLaFecha(null)).toBeNull()
  })

  it('el archivo publicado se lee y dice su fecha', () => {
    const publicado = JSON.parse(readFileSync(join(__dirname, '../../public/catalogo.json'), 'utf8'))
    const archivo = leerArchivoCatalogo(publicado)
    expect(archivo.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(archivo.productos.length).toBeGreaterThan(0)
    expect(Object.keys(archivo.productos[0]).sort()).toEqual(['b', 'c', 'd', 'p'])
  })
})
