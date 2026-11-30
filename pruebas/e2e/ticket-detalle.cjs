// COD-017 (30/11): en «Ventas del turno», cada producto de un ticket con su
// precio, y el recargo aparte; en la compu y en el celular. Y el débito dice
// «Débito», no «Débito débito». Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, desc, precio) => ({ id: codigo, codigo, descripcion: desc, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: 9, activo: true })

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.sembrar('productos', [prod('B1', 'BOMBILLA LABRADA', 1500), prod('F6', 'FILTRO PARA BOMBILLA X6', 3000)])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const tk = (id, codigo, desc, cantidad, precio, pago, extra = {}) => ({ id, jornadaId: 'j-hoy', fecha: hoy, hora: '11:00', codigo, descripcion: desc, cantidad, precioUnitario: precio, costoUnitario: 1000, medioPago: pago.medio, total: cantidad * precio, vendedor: 'Gabriela', ticketId: extra.ticketId, pagos: [{ ...pago, monto: cantidad * precio }], ...extra })
  const debito = { medio: 'DEBITO', tarjeta: 'Débito', plan: 'débito', cuotas: 1, recargoPct: 0 }
  const consumax = { medio: 'CREDITO', tarjeta: 'Consumax', plan: '3 pagos', cuotas: 3, recargoPct: 15 }
  await A.sembrar('ventas', [
    tk('v1', 'B1', 'BOMBILLA LABRADA', 2, 1500, debito, { ticketId: 't-deb' }),
    tk('v2', 'F6', 'FILTRO PARA BOMBILLA X6', 1, 3000, debito, { ticketId: 't-deb' }),
    tk('v3', 'B1', 'BOMBILLA LABRADA', 1, 1400, consumax, { ticketId: 't-cred', hora: '11:30' }),
    tk('v4', 'REC-TARJETA', 'Recargo Consumax 3 pagos (15 %)', 1, 210, consumax, { ticketId: 't-cred', hora: '11:30', costoUnitario: 0 }),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  for (const [nombre, viewport] of [['compu', { width: 1280, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    const p = await A.entrar(await b.newContext({ ...base, viewport }), 'gabi@prueba.test')
    await p.goto(A.URL + '#/caja'); await p.waitForTimeout(3000)
    const lista = p.locator('.tarjeta', { hasText: 'Ventas del turno' }).last()
    await lista.scrollIntoViewIfNeeded()
    console.log(`\n===== ${nombre} =====\n` + (await lista.innerText()).replace(/\n+/g, ' | '))
    await lista.screenshot({ path: `${CAP}/ticket-detalle-${nombre}.png` })
  }
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
