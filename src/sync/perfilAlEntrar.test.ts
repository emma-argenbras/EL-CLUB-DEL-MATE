import { describe, expect, it } from 'vitest'
import { queHacerAlEntrar, queHacerSiNoDejaLeer } from './perfilAlEntrar'

describe('el perfil propio antes de escuchar el negocio (COD-037)', () => {
  it('con perfil activo escucha, como siempre (también el que solo mira, que no trae activo)', () => {
    expect(queHacerAlEntrar({ activo: true }, false)).toBe('escuchar')
    expect(queHacerAlEntrar({}, false)).toBe('escuchar')
    expect(queHacerAlEntrar({ activo: null }, false)).toBe('escuchar')
  })

  it('desactivado no escucha: va a su pantalla', () => {
    expect(queHacerAlEntrar({ activo: false }, false)).toBe('desactivada')
    expect(queHacerAlEntrar({ activo: false }, true)).toBe('desactivada')
  })

  it('sin perfil no escucha, salvo el fundador, que se lo crea al entrar', () => {
    expect(queHacerAlEntrar(null, false)).toBe('sin-perfil')
    expect(queHacerAlEntrar(null, true)).toBe('escuchar')
  })

  it('sin poder preguntar (sin internet) escucha como siempre', () => {
    expect(queHacerAlEntrar(undefined, false)).toBe('escuchar')
  })
})

describe('una escucha que se cae con permiso denegado (COD-037)', () => {
  it('si el perfil lo explica, la persona quedó afuera y no hay cartel de error', () => {
    expect(queHacerSiNoDejaLeer({ activo: false }, false)).toBe('desactivada')
    expect(queHacerSiNoDejaLeer(null, false)).toBe('sin-perfil')
  })

  it('si no lo explica, es una caída como cualquiera: se avisa y se reintenta', () => {
    expect(queHacerSiNoDejaLeer({ activo: true }, false)).toBe('reintentar')
    expect(queHacerSiNoDejaLeer(undefined, false)).toBe('reintentar')
    expect(queHacerSiNoDejaLeer(null, true)).toBe('reintentar')
  })
})
