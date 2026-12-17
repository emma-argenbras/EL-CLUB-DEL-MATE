import { describe, expect, it } from 'vitest'
import { motivoParaActualizarSola, type MomentoDeLaApp } from './actualizarSola'

const MIN = 60_000
// Abierta hace una hora, en uso, con un turno abierto: no se actualiza sola.
const enUso: MomentoDeLaApp = {
  hayVersionNueva: true,
  sinGuardar: [],
  ahora: 100 * MIN,
  abiertaEn: 40 * MIN,
  diaDeApertura: '2026-12-16',
  hoy: '2026-12-16',
  oculta: false,
  volvioDespuesDe: 0,
  hayTurnoAbiertoHoy: true,
  ultimaActividad: 99 * MIN,
}

describe('la app se actualiza sola cuando no molesta (COD-041)', () => {
  it('en uso, con un turno abierto y en pantalla, espera', () => {
    expect(motivoParaActualizarSola(enUso)).toBeNull()
    // Con el turno abierto, aunque nadie toque nada hace media hora: se está atendiendo.
    expect(motivoParaActualizarSola({ ...enUso, ultimaActividad: 70 * MIN })).toBeNull()
  })

  it('cada motivo por separado', () => {
    expect(motivoParaActualizarSola({ ...enUso, abiertaEn: 99 * MIN })).toBe('recien-abierta')
    expect(motivoParaActualizarSola({ ...enUso, hoy: '2026-12-17' })).toBe('cambio-el-dia')
    expect(motivoParaActualizarSola({ ...enUso, oculta: true })).toBe('oculta')
    expect(motivoParaActualizarSola({ ...enUso, volvioDespuesDe: 10 * MIN })).toBe('volvio-despues-de-un-rato')
    expect(motivoParaActualizarSola({ ...enUso, volvioDespuesDe: 9 * MIN })).toBeNull()
    expect(motivoParaActualizarSola({ ...enUso, hayTurnoAbiertoHoy: false, ultimaActividad: 95 * MIN })).toBe('sin-turno-y-sin-uso')
    expect(motivoParaActualizarSola({ ...enUso, hayTurnoAbiertoHoy: false, ultimaActividad: 96 * MIN })).toBeNull()
    // Recién abierta: los dos minutos justos ya no cuentan.
    expect(motivoParaActualizarSola({ ...enUso, abiertaEn: 98 * MIN })).toBeNull()
  })

  it('nunca con algo a medio cargar, ni sin versión nueva', () => {
    const todoAFavor = { ...enUso, abiertaEn: 99 * MIN, hoy: '2026-12-17', oculta: true, hayTurnoAbiertoHoy: false }
    expect(motivoParaActualizarSola({ ...todoAFavor, sinGuardar: ['un ticket'] })).toBeNull()
    expect(motivoParaActualizarSola({ ...todoAFavor, hayVersionNueva: false })).toBeNull()
  })
})
