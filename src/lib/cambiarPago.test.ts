import { describe, expect, it } from 'vitest'
import type { Venta } from '../db/db'
import { avisoDelCierre, cobrosActuales, describirCobros, efectivoDe, motivoDelCambioDePago, problemaDelCambio, totalDeLaVenta } from './cambiarPago'
import { plata } from './formato'

// Montos inventados. Los planes son los de entrada (lib/tarjetas.ts).
const fila = (v: Partial<Venta>): Venta => ({
  id: 'x', jornadaId: 'j', fecha: '2026-12-11', hora: '10:00', codigo: 'A', descripcion: 'A', cantidad: 1,
  precioUnitario: 0, costoUnitario: null, medioPago: 'EFECTIVO', total: 0, vendedor: 'Sandra', ...v,
})

describe('cambiar cómo se pagó (COD-028)', () => {
  it('arranca con los cobros de todos los renglones juntos, por medio, plan y cuenta', () => {
    const filas = [
      fila({ total: 300, pagos: [{ medio: 'EFECTIVO', monto: 100 }, { medio: 'QR', monto: 200, cuenta: 'macro' }] }),
      fila({ total: 200, medioPago: 'QR', pagos: [{ medio: 'QR', monto: 200, cuenta: 'macro' }] }),
      fila({ total: 150, medioPago: 'DEBITO', pagos: [{ medio: 'DEBITO', monto: 150, tarjeta: 'Débito', plan: 'débito', cuenta: 'banco' }] }),
      fila({ total: 50 }),
    ]
    expect(cobrosActuales(filas)).toEqual([
      { medio: 'EFECTIVO', monto: 150, planId: null, cuenta: null },
      { medio: 'QR', monto: 400, planId: null, cuenta: 'macro' },
      // Con plan, la cuenta la pone el plan: no se edita aparte.
      { medio: 'DEBITO', monto: 150, planId: 'debito', cuenta: null },
    ])
    expect(totalDeLaVenta(filas)).toBe(700)
    expect(efectivoDe(cobrosActuales(filas))).toBe(150)
  })

  it('el total no cambia, cada medio con monto, la tarjeta con plan y sin recargo', () => {
    const filas = [fila({ total: 500 })]
    expect(problemaDelCambio(filas, [{ medio: 'TRANSFERENCIA', monto: 500, planId: null }])).toBeNull()
    expect(problemaDelCambio(filas, [{ medio: 'TRANSFERENCIA', monto: 400, planId: null }])).toBe(
      `Los medios suman ${plata(400)} y la venta es de ${plata(500)}.`,
    )
    expect(problemaDelCambio(filas, [])).toBe('Elegí cómo se pagó.')
    expect(problemaDelCambio(filas, [{ medio: 'EFECTIVO', monto: 500, planId: null }, { medio: 'QR', monto: 0, planId: null }])).toBe(
      'Cada medio tiene que tener un monto.',
    )
    expect(problemaDelCambio(filas, [{ medio: 'CREDITO', monto: 500, planId: null }])).toBe('Elegí la tarjeta y el plan.')
    expect(problemaDelCambio(filas, [{ medio: 'CREDITO', monto: 500, planId: 'consumax-3' }])).toMatch(/recargo y cambia el total/)
    expect(problemaDelCambio(filas, [{ medio: 'CREDITO', monto: 500, planId: 'credito-1' }])).toBeNull()
  })

  it('lo que ya tiene recargo de tarjeta se borra y se carga de nuevo', () => {
    const filas = [fila({ total: 500 }), fila({ codigo: 'REC-TARJETA', total: 75 })]
    expect(totalDeLaVenta(filas)).toBe(500)
    expect(problemaDelCambio(filas, [{ medio: 'EFECTIVO', monto: 500, planId: null }])).toMatch(/recargo de tarjeta: para cambiar/)
  })

  it('el historial dice cómo estaba y cómo quedó, con la cuenta por su nombre', () => {
    const nombre = (id: string) => ({ macro: 'Banco Macro' })[id] ?? id
    const antes = describirCobros([{ medio: 'EFECTIVO', monto: 500 }], nombre)
    const despues = describirCobros([{ medio: 'EFECTIVO', monto: 100 }, { medio: 'QR', monto: 400, cuenta: 'macro' }], nombre)
    expect(antes).toBe('EFECTIVO')
    expect(despues).toBe(`EFECTIVO ${plata(100)} + QR ${plata(400)} (Banco Macro)`)
    expect(motivoDelCambioDePago(antes, despues)).toBe(`Cómo se pagó, corregido desde Caja: de EFECTIVO a ${despues}`)
  })

  it('con el turno cerrado, avisa cuánto cambia el cajón y la diferencia del cierre', () => {
    // Cerró justo; pasar 500 de efectivo a transferencia deja 500 de más en el cajón.
    expect(avisoDelCierre(500, 0, 0)).toBe(
      `El turno ya está cerrado. Con este cambio, lo que tenía que haber en el cajón baja ${plata(500)}, y el cierre pasa de justa a ${plata(500)} de más. ¿Lo cambio igual?`,
    )
    // Sobraban 500 en el cajón y la venta era en realidad en efectivo: queda justo.
    expect(avisoDelCierre(0, 500, 500)).toMatch(/sube .*500.*pasa de .*500 de más a justa/)
    // Sin efectivo de por medio, o sin cierre contado, no hace falta avisar.
    expect(avisoDelCierre(200, 200, 0)).toBeNull()
    expect(avisoDelCierre(500, 0, null)).toBeNull()
  })
})
