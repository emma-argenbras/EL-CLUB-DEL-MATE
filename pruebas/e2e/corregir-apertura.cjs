// COD-030 (12/12): corregir la apertura de un turno abierto. La empleada la
// corrige antes de vender (con la referencia del turno anterior), después
// de una venta ya no ve el botón, la encargada sí y la corrige con motivo,
// el efectivo esperado se acomoda y queda en el historial. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const ayer = A.dia(1)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  const jornada = (id, fecha, t, estado, apertura, cierre) => ({ id, fecha, turno: t, estado, vendedor: 'Gabriela', cajaInicial: apertura.billetes['1000'] * 1000, horaApertura: '09:00', horaCierre: estado === 'cerrado' ? '20:30' : null, arqueoApertura: apertura, arqueoCierre: cierre, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
  // Ayer cerró con 5.000; hoy Gabi abrió con 8.000 (contó mal).
  await A.sembrar('jornadas', [
    jornada('j-ayer', ayer, 'T', 'cerrado', { billetes: { 1000: 5 }, monedas: 0 }, { billetes: { 1000: 5 }, monedas: 0 }),
    jornada('j-hoy', hoy, turno, 'abierto', { billetes: { 1000: 8 }, monedas: 0 }, null),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const esperado = async (p) => (await p.locator('.fila', { hasText: 'Efectivo esperado' }).first().innerText()).replace(/\n/g, ' ')

  // 1) Gabi, en el celular, antes de vender: corrige a 5.000.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  console.log('antes:', await esperado(g))
  await g.locator('button', { hasText: '✎ Corregir la apertura' }).click(); await g.waitForTimeout(300)
  const panel = g.locator('[aria-label="Corregir la apertura"]')
  console.log('referencia:', await A.texto(panel.locator('[aria-label="Turno anterior"]')))
  const filaDeMil = (donde) => donde.locator('.arqueo-fila').filter({ has: g.locator('.arqueo-denominacion', { hasText: /^\$\s1\.000$/ }) }).locator('input')
  const billete = filaDeMil(panel)
  await billete.click(); await billete.fill('5'); await panel.locator('.tarjeta-titulo').first().click()
  await panel.locator('button', { hasText: 'Guardar la apertura' }).click(); await g.waitForTimeout(300)
  console.log('sin motivo:', await A.texto(panel.locator('.aviso-error')))
  await g.locator('#apertura-motivo').fill('Conté mal los billetes de mil')
  await panel.screenshot({ path: `${CAP}/corregir-apertura.png` })
  await panel.locator('button', { hasText: 'Guardar la apertura' }).click()
  for (let i = 0; i < 30 && (await A.leer('jornadas/j-hoy')).cajaInicial !== 5000; i++) await g.waitForTimeout(500)
  console.log('después:', await esperado(g), '· en el servidor:', (await A.leer('jornadas/j-hoy')).cajaInicial)

  // 2) Gabi vende algo: ya no ve el botón.
  await A.sembrar('ventas', [{ id: 'v1', jornadaId: 'j-hoy', fecha: hoy, hora: '10:00', codigo: 'A1', descripcion: 'MATE A1', cantidad: 1, precioUnitario: 500, costoUnitario: null, medioPago: 'EFECTIVO', total: 500, vendedor: 'Gabriela' }])
  await g.waitForTimeout(2500)
  console.log('\ncon una venta, Gabi ve el botón:', await g.locator('button', { hasText: '✎ Corregir la apertura' }).count())

  // 3) Sandra, en la compu, sí: corrige a 6.000 (había un billete más).
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  await s.locator('button', { hasText: '✎ Corregir la apertura' }).click(); await s.waitForTimeout(300)
  const p2 = s.locator('[aria-label="Corregir la apertura"]')
  const b2 = p2.locator('.arqueo-fila').filter({ has: s.locator('.arqueo-denominacion', { hasText: /^\$\s1\.000$/ }) }).locator('input')
  await b2.click(); await b2.fill('6'); await p2.locator('.tarjeta-titulo').first().click()
  await s.locator('#apertura-motivo').fill('Faltaba un billete en el conteo')
  await p2.locator('button', { hasText: 'Guardar la apertura' }).click()
  for (let i = 0; i < 30 && (await A.leer('jornadas/j-hoy')).cajaInicial !== 6000; i++) await s.waitForTimeout(500)
  console.log('Sandra:', await A.texto(s.locator('[role="status"]').first()), '·', await esperado(s))
  await s.waitForTimeout(1500)
  const historial = (await A.listar('historial')).filter((h) => h.tabla === 'jornadas' && h.campo === 'cajaInicial')
  console.log('historial:', historial.map((h) => `${h.valorAnterior}→${h.valorNuevo} (${h.motivo})`).join(' | '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
