// COD-044 (17/12): en la caja de la compu, «Lo más vendido de la semana» va
// abajo de las ventas del turno, no en la columna de búsqueda. Tocar uno lo
// sigue sumando al ticket de arriba; después de registrar, el ticket nuevo
// arranca vacío; con un cambio en curso no se muestra. Precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('M1', 2000), prod('M2', 1500), prod('M3', 900)])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [
    { id: 'j-ayer', fecha: A.dia(1), turno: 'T', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '16:30', horaCierre: '20:30', arqueoApertura: null, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null },
    { id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null },
  ])
  const venta = (id, j, fecha, codigo, total) => ({ id, jornadaId: j, fecha, hora: '17:00', codigo, descripcion: `MATE TITO ${codigo}`, cantidad: 1, precioUnitario: total, costoUnitario: 1000, medioPago: 'EFECTIVO', total, vendedor: 'Gabriela' })
  await A.sembrar('ventas', [
    venta('a1', 'j-ayer', A.dia(1), 'M2', 1500), venta('a2', 'j-ayer', A.dia(1), 'M2', 1500), venta('a3', 'j-ayer', A.dia(1), 'M1', 2000),
    venta('h1', 'j-hoy', hoy, 'M3', 900),
  ])
  const b = await chromium.launch()
  const g = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  g.on('dialog', (d) => void d.accept())
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2500)
  const ranking = g.locator('[aria-label="Lo más vendido de la semana"]')
  const buscar = g.locator('section[aria-label="Buscar producto"]')
  const ticket = g.locator('section[aria-label="Ticket"]')
  const y = async (loc) => (await loc.first().boundingBox())?.y ?? -1
  const tabla = g.locator('table').filter({ hasText: 'MATE TITO M3' })
  console.log('en la columna de búsqueda:', await buscar.locator('.mas-vendido').count(), '· abajo:', await ranking.locator('.mas-vendido').count())
  console.log('orden de arriba a abajo:', JSON.stringify(Object.entries({ buscar: await y(buscar), ventasDelTurno: await y(tabla), masVendido: await y(ranking) }).sort((a, b) => a[1] - b[1]).map((e) => e[0])))
  console.log('ranking:', (await ranking.locator('.mas-vendido-nombre').allInnerTexts()).join(' · '))
  await g.screenshot({ path: `${CAP}/mas-vendidos-abajo.png`, fullPage: true })

  // Tocar uno abajo lo suma al ticket de arriba; tocarlo otra vez suma uno más.
  await ranking.locator('.mas-vendido', { hasText: 'MATE TITO M2' }).click(); await g.waitForTimeout(600)
  await ranking.locator('.mas-vendido', { hasText: 'MATE TITO M2' }).click(); await g.waitForTimeout(600)
  await ranking.locator('.mas-vendido', { hasText: 'MATE TITO M1' }).click(); await g.waitForTimeout(600)
  console.log('ticket:', (await ticket.innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 160))
  console.log('ticket a la vista después de tocar:', await ticket.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 }))
  await g.locator('.caja-cobro button.boton-principal').click(); await g.waitForTimeout(2500)
  const delTicket = (await A.listar('ventas')).filter((v) => v.ticketId).map((v) => `${v.codigo}×${v.cantidad}`)
  console.log('en el servidor:', JSON.stringify(delTicket))
  console.log('ticket nuevo después de registrar:', (await ticket.innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 100))

  // Con un cambio de producto en curso no hay ticket: no se muestra.
  await g.locator('button', { hasText: '↔ Cambio de producto' }).click(); await g.waitForTimeout(600)
  console.log('con un cambio en curso, lo más vendido se ve:', await ranking.count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
