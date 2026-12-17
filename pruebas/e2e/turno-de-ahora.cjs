// COD-038 (16/12): la Caja avisa cuando el turno en pantalla no es el de
// ahora, pregunta antes de la primera venta en un turno de otro día, y
// vuelve sola a hoy cuando cambia el día. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const base = { vendedor: 'Gabriela', cajaInicial: 1000, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null, horaCierre: null, estado: 'abierto' }
  await A.sembrar('jornadas', [
    { ...base, id: 'j-ayer-t', fecha: '2026-12-15', turno: 'T', horaApertura: '16:30' },
    { ...base, id: 'j-hoy-m', fecha: '2026-12-16', turno: 'M', horaApertura: '09:00' },
  ])
  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } })
  const p = await A.entrar(ctx, 'gabi@prueba.test')
  // 16/12 17:05 en Argentina.
  await p.clock.setFixedTime(new Date('2026-12-16T20:05:00Z'))
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2500)
  const cartel = () => p.locator('[role="alert"]').filter({ hasText: 'sigue abierto' })

  // 1) La mañana que quedó abierta.
  await p.locator('button.pestana', { hasText: 'Mañana' }).click(); await p.waitForTimeout(800)
  console.log('mañana a las 17:05:', await cartel().innerText().then((t) => t.split('\n')[0]))
  await cartel().screenshot({ path: `${CAP}/turno-de-ahora-manana.png` })

  // 2) El turno de ayer: cartel y pregunta antes de vender.
  await p.locator('#fecha').fill('2026-12-15')
  await p.locator('button.pestana', { hasText: 'Tarde' }).click(); await p.waitForTimeout(800)
  console.log('ayer:', await cartel().innerText().then((t) => t.split('\n')[0]))
  console.log('pregunta antes de vender:', await p.locator('[aria-label="Antes de cargar ventas"] p').innerText())
  console.log('buscador visible antes de decir que sí:', await p.locator('input[placeholder*="Código o nombre"]').count())
  await p.screenshot({ path: `${CAP}/turno-de-ahora-ayer.png`, fullPage: true })
  await p.locator('button', { hasText: 'Sí, cargar en ese día' }).click(); await p.waitForTimeout(600)
  console.log('buscador visible después:', await p.locator('input[placeholder*="Código o nombre"]').count())

  // 3) «Ir al turno de ahora».
  await cartel().locator('button', { hasText: 'Ir al turno de ahora' }).click(); await p.waitForTimeout(800)
  console.log('después de «Ir al turno de ahora»:', await p.locator('#fecha').inputValue(), await p.locator('button.pestana.activa').first().innerText())

  // 4) Cambia el día con la pantalla en un día elegido a mano: vuelve sola a hoy.
  await p.locator('#fecha').fill('2026-12-15'); await p.waitForTimeout(500)
  await p.clock.setFixedTime(new Date('2026-12-17T12:10:00Z'))
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(800)
  console.log('al otro día:', await p.locator('#fecha').inputValue())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
