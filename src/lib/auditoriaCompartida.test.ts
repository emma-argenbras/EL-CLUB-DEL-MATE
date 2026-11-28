import { describe, expect, it } from 'vitest'
import { alCambiarElDia, crearAuditoriaCompartida, juntarPedidos, tocaLasTablas, type Reloj } from './auditoriaCompartida'

/** Un reloj que avanza a mano. */
function relojDePrueba() {
  let ahora = 0
  let id = 0
  const pendientes = new Map<number, { cuando: number; fn: () => void }>()
  const reloj: Reloj = {
    setTimeout: (fn, ms) => {
      pendientes.set(++id, { cuando: ahora + ms, fn })
      return id
    },
    clearTimeout: (x) => void pendientes.delete(x as number),
    ahora: () => ahora,
  }
  const avanzar = (ms: number) => {
    const hasta = ahora + ms
    for (;;) {
      const proximo = [...pendientes.entries()].filter(([, t]) => t.cuando <= hasta).sort((a, b) => a[1].cuando - b[1].cuando)[0]
      if (!proximo) break
      pendientes.delete(proximo[0])
      ahora = proximo[1].cuando
      proximo[1].fn()
    }
    ahora = hasta
  }
  return { reloj, avanzar }
}

const tanda = () => new Promise((r) => setTimeout(r, 0))

describe('juntar pedidos (28/11)', () => {
  it('una ráfaga de pedidos corre una sola vez, cuando se calma', () => {
    const { reloj, avanzar } = relojDePrueba()
    let veces = 0
    const p = juntarPedidos(() => veces++, 800, 4000, reloj)
    for (let i = 0; i < 10; i++) {
      p.pedir()
      avanzar(100)
    }
    expect(veces).toBe(0)
    avanzar(800)
    expect(veces).toBe(1)
  })

  it('pero si no se calma nunca, corre igual cada tanto', () => {
    const { reloj, avanzar } = relojDePrueba()
    let veces = 0
    const p = juntarPedidos(() => veces++, 800, 4000, reloj)
    for (let i = 0; i < 100; i++) {
      p.pedir()
      avanzar(500)
    }
    // 50 s de pedidos cada medio segundo: una vez cada 4 s, no 100 ni 0.
    expect(veces).toBeGreaterThanOrEqual(11)
    expect(veces).toBeLessThanOrEqual(13)
  })

  it('«ahora» corre sin esperar, y «cancelar» olvida lo pedido', () => {
    const { reloj, avanzar } = relojDePrueba()
    let veces = 0
    const p = juntarPedidos(() => veces++, 800, 4000, reloj)
    p.pedir()
    p.ahora()
    expect(veces).toBe(1)
    avanzar(5000)
    expect(veces).toBe(1)
    p.pedir()
    p.cancelar()
    avanzar(5000)
    expect(veces).toBe(1)
  })
})

describe('qué cambios despiertan el control (28/11)', () => {
  const tablas = ['productos', 'ventas']
  it('solo los de sus tablas, en su base', () => {
    expect(tocaLasTablas({ 'idb://el-club-del-mate/productos/': 1 }, 'el-club-del-mate', tablas)).toBe(true)
    expect(tocaLasTablas({ 'idb://el-club-del-mate/ventas/fecha': 1 }, 'el-club-del-mate', tablas)).toBe(true)
    expect(tocaLasTablas({ 'idb://el-club-del-mate/historial/': 1 }, 'el-club-del-mate', tablas)).toBe(false)
    expect(tocaLasTablas({ 'idb://otra-base/productos/': 1 }, 'el-club-del-mate', tablas)).toBe(false)
    // «ventasX» no es «ventas».
    expect(tocaLasTablas({ 'idb://el-club-del-mate/ventasX/': 1 }, 'el-club-del-mate', tablas)).toBe(false)
  })
})

describe('el control, uno solo para toda la app (28/11)', () => {
  function armar() {
    const { reloj, avanzar } = relojDePrueba()
    let lecturas = 0
    let calculos = 0
    let dato = 1
    let cambioDatos: (() => void) | null = null
    let cambioOtros: (() => void) | null = null
    let escuchando = 0
    const a = crearAuditoriaCompartida<number, string>(
      {
        leer: async () => {
          lecturas++
          return dato
        },
        calcular: (d) => {
          calculos++
          return `resultado ${d}`
        },
        escucharDatos: (f) => {
          cambioDatos = f
          escuchando++
          return () => {
            cambioDatos = null
            escuchando--
          }
        },
        escucharOtros: (f) => {
          cambioOtros = f
          return () => (cambioOtros = null)
        },
      },
      { espera: 800, maximo: 4000, reloj },
    )
    return {
      a, avanzar,
      cuentas: () => ({ lecturas, calculos, escuchando }),
      cambiar: (nuevo: number) => { dato = nuevo; cambioDatos?.() },
      cambiarOtros: () => cambioOtros?.(),
    }
  }

  it('dos pantallas que lo usan leen y calculan una sola vez', async () => {
    const x = armar()
    let avisos = 0
    const salir1 = x.a.suscribir(() => avisos++)
    const salir2 = x.a.suscribir(() => avisos++)
    await tanda()
    expect(x.cuentas()).toEqual({ lecturas: 1, calculos: 1, escuchando: 1 })
    expect(x.a.obtener()).toBe('resultado 1')
    expect(avisos).toBe(2)
    salir1(); salir2()
    expect(x.cuentas().escuchando).toBe(0)
  })

  it('diez cambios seguidos son una sola lectura nueva', async () => {
    const x = armar()
    x.a.suscribir(() => {})
    await tanda()
    for (let i = 2; i <= 11; i++) {
      x.cambiar(i)
      x.avanzar(100)
    }
    expect(x.cuentas().lecturas).toBe(1)
    x.avanzar(800)
    await tanda()
    expect(x.cuentas()).toMatchObject({ lecturas: 2, calculos: 2 })
    expect(x.a.obtener()).toBe('resultado 11')
  })

  it('lo de afuera de la base recalcula sin volver a leer', async () => {
    const x = armar()
    x.a.suscribir(() => {})
    await tanda()
    x.cambiarOtros()
    x.cambiarOtros()
    x.avanzar(800)
    expect(x.cuentas()).toMatchObject({ lecturas: 1, calculos: 2 })
  })

  it('«refrescarYa» lee sin esperar; y sin nadie mirando, no escucha nada', async () => {
    const x = armar()
    const salir = x.a.suscribir(() => {})
    await tanda()
    x.cambiar(5)
    x.a.refrescarYa()
    await tanda()
    expect(x.a.obtener()).toBe('resultado 5')
    salir()
    x.cambiar(6)
    x.avanzar(5000)
    await tanda()
    expect(x.cuentas().lecturas).toBe(2)
  })
})

describe('el cambio de día (28/11)', () => {
  it('con la app abierta de un día para el otro avisa una vez, al cambiar el día', () => {
    const { reloj, avanzar } = relojDePrueba()
    let dia = '2026-11-28'
    let avisos = 0
    const dejar = alCambiarElDia(() => avisos++, { hoy: () => dia, cada: 60_000, reloj })
    avanzar(10 * 60_000)
    expect(avisos).toBe(0)
    dia = '2026-11-29'
    avanzar(60_000)
    expect(avisos).toBe(1)
    avanzar(10 * 60_000)
    expect(avisos).toBe(1)
    dejar()
    dia = '2026-11-30'
    avanzar(10 * 60_000)
    expect(avisos).toBe(1)
  })
})
