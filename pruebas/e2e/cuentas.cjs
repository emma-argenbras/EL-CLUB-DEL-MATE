// COD-008 (30/11): las cuentas del negocio editables, sin tocar lo cargado.
// «banco» se ve como Banco Santander; se agrega otro banco con su titular y
// el QR pasa a acreditar ahí. Nombres y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('movimientos', [{ id: 'g1', fecha: hoy, tipo: 'GASTO_CAJA_GRANDE', concepto: 'Luz', monto: 1000, categoria: 'SERVICIOS', jornadaId: null, esVariable: false, cuenta: 'banco' }])
  await A.sembrar('ventas', [{ id: 'v1', jornadaId: 'j', fecha: hoy, hora: '10:00', codigo: 'X', descripcion: 'MATE', cantidad: 1, precioUnitario: 2000, costoUnitario: 1000, medioPago: 'QR', total: 2000, vendedor: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  p.on('dialog', (d) => d.accept())

  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(2500)
  console.log('Gasto cargado con «banco», antes:', await p.locator('select[aria-label="Cuenta de Luz"] option:checked').innerText())

  await p.goto(A.URL + '#/ajustes'); await p.waitForTimeout(2000)
  const t = p.locator('[aria-label="Cuentas del negocio"]')
  await t.locator('input[aria-label="Titular de Banco Santander"]').fill('Titular A')
  await t.locator('button', { hasText: '+ Banco' }).click()
  await t.locator('input[aria-label="Nombre de la cuenta"]').fill('Banco Nación')
  await t.locator('input[aria-label="Titular de Banco Nación"]').fill('Titular B')
  await t.locator('#acredita-QR').selectOption({ label: 'Banco Nación (Titular B)' })
  await t.locator('button', { hasText: 'Guardar las cuentas' }).click(); await p.waitForTimeout(1500)
  console.log(await A.texto(t.locator('.aviso').first()))
  await t.screenshot({ path: `${CAP}/cuentas-ajustes.png` })
  const doc = await A.leer('configuracion/cuentas')
  console.log('EN EL SERVIDOR:', JSON.stringify({ lista: doc.lista.map((c) => [c.nombre, c.titular, c.activa]), acreditaEn: doc.acreditaEn }))

  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(2000)
  console.log('Gasto cargado con «banco», después:', await p.locator('select[aria-label="Cuenta de Luz"] option:checked').innerText(), '· opciones:', (await p.locator('select[aria-label="Cuenta de Luz"] option').allInnerTexts()).join(' / '))
  console.log('El gasto en el servidor sigue con:', (await A.leer('movimientos/g1')).cuenta)

  await p.goto(A.URL + '#/caja-grande'); await p.waitForTimeout(2000)
  const virtual = p.locator('.tarjeta', { hasText: 'Caja virtual' })
  console.log('Caja virtual:', (await virtual.innerText()).replace(/\n+/g, ' | '))
  await p.locator('button', { hasText: 'Depositar o pasar plata' }).click(); await p.waitForTimeout(400)
  console.log('Pase, opciones:', (await p.locator('#cuenta-pase option').allInnerTexts()).join(' / '))
  console.log('RECHAZOS:', (await A.listar('rechazos')).length)
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
