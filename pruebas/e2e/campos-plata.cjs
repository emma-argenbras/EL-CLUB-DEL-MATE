// COD-010 (28/11): los campos donde se escribe plata se ven en pesos al
// salir del campo, y lo guardado es el número de siempre. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('productos', [{ id: 'F001', codigo: 'F001', descripcion: 'MATE F001', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 4000, rentabilidad: 1.5, precioVenta: 10000, fechaPrecioVenta: hoy, busqueda: 'f001 mate f001', stock: 5, activo: true }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  const ver = async (loc) => (await loc.inputValue()).replace(/\s/g, ' ')
  const base = (t) => new Promise((r) => r(p.evaluate((t) => new Promise((r2) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => r2(g.result) } }), t)))

  // Gastos: se escribe, se ve en pesos al salir, y se guarda el número.
  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(1500)
  await p.locator('button', { hasText: '+ Cargar gasto' }).click(); await p.waitForTimeout(500)
  const monto = p.locator('#g-monto')
  await monto.fill('45000')
  console.log('Gastos, escribiendo:', await ver(monto))
  await p.locator('#g-concepto').click()
  console.log('Gastos, al salir:', await ver(monto))
  await monto.click()
  console.log('Gastos, al volver a entrar:', await ver(monto))
  await monto.fill('1234,5'); await p.locator('#g-concepto').fill('Bolsas')
  console.log('Gastos, con centavos al salir:', await ver(monto))
  await p.screenshot({ path: `${CAP}/campos-plata-gasto.png` })
  await p.locator('button.boton-principal', { hasText: 'Guardar' }).click(); await p.waitForTimeout(1200)
  const gasto = (await base('movimientos')).find((m) => m.concepto === 'Bolsas')
  console.log('Gastos, guardado en la base:', gasto ? gasto.monto : 'NO SE GUARDÓ')

  // Productos: los dos precios en pesos, y el precio a mano sigue poniendo la rentabilidad.
  await p.goto(A.URL + '#/productos'); await p.waitForTimeout(1500)
  await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('F001'); await p.waitForTimeout(600)
  await p.locator('main li.item').first().click(); await p.waitForTimeout(600)
  await p.locator('button', { hasText: 'Editar' }).first().click(); await p.waitForTimeout(600)
  console.log('Productos, al abrir: compra', await ver(p.locator('#p-compra')), '· venta', await ver(p.locator('#p-venta')))
  await p.locator('#p-venta').click()
  console.log('Productos, venta al entrar:', await ver(p.locator('#p-venta')))
  await p.locator('#p-venta').fill('9500'); await p.locator('#p-compra').click()
  console.log('Productos, venta 9500 al salir:', await ver(p.locator('#p-venta')), '· rentabilidad', await p.locator('#p-rent').inputValue())
  await p.screenshot({ path: `${CAP}/campos-plata-producto.png` })
  await p.locator('button', { hasText: /^Guardar$/ }).click(); await p.waitForTimeout(1200)
  const prod = (await base('productos')).find((x) => x.codigo === 'F001')
  console.log('Productos, guardado:', JSON.stringify({ precioCompra: prod.precioCompra, precioVenta: prod.precioVenta }))

  // Vencimientos: el monto aproximado.
  await p.goto(A.URL + '#/vencimientos'); await p.waitForTimeout(1500)
  const nuevo = p.locator('button', { hasText: /Nuevo vencimiento|\+ Vencimiento|Agregar/ }).first()
  if (await nuevo.count()) { await nuevo.click(); await p.waitForTimeout(400) }
  if (await p.locator('#v-monto').count()) {
    await p.locator('#v-monto').fill('350000'); await p.locator('#v-dia').click()
    console.log('Vencimientos, monto al salir:', await ver(p.locator('#v-monto')))
  } else console.log('Vencimientos: no encontré el formulario')
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
