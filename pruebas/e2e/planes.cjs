// COD-007 (30/11): las tarjetas y sus planes, editables. El dueño carga en
// Ajustes lo que se queda la procesadora y los días de un plan, y agrega
// uno nuevo; en la Caja se cobra con el nuevo y el recargo sale de lo
// cargado; en Caja grande aparece en «Tarjetas a cobrar». Porcentajes,
// días y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('productos', [{ id: 'M1', codigo: 'M1', descripcion: 'MATE M1', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: hoy, busqueda: 'm1 mate m1', stock: 5, activo: true }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  p.on('dialog', (d) => d.accept())

  await p.goto(A.URL + '#/ajustes'); await p.waitForTimeout(2000)
  const t = p.locator('[aria-label="Tarjetas y planes"]')
  await t.locator('input[aria-label="Procesadora de Consumax 3 pagos"]').fill('4,5')
  await t.locator('input[aria-label="Días de Consumax 3 pagos"]').fill('18')
  await t.locator('button', { hasText: '+ Plan' }).click()
  const nuevo = t.locator('tbody tr').last()
  await nuevo.locator('input').nth(0).fill('Tarjeta Nueva')
  await nuevo.locator('input').nth(1).fill('6 pagos')
  await t.locator('input[aria-label="Cuotas de Tarjeta Nueva 6 pagos"]').fill('6')
  await t.locator('input[aria-label="Recargo de Tarjeta Nueva 6 pagos"]').fill('20')
  await t.locator('input[aria-label="Procesadora de Tarjeta Nueva 6 pagos"]').fill('3')
  await t.locator('input[aria-label="Días de Tarjeta Nueva 6 pagos"]').fill('2')
  await t.locator('input[aria-label="Activo Club del Este 3 pagos"]').uncheck()
  await t.locator('button', { hasText: 'Guardar los planes' }).click(); await p.waitForTimeout(1500)
  console.log(await A.texto(t.locator('.aviso').first()))
  await t.screenshot({ path: `${CAP}/planes-ajustes.png` })
  const doc = await A.leer('configuracion/tarjetas')
  console.log('EN EL SERVIDOR:', doc.planes.map((x) => `${x.tarjeta} ${x.nombre}: ${x.recargoPct}% proc ${x.comisionPct} ${x.diasAcreditacion}d ${x.activo ? '' : '(apagado)'}`).join(' | '))

  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2000)
  const buscador = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscador.fill('M1'); await p.waitForTimeout(400); await buscador.press('Enter'); await p.waitForTimeout(500)
  const medio = p.locator('select[id^="pago-medio-"]').first()
  await medio.selectOption('CREDITO'); await p.waitForTimeout(300)
  const plan = p.locator('select[id^="pago-plan-"]').first()
  console.log('Planes de crédito en la Caja:', (await plan.locator('option').allInnerTexts()).join(' / '))
  await plan.selectOption({ label: 'Tarjeta Nueva 6 pagos · recargo 20 %' }); await p.waitForTimeout(300)
  console.log((await p.locator('.caja-cobro').innerText()).split('\n').find((l) => /Recargo/.test(l)))
  await p.locator('.caja-cobro button.boton-principal').click(); await p.waitForTimeout(2000)
  const ventas = await A.listar('ventas')
  console.log('VENTAS:', JSON.stringify(ventas.map((v) => ({ codigo: v.codigo, total: v.total, pago: v.pagos?.[0] }))))

  await p.goto(A.URL + '#/caja-grande'); await p.waitForTimeout(2000)
  const aCobrar = p.locator('[aria-label="Tarjetas a cobrar"]')
  console.log('Tarjetas a cobrar:', (await aCobrar.count()) ? (await aCobrar.innerText()).replace(/\n+/g, ' | ') : '(no aparece)')
  await aCobrar.screenshot({ path: `${CAP}/planes-a-cobrar.png` }).catch(() => {})
  console.log('RECHAZOS:', (await A.listar('rechazos')).length)
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
