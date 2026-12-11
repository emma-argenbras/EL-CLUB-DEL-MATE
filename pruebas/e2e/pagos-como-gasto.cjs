// COD-029, segunda parte (11/12): los pagos a proveedores cargados como
// gasto pasan a la cuenta corriente desde Gastos, con el proveedor sugerido,
// sin otro gasto ni tocar la caja; el aviso del Panel lleva ahí; deshacer
// deja el gasto como estaba; y una empleada no ve la lista. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const mes = hoy.slice(0, 7)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: ['caja', 'gastos'] })
  const prov = (id, nombre) => ({ id, nombre, activo: true, contacto: null, notas: null, alias: [] })
  await A.sembrar('proveedores', [prov('tito', 'TITO MATES'), prov('estrella', 'LA ESTRELLA')])
  const compra = (id, proveedorId, monto) => ({ id, proveedorId, tipo: 'compra', fecha: `${mes}-01`, monto, medioPago: null, items: [{ codigo: 'X', descripcion: 'X', cantidad: 1, costoUnitario: monto }], comprobante: null, notas: null })
  await A.sembrar('movimientosProveedor', [compra('c1', 'tito', 1500), compra('c2', 'estrella', 800)])
  const gasto = (id, concepto, monto, extra) => ({ id, fecha: `${mes}-02`, concepto, monto, categoria: 'PROVEEDORES', esVariable: true, ...extra })
  await A.sembrar('movimientos', [
    gasto('g1', 'TITO MATES', 1500, { tipo: 'EGRESO_CAJA', cuenta: 'cajon', jornadaId: 'j-viejo' }),
    gasto('g2', 'Pago la estrella saldo', 800, { tipo: 'GASTO_CAJA_GRANDE', cuenta: 'mercadoPago', jornadaId: null }),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.accept() })
  await s.goto(A.URL + '#/panel'); await s.waitForTimeout(3000)
  // Es de mantenimiento: va en «Cuando puedas», plegado.
  const avisoDelPanel = async () => {
    const mostrar = s.locator('button', { hasText: /Mostrar los \d+ avisos? de mantenimiento/ })
    if (await mostrar.count()) { await mostrar.click(); await s.waitForTimeout(300) }
    return (await s.locator('main').innerText()).split('\n').filter((l) => /como gasto/i.test(l)).join(' | ') || '(ninguno)'
  }
  console.log('aviso:', await avisoDelPanel())
  await s.screenshot({ path: `${CAP}/pagos-como-gasto-panel.png` })
  await s.goto(A.URL + `#/gastos?mes=${mes}`); await s.waitForTimeout(2000)
  const lista = s.locator('[aria-label="Pagos a proveedores sin pasar a la cuenta corriente"]')
  console.log('lista:', await A.texto(lista.locator('.tarjeta-titulo')))
  for (const concepto of ['TITO MATES', 'Pago la estrella saldo']) {
    const sel = lista.locator(`select[aria-label="Proveedor de ${concepto}"]`)
    console.log(`  ${concepto} → sugerido:`, await sel.evaluate((x) => x.options[x.selectedIndex].text))
  }
  await lista.screenshot({ path: `${CAP}/pagos-como-gasto.png` })
  for (let i = 0; i < 2; i++) { await lista.locator('button', { hasText: 'Es un pago a este proveedor' }).first().click(); await s.waitForTimeout(1200) }
  for (let k = 0; k < 30 && (await A.listar('movimientosProveedor')).filter((m) => m.tipo === 'pago').length < 2; k++) await s.waitForTimeout(500)
  const pagos = (await A.listar('movimientosProveedor')).filter((m) => m.tipo === 'pago')
  console.log('pagos en el servidor:', pagos.map((p) => `${p.proveedorId} ${p.monto} ${p.medioPago} gasto=${p.movimientoGastoId} desdeGastos=${p.pasadoDesdeGasto}`).join(' | '), '· gastos:', (await A.listar('movimientos')).length)
  await s.goto(A.URL + '#/cuentas-corrientes'); await s.waitForTimeout(2000)
  console.log('cuentas corrientes:', await A.texto(s.locator('[aria-label="Total de las cuentas corrientes"]')))
  // Deshacer desde la cuenta del proveedor: se saca solo el pago.
  await s.goto(A.URL + '#/proveedores?ver=estrella&cuenta=1'); await s.waitForTimeout(2000)
  await s.locator('[aria-label="Cuenta corriente"] li', { hasText: 'Pasado desde Gastos' }).locator('button', { hasText: 'Borrar' }).click(); await s.waitForTimeout(1500)
  console.log('después de sacarlo: pagos', (await A.listar('movimientosProveedor')).filter((m) => m.tipo === 'pago').length, '· gasto g2 sigue:', Boolean(await A.leer('movimientos/g2').catch(() => null)))
  await s.goto(A.URL + '#/panel'); await s.waitForTimeout(2000)
  console.log('aviso ahora:', await avisoDelPanel())
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + `#/gastos?mes=${mes}`); await g.waitForTimeout(2000)
  console.log('\nla empleada ve la lista:', await g.locator('[aria-label="Pagos a proveedores sin pasar a la cuenta corriente"]').count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
