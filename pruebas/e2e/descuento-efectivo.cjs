// COD-050 (17/12): el descuento por pago en efectivo. Sandra lo carga en
// Ajustes; en la compu, un ticket en efectivo lo aplica solo y se ve el
// precio de lista, el descuento y el total; «sin descuento» lo saca; con
// pago mixto con débito sin descuento, el efectivo lleva el suyo y lo dice (hasta el 24/12, COD-068, no había). (Desde COD-051, «sin descuento» es poner 0.) En el celular, la venta suelta en efectivo
// lo aplica y con débito no. (Desde COD-062, un % por medio en Ajustes.) Lo guardado lleva el precio sin descuento y el
// %, el efectivo esperado cuadra y Reportes dice cuánto se descontó. La
// empleada no ve Ajustes. Precios y porcentaje inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 500, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('M1', 2000), prod('M2', 1500)])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const ventasDe = async () => (await A.listar('ventas')).map((v) => `${v.codigo}:${v.precioUnitario}×${v.cantidad}=${v.total}${v.descuentoPct ? ` (sin desc. ${v.precioSinDescuento}, ${v.descuentoPct}%)` : ''} ${v.medioPago}`)

  // 1) Sandra carga el descuento en Ajustes.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/ajustes'); await s.waitForTimeout(2500)
  const tarjeta = s.locator('[aria-label="Descuento por medio de pago"]')
  await tarjeta.locator('#descuento-pct-EFECTIVO').fill('10')
  await tarjeta.locator('button', { hasText: 'Guardar' }).click(); await s.waitForTimeout(800)
  console.log('ajustes:', await tarjeta.locator('.aviso').innerText())
  await tarjeta.screenshot({ path: `${CAP}/descuento-ajustes.png` })

  // 2) En la compu: ticket de dos productos en efectivo.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  const buscar = s.locator('input[placeholder="Código o nombre del producto…"]').first()
  const sumar = async (c) => { await buscar.fill(c); await s.waitForTimeout(400); await buscar.press('Enter'); await s.waitForTimeout(500) }
  await sumar('M1'); await sumar('M1'); await sumar('M2')
  const totales = s.locator('[aria-label="Totales del cobro"]')
  console.log('ticket en efectivo:', await A.texto(totales))
  await s.locator('.caja-cobro').screenshot({ path: `${CAP}/descuento-compu.png` })
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 2)

  // 3) El mismo ticket, «sin descuento».
  await sumar('M2')
  await s.locator('#descuento-ticket').fill('0'); await s.waitForTimeout(300)
  console.log('sin descuento:', await A.texto(totales))
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 3)

  // 4) Pago mixto: efectivo y débito.
  await sumar('M1')
  await s.locator('input[id^="pago-monto-"]').first().click(); await s.locator('input[id^="pago-monto-"]').first().fill('1000'); await buscar.click(); await s.waitForTimeout(200)
  await s.locator('button', { hasText: '+ Otro medio de pago' }).click(); await s.waitForTimeout(200)
  await s.locator('select[id^="pago-medio-"]').nth(1).selectOption('DEBITO'); await s.waitForTimeout(300)
  console.log('mixto:', await A.texto(totales), '·', await s.locator('.caja-cobro p.silencio', { hasText: 'pago mixto' }).innerText())
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 4)

  // 5) En el celular, Gabi: una venta suelta en efectivo y otra con débito.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  g.on('dialog', (d) => void d.accept())
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  const buscarG = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscarG.fill('M2'); await g.waitForTimeout(400); await buscarG.press('Enter'); await g.waitForTimeout(600)
  console.log('celular, efectivo:', await A.texto(g.locator('[aria-label="Descuento de la venta"]')), '· botón:', await g.locator('button.boton-principal', { hasText: 'Agregar' }).innerText())
  await g.screenshot({ path: `${CAP}/descuento-celular.png`, fullPage: true })
  await g.locator('button.boton-principal', { hasText: 'Agregar' }).click()
  await esperar(g, async () => (await A.listar('ventas')).length >= 5)
  await buscarG.fill('M2'); await g.waitForTimeout(400); await buscarG.press('Enter'); await g.waitForTimeout(600)
  await g.locator('#medio').selectOption('DEBITO'); await g.waitForTimeout(300)
  console.log('celular, débito: descuento a la vista:', await g.locator('[aria-label="Descuento de la venta"]').count(), '· botón:', await g.locator('button.boton-principal', { hasText: 'Agregar' }).innerText())
  await g.locator('button.boton-principal', { hasText: 'Agregar' }).click()
  await esperar(g, async () => (await A.listar('ventas')).length >= 6)
  await g.waitForTimeout(1500)
  console.log('esperado en caja (celular):', await g.locator('.fila', { hasText: 'Efectivo esperado en caja' }).innerText().then((t) => t.replace(/\n/g, ' ')))
  console.log('empleada en Ajustes:', await g.goto(A.URL + '#/ajustes').then(() => g.waitForTimeout(1500)).then(() => g.locator('[aria-label="Descuento por medio de pago"]').count()))

  console.log('\nen el servidor:\n  ' + (await ventasDe()).sort().join('\n  '))

  // 6) Un cambio en la compu: trae M2 y se lleva M1, paga la diferencia en efectivo.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2000)
  await s.locator('button', { hasText: '↔ Cambio de producto' }).click(); await s.waitForTimeout(600)
  const buscadores = s.locator('input[placeholder="Código o nombre del producto…"]')
  await buscadores.first().fill('M2'); await s.waitForTimeout(400); await buscadores.first().press('Enter'); await s.waitForTimeout(500)
  await buscadores.first().fill('M1'); await s.waitForTimeout(400); await buscadores.first().press('Enter'); await s.waitForTimeout(500)
  console.log('cambio:', await A.texto(s.locator('.aviso', { hasText: 'diferencia' }).first()), '·', await A.texto(s.locator('[aria-label="Descuento del cambio"]')).catch(() => '(sin descuento a la vista)'))
  await s.screenshot({ path: `${CAP}/descuento-cambio.png`, fullPage: true })

  // 7) Reportes.
  await s.goto(A.URL + '#/reportes'); await s.waitForTimeout(2500)
  console.log('reportes:', await s.locator('[aria-label="Descuento por medio de pago"]').innerText().then((t) => t.replace(/\n/g, ' ')).catch(() => '(no aparece)'))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
