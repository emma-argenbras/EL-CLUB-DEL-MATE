// Productos: el buscador primero y los avisos solo para quien está al mando
// (28/11, pedido de Sandra). Con la empleada y con el dueño, en la compu y en
// el celular. Productos y precios inventados.
const { chromium, devices } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, extra = {}) => ({ id: codigo, codigo, descripcion: `MATE ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 100, rentabilidad: 1.3, precioVenta: 230, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate ${codigo.toLowerCase()}`, stock: 5, activo: true, ...extra })

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true })
  await A.sembrar('productos', [
    prod('P001'), prod('P002'), prod('P003', { precioVenta: null }), prod('P004', { stock: 0 }),
    prod('P005', { precioVenta: 90 }), prod('P006', { fechaCompra: '2025-01-10' }), prod('P007', { fechaCompra: '2025-01-10' }),
  ])
  const b = await chromium.launch()
  const compu = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }
  const celu = { ...devices['iPhone 13'], timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const avisosRojos = /no tienen? precio de venta|se quedaron? sin stock|al costo o por debajo/

  const mirar = async (p, quien, donde) => {
    await p.goto(A.URL + '#/productos'); await p.waitForTimeout(2500)
    const buscador = p.locator('input[placeholder="Buscar por código o nombre…"]')
    const caja = await buscador.boundingBox()
    const alto = p.viewportSize().height
    const linea = p.locator('.aviso', { hasText: /avisos? del catálogo/ })
    console.log(`${quien} (${donde}): buscador a ${Math.round(caja.y)} px de arriba (pantalla de ${alto}) · línea de avisos: ${(await linea.count()) ? await linea.first().innerText() : 'no'} · avisos abiertos: ${await p.locator('main .aviso', { hasText: avisosRojos }).count()}`)
    const primero = await p.evaluate(() => {
      const main = document.querySelector('main')
      const input = main.querySelector('input[placeholder="Buscar por código o nombre…"]')
      const aviso = [...main.querySelectorAll('.aviso')].find((x) => /catálogo|precio|stock/.test(x.textContent))
      if (!aviso) return 'sin avisos en la pantalla'
      return input.compareDocumentPosition(aviso) & Node.DOCUMENT_POSITION_FOLLOWING ? 'el buscador está antes que los avisos' : 'LOS AVISOS ESTÁN ANTES DEL BUSCADOR'
    })
    console.log('   orden:', primero)
    return linea
  }

  console.log('\n===== Gabriela, empleada =====')
  for (const [donde, opciones] of [['compu', compu], ['celular', celu]]) {
    const p = await A.entrar(await b.newContext(opciones), 'gabi@prueba.test')
    await mirar(p, 'Gabriela', donde)
    await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('P004'); await p.waitForTimeout(800)
    console.log('   buscar P004:', (await p.locator('main li.item').allInnerTexts()).map((t) => t.split('\n')[0]).join(' / '))
    await p.screenshot({ path: `${CAP}/productos-gabi-${donde}.png`, fullPage: false })
  }

  console.log('\n===== Emmanuel, dueño =====')
  const p = await A.entrar(await b.newContext(compu), 'emma@prueba.test')
  const linea = await mirar(p, 'Emmanuel', 'compu')
  await p.screenshot({ path: `${CAP}/productos-emma-plegado.png`, fullPage: false })
  await linea.locator('button', { hasText: 'Ver los avisos' }).click(); await p.waitForTimeout(500)
  console.log('   al tocar «Ver los avisos»:', await p.locator('main .aviso', { hasText: avisosRojos }).count(), 'avisos rojos abiertos')
  await p.locator('.aviso', { hasText: 'no tiene precio de venta' }).locator('button', { hasText: 'Ver esos productos' }).click(); await p.waitForTimeout(800)
  console.log('   «Ver esos productos» de sin precio:', (await p.locator('main li.item').allInnerTexts()).map((t) => t.split('\n')[0]).join(' / '))
  await p.screenshot({ path: `${CAP}/productos-emma-abierto.png`, fullPage: false })
  await p.locator('.aviso button', { hasText: 'Ocultar los avisos' }).click(); await p.waitForTimeout(300)
  console.log('   al ocultar:', await p.locator('main .aviso', { hasText: avisosRojos }).count(), 'avisos rojos a la vista')
  console.log('\n===== Emmanuel, llegando desde un aviso del Panel (#/productos?alertas=1) =====')
  await p.goto(A.URL + '#/panel'); await p.waitForTimeout(500)
  await p.goto(A.URL + '#/productos?alertas=1'); await p.waitForTimeout(2500)
  console.log('   avisos abiertos:', await p.locator('main .aviso', { hasText: /costo/ }).count(), '· lista:', (await p.locator('main li.item').allInnerTexts()).map((t) => t.split('\n')[0]).join(' / '))
  console.log('\nRECHAZOS anotados en el servidor:', (await A.listar('rechazos')).length)
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
