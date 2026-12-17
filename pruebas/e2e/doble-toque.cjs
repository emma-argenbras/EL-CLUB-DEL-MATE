// COD-046 (17/12): un doble clic en un botón que guarda plata guarda una
// sola vez. La venta de la Caja, el pase a caja grande del turno y un gasto;
// y Gastos dice qué falta en vez de no hacer nada. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('productos', [{ id: 'M1', codigo: 'M1', descripcion: 'MATE TITO', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: hoy, busqueda: 'm1 mate tito', stock: 10, activo: true }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  p.on('dialog', (d) => void d.accept())
  // La PC del local es lenta: cada escritura en la base del aparato tarda un poco más.
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2500)

  // 1) La venta: doble clic en «Agregar».
  const buscar = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscar.fill('M1'); await p.waitForTimeout(400); await buscar.press('Enter'); await p.waitForTimeout(600)
  await p.locator('button.boton-principal', { hasText: 'Agregar' }).dblclick(); await p.waitForTimeout(3000)
  console.log('ventas en el servidor después de un doble clic:', (await A.listar('ventas')).length)

  // 2) El pase a caja grande del turno: doble clic en «Registrar egreso».
  await p.locator('button.pestana', { hasText: 'Egresos' }).click(); await p.waitForTimeout(600)
  await p.locator('#tipo-egreso').selectOption('A_CAJA_GRANDE'); await p.waitForTimeout(300)
  await p.locator('#monto-egreso').click(); await p.locator('#monto-egreso').fill('3000'); await p.waitForTimeout(200)
  await p.locator('button.boton-principal', { hasText: 'Registrar egreso' }).dblclick(); await p.waitForTimeout(3000)
  const pases = (await A.listar('movimientos')).filter((m) => m.jornadaId === 'j-hoy')
  console.log('pases en el servidor después de un doble clic:', pases.length)

  // 3) Gastos: sin concepto dice qué falta; con todo, un doble clic guarda uno.
  await p.goto(A.URL + '#/gastos'); await p.waitForTimeout(2000)
  await p.locator('button', { hasText: '+ Cargar gasto' }).click(); await p.waitForTimeout(500)
  await p.locator('#g-monto').click(); await p.locator('#g-monto').fill('1500'); await p.waitForTimeout(200)
  await p.locator('button.boton-principal', { hasText: 'Guardar' }).click(); await p.waitForTimeout(500)
  console.log('sin concepto, Gastos dice:', await p.locator('.aviso-error').first().innerText().catch(() => '(nada)'))
  await p.locator('#g-concepto').fill('LIMPIEZA')
  await p.locator('button.boton-principal', { hasText: 'Guardar' }).dblclick(); await p.waitForTimeout(3000)
  const gastos = (await A.listar('movimientos')).filter((m) => m.concepto === 'LIMPIEZA')
  console.log('gastos en el servidor después de un doble clic:', gastos.length)
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
