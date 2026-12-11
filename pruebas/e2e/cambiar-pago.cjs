// COD-028 (11/12): cambiar cómo se pagó una venta ya cargada. La encargada
// pasa una venta de efectivo a transferencia y un ticket a dos medios; un
// plan con recargo no la deja; con el turno cerrado avisa cuánto cambia el
// cierre; y una empleada no tiene el lápiz. Montos inventados.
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
  const jornada = (id, fecha, estado, arqueoCierre) => ({ id, fecha, turno, estado, vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: estado === 'cerrado' ? '12:00' : null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
  // Hoy abierto; ayer cerrado y contado justo: cajón 1.000 + venta en efectivo 500 = 1.500.
  await A.sembrar('jornadas', [jornada('j-hoy', hoy, 'abierto', null), jornada('j-ayer', ayer, 'cerrado', { billetes: { 500: 3 }, monedas: 0 })])
  const venta = (id, jornadaId, fecha, codigo, total, extra = {}) => ({ id, jornadaId, fecha, hora: '10:00', codigo, descripcion: `MATE ${codigo}`, cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: 'Gabriela', ...extra })
  await A.sembrar('ventas', [
    venta('v1', 'j-hoy', hoy, 'A1', 500),
    venta('t1', 'j-hoy', hoy, 'B1', 300, { ticketId: 'tk', medioPago: 'QR', pagos: [{ medio: 'QR', monto: 300, cuenta: 'mercadoPago' }] }),
    venta('t2', 'j-hoy', hoy, 'B2', 200, { ticketId: 'tk', medioPago: 'QR', pagos: [{ medio: 'QR', monto: 200, cuenta: 'mercadoPago' }] }),
    venta('va', 'j-ayer', ayer, 'C1', 500),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const cobros = async (id) => { const v = await A.leer(`ventas/${id}`); return `${v.medioPago} ${JSON.stringify((v.pagos ?? []).map((c) => `${c.medio} ${c.monto} ${c.cuenta ?? ''}`.trim()))}` }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }

  // 1) La encargada, en la compu: una venta de efectivo a transferencia.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  const fila = (texto) => s.locator('.tabla-turno tr', { hasText: texto }).first()
  await fila('MATE A1').locator('button', { hasText: 'Cómo se pagó' }).click(); await s.waitForTimeout(300)
  const editor = s.locator('[aria-label="Cambiar cómo se pagó"]')
  await editor.locator('select[id^="cp-medio-"]').first().selectOption('TRANSFERENCIA'); await s.waitForTimeout(200)
  console.log('cuenta que viene:', await editor.locator('select[id^="cp-cuenta-"]').first().evaluate((x) => x.options[x.selectedIndex].text))
  await editor.screenshot({ path: `${CAP}/cambiar-pago-editor.png` })
  await editor.locator('button', { hasText: 'Guardar cómo se pagó' }).click()
  await esperar(s, async () => (await A.leer('ventas/v1')).medioPago === 'TRANSFERENCIA')
  console.log('venta en el servidor:', await cobros('v1'), '·', await A.texto(s.locator('.aviso-ok').first()))

  // 2) El ticket: una parte en efectivo y el resto por QR; antes, un plan con recargo no la deja.
  await fila('TICKET').locator('button', { hasText: 'Cómo se pagó' }).click(); await s.waitForTimeout(300)
  await editor.locator('select[id^="cp-medio-"]').first().selectOption('CREDITO'); await s.waitForTimeout(200)
  await editor.locator('select[id^="cp-plan-"]').first().selectOption('consumax-3')
  await editor.locator('button', { hasText: 'Guardar cómo se pagó' }).click(); await s.waitForTimeout(300)
  console.log('\ncon recargo:', await A.texto(editor.locator('.aviso-error')))
  await editor.locator('select[id^="cp-medio-"]').first().selectOption('QR')
  const monto = editor.locator('input[id^="cp-monto-"]').first()
  await monto.click(); await s.waitForTimeout(150); await monto.fill('400'); await editor.locator('.tarjeta-titulo').click()
  await editor.locator('button', { hasText: '+ Otro medio' }).click(); await s.waitForTimeout(200)
  await editor.locator('button', { hasText: 'Guardar cómo se pagó' }).click()
  await esperar(s, async () => (await A.leer('ventas/t1')).pagos?.some((c) => c.medio === 'EFECTIVO') || (await A.leer('ventas/t2')).pagos?.some((c) => c.medio === 'EFECTIVO'))
  console.log('ticket en el servidor:', await cobros('t1'), '+', await cobros('t2'))
  console.log('chips:', (await fila('TICKET').locator('.chip, .chip-boton').allInnerTexts()).join(' | '))

  // 3) Ayer, cerrado y justo: pasar la venta en efectivo a débito avisa cuánto cambia el cierre.
  await s.locator('input[type="date"]').first().fill(ayer); await s.waitForTimeout(1500)
  let dialogo = ''
  s.once('dialog', (d) => { dialogo = d.message(); void d.dismiss() })
  await fila('MATE C1').locator('button', { hasText: 'Cómo se pagó' }).click(); await s.waitForTimeout(300)
  await editor.locator('select[id^="cp-medio-"]').first().selectOption('DEBITO'); await s.waitForTimeout(200)
  await editor.locator('button', { hasText: 'Guardar cómo se pagó' }).click(); await s.waitForTimeout(800)
  console.log('\nturno cerrado, aviso:', dialogo)
  console.log('al cancelar, sigue:', await cobros('va'))
  await s.screenshot({ path: `${CAP}/cambiar-pago-cerrado.png` })

  // 4) La empleada, en el celular: ve las ventas, sin el lápiz.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  console.log('\nla empleada: ventas', await g.locator('li.item', { hasText: 'MATE' }).count(), '· lápices:', await g.locator('button', { hasText: 'Cómo se pagó' }).count())
  const historial = (await A.listar('historial')).filter((h) => h.tabla === 'ventas' && h.accion === 'edito')
  console.log('historial:', [...new Set(historial.map((h) => h.motivo))].join(' / '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
