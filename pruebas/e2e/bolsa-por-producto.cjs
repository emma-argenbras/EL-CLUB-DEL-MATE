// COD-069 (24/12): no todos los productos llevan la bolsa de regalo. Sandra
// carga en Ajustes «No llevan bolsa los productos de menos de $…» y ve
// cuántos quedan sin bolsa; en un producto elige «Lleva bolsa de regalo»
// para una excepción. La ficha y el formulario dicen si la lleva, el aviso
// de bajo costo deja de marcar al barato sin bolsa, y las ventas (ticket en
// la compu y venta suelta en el celular, de Gabi) guardan la bolsa solo del
// que la lleva. Montos inventados.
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
const prod = (codigo, extra = {}) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: 2300, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true, ...extra })

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  // BA: barato (con la bolsa pierde: 800 + 300 > 1.000). MC: caro, la lleva. MN: caro, la ficha dice que no.
  await A.sembrar('productos', [
    prod('BA', { precioCompra: 800, rentabilidad: 0.25, precioVenta: 1000 }),
    prod('MC'),
    prod('MN', { llevaBolsa: 'no' }),
  ])
  await A.sembrar('configuracion', [{ id: 'bolsa-de-regalo', costoPorArticulo: 300, desde: A.dia(10) }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const compu = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 1000 } }

  // 0) Antes: el barato aparece como bajo costo (contando la bolsa).
  const s = await A.entrar(await b.newContext(compu), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/productos?bajoCosto=1'); await s.waitForTimeout(2500)
  const antes = leer(await s.locator('main').innerText())
  debe(/1\s+producto se vende al costo o por debajo/.test(antes), 'antes, el barato sale como bajo costo')

  // 1) Ajustes: el monto, y cuántos quedan sin bolsa antes de guardar.
  await s.goto(A.URL + '#/ajustes'); await s.waitForTimeout(2000)
  const tarjeta = s.locator('[aria-label="Bolsa de regalo"]')
  const campo = tarjeta.locator('#bolsa-sin-debajo')
  await campo.click(); await campo.fill('1500'); await campo.blur(); await s.waitForTimeout(400)
  const cuantos = leer(await A.texto(tarjeta.locator('[aria-label="Productos sin bolsa"]')))
  console.log('ajustes:', cuantos)
  debe(cuantos.includes('Con $ 1.500, quedan 2 productos sin bolsa (1 por el monto y 1 elegidos en su ficha)'), 'Ajustes dice cuántos quedan sin bolsa')
  await tarjeta.locator('button', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  const aviso = leer(await tarjeta.locator('.aviso').innerText())
  console.log('guardado:', aviso)
  debe(aviso.includes('Los productos de menos de $ 1.500 no la llevan (hoy, 1)'), 'el aviso de guardado lo dice')
  let doc = null
  for (let i = 0; i < 20 && doc?.sinBolsaDebajoDe !== 1500; i++) { doc = await A.leer('configuracion/bolsa-de-regalo'); if (doc?.sinBolsaDebajoDe !== 1500) await s.waitForTimeout(500) }
  debe(doc?.sinBolsaDebajoDe === 1500 && doc?.costoPorArticulo === 300 && doc?.desde === A.dia(10), 'el servidor guarda el monto, y «rige desde» no se mueve')
  await tarjeta.screenshot({ path: `${CAP}/bolsa-por-producto-ajustes.png` })

  // 2) Productos: el barato ya no es bajo costo; su ficha y su formulario dicen que no lleva.
  await s.goto(A.URL + '#/productos?bajoCosto=1'); await s.waitForTimeout(2500)
  const despues = leer(await s.locator('main').innerText())
  debe(!/se vende(n)? al costo o por debajo/.test(despues), 'el barato sin bolsa ya no sale como bajo costo')
  await s.goto(A.URL + '#/productos'); await s.reload(); await s.waitForTimeout(2500)
  const buscar = async (c) => { await s.locator('input[placeholder="Buscar por código o nombre…"]').fill(c); await s.waitForTimeout(600); await s.locator('main li.item').first().click(); await s.waitForTimeout(800) }
  await buscar('BA')
  const ficha = leer(await s.locator('main').innerText())
  debe(ficha.includes('No lleva bolsa de regalo: su precio es de menos de $ 1.500'), 'la ficha del barato dice que no lleva')
  await s.locator('button', { hasText: 'Editar' }).first().click(); await s.waitForTimeout(600)
  const deLaBolsa = leer(await A.texto(s.locator('[aria-label="Bolsa de este producto"]')))
  debe(deLaBolsa.includes('No lleva bolsa: su precio es de menos de $ 1.500'), 'el formulario del barato lo dice')
  debe(leer(await A.texto(s.locator('[aria-label="Margen real"]'))).includes('(sin bolsa de regalo)'), 'el margen real va sin bolsa')
  await s.locator('main').screenshot({ path: `${CAP}/bolsa-por-producto-formulario.png` })

  // 3) Una excepción: MC (caro) pasa a «No» desde su formulario.
  await s.goto(A.URL + '#/productos'); await s.reload(); await s.waitForTimeout(2500)
  await buscar('MC')
  await s.locator('button', { hasText: 'Editar' }).first().click(); await s.waitForTimeout(600)
  debe(leer(await A.texto(s.locator('[aria-label="Bolsa de este producto"]'))).includes('Lleva la bolsa: suma $ 300'), 'el caro la lleva')
  await s.locator('#p-lleva-bolsa').selectOption('no'); await s.waitForTimeout(300)
  debe(leer(await A.texto(s.locator('[aria-label="Bolsa de este producto"]'))).includes('No lleva bolsa: así está elegido acá'), 'al elegir «No», lo dice')
  await s.locator('button.boton-principal', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  let mc = null
  for (let i = 0; i < 20 && mc?.llevaBolsa !== 'no'; i++) { mc = await A.leer('productos/MC'); if (mc?.llevaBolsa !== 'no') await s.waitForTimeout(500) }
  debe(mc?.llevaBolsa === 'no', 'el servidor guarda la excepción')
  // Y la vuelve a «según el monto».
  await s.goto(A.URL + '#/productos'); await s.reload(); await s.waitForTimeout(2500)
  await buscar('MC')
  await s.locator('button', { hasText: 'Editar' }).first().click(); await s.waitForTimeout(600)
  await s.locator('#p-lleva-bolsa').selectOption(''); await s.waitForTimeout(300)
  await s.locator('button.boton-principal', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  for (let i = 0; i < 20 && mc?.llevaBolsa !== null; i++) { mc = await A.leer('productos/MC'); if (mc?.llevaBolsa !== null) await s.waitForTimeout(500) }
  debe(mc?.llevaBolsa === null, 'y vuelve a «según el monto»')

  // 4) Gabi: en la compu, un ticket con BA, MC y MN; en el celular, BA suelto.
  const g = await A.entrar(await b.newContext(compu), 'gabi@prueba.test')
  g.on('dialog', (d) => void d.accept())
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  const q = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  for (const c of ['BA', 'MC', 'MN']) { await q.fill(c); await g.waitForTimeout(400); await q.press('Enter'); await g.waitForTimeout(500) }
  await g.locator('.caja-cobro button.boton-principal').click(); await g.waitForTimeout(2000)
  const cel = await A.entrar(await b.newContext({ ...compu, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await cel.goto(A.URL + '#/caja'); await cel.waitForTimeout(2500)
  const busca = cel.locator('input[placeholder="Código o nombre del producto…"]').first()
  await busca.fill('BA'); await cel.waitForTimeout(600)
  await cel.locator('.sugerencia', { hasText: 'MATE TITO BA' }).first().click(); await cel.waitForTimeout(600)
  await cel.locator('button.boton-principal', { hasText: /^Agregar/ }).click(); await cel.waitForTimeout(2500)
  let ventas = []
  for (let i = 0; i < 20 && ventas.length < 4; i++) { ventas = await A.listar('ventas'); if (ventas.length < 4) await g.waitForTimeout(500) }
  const bolsas = ventas.map((v) => `${v.codigo}:${v.costoBolsa ?? '-'}`).sort().join(' ')
  console.log('ventas:', bolsas)
  debe(bolsas === 'BA:- BA:- MC:300 MN:-', 'solo MC guarda su bolsa; BA (en el ticket y suelto) y MN no')

  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
