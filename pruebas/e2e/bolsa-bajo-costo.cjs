// COD-059 (18/12): la bolsa en los productos baratos. Con la bolsa cargada,
// un producto que pasa el costo del proveedor pero no costo + bolsa aparece
// «BAJO COSTO», cuenta en el aviso de Productos (que dice la bolsa), y la
// ficha muestra el «Margen real» con el monto y el % de la misma cuenta.
// Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, compra, venta) => ({ id: codigo, codigo, descripcion: `VASO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: compra, rentabilidad: 1, precioVenta: venta, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} vaso ${codigo.toLowerCase()}`, stock: null, activo: true })

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  // V1 pasa el costo, pero no costo + bolsa; V2 pasa los dos.
  await A.sembrar('productos', [prod('V1', 250, 500), prod('V2', 1000, 2500)])
  await A.sembrar('configuracion', [{ id: 'bolsa-de-regalo', costoPorArticulo: 300 }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')

  await p.goto(A.URL + '#/productos'); await p.waitForTimeout(3000)
  await p.locator('button', { hasText: 'Ver los avisos' }).click(); await p.waitForTimeout(800)
  console.log('aviso:', (await p.locator('main').innerText()).split('\n').filter((l) => /al costo o por debajo/.test(l)).join(' | ') || '(no avisa)')
  await p.goto(A.URL + '#/productos?bajoCosto=1'); await p.reload(); await p.waitForTimeout(3000)
  console.log('filtro bajo costo:', (await p.locator('main li.item').allInnerTexts()).map((t) => t.split('\n')[0]).join(' | ') || '(ninguno)')
  await p.goto(A.URL + '#/productos'); await p.waitForTimeout(1500)
  await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('V1'); await p.waitForTimeout(600)
  console.log('en la lista:', (await p.locator('main li.item').first().innerText()).replace(/\n/g, ' '))
  await p.locator('main li.item').first().click(); await p.waitForTimeout(800)
  await p.locator('button', { hasText: 'Editar' }).first().click(); await p.waitForTimeout(800)
  console.log('margen real:', await A.texto(p.locator('[aria-label="Margen real"]')).catch(() => '(no está)'))
  await p.locator('[aria-label="Margen real"]').screenshot({ path: `${CAP}/bolsa-margen-real.png` }).catch(() => {})
  await p.goto(A.URL + '#/'); await p.waitForTimeout(3000)
  console.log('panel:', (await p.locator('main').innerText()).split('\n').filter((l) => /al costo o por debajo|contando la bolsa/.test(l)).join(' | ') || '(no avisa)')
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
