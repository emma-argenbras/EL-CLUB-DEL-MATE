// COD-035 (16/12): «Actualizar precios de venta por rentabilidad». La
// encargada ve la lista pero no aplica; un dueño la aplica y se mira qué
// quedó en el servidor. Además, el aviso de «Aumentar los costos» con un
// porcentaje grande. Proveedores, productos, montos y porcentajes inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, desc, prov, costo, precio, extra = {}) => ({ id: codigo, codigo, descripcion: desc, proveedor: prov === 'tito' ? 'TITO MATES' : 'LA ESTRELLA', proveedorId: prov, fechaCompra: hoy, precioCompra: costo, rentabilidad: 0.5, precioVenta: precio, fechaPrecioVenta: '2026-01-01', busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: 4, activo: true, ...extra })

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  const dueno = await A.crearUsuario('dueno@prueba.test')
  await A.poner(`usuarios/${dueno}`, { id: dueno, email: 'dueno@prueba.test', nombre: 'Dueño', rol: 'owner', activo: true })
  await A.poner('configuracion/bolsa-de-regalo', { id: 'bolsa-de-regalo', costoPorArticulo: 100, desde: '2026-01-01' })
  await A.sembrar('proveedores', [
    { id: 'tito', nombre: 'TITO MATES', activo: true, contacto: null, notas: null, alias: [] },
    { id: 'estrella', nombre: 'LA ESTRELLA', activo: true, contacto: null, notas: null, alias: [] },
  ])
  await A.sembrar('productos', [
    prod('T1', 'MATE UNO', 'tito', 1000, 1500),
    prod('T2', 'MATE CARO', 'tito', 1000, 5000),
    prod('T3', 'MATE SIN COSTO', 'tito', null, 900),
    prod('T4', 'MATE COSTO VIEJO', 'tito', 1000, 1500, { fechaCompra: '2020-01-01' }),
    prod('T5', 'MATE DESCONTINUADO', 'tito', 1000, 800, { descontinuado: true }),
    prod('E1', 'BOMBILLA', 'estrella', 500, 600),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }

  // La encargada: ve la lista, no el botón de aplicar.
  const pS = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await pS.goto(A.URL + '#/productos'); await pS.waitForTimeout(2000)
  await pS.locator('a', { hasText: 'Actualizar precios de venta por rentabilidad' }).click(); await pS.waitForTimeout(1200)
  await pS.locator('#pr-rentabilidad').fill('120'); await pS.waitForTimeout(500)
  const resumen = pS.locator('[aria-label="Lo que cambiaría"]')
  console.log('encargada, resumen:', (await resumen.locator('p[aria-live]').innerText()).replace(/\s+/g, ' '))
  console.log('encargada, botón aplicar:', await pS.locator('button', { hasText: /^Aplicar/ }).count())
  console.log('encargada, sube:', (await resumen.locator('[aria-label="Suben"] li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | '))
  await pS.screenshot({ path: `${CAP}/precios-rentabilidad-encargada.png`, fullPage: true })

  // El aviso en «Aumentar los costos» con un porcentaje grande.
  await pS.goto(A.URL + '#/proveedores?ver=tito'); await pS.waitForTimeout(2000)
  await pS.locator('#pct').fill('165'); await pS.waitForTimeout(300)
  console.log('aviso de aumento grande:', await pS.locator('[role="alert"]').innerText())
  await pS.locator('[role="alert"]').screenshot({ path: `${CAP}/aumento-grande.png` })

  // El dueño: aplica a los de TITO MATES, sin bajar.
  const pD = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'dueno@prueba.test')
  const preguntas = []
  pD.on('dialog', async (d) => { preguntas.push(d.message()); await d.accept() })
  await pD.goto(A.URL + '#/precios-por-rentabilidad'); await pD.waitForTimeout(2000)
  await pD.locator('#pr-rentabilidad').fill('120')
  await pD.locator('#pr-proveedor').selectOption('tito'); await pD.waitForTimeout(500)
  console.log('dueño, resumen:', (await pD.locator('[aria-label="Lo que cambiaría"] p[aria-live]').innerText()).replace(/\s+/g, ' '))
  await pD.locator('button', { hasText: /^Aplicar a/ }).click(); await pD.waitForTimeout(2000)
  console.log('pregunta:', JSON.stringify(preguntas.at(-1)))
  console.log('listo:', await pD.locator('.aviso-ok').innerText())
  await pD.waitForTimeout(2500)
  const pr = await A.listar('productos')
  for (const c of ['T1', 'T2', 'T3', 'T4', 'T5', 'E1']) {
    const p = pr.find((x) => x.id === c)
    console.log(`servidor ${c}: precio ${p.precioVenta}, rentabilidad ${p.rentabilidad}`)
  }
  const h = (await A.listar('historial')).filter((x) => x.tabla === 'productos' && x.campo === 'precioVenta')
  console.log('historial:', h.map((x) => `${x.clave} ${x.valorAnterior}→${x.valorNuevo} «${x.motivo}»`).join(' · '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
