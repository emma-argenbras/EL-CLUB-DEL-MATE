// COD-010 (28/11): en el ticket de la Caja, el precio de cada producto, el
// monto de cada medio de pago y el «paga con» se ven en pesos al salir del
// campo, y la venta se guarda con los números de siempre. Datos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.sembrar('productos', [{ id: 'T001', codigo: 'T001', descripcion: 'MATE T001', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1.3, precioVenta: 2300, fechaPrecioVenta: hoy, busqueda: 't001 mate t001', stock: 5, activo: true }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2000)
  const ver = async (loc) => (await loc.inputValue()).replace(/\s/g, ' ')
  const buscador = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscador.fill('T001'); await p.waitForTimeout(400); await buscador.press('Enter'); await p.waitForTimeout(600)
  const precio = p.locator('input[aria-label="Precio unitario de MATE T001"]')
  console.log('precio en el ticket:', await ver(precio))
  await precio.click()
  console.log('al entrar:', await ver(precio))
  await precio.fill('2500'); await buscador.click(); await p.waitForTimeout(300)
  console.log('2500 al salir:', await ver(precio))
  const monto = p.locator('input[id^="pago-monto-"]').first()
  console.log('monto del medio de pago (se completa solo):', await ver(monto))
  const pagaCon = p.locator('#paga-con')
  console.log('paga con, vacío:', JSON.stringify(await pagaCon.inputValue()), '· placeholder', (await pagaCon.getAttribute('placeholder')).replace(/\s/g, ' '))
  await pagaCon.fill('3000'); await buscador.click(); await p.waitForTimeout(300)
  console.log('paga con 3000 al salir:', await ver(pagaCon), '·', (await p.locator('.caja-cobro').innerText()).split('\n').find((l) => /Vuelto/.test(l)))
  await p.screenshot({ path: `${CAP}/plata-ticket.png` })
  await p.locator('.caja-cobro button.boton-principal').click(); await p.waitForTimeout(1500)
  const ventas = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction('ventas').objectStore('ventas').getAll(); g.onsuccess = () => r(g.result) } }))
  console.log('venta guardada:', JSON.stringify(ventas.map((v) => ({ codigo: v.codigo, precioUnitario: v.precioUnitario, total: v.total, medioPago: v.medioPago }))))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
