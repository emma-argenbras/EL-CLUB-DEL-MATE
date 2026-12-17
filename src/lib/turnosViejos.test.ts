import { describe, expect, it } from 'vitest'
import type { Jornada } from '../db/db'
import { diferenciasDeLosCierres } from './auditoria'
import {
  cualTurno,
  MOTIVO_CIERRE_SIN_CONTEO,
  preguntaDelCierreSinConteo,
  textoDelCierreSinConteo,
  turnosViejosAbiertos,
} from './turnosViejos'

const turno = (id: string, fecha: string, t: 'M' | 'T', otros: Record<string, unknown> = {}) =>
  ({ id, fecha, turno: t, estado: 'abierto', solicitudCierre: null, ...otros }) as Pick<
    Jornada,
    'id' | 'fecha' | 'turno' | 'estado' | 'solicitudCierre'
  >

describe('turnos viejos que quedaron abiertos (COD-042)', () => {
  it('ofrece los abiertos de hace 3 días o más, el más viejo primero; ni los recientes ni los cerrados', () => {
    const { paraCerrar, conPedido } = turnosViejosAbiertos(
      [
        turno('hoy', '2026-12-16', 'M'),
        turno('anteayer', '2026-12-14', 'T'),
        turno('justo3', '2026-12-13', 'T'),
        turno('agosto-t', '2026-08-18', 'T'),
        turno('agosto-m', '2026-08-18', 'M'),
        turno('cerrado', '2026-09-01', 'M', { estado: 'cerrado' }),
      ],
      '2026-12-16',
    )
    expect(paraCerrar.map((j) => j.id)).toEqual(['agosto-m', 'agosto-t', 'justo3'])
    expect(conPedido).toEqual([])
  })

  it('los días se pueden cambiar en la pantalla', () => {
    const lista = [turno('a', '2026-12-14', 'M'), turno('b', '2026-12-06', 'M')]
    expect(turnosViejosAbiertos(lista, '2026-12-16', 2).paraCerrar.map((j) => j.id)).toEqual(['b', 'a'])
    expect(turnosViejosAbiertos(lista, '2026-12-16', 10).paraCerrar.map((j) => j.id)).toEqual(['b'])
  })

  it('el que tiene un pedido de cierre esperando no se ofrece: tiene un conteo de verdad', () => {
    const { paraCerrar, conPedido } = turnosViejosAbiertos(
      [
        turno('pedido', '2026-10-01', 'M', { solicitudCierre: { estado: 'pendiente' } }),
        turno('rechazado', '2026-10-02', 'M', { solicitudCierre: { estado: 'rechazado' } }),
      ],
      '2026-12-16',
    )
    expect(paraCerrar.map((j) => j.id)).toEqual(['rechazado'])
    expect(conPedido.map((j) => j.id)).toEqual(['pedido'])
  })

  it('la pregunta dice cuántos y desde cuándo hasta cuándo, y el motivo del historial', () => {
    const varios = preguntaDelCierreSinConteo([
      { fecha: '2026-08-18', turno: 'M' },
      { fecha: '2026-09-02', turno: 'T' },
      { fecha: '2026-10-05', turno: 'M' },
    ])
    expect(varios).toContain('Vas a cerrar 3 turnos, del 18/08/2026 al 05/10/2026 sin conteo')
    expect(varios).toContain(MOTIVO_CIERRE_SIN_CONTEO)
    expect(preguntaDelCierreSinConteo([{ fecha: '2026-08-18', turno: 'T' }])).toContain(
      `Vas a cerrar el turno ${cualTurno({ fecha: '2026-08-18', turno: 'T' })} sin conteo`,
    )
  })

  it('la Caja dice quién lo cerró así y cuándo, sin inventar una diferencia', () => {
    const texto = textoDelCierreSinConteo({
      por: 'dueno@prueba.test',
      porNombre: 'Emmanuel',
      cuando: new Date(2026, 11, 17, 10, 0).getTime(),
      motivo: MOTIVO_CIERRE_SIN_CONTEO,
    })
    expect(texto).toBe('Cerrado sin conteo (turno viejo) por Emmanuel el 17/12/2026. No tiene arqueo de cierre ni diferencia.')
  })

  it('cerrado sin conteo (sin arqueo de cierre) no cuenta como cierre con diferencia en los reportes', () => {
    const viejo = {
      id: 'viejo', fecha: '2026-08-18', turno: 'M', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 3000,
      horaApertura: '09:00', horaCierre: null, arqueoApertura: null, arqueoCierre: null, notas: null,
      cerradoSinConteo: { por: null, porNombre: 'Emmanuel', cuando: 1, motivo: MOTIVO_CIERRE_SIN_CONTEO },
    }
    const r = diferenciasDeLosCierres({
      mes: '2026-08',
      jornadas: [viejo],
      ventasPorJornada: new Map([['viejo', [{ id: 'v', jornadaId: 'viejo', fecha: '2026-08-18', total: 5000, medioPago: 'EFECTIVO' }]]]),
      movimientosPorJornada: new Map(),
    } as never)
    expect(r).toEqual([])
  })
})
