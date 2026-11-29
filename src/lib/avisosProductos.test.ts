import { describe, expect, it } from 'vitest'
import { resumenDeAvisos, textoDelResumen, type ConteoAvisos } from './avisosProductos'

const nada: ConteoAvisos = {
  bajoCosto: 0, costoSospechoso: 0, repetidos: 0, sinPrecio: 0, stockNegativo: 0,
  precioAtrasado: 0, sinStock: 0, precioViejo: 0, sinNombre: 0, costoViejo: 0,
}

describe('los avisos de Productos en una línea (28/11)', () => {
  it('cuenta los avisos que tienen algo, y cuáles son urgentes (los rojos)', () => {
    expect(resumenDeAvisos(nada)).toEqual({ avisos: 0, urgentes: 0 })
    expect(resumenDeAvisos({ ...nada, sinStock: 12, costoViejo: 300, repetidos: 4 })).toEqual({ avisos: 3, urgentes: 1 })
    expect(resumenDeAvisos({ ...nada, bajoCosto: 1, costoSospechoso: 1, sinPrecio: 1, stockNegativo: 1, precioAtrasado: 1, sinStock: 1 })).toEqual({ avisos: 6, urgentes: 6 })
    expect(resumenDeAvisos({ ...nada, precioViejo: 5, sinNombre: 2, costoViejo: 1, repetidos: 1 })).toEqual({ avisos: 4, urgentes: 0 })
  })

  it('lo dice en palabras, con sus singulares, y nada si no hay avisos', () => {
    expect(textoDelResumen({ avisos: 0, urgentes: 0 })).toBeNull()
    expect(textoDelResumen({ avisos: 1, urgentes: 0 })).toBe('1 aviso del catálogo')
    expect(textoDelResumen({ avisos: 5, urgentes: 1 })).toBe('5 avisos del catálogo · 1 urgente')
    expect(textoDelResumen({ avisos: 5, urgentes: 2 })).toBe('5 avisos del catálogo · 2 urgentes')
  })
})
