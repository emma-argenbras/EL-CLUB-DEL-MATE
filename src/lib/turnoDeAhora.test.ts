import { describe, expect, it } from 'vitest'
import { avisoDeTurnoQueNoEs, preguntaAntesDeVender, queHacerAlMirarElDia } from './turnoDeAhora'

const a = (dia: string, hora: string) => new Date(`${dia}T${hora}:00`)

describe('el cartel de un turno que no es el de ahora (COD-038)', () => {
  it('un turno abierto de otro día avisa siempre', () => {
    const t = avisoDeTurnoQueNoEs({ fecha: '2026-12-15', turno: 'T', estado: 'abierto' }, a('2026-12-16', '10:00'))
    expect(t).toBe('Este turno es el de la TARDE del 15/12/2026 y sigue abierto. Hoy es 16/12/2026: lo que cargues acá queda en ese día.')
  })

  it('la mañana abierta avisa recién desde las 16:30, cuando abre la tarde', () => {
    const m = { fecha: '2026-12-16', turno: 'M' as const, estado: 'abierto' as const }
    expect(avisoDeTurnoQueNoEs(m, a('2026-12-16', '11:00'))).toBeNull()
    expect(avisoDeTurnoQueNoEs(m, a('2026-12-16', '16:29'))).toBeNull()
    expect(avisoDeTurnoQueNoEs(m, a('2026-12-16', '16:30'))).toBe(
      'Son las 16:30 y el turno de la MAÑANA sigue abierto: lo que vendas acá queda en la mañana.',
    )
  })

  it('el turno de ahora, o uno cerrado, no avisa', () => {
    expect(avisoDeTurnoQueNoEs({ fecha: '2026-12-16', turno: 'T', estado: 'abierto' }, a('2026-12-16', '18:00'))).toBeNull()
    expect(avisoDeTurnoQueNoEs({ fecha: '2026-12-15', turno: 'T', estado: 'cerrado' }, a('2026-12-16', '10:00'))).toBeNull()
  })

  it('antes de la primera venta pregunta solo en un turno de otro día', () => {
    expect(preguntaAntesDeVender({ fecha: '2026-12-15', turno: 'M' }, a('2026-12-16', '10:00'))).toBe(
      'Este turno es el de la MAÑANA del 15/12/2026, y hoy es 16/12/2026. ¿Vas a cargar ventas de ese día?',
    )
    expect(preguntaAntesDeVender({ fecha: '2026-12-16', turno: 'M' }, a('2026-12-16', '17:00'))).toBeNull()
  })
})

describe('la Caja vuelve sola a hoy (COD-038)', () => {
  const base = { hoy: '2026-12-16', diaVisto: '2026-12-16', fechaEnPantalla: '2026-12-16', automatico: true, sinGuardar: [] as string[] }

  it('cambió el día: vuelve aunque se haya elegido a mano, salvo que haya algo a medio cargar', () => {
    const otroDia = { ...base, diaVisto: '2026-12-15', fechaEnPantalla: '2026-12-15', automatico: false }
    expect(queHacerAlMirarElDia(otroDia)).toBe('irAHoy')
    expect(queHacerAlMirarElDia({ ...otroDia, sinGuardar: ['un ticket'] })).toBe('esperar')
  })

  it('el mismo día: vuelve solo si nadie eligió a mano', () => {
    expect(queHacerAlMirarElDia(base)).toBe('nada')
    expect(queHacerAlMirarElDia({ ...base, fechaEnPantalla: '2026-12-15' })).toBe('irAHoy')
    expect(queHacerAlMirarElDia({ ...base, fechaEnPantalla: '2026-12-15', automatico: false })).toBe('nada')
  })
})
