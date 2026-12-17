// COD-042 (16/12): un dueño cierra sin conteo los turnos viejos que
// quedaron abiertos. La lista (fecha, turno, ventas, efectivo esperado),
// destildar uno, la pregunta con cuántos, la marca en el servidor y en el
// historial, lo que no se toca, la Caja y el Panel. La encargada no ve la
// herramienta. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const turno = (id, fecha, t, otros = {}) => ({ id, fecha, turno: t, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null, ...otros })
  const venta = (id, j, fecha, total, medioPago = 'EFECTIVO') => ({ id, jornadaId: j, fecha, hora: '10:00', codigo: 'A', descripcion: 'MATE TITO', cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago, total, vendedor: 'Gabriela' })
  await A.sembrar('jornadas', [
    turno('agosto', '2026-08-18', 'M'),
    turno('septiembre', '2026-09-02', 'T', { horaApertura: '16:30' }),
    turno('diciembre', '2026-12-10', 'M'),
    turno('ayer', '2026-12-15', 'T', { horaApertura: '16:30' }),
    turno('con-pedido', '2026-10-01', 'M', { solicitudCierre: { estado: 'pendiente', arqueo: { billetes: { 1000: 3 }, monedas: 0 }, motivo: 'Me olvidé', pedidoPor: 'gabi@prueba.test', pedidoPorNombre: 'Gabriela', cuando: 1 } }),
  ])
  await A.sembrar('ventas', [
    venta('v1', 'agosto', '2026-08-18', 500), venta('v2', 'agosto', '2026-08-18', 300), venta('v3', 'agosto', '2026-08-18', 700, 'DEBITO'),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const e = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'emma@prueba.test')
  // 16/12 a las 13:00 en Argentina.
  await e.clock.setFixedTime(new Date('2026-12-16T16:00:00Z'))
  e.on('dialog', (d) => { console.log('PREGUNTA:', d.message().replace(/\n+/g, ' ')); void d.accept() })
  await e.goto(A.URL + '#/turnos'); await e.waitForTimeout(2500)
  const tarjeta = e.locator('[aria-label="Turnos viejos que quedaron abiertos"]')
  const lista = () => tarjeta.locator('[aria-label="Turnos para cerrar"] li').allInnerTexts().then((x) => x.map((t) => t.replace(/\n/g, ' · ')))
  console.log('lista (3 días):', JSON.stringify(await lista()))
  console.log('con pedido:', await tarjeta.locator('p.silencio').last().innerText())
  await tarjeta.locator('#tv-dias').fill('10'); await e.waitForTimeout(400)
  console.log('lista (10 días):', JSON.stringify(await lista()))
  await tarjeta.locator('#tv-dias').fill('3'); await e.waitForTimeout(400)
  await tarjeta.screenshot({ path: `${CAP}/cerrar-turnos-viejos-lista.png` })
  // Destildar el de diciembre: «ese lo va a contar Sandra».
  await tarjeta.locator('li', { hasText: '10/12/2026' }).locator('input[type="checkbox"]').uncheck()
  const boton = tarjeta.locator('button.boton-principal')
  console.log('botón:', await boton.innerText())
  await boton.click(); await e.waitForTimeout(1500)
  console.log('mensaje:', await tarjeta.locator('.aviso-ok').innerText())
  console.log('lista después:', JSON.stringify(await lista()))
  await tarjeta.screenshot({ path: `${CAP}/cerrar-turnos-viejos-despues.png` })
  await e.waitForTimeout(2500)
  const enServidor = Object.fromEntries((await A.listar('jornadas')).map((j) => [j.id, j]))
  for (const id of ['agosto', 'septiembre', 'diciembre', 'ayer', 'con-pedido']) {
    const j = enServidor[id]
    console.log(`servidor ${id}:`, j.estado, '· arqueoCierre', JSON.stringify(j.arqueoCierre), '· marca', j.cerradoSinConteo ? `${j.cerradoSinConteo.porNombre} / ${j.cerradoSinConteo.motivo}` : 'no')
  }
  console.log('ventas en el servidor:', (await A.listar('ventas')).map((v) => `${v.id}→${v.jornadaId}`).join(' '))
  const historial = (await A.listar('historial')).filter((h) => h.tabla === 'jornadas' && h.campo === 'estado')
  console.log('historial:', historial.map((h) => `${h.clave} ${h.valorAnterior}→${h.valorNuevo} (${h.motivo})`).join(' | '))

  // La Caja del turno cerrado así.
  await e.goto(A.URL + '#/caja'); await e.waitForTimeout(2000)
  await e.locator('#fecha').fill('2026-08-18')
  await e.locator('button.pestana', { hasText: 'Mañana' }).click(); await e.waitForTimeout(1200)
  console.log('caja:', await e.locator('.aviso-ok').filter({ hasText: 'sin conteo' }).first().innerText())
  await e.screenshot({ path: `${CAP}/cerrar-turnos-viejos-caja.png` })

  // Turnos del día de esa fecha.
  await e.goto(A.URL + '#/turnos'); await e.waitForTimeout(1500)
  await e.locator('#t-fecha').fill('2026-08-18'); await e.waitForTimeout(1000)
  console.log('turnos del día:', (await e.locator('.fila', { hasText: 'Estado' }).allInnerTexts()).map((t) => t.replace(/\n/g, ' ')).join(' | '))

  // El Panel: quedan los abiertos que no se cerraron (el de diciembre, el de ayer).
  await e.goto(A.URL + '#/'); await e.waitForTimeout(2500)
  const panel = await e.locator('body').innerText()
  console.log('panel:', (panel.match(/\d+ turnos? (quedó abierto|quedaron abiertos) sin cerrar/) || ['(sin aviso de turnos abiertos)'])[0])

  // La encargada no ve la herramienta.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await s.goto(A.URL + '#/turnos'); await s.waitForTimeout(2500)
  console.log('\nla encargada ve la herramienta:', await s.locator('[aria-label="Turnos viejos que quedaron abiertos"]').count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
