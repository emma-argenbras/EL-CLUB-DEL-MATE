// COD-040 (16/12): cambiar el precio de un producto desde el formulario no
// tiene que anotar «descontinuado — → no» en el historial, ni mandar el
// campo al servidor si el producto nunca lo tuvo. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const hoy = A.dia(0)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  await A.sembrar('productos', [{ id: 'X1', codigo: 'X1', descripcion: 'MATE DE PRUEBA', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: hoy, busqueda: 'x1 mate de prueba', stock: 3, activo: true }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await p.goto(A.URL + '#/productos'); await p.waitForTimeout(2500)
  await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('X1'); await p.waitForTimeout(800)
  await p.locator('li.item', { hasText: 'MATE DE PRUEBA' }).click(); await p.waitForTimeout(800)
  await p.locator('#p-venta').fill('')
  await p.locator('#p-venta').fill('2500')
  await p.locator('button.boton-principal', { hasText: 'Guardar' }).click(); await p.waitForTimeout(3500)
  const todos = await A.listar('productos')
  // Por código: el campo «id» del documento sembrado pisa el del nombre.
  const x1 = todos.find((x) => x.codigo === 'X1')
  console.log('servidor: precio', x1.precioVenta, '· tiene descontinuado:', 'descontinuado' in x1)
  const h = (await A.listar('historial')).filter((x) => x.tabla === 'productos' && x.clave === 'X1' && x.accion === 'edito')
  console.log('historial:', h.map((x) => x.campo).sort().join(', '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
