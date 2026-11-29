// COD-010 (28/11): los costos de la tabla de un proveedor y del ingreso de
// mercadería se ven en pesos. Y pasar por el costo de la tabla sin tocarlo
// ya no renueva la fecha de compra. Datos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, desc, costo) => ({ id: codigo, codigo, descripcion: desc, proveedor: 'PROVEEDOR A', proveedorId: 'prov-a', fechaCompra: '2025-01-10', precioCompra: costo, rentabilidad: 1.3, precioVenta: 3000, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: 5, activo: true })

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('proveedores', [{ id: 'prov-a', nombre: 'PROVEEDOR A', activo: true, contacto: null, notas: null, alias: [] }])
  await A.sembrar('productos', [prod('C1', 'MATE UNO', 1000), prod('C2', 'MATE DOS', 2000)])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  const salir = () => p.evaluate(() => document.activeElement && document.activeElement.blur())
  const ver = async (loc) => (await loc.inputValue()).replace(/\s/g, ' ')
  const producto = (c) => p.evaluate((c) => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction('productos').objectStore('productos').get(c); g.onsuccess = () => r({ precioCompra: g.result.precioCompra, fechaCompra: g.result.fechaCompra }) } }), c)

  await p.goto(A.URL + '#/proveedores?ver=prov-a'); await p.waitForTimeout(3000)
  const uno = p.locator('input[aria-label="Costo de MATE UNO"]')
  const dos = p.locator('input[aria-label="Costo de MATE DOS"]')
  console.log('tabla del proveedor:', await ver(uno), '·', await ver(dos))
  // Pasar por el campo sin escribir nada.
  await uno.click(); await dos.click(); await salir(); await p.waitForTimeout(800)
  console.log('pasar por los campos sin tocar → en la base:', JSON.stringify(await producto('C1')), JSON.stringify(await producto('C2')))
  // Escribir un costo nuevo.
  await uno.click(); await uno.fill('1200'); await salir(); await p.waitForTimeout(1200)
  console.log('MATE UNO a 1200 → se ve', await ver(p.locator('input[aria-label="Costo de MATE UNO"]')), '· en la base:', JSON.stringify(await producto('C1')))
  await p.screenshot({ path: `${CAP}/plata-proveedor.png` })

  // Ingreso de mercadería: el costo de cada renglón y el flete.
  await p.goto(A.URL + '#/ingreso'); await p.waitForTimeout(2000)
  await p.locator('#ing-proveedor').selectOption('prov-a').catch(() => {})
  const buscador = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscador.fill('C2'); await p.waitForTimeout(400); await buscador.press('Enter'); await p.waitForTimeout(600)
  await p.locator('label', { hasText: 'Vino con flete' }).click().catch(() => {})
  await p.waitForTimeout(300)
  const costo = p.locator('input[id^="ing-costo-"]').first()
  if (await costo.count()) {
    await costo.fill('1500'); await salir()
    console.log('ingreso, costo al salir:', await ver(costo))
    // Como alguien que llega con Tab desde el campo de al lado y escribe.
    await p.locator('input[id^="ing-cant-"]').first().focus()
    await p.keyboard.press('Tab'); await p.waitForTimeout(100)
    await p.keyboard.type('1700'); await salir()
    console.log('ingreso, llegando con Tab y escribiendo 1700:', await ver(costo))
  } else console.log('ingreso: sin renglones a la vista (hay que elegir proveedor y productos primero)')
  if (await p.locator('#ing-flete').count()) {
    await p.locator('#ing-flete').fill('8000'); await salir()
    console.log('ingreso, flete al salir:', await ver(p.locator('#ing-flete')))
  } else console.log('ingreso: el flete aparece después de marcar «Vino con flete»')
  await p.screenshot({ path: `${CAP}/plata-ingreso.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
