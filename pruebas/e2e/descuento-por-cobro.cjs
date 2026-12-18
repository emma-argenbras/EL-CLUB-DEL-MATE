// COD-051 (18/12): el % del descuento en efectivo se puede cambiar en cada
// cobro. Viene el de Ajustes, que es el tope: la empleada lo baja, o lo pone
// en 0, y le saca el descuento a un producto del ticket; pasarlo, solo quien
// está al mando. En el celular y en un cambio, lo mismo. Lo guardado lleva el
// % que se usó en cada renglón. Precios y porcentajes inventados.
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
  await A.sembrar('configuracion', [{ id: 'descuento-efectivo', porcentaje: 10, medios: ['EFECTIVO'] }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const ventasDe = async () => (await A.listar('ventas')).map((v) => `${v.codigo}:${v.precioUnitario}×${v.cantidad}=${v.total}${v.descuentoPct ? ` (sin desc. ${v.precioSinDescuento}, ${v.descuentoPct}%)` : ''} ${v.medioPago}`)

  // 1) Gabi, en la compu: ticket de M1 y M2 en efectivo.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  g.on('dialog', (d) => void d.accept())
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  const buscar = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  const sumar = async (p, c) => { const q = p.locator('input[placeholder="Código o nombre del producto…"]').first(); await q.fill(c); await p.waitForTimeout(400); await q.press('Enter'); await p.waitForTimeout(500) }
  const totales = g.locator('[aria-label="Totales del cobro"]')
  const cobrar = g.locator('.caja-cobro button.boton-principal')
  await sumar(g, 'M1'); await sumar(g, 'M2')
  const pct = g.locator('#descuento-ticket')
  console.log('viene:', await pct.inputValue(), '·', await A.texto(totales))
  await pct.fill('5'); await g.waitForTimeout(300)
  console.log('al 5 %:', await A.texto(totales))
  await pct.fill('15'); await g.waitForTimeout(300)
  console.log('al 15 % (empleada):', await g.locator('.caja-cobro .negativo').first().innerText(), '· cobrar habilitado:', await cobrar.isEnabled())
  await pct.fill('10'); await g.waitForTimeout(300)
  await g.locator('input[aria-label="Con descuento: MATE TITO M2"]').uncheck(); await g.waitForTimeout(300)
  console.log('10 % sin M2:', await A.texto(totales))
  await g.locator('.caja-cobro').screenshot({ path: `${CAP}/descuento-por-cobro.png` })
  await g.screenshot({ path: `${CAP}/descuento-por-cobro-ticket.png` })
  await cobrar.click()
  await esperar(g, async () => (await A.listar('ventas')).length >= 2)
  await g.waitForTimeout(800)
  console.log('el ticket nuevo vuelve al de Ajustes:', await (async () => { await sumar(g, 'M1'); return g.locator('#descuento-ticket').inputValue() })(), '· M1 con descuento:', await g.locator('input[aria-label="Con descuento: MATE TITO M1"]').isChecked())
  await g.locator('#descuento-ticket').fill('0'); await g.waitForTimeout(300)
  console.log('en 0:', await A.texto(totales))
  await cobrar.click()
  await esperar(g, async () => (await A.listar('ventas')).length >= 3)

  // 2) Sandra, al mando: el 15 % sí.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  await sumar(s, 'M1')
  await s.locator('#descuento-ticket').fill('15'); await s.waitForTimeout(300)
  console.log('al 15 % (al mando):', await A.texto(s.locator('[aria-label="Totales del cobro"]')))
  await s.locator('.caja-cobro button.boton-principal').click()
  await esperar(s, async () => (await A.listar('ventas')).length >= 4)

  // 3) Gabi en el celular: venta suelta al 5 %, y el 15 % no la deja.
  const c = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  c.on('dialog', (d) => void d.accept())
  await c.goto(A.URL + '#/caja'); await c.waitForTimeout(2500)
  await sumar(c, 'M2')
  const agregar = c.locator('button.boton-principal', { hasText: 'Agregar' })
  await c.locator('#descuento-venta').fill('15'); await c.waitForTimeout(300)
  console.log('celular al 15 %:', await c.locator('[aria-label="Descuento del cobro"] .negativo').innerText(), '· agregar habilitado:', await agregar.isEnabled())
  await c.locator('#descuento-venta').fill('5'); await c.waitForTimeout(300)
  console.log('celular al 5 %:', await A.texto(c.locator('[aria-label="Descuento de la venta"]')), '· botón:', await agregar.innerText())
  await c.screenshot({ path: `${CAP}/descuento-por-cobro-celular.png`, fullPage: true })
  await agregar.click()
  await esperar(c, async () => (await A.listar('ventas')).length >= 5)

  // 4) Un cambio en la compu: trae M2, se lleva M1, sin descuento.
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2000)
  await g.locator('button', { hasText: '↔ Cambio de producto' }).click(); await g.waitForTimeout(600)
  await sumar(g, 'M2'); await sumar(g, 'M1')
  console.log('cambio, viene:', await A.texto(g.locator('.aviso', { hasText: 'diferencia' }).first()))
  await g.locator('#descuento-cambio').fill('0'); await g.waitForTimeout(300)
  console.log('cambio en 0:', await A.texto(g.locator('.aviso', { hasText: 'diferencia' }).first()))
  await g.locator('#descuento-cambio').fill('20'); await g.waitForTimeout(300)
  console.log('cambio al 20 % (empleada): registrar habilitado:', await g.locator('button.boton-principal', { hasText: 'Registrar cambio' }).isEnabled())

  console.log('\nen el servidor:\n  ' + (await ventasDe()).sort().join('\n  '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
