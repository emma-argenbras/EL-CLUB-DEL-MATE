// COD-024 (7/12): el ingreso a caja grande pregunta de dónde vino la plata.
// Una extracción del cajero del banco queda como pase del banco a la caja
// grande (la suma); el ingreso viejo que quedó «en el banco» aparece en
// Gastos con el aviso y se corrige eligiendo de dónde vino. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: ['caja', 'gastos'] })
  const antes = Date.now() - 3600 * 1000
  await A.sembrar('arqueosCuenta', [{ id: 'conteo-1', cuenta: 'cajaGrande', fecha: hoy, hora: '08:00', cuando: antes, contado: 100000, esperado: null, quien: null, quienNombre: 'Sandra', nota: null }])
  // El caso de Sandra: el ingreso del cajero cargado «en el banco».
  await A.sembrar('movimientos', [{ id: 'ing-viejo', fecha: hoy, tipo: 'INGRESO_CAJA_GRANDE', concepto: 'Del cajero', monto: 50000, categoria: 'PROVEEDORES', cuenta: 'banco', jornadaId: null, esVariable: false, creadoEn: antes + 1000 }])

  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const p = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  p.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.accept() })
  const saldo = async () => { await p.goto(A.URL + '#/caja-grande'); await p.waitForTimeout(1500); return p.locator('.cifra-valor').first().innerText() }
  const ingresos = () => p.locator('[aria-label="Ingresos a caja grande"]')

  console.log('caja grande antes de corregir:', await saldo())
  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(1500)
  console.log('en Gastos:', (await ingresos().innerText()).replace(/\n+/g, ' | '))
  await ingresos().screenshot({ path: `${CAP}/ingreso-caja-grande-aviso.png` })
  await ingresos().locator('select[aria-label="De dónde vino Del cajero"]').selectOption('banco'); await p.waitForTimeout(1000)
  console.log('corregido:', (await ingresos().innerText()).replace(/\n+/g, ' | '))
  console.log('caja grande después de corregir:', await saldo())

  // Cargar uno nuevo desde el formulario.
  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(1500)
  await p.locator('button', { hasText: '+ Cargar gasto' }).click()
  await p.locator('#g-tipo').selectOption('INGRESO_CAJA_GRANDE')
  console.log('pregunta:', await p.locator('label[for="g-de-donde"]').innerText(), '· ¿sigue «De qué cuenta salió»?', await p.locator('#g-cuenta').count())
  await p.locator('#g-monto').fill('20000')
  await p.locator('button', { hasText: 'Guardar' }).click(); await p.waitForTimeout(500)
  console.log('sin elegir de dónde:', await p.locator('.aviso-error').innerText())
  await p.locator('#g-de-donde').selectOption('mercadoPago')
  console.log('ayuda:', await p.locator('#g-de-donde ~ p').innerText())
  await p.screenshot({ path: `${CAP}/ingreso-caja-grande-form.png` })
  await p.locator('button', { hasText: 'Guardar' }).click(); await p.waitForTimeout(1000)
  console.log('resumen:', (await p.locator('.tarjeta', { hasText: 'Total de gastos' }).innerText()).replace(/\n+/g, ' | '))
  console.log('lista:', (await ingresos().innerText()).replace(/\n+/g, ' | '))
  console.log('caja grande con el nuevo:', await saldo())
  const doc = (await A.listar('movimientos')).find((m) => m.concepto === 'De Mercado Pago a Caja grande')
  console.log('en el servidor:', doc ? `${doc.tipo} ${doc.cuenta} → ${doc.cuentaDestino}` : '(no llegó)')

  // Borrar el nuevo.
  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(1500)
  await ingresos().locator('li', { hasText: 'De Mercado Pago a Caja grande' }).locator('button', { hasText: 'Borrar' }).click(); await p.waitForTimeout(1000)
  console.log('después de borrar:', (await ingresos().locator('li').count()), 'ingreso(s) · caja grande', await saldo())
  await p.context().close()

  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/gastos'); await g.waitForTimeout(1500)
  console.log('\nempleada con Gastos:', (await g.locator('[aria-label="Ingresos a caja grande"]').innerText()).replace(/\n+/g, ' | '), '· selector:', await g.locator('[aria-label="Ingresos a caja grande"] select').count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
