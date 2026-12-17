// COD-036 (16/12): una empleada cierra el turno de la tarde a las 21:30 de
// Argentina, cuando en UTC ya es el día siguiente. Tiene que poder cerrar
// sin pedir autorización: es el turno de hoy. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const DIA = '2026-12-16'

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const base = { fecha: DIA, vendedor: 'Gabriela', cajaInicial: 1000, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }
  await A.sembrar('jornadas', [
    { ...base, id: 'j-m', turno: 'M', estado: 'cerrado', horaApertura: '09:00', horaCierre: '12:05', arqueoCierre: { billetes: { 1000: 1 }, monedas: 0 } },
    { ...base, id: 'j-t', turno: 'T', estado: 'abierto', horaApertura: '16:30', horaCierre: null, arqueoCierre: null },
  ])
  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  const p = await A.entrar(ctx, 'gabi@prueba.test')
  // 17/12 00:30 en UTC = 16/12 21:30 en Argentina.
  await p.clock.setFixedTime(new Date('2026-12-17T00:30:00Z'))
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2500)
  console.log('fecha en pantalla:', await p.locator('input[type="date"]').first().inputValue())
  await p.locator('button.pestana', { hasText: 'Cierre' }).click(); await p.waitForTimeout(600)
  await p.locator('button', { hasText: /Ya cont/ }).click(); await p.waitForTimeout(600)
  console.log('cerrar turno:', await p.locator('button', { hasText: 'Cerrar turno' }).count(), '· pedir autorización:', await p.locator('button', { hasText: 'Pedir autorización para cerrar' }).count())
  await p.screenshot({ path: `${CAP}/cierre-noche.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
