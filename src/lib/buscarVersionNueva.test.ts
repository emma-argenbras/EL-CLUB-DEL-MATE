import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CADA_CUANTO, NO_ANTES_DE, vigilarVersionNueva, type EntornoDeBusqueda } from './buscarVersionNueva'

// Un navegador de mentira: eventos de verdad (EventTarget), el reloj de vitest.
function armarEntorno() {
  const ventana = new EventTarget()
  const documento = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState }
  documento.visibilityState = 'visible'
  const estado = { internet: true }
  const entorno = {
    ventana: Object.assign(ventana, {
      setInterval: (f: () => void, ms: number) => setInterval(f, ms),
      clearInterval: (id: number) => clearInterval(id),
    }),
    documento,
    conInternet: () => estado.internet,
    ahora: () => Date.now(),
  } as unknown as EntornoDeBusqueda
  const volverAVerse = (como: DocumentVisibilityState = 'visible') => {
    documento.visibilityState = como
    documento.dispatchEvent(new Event('visibilitychange'))
  }
  return { entorno, ventana, estado, volverAVerse }
}

describe('la app busca sola si hay una versión nueva (COD-020)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('busca al abrir y después cada media hora, aunque nadie toque nada', () => {
    const { entorno } = armarEntorno()
    const buscar = vi.fn()
    vigilarVersionNueva(buscar, entorno)
    expect(buscar).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(CADA_CUANTO - 1)
    expect(buscar).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(buscar).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(3 * CADA_CUANTO)
    expect(buscar).toHaveBeenCalledTimes(5)
  })

  it('busca cuando la app vuelve a verse, cuando recupera el foco y cuando vuelve internet', () => {
    const { entorno, ventana, volverAVerse } = armarEntorno()
    const buscar = vi.fn()
    vigilarVersionNueva(buscar, entorno)
    vi.advanceTimersByTime(NO_ANTES_DE)
    volverAVerse()
    expect(buscar).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(NO_ANTES_DE)
    ventana.dispatchEvent(new Event('focus'))
    expect(buscar).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(NO_ANTES_DE)
    ventana.dispatchEvent(new Event('online'))
    expect(buscar).toHaveBeenCalledTimes(4)
  })

  it('al irse a otra pestaña no busca: busca cuando vuelve', () => {
    const { entorno, volverAVerse } = armarEntorno()
    const buscar = vi.fn()
    vigilarVersionNueva(buscar, entorno)
    vi.advanceTimersByTime(NO_ANTES_DE)
    volverAVerse('hidden')
    expect(buscar).toHaveBeenCalledTimes(1)
  })

  it('no busca de más: entre una y otra pasa por lo menos un minuto', () => {
    const { entorno, ventana, volverAVerse } = armarEntorno()
    const buscar = vi.fn()
    vigilarVersionNueva(buscar, entorno)
    // Volver a la app dispara el foco y la visibilidad a la vez.
    volverAVerse()
    ventana.dispatchEvent(new Event('focus'))
    expect(buscar).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(NO_ANTES_DE - 1)
    ventana.dispatchEvent(new Event('focus'))
    expect(buscar).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    ventana.dispatchEvent(new Event('focus'))
    expect(buscar).toHaveBeenCalledTimes(2)
  })

  it('sin internet no busca, y no cuenta como búsqueda: al volver internet busca enseguida', () => {
    const { entorno, ventana, estado } = armarEntorno()
    estado.internet = false
    const buscar = vi.fn()
    vigilarVersionNueva(buscar, entorno)
    vi.advanceTimersByTime(CADA_CUANTO)
    expect(buscar).not.toHaveBeenCalled()
    estado.internet = true
    ventana.dispatchEvent(new Event('online'))
    expect(buscar).toHaveBeenCalledTimes(1)
  })

  it('si la búsqueda falla, no rompe nada y se vuelve a intentar en la próxima', async () => {
    const { entorno } = armarEntorno()
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const buscar = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockImplementationOnce(() => {
      throw new Error('registro a medio instalar')
    })
    vigilarVersionNueva(buscar, entorno)
    vi.advanceTimersByTime(CADA_CUANTO)
    await Promise.resolve()
    expect(aviso).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(CADA_CUANTO)
    expect(buscar).toHaveBeenCalledTimes(3)
    aviso.mockRestore()
  })

  it('al dejar de vigilar no busca más', () => {
    const { entorno, ventana, volverAVerse } = armarEntorno()
    const buscar = vi.fn()
    const dejar = vigilarVersionNueva(buscar, entorno)
    dejar()
    vi.advanceTimersByTime(2 * CADA_CUANTO)
    volverAVerse()
    ventana.dispatchEvent(new Event('focus'))
    ventana.dispatchEvent(new Event('online'))
    expect(buscar).toHaveBeenCalledTimes(1)
  })
})
