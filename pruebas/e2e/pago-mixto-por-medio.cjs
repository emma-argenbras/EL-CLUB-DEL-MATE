// COD-068 (24/12): en un pago mixto, cada parte con el % de su medio, y el
// redondeo permitido. Sandra carga el redondeo en Ajustes. En la compu, Gabi
// (empleada) cobra un ticket con efectivo escrito y transferencia: la
// transferencia se completa con su %, la pantalla dice lo de cada medio y
// «Poner lo que falta» da lo mismo. Redondea dentro del permitido (y
// registra: lo guardado da justo) pero no más abajo. Con efectivo y crédito,
// el crédito paga su parte a precio de lista sin sacarle el descuento al
// efectivo. Sandra (al mando) puede bajar más. Precios, montos y
// porcentajes inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

const fallas = []
const debe = (cond, que) => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${que}`)
  if (!cond) fallas.push(que)
}
const leer = (t) => t.replace(/\u00a0/g, ' ')

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 500, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('MA', 30000), prod('MB', 20000)])
  await A.sembrar('configuracion', [{ id: 'descuento-efectivo', porMedio: { EFECTIVO: 25, DEBITO: null, CREDITO: null, TRANSFERENCIA: 15, QR: null }, porcentaje: 25, medios: ['EFECTIVO'] }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 1000 } }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const sumar = async (p, c) => { const q = p.locator('input[placeholder="Código o nombre del producto…"]').first(); await q.fill(c); await p.waitForTimeout(400); await q.press('Enter'); await p.waitForTimeout(500) }
  const escribir = async (p, sel, valor) => { const x = p.locator(sel); await x.click(); await x.fill(valor); await x.blur(); await p.waitForTimeout(300) }

  // 1) Sandra carga el redondeo permitido.
  const s = await A.entrar(await b.newContext(base), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/ajustes'); await s.waitForTimeout(2500)
  const tarjeta = s.locator('[aria-label="Descuento por medio de pago"]')
  await escribir(s, '#descuento-redondeo', '1000')
  await tarjeta.locator('button', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  const aviso = leer(await tarjeta.locator('.aviso').innerText())
  console.log('ajustes:', aviso)
  debe(aviso.includes('redondear hasta $ 1.000'), 'Ajustes dice el redondeo guardado')
  let doc = null
  for (let i = 0; i < 20 && doc?.redondeo !== 1000; i++) { doc = (await A.listar('configuracion')).find((d) => d.id === 'descuento-efectivo'); if (doc?.redondeo !== 1000) await s.waitForTimeout(500) }
  debe(doc?.redondeo === 1000 && doc?.porMedio?.EFECTIVO === 25 && doc?.porMedio?.TRANSFERENCIA === 15, 'el servidor tiene el redondeo y los % siguen')
  await tarjeta.screenshot({ path: `${CAP}/pago-mixto-ajustes.png` })

  // 2) Gabi, en la compu: MA + MB, 30.000 en efectivo y el resto por transferencia.
  const g = await A.entrar(await b.newContext(base), 'gabi@prueba.test')
  g.on('dialog', (d) => void d.accept())
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  await sumar(g, 'MA'); await sumar(g, 'MB')
  const totales = g.locator('[aria-label="Totales del cobro"]')
  const registrar = g.locator('.caja-cobro button.boton-principal')
  await escribir(g, 'input[id^="pago-monto-"] >> nth=0', '30000')
  await g.locator('button', { hasText: '+ Otro medio de pago' }).click(); await g.waitForTimeout(200)
  await g.locator('select[id^="pago-medio-"]').nth(1).selectOption('TRANSFERENCIA'); await g.waitForTimeout(400)
  const montoTransf = await g.locator('input[id^="pago-monto-"]').nth(1).inputValue()
  const tTotales = leer(await A.texto(totales))
  const cadaMedio = leer(await A.texto(g.locator('[aria-label="Descuento de cada medio"]')))
  console.log('mixto:', montoTransf, '·', tTotales, '·', cadaMedio)
  debe(/8\.?500/.test(montoTransf), `la transferencia se completa con su % (${montoTransf})`)
  debe(/Total a cobrar[\s|]*\$ 38\.500/.test(tTotales), 'el total es la suma de las partes')
  debe(cadaMedio.includes('efectivo 25 %: $ 30.000 cubre $ 40.000') && cadaMedio.includes('(−$ 10.000)'), 'dice lo del efectivo')
  debe(cadaMedio.includes('transferencia 15 %: $ 8.500 cubre $ 10.000') && cadaMedio.includes('(−$ 1.500)'), 'dice lo de la transferencia')
  debe(await registrar.isEnabled(), 'se puede registrar')
  await g.locator('.caja-cobro').screenshot({ path: `${CAP}/pago-mixto-ticket.png` })

  // 3) «Poner lo que falta» en la transferencia escrita da lo mismo.
  await escribir(g, 'input[id^="pago-monto-"] >> nth=1', '1000')
  debe(!(await registrar.isEnabled()), 'con la transferencia escrita de menos, falta')
  await g.locator('button', { hasText: 'Poner lo que falta' }).click(); await g.waitForTimeout(300)
  const puesto = await g.locator('input[id^="pago-monto-"]').nth(1).inputValue()
  debe(/8\.?500/.test(puesto) && (await registrar.isEnabled()), `«Poner lo que falta» pone lo que falta con el % de la transferencia (${puesto})`)

  // 4) Redondear: 37.000 no (más abajo que el permitido); 37.500 sí.
  await escribir(g, '#descuento-ticket-total', '37000')
  const fuera = leer(await A.texto(g.locator('.caja-cobro p.negativo')).catch(() => ''))
  console.log('37.000:', fuera)
  debe(fuera.includes('llega hasta $ 38.500, y redondeando hasta $ 37.500') && !(await registrar.isEnabled()), 'la empleada no baja más que el redondeo permitido')
  await escribir(g, '#descuento-ticket-total', '37500')
  if (await g.locator('button', { hasText: 'Poner lo que falta' }).count()) { await g.locator('button', { hasText: 'Poner lo que falta' }).click(); await g.waitForTimeout(300) }
  const redondeado = leer(await A.texto(g.locator('[aria-label="Redondeado"]')).catch(() => ''))
  console.log('37.500:', redondeado, '·', leer(await A.texto(totales)))
  debe(redondeado.includes('Redondeado a $ 37.500') && /Total a cobrar[\s|]*\$ 37\.500/.test(leer(await A.texto(totales))), 'redondea dentro del permitido')
  debe(/7\.?500/.test(await g.locator('input[id^="pago-monto-"]').nth(1).inputValue()) && (await registrar.isEnabled()), 'la transferencia queda en lo que falta')
  await g.locator('.caja-cobro').screenshot({ path: `${CAP}/pago-mixto-redondeado.png` })
  await registrar.click()
  await esperar(g, async () => (await A.listar('ventas')).length >= 2)
  const ventas = await A.listar('ventas')
  const suma = (medio) => ventas.flatMap((v) => v.pagos ?? [{ medio: v.medioPago, monto: v.total }]).filter((p) => p.medio === medio).reduce((t, p) => t + p.monto, 0)
  console.log('servidor:', ventas.map((v) => `${v.codigo} ${v.precioUnitario} (lista ${v.precioSinDescuento}, ${v.descuentoPct} %) ${JSON.stringify((v.pagos ?? []).map((p) => [p.medio, p.monto]))}`).join(' | '))
  debe(ventas.length === 2 && ventas.reduce((t, v) => t + v.total, 0) === 37500, 'lo guardado suma justo lo cobrado')
  debe(suma('EFECTIVO') === 30000 && suma('TRANSFERENCIA') === 7500, 'con 30.000 en efectivo y 7.500 por transferencia')
  debe(ventas.every((v) => v.descuentoPct === 25 && v.precioSinDescuento > v.precioUnitario), 'cada renglón guarda el precio de lista y el %')
  const cobros = ventas.flatMap((v) => v.pagos ?? [])
  debe(cobros.length >= 2 && cobros.every((p) => p.descuentoPct === (p.medio === 'EFECTIVO' ? 25 : 15)), 'cada cobro guarda el % de su medio')

  // 5) Efectivo y crédito: el crédito a precio de lista, el efectivo con su descuento.
  await sumar(g, 'MA')
  await escribir(g, 'input[id^="pago-monto-"] >> nth=0', '15000')
  await g.locator('button', { hasText: '+ Otro medio de pago' }).click(); await g.waitForTimeout(200)
  await g.locator('select[id^="pago-medio-"]').nth(1).selectOption('CREDITO'); await g.waitForTimeout(300)
  const plan = g.locator('select[id^="pago-plan-"]')
  if (await plan.count()) await plan.selectOption('credito-1')
  await g.waitForTimeout(300)
  const conCredito = leer(await A.texto(g.locator('[aria-label="Descuento de cada medio"]')))
  console.log('con crédito:', conCredito, '·', leer(await A.texto(totales)))
  debe(conCredito.includes('crédito sin descuento: $ 10.000 cubre $ 10.000') && /Total a cobrar[\s|]*\$ 25\.000/.test(leer(await A.texto(totales))), 'el crédito paga su parte a precio de lista y el efectivo tiene su descuento')
  await g.locator('button', { hasText: 'Vaciar el ticket' }).click(); await g.waitForTimeout(300)

  // 6) Reportes reparte lo descontado del ticket (12.500) según lo que descontó cada medio:
  // efectivo 30.000 × 25/75 = 10.000 y transferencia 7.500 × 15/85 ≈ 1.324 → 11.039 y 1.461.
  await s.goto(A.URL + '#/reportes'); await s.waitForTimeout(2500)
  const rep = leer(await A.texto(s.locator('[aria-label="Descuento por medio de pago"]')).catch(() => '(no aparece)'))
  console.log('reportes:', rep)
  debe(/efectivo \$ 11\.039[,\d]* · transferencia \$ 1\.460|efectivo \$ 11\.039[,\d]* · transferencia \$ 1\.461/.test(rep) && rep.includes('$ 12.500'), 'Reportes reparte lo descontado con el % de cada medio')

  // 7) Sandra, al mando, puede bajar más que el redondeo permitido.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  await sumar(s, 'MA'); await sumar(s, 'MB')
  await escribir(s, 'input[id^="pago-monto-"] >> nth=0', '30000')
  await s.locator('button', { hasText: '+ Otro medio de pago' }).click(); await s.waitForTimeout(200)
  await s.locator('select[id^="pago-medio-"]').nth(1).selectOption('TRANSFERENCIA'); await s.waitForTimeout(300)
  await escribir(s, '#descuento-ticket-total', '37000')
  const deSandra = leer(await A.texto(s.locator('[aria-label="Redondeado"]')).catch(() => ''))
  debe(deSandra.includes('Redondeado a $ 37.000') && !leer(await A.texto(s.locator('.caja-cobro')).catch(() => '')).includes('solo quien está al mando:'), 'quien está al mando baja más')

  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
