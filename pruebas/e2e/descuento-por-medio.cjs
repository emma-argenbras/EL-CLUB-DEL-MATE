// COD-062 (19/12): un % de descuento por medio de pago, y el total a cobrar
// redondeado. Arranca con el descuento guardado como hasta hoy (un solo %
// para efectivo) y Ajustes lo muestra solo, sin escribir nada. Sandra carga
// débito y transferencia; el documento guarda los dos formatos. En la
// compu, un ticket con débito trae el 10 y se redondea escribiendo el
// total; lo guardado lleva el % con decimales y da justo. En el celular,
// Gabi (empleada) no puede bajar del tope con el total, y sí redondear
// dentro; en efectivo trae el 20. Un cambio se redondea escribiendo la
// diferencia. Con pago mixto, cada parte con el % de su medio (COD-068). Reportes dice lo descontado
// por medio. Precios y porcentajes inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

const fallas = []
const debe = (cond, que) => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${que}`)
  if (!cond) fallas.push(que)
}

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 500, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('M1', 2000), prod('M2', 3000)])
  // Como quedó guardado hasta hoy: un solo % para efectivo.
  await A.sembrar('configuracion', [{ id: 'descuento-efectivo', porcentaje: 20, medios: ['EFECTIVO'] }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const ventas = async () => (await A.listar('ventas')).sort((x, y) => (x.creadoEn ?? 0) - (y.creadoEn ?? 0))
  const sumar = async (p, c) => { const q = p.locator('input[placeholder="Código o nombre del producto…"]').first(); await q.fill(c); await p.waitForTimeout(400); await q.press('Enter'); await p.waitForTimeout(500) }

  // 1) Ajustes: lo de antes se ve solo; Sandra carga débito y transferencia.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/ajustes'); await s.waitForTimeout(2500)
  const tarjeta = s.locator('[aria-label="Descuento por medio de pago"]')
  debe((await tarjeta.locator('#descuento-pct-EFECTIVO').inputValue()) === '20', 'Ajustes muestra el 20 de efectivo que estaba guardado')
  debe((await tarjeta.locator('#descuento-pct-DEBITO').inputValue()) === '', 'débito viene vacío')
  await tarjeta.locator('#descuento-pct-DEBITO').fill('10')
  await tarjeta.locator('#descuento-pct-TRANSFERENCIA').fill('10')
  await tarjeta.locator('button', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  console.log('ajustes:', await tarjeta.locator('.aviso').innerText())
  await tarjeta.screenshot({ path: `${CAP}/descuento-por-medio-ajustes.png` })
  let doc = null
  for (let i = 0; i < 20 && !doc?.porMedio; i++) { doc = (await A.listar('configuracion')).find((d) => d.id === 'descuento-efectivo'); if (!doc?.porMedio) await s.waitForTimeout(500) }
  debe(doc?.porMedio?.EFECTIVO === 20 && doc?.porMedio?.DEBITO === 10 && doc?.porMedio?.TRANSFERENCIA === 10, 'el servidor tiene el % de cada medio')
  debe(doc?.porcentaje === 20 && JSON.stringify(doc?.medios) === '["EFECTIVO"]', 'y sigue el de antes para los aparatos sin actualizar')

  // 2) En la compu: ticket de M1 con débito, redondeado.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  const totales = s.locator('[aria-label="Totales del cobro"]')
  await sumar(s, 'M1')
  await s.locator('select[id^="pago-medio-"]').first().selectOption('DEBITO'); await s.waitForTimeout(300)
  debe((await s.locator('#descuento-ticket').inputValue()) === '10', 'con débito viene el 10')
  debe((await A.texto(totales)).includes('Descuento débito 10 %'), 'el ticket dice «Descuento débito 10 %»')
  await s.locator('#descuento-ticket-total').fill('1850'); await s.locator('#descuento-ticket-total').blur(); await s.waitForTimeout(300)
  const tTotales = await A.texto(totales)
  console.log('redondeado:', tTotales, '·', await A.texto(s.locator('[aria-label="Redondeado"]')))
  debe(/Total a cobrar[\s|]*\$\s?1\.850/.test(tTotales), 'el total a cobrar es el escrito')
  debe((await A.texto(s.locator('[aria-label="Redondeado"]'))).includes('7,5 %'), 'dice el % que sale de la cuenta')
  await s.locator('.caja-cobro').screenshot({ path: `${CAP}/descuento-por-medio-ticket.png` })
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 1)
  const v1 = (await ventas())[0]
  debe(v1 && v1.total === 1850 && v1.precioUnitario === 1850 && v1.precioSinDescuento === 2000 && v1.descuentoPct === 7.5 && v1.medioPago === 'DEBITO', `guardado justo: ${JSON.stringify(v1 && [v1.total, v1.precioSinDescuento, v1.descuentoPct, v1.medioPago])}`)

  // 3) Pago mixto efectivo y débito: cada parte con el suyo (COD-068; hasta el 24/12 iba el más chico).
  await sumar(s, 'M2')
  await s.locator('input[id^="pago-monto-"]').first().click(); await s.locator('input[id^="pago-monto-"]').first().fill('1000'); await s.locator('.caja-cobro').click({ position: { x: 5, y: 5 } }); await s.waitForTimeout(200)
  await s.locator('button', { hasText: '+ Otro medio de pago' }).click(); await s.waitForTimeout(200)
  await s.locator('select[id^="pago-medio-"]').nth(1).selectOption('DEBITO'); await s.waitForTimeout(300)
  const mixto = (await A.texto(s.locator('.caja-cobro p.silencio', { hasText: 'pago mixto' }))).replace(/\u00a0/g, ' ')
  console.log('mixto:', await A.texto(totales), '·', mixto)
  // M2 de lista 3.000: 1.000 en efectivo cubren 1.250; lo que falta (1.750) con el 10 % de débito, 1.575.
  debe(mixto.includes('efectivo 20 %: $ 1.000 cubre $ 1.250') && mixto.includes('débito 10 %: $ 1.575 cubre $ 1.750'), 'con efectivo y débito, cada uno con el suyo')
  debe(/Total a cobrar[\s|]*\$\s?2\.575/.test(await A.texto(totales)), 'el total es la suma de las partes')
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 2)

  // 4) Gabi en el celular: transferencia, no puede bajar del tope; redondea dentro.
  const c = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  c.on('dialog', (d) => void d.accept())
  await c.goto(A.URL + '#/caja'); await c.waitForTimeout(2500)
  await sumar(c, 'M1')
  const agregar = c.locator('button.boton-principal', { hasText: 'Agregar' })
  debe((await c.locator('[aria-label="Descuento de la venta"]').count()) === 1 && (await A.texto(c.locator('[aria-label="Descuento de la venta"]'))).includes('Descuento efectivo 20 %'), 'en efectivo viene el 20')
  await c.locator('#medio').selectOption('TRANSFERENCIA'); await c.waitForTimeout(300)
  await c.locator('#descuento-venta-total').fill('1700'); await c.waitForTimeout(300)
  const tope = await A.texto(c.locator('[aria-label="Descuento del cobro"] .negativo'))
  console.log('celular, 1700 con transferencia:', tope)
  debe(tope.includes('llega hasta') && !(await agregar.isEnabled()), 'la empleada no baja del tope del medio')
  await c.locator('#descuento-venta-total').fill('1810'); await c.locator('#descuento-venta-total').blur(); await c.waitForTimeout(300)
  const venta = await A.texto(c.locator('[aria-label="Descuento de la venta"]'))
  console.log('celular, 1810:', venta)
  debe(/Total a cobrar[\s|]*\$\s?1\.810/.test(venta) && (await agregar.isEnabled()), 'redondea dentro del tope')
  await c.screenshot({ path: `${CAP}/descuento-por-medio-celular.png`, fullPage: true })
  await agregar.click()
  await esperar(c, async () => (await A.listar('ventas')).length >= 4)
  const v3 = (await ventas()).find((v) => v.medioPago === 'TRANSFERENCIA')
  debe(v3 && v3.total === 1810 && v3.descuentoPct === 9.5, `transferencia guardada justa: ${JSON.stringify(v3 && [v3.total, v3.descuentoPct])}`)

  // 5) Un cambio en la compu: trae M1, se lleva M2, paga con débito, diferencia redondeada.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2000)
  await s.locator('button', { hasText: '↔ Cambio de producto' }).click(); await s.waitForTimeout(600)
  await sumar(s, 'M1'); await sumar(s, 'M2')
  await s.locator('#cambio-medio').selectOption('DEBITO'); await s.waitForTimeout(300)
  await s.locator('#descuento-cambio-total').fill('950'); await s.locator('#descuento-cambio-total').blur(); await s.waitForTimeout(300)
  const cambio = await A.texto(s.locator('.aviso', { hasText: 'diferencia' }).first())
  console.log('cambio:', cambio)
  debe(/paga[\s|]*\$\s?950/.test(cambio), 'el cambio cobra la diferencia escrita')
  await s.screenshot({ path: `${CAP}/descuento-por-medio-cambio.png`, fullPage: true })
  await s.locator('button.boton-principal', { hasText: 'Registrar cambio' }).click()
  await esperar(s, async () => (await A.listar('ventas')).filter((v) => v.cambioId).length >= 2)
  const delCambio = (await A.listar('ventas')).filter((v) => v.cambioId)
  debe(delCambio.reduce((t, v) => t + v.total, 0) === 950, `el cambio suma justo 950 (${delCambio.map((v) => v.total).join(', ')})`)

  // 6) Reportes: lo descontado por medio.
  await s.goto(A.URL + '#/reportes'); await s.waitForTimeout(2500)
  const rep = await A.texto(s.locator('[aria-label="Descontado por medio"]')).catch(() => '(no aparece)')
  console.log('reportes:', await A.texto(s.locator('[aria-label="Descuento por medio de pago"]')).catch(() => '(no aparece)'))
  debe(rep.includes('efectivo') && rep.includes('débito') && rep.includes('transferencia'), 'Reportes dice lo descontado de cada medio')

  console.log('\nen el servidor:\n  ' + (await ventas()).map((v) => `${v.codigo}:${v.precioUnitario}×${v.cantidad}=${v.total}${v.descuentoPct ? ` (sin desc. ${v.precioSinDescuento}, ${v.descuentoPct}%)` : ''} ${v.medioPago}${v.pagos ? ' ' + JSON.stringify(v.pagos.map((p) => [p.medio, p.monto])) : ''}`).join('\n  '))
  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
