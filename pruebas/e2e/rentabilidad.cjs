// COD-009 (28/11): un precio de venta escrito a mano pone al día la
// rentabilidad, y el producto deja de figurar como precio atrasado.
// Productos y precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  // Costo 4.000 y rentabilidad 160 %: sugiere 10.400. Se vende a 9.000.
  await A.sembrar('productos', [
    { id: 'R001', codigo: 'R001', descripcion: 'MATE IMPERIAL R001', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 4000, rentabilidad: 1.6, precioVenta: 9000, fechaPrecioVenta: hoy, busqueda: 'r001 mate imperial r001', stock: 5, activo: true },
  ])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')

  const atrasados = async () => {
    await p.goto(A.URL + '#/productos?precioAtrasado=1'); await p.waitForTimeout(1500)
    return (await p.locator('main li.item').allInnerTexts()).map((t) => t.split('\n')[0])
  }
  console.log('precio atrasado antes:', await atrasados())

  await p.goto(A.URL + '#/productos'); await p.waitForTimeout(1500)
  await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('R001'); await p.waitForTimeout(600)
  await p.locator('main li.item').first().click(); await p.waitForTimeout(800)
  await p.locator('button', { hasText: 'Editar' }).first().click(); await p.waitForTimeout(800)

  const rent = p.locator('#p-rent'), venta = p.locator('#p-venta')
  console.log('al abrir: rentabilidad', await rent.inputValue(), '· precio', await venta.inputValue())
  // Entrar y salir sin cambiar nada no toca la rentabilidad.
  await venta.click(); await p.locator('#p-compra').click(); await p.waitForTimeout(200)
  console.log('entrar y salir sin escribir: rentabilidad', await rent.inputValue())
  // Escribir el precio a mano.
  await venta.fill('9500'); await p.locator('#p-compra').click(); await p.waitForTimeout(300)
  console.log('precio 9500 escrito a mano: rentabilidad', await rent.inputValue())
  console.log('aviso:', await p.locator('[role="status"]', { hasText: 'rentabilidad quedó' }).innerText().catch(() => 'NO HAY AVISO'))
  await p.screenshot({ path: `${CAP}/rentabilidad-aviso.png` })
  // «Dejar 160 %» vuelve a la de antes, y otra vez el precio la pone.
  await p.locator('button', { hasText: 'Dejar 160 %' }).click(); await p.waitForTimeout(200)
  console.log('con «Dejar 160 %»: rentabilidad', await rent.inputValue(), '· aviso:', await p.locator('[role="status"]', { hasText: 'rentabilidad quedó' }).count())
  await venta.click(); await venta.fill('9000'); await p.locator('#p-compra').click(); await p.waitForTimeout(300)
  console.log('precio 9000: rentabilidad', await rent.inputValue())
  // Un precio por debajo del costo no la toca.
  await venta.click(); await venta.fill('3500'); await p.locator('#p-compra').click(); await p.waitForTimeout(300)
  console.log('precio 3500 (bajo el costo): rentabilidad', await rent.inputValue())
  await venta.click(); await venta.fill('9000'); await p.locator('#p-compra').click(); await p.waitForTimeout(300)
  await p.locator('button', { hasText: /^Guardar$/ }).click(); await p.waitForTimeout(1500)
  console.log('guardado. precio atrasado después:', await atrasados())
  const enLaBase = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction('productos').objectStore('productos').get('R001'); g.onsuccess = () => r({ precioVenta: g.result.precioVenta, rentabilidad: g.result.rentabilidad }) } }))
  console.log('en la base del aparato:', JSON.stringify(enLaBase))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
