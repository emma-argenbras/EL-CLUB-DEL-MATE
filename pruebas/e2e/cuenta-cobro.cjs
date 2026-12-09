// COD-025 (9/12): a qué cuenta entra cada cobro con QR o transferencia. La
// empleada elige la cuenta en la venta del celular (viene la de Ajustes y
// vuelve a esa después de cada venta), la dueña cobra un ticket mixto en la
// compu con una cuenta por medio, la empleada ve las cuentas sin poder
// cambiarlas, la dueña las corrige desde «Ventas del turno» (queda en el
// historial) y la Caja virtual separa por cuenta. Precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  // Una cuenta agregada en Ajustes, y dónde acredita cada medio.
  await A.poner('configuracion/cuentas', {
    id: 'cuentas',
    lista: [{ id: 'cuenta-macro', nombre: 'Banco Macro', tipo: 'banco', titular: null, activa: true }],
    acreditaEn: { QR: 'mercadoPago', TRANSFERENCIA: 'banco', DEBITO: 'banco', CREDITO: 'banco' },
  })
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE DE PRUEBA ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate de prueba ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('M1', 2000), prod('M2', 1500)])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const ventasDe = async (codigo) => (await A.listar('ventas')).filter((v) => v.codigo === codigo)
  const cobros = (v) => JSON.stringify((v.pagos ?? [{ medio: v.medioPago, monto: v.total }]).map((c) => `${c.medio} ${c.monto} ${c.cuenta ?? '(sin cuenta)'}`))
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const opcionElegida = async (sel) => sel.evaluate((s) => s.options[s.selectedIndex]?.text)

  // 1) La empleada, en el celular: un QR al Macro y otro con la de siempre.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2000)
  const buscador = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  const vender = async (codigo) => { await buscador.fill(codigo); await g.waitForTimeout(500); await buscador.press('Enter'); await g.waitForTimeout(500) }
  await vender('M1')
  console.log('con efectivo, ¿pregunta la cuenta?:', await g.locator('#cuenta-cobro').count())
  await g.locator('#medio').selectOption('QR'); await g.waitForTimeout(200)
  const cuenta = g.locator('#cuenta-cobro')
  console.log('con QR viene elegida:', await opcionElegida(cuenta), '· opciones:', (await cuenta.locator('option').allInnerTexts()).join(', '))
  await cuenta.selectOption('cuenta-macro')
  await g.screenshot({ path: `${CAP}/cuenta-cobro-celular.png` })
  await g.locator('button.boton-principal', { hasText: /^Agregar/ }).click()
  await esperar(g, async () => (await ventasDe('M1')).length > 0)
  console.log('venta 1 en el servidor:', cobros((await ventasDe('M1'))[0]))
  await vender('M2')
  console.log('venta 2, el medio sigue en', await g.locator('#medio').inputValue(), 'y la cuenta vuelve a:', await opcionElegida(cuenta))
  await g.locator('button.boton-principal', { hasText: /^Agregar/ }).click()
  await esperar(g, async () => (await ventasDe('M2')).length > 0)
  console.log('venta 2 en el servidor:', cobros((await ventasDe('M2'))[0]))

  // 2) La dueña, en la compu: un ticket con QR y transferencia, cada uno con su cuenta.
  const e = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  e.on('dialog', (d) => void d.accept())
  await e.goto(A.URL + '#/caja'); await e.waitForTimeout(2000)
  const buscadorE = e.locator('input[placeholder="Código o nombre del producto…"]').first()
  for (const c of ['M1', 'M2']) { await buscadorE.fill(c); await e.waitForTimeout(400); await buscadorE.press('Enter'); await e.waitForTimeout(500) }
  await e.locator('select[id^="pago-medio-"]').first().selectOption('QR')
  // El campo de plata se reacomoda al entrar: primero se toca, después se escribe.
  await e.locator('input[id^="pago-monto-"]').first().click(); await e.waitForTimeout(200)
  await e.locator('input[id^="pago-monto-"]').first().fill('1000'); await buscadorE.click(); await e.waitForTimeout(200)
  await e.locator('button', { hasText: '+ Otro medio de pago' }).click(); await e.waitForTimeout(200)
  await e.locator('select[id^="pago-medio-"]').nth(1).selectOption('TRANSFERENCIA'); await e.waitForTimeout(200)
  const cuentasTicket = e.locator('select[id^="pago-cuenta-"]')
  console.log('\nticket: cuentas que vienen elegidas:', await opcionElegida(cuentasTicket.nth(0)), '/', await opcionElegida(cuentasTicket.nth(1)))
  await cuentasTicket.nth(1).selectOption('cuenta-macro')
  await e.locator('.caja-cobro').screenshot({ path: `${CAP}/cuenta-cobro-ticket.png` })
  await e.locator('.caja-cobro button.boton-principal').click()
  const delTicket = async () => (await A.listar('ventas')).filter((v) => v.ticketId)
  await esperar(e, async () => (await delTicket()).length >= 2)
  console.log('ticket en el servidor:', (await delTicket()).map(cobros).join(' + '))

  // 3) La empleada ve las cuentas, sin poder cambiarlas.
  await g.waitForTimeout(2000)
  console.log('\nla empleada ve:', (await g.locator('.chip-banco').allInnerTexts()).join(' | '), '· chips para tocar:', await g.locator('.chip-boton').count())

  // 4) La dueña corrige: la venta 2 al Macro y la transferencia del ticket a Mercado Pago.
  await e.waitForTimeout(1000)
  console.log('la dueña ve:', (await e.locator('.tabla-turno .chip-banco').allInnerTexts()).join(' | '))
  // El de la venta 2 (el del ticket dice el monto).
  await e.locator('.tabla-turno .chip-boton', { hasText: /^QR · Mercado Pago/ }).click()
  await e.locator('select[aria-label^="A qué cuenta entró"]').selectOption('cuenta-macro')
  await esperar(e, async () => (await ventasDe('M2')).find((v) => !v.ticketId)?.pagos?.[0]?.cuenta === 'cuenta-macro')
  console.log('venta 2 corregida en el servidor:', cobros((await ventasDe('M2')).find((v) => !v.ticketId)))
  await e.locator('.tabla-turno .chip-boton', { hasText: 'TRANSFERENCIA' }).click()
  await e.locator('select[aria-label^="A qué cuenta entró"]').selectOption('mercadoPago')
  await esperar(e, async () => (await delTicket()).flatMap((v) => v.pagos ?? []).some((c) => c.medio === 'TRANSFERENCIA' && c.cuenta === 'mercadoPago'))
  console.log('ticket corregido en el servidor:', (await delTicket()).map(cobros).join(' + '))
  await e.waitForTimeout(1500)
  const historial = (await A.listar('historial')).filter((h) => h.tabla === 'ventas' && h.accion === 'edito')
  console.log('historial:', historial.length, 'renglones ·', [...new Set(historial.map((h) => h.motivo))].join(' / '))
  await e.locator('.tabla-turno').screenshot({ path: `${CAP}/cuenta-cobro-tabla.png` })

  // 5) La Caja virtual, por cuenta.
  await e.goto(A.URL + '#/caja-grande'); await e.waitForTimeout(2000)
  const virtual = e.locator('.tarjeta', { hasText: 'Caja virtual' })
  console.log('\ncaja virtual:', await A.texto(virtual))
  await virtual.screenshot({ path: `${CAP}/cuenta-cobro-virtual.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
