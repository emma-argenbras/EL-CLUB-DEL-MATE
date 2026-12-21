// COD-064 (21/12): el saldo de cada cuenta, la etapa 1 de
// docs/propuestas/administracion-financiera.md. El banco tiene un saldo
// anotado hace 3 días; la app le resta un gasto de ayer, le suma un depósito
// y una tarjeta que ya acreditó según su plan (menos la procesadora), y deja
// afuera un gasto viejo cargado ayer, una tarjeta que acredita después de hoy
// y una sin los días del plan, avisando esa última. Mercado Pago arranca sin
// saldo; Sandra lo anota y una venta con QR de Gabi se le suma. Sandra anota
// el del banco, ve la diferencia antes de guardar y queda en el servidor.
// La caja grande no cambia y la empleada no entra. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const DIA = 24 * 3600 * 1000

const fallas = []
const debe = (cond, que) => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${que}`)
  if (!cond) fallas.push(que)
}

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.poner('configuracion/cuentas', {
    id: 'cuentas',
    lista: [{ id: 'cuenta-macro', nombre: 'Banco Macro', tipo: 'banco', titular: null, activa: true }],
    acreditaEn: { QR: 'mercadoPago', TRANSFERENCIA: 'mercadoPago', DEBITO: 'banco', CREDITO: 'banco' },
  })
  await A.poner('configuracion/tarjetas', {
    id: 'tarjetas',
    planes: [
      { id: 'visa-1', tarjeta: 'Visa', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 0, comisionPct: 10, diasAcreditacion: 4, cuenta: 'banco', activo: true },
      { id: 'cabal-3', tarjeta: 'Cabal', nombre: '3 pagos', medio: 'CREDITO', cuotas: 3, recargoPct: 0, comisionPct: 15, diasAcreditacion: null, cuenta: 'banco', activo: true },
      { id: 'debito', tarjeta: 'Débito', nombre: 'débito', medio: 'DEBITO', cuotas: 1, recargoPct: 0, comisionPct: 1, diasAcreditacion: 0, cuenta: null, activo: true },
    ],
  })
  const ahora = Date.now()
  await A.sembrar('arqueosCuenta', [{ id: 'saldo-banco-1', cuenta: 'banco', fecha: A.dia(3), hora: '20:00', cuando: ahora - 3 * DIA, contado: 10000, esperado: null, quien: null, quienNombre: 'Sandra', nota: null }])
  const mov = (id, extra) => ({ id, tipo: 'GASTO_CAJA_GRANDE', concepto: id, categoria: 'SERVICIOS', jornadaId: null, esVariable: false, ...extra })
  await A.sembrar('movimientos', [
    mov('Luz', { fecha: A.dia(1), monto: 1500, cuenta: 'banco', creadoEn: ahora - DIA }),
    // Del 5, cargado ayer: ya estaba en el saldo del home banking de hace 3 días.
    mov('Gas viejo', { fecha: A.dia(5), monto: 999, cuenta: 'banco', creadoEn: ahora - DIA }),
    mov('Depósito', { tipo: 'PASE_ENTRE_CUENTAS', categoria: null, fecha: A.dia(2), monto: 2000, cuenta: 'cajaGrande', cuentaDestino: 'banco', creadoEn: ahora - 2 * DIA }),
  ])
  const venta = (id, fecha, pagos, creadoEn) => ({ id, jornadaId: 'j-vieja', fecha, hora: '10:00', codigo: id.toUpperCase(), descripcion: `MATE TITO ${id}`, cantidad: 1, precioUnitario: pagos[0].monto, costoUnitario: 100, medioPago: pagos[0].medio, total: pagos[0].monto, vendedor: 'Gabriela', pagos, creadoEn })
  const visa = (monto) => ({ medio: 'CREDITO', monto, tarjeta: 'Visa', plan: '1 pago', cuotas: 1, recargoPct: 0, comisionPct: 10, diasAcreditacion: 4, cuenta: 'banco' })
  await A.sembrar('ventas', [
    // Del 5, a 4 días: acreditó anteayer, después del saldo anotado.
    venta('t1', A.dia(5), [visa(3000)], ahora - 5 * DIA),
    // De anteayer: acredita pasado mañana.
    venta('t2', A.dia(2), [visa(5000)], ahora - 2 * DIA),
    // Sin los días del plan: no entra y se avisa.
    venta('t3', A.dia(1), [{ medio: 'CREDITO', monto: 4000, tarjeta: 'Cabal', plan: '3 pagos', cuotas: 3, recargoPct: 0, comisionPct: 15, diasAcreditacion: null, cuenta: 'banco' }], ahora - DIA),
    // Un QR de ayer a Mercado Pago, antes de anotar su saldo.
    venta('q1', A.dia(1), [{ medio: 'QR', monto: 700, cuenta: 'mercadoPago' }], ahora - DIA),
  ])
  const prod = (codigo, precio) => ({ id: codigo, codigo, descripcion: `MATE TITO ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 500, rentabilidad: 1, precioVenta: precio, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate tito ${codigo.toLowerCase()}`, stock: null, activo: true })
  await A.sembrar('productos', [prod('M1', 2000)])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])

  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const esperar = async (p, cond) => { for (let i = 0; i < 30 && !(await cond()); i++) await p.waitForTimeout(500) }
  const pesos = (n) => `$ ${n.toLocaleString('es-AR')}`
  // La plata viene con espacio duro: se lee con espacio común.
  const leer = async (loc) => (await A.texto(loc)).replace(/\u00a0/g, ' ')

  // 1) Sandra, en la compu.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.accept() })
  await s.goto(A.URL + '#/caja-grande'); await s.waitForTimeout(2500)
  const tarjeta = s.locator('[aria-label="Saldo de las cuentas"]')
  const banco = tarjeta.locator('[aria-label="Saldo de Banco Santander"]')
  const mp = tarjeta.locator('[aria-label="Saldo de Mercado Pago"]')
  const macro = tarjeta.locator('[aria-label="Saldo de Banco Macro"]')
  console.log('banco:', await leer(banco))
  // 10000 − 1500 de luz + 2000 del depósito + 3000 − 300 de la Visa.
  debe((await leer(banco.locator('[aria-label="Debería haber en Banco Santander"]'))).includes(pesos(13200)), 'el banco: saldo anotado, menos la luz, más el depósito y la Visa neta')
  const textoBanco = await leer(banco)
  debe(/Tarjetas que acreditaron[\s|·]*1 cobro por \$ 3\.000, menos \$ 300 de la procesadora/.test(textoBanco), 'dice la tarjeta que acreditó y lo de la procesadora')
  debe(/1 cobro con tarjeta por \$ 4\.000 cobrado desde el saldo anotado no dice en cuántos días/.test(textoBanco), 'avisa la tarjeta sin los días del plan')
  debe(!textoBanco.includes('Gas viejo'), 'no resta el gasto viejo cargado después')
  const planes = await leer(tarjeta.locator('[aria-label="Planes sin datos"]'))
  console.log('planes:', planes)
  debe(planes.includes('Cabal 3 pagos: los días de acreditación') && planes.includes('Débito: la cuenta') && !planes.includes('Visa'), 'dice a qué plan le falta qué')
  debe((await leer(mp)).includes('Sin saldo anotado') && (await leer(macro)).includes('Sin saldo anotado'), 'Mercado Pago y el Macro, sin saldo anotado')
  debe((await leer(s.locator('.tarjeta').first())).includes('Todavía no se contó'), 'la caja grande sigue como estaba')
  await tarjeta.screenshot({ path: `${CAP}/saldo-de-las-cuentas.png` })

  // 2) Anota el de Mercado Pago.
  await mp.locator('button', { hasText: 'Anotar el saldo de Mercado Pago' }).click()
  await s.locator('#saldo-mercadoPago').click(); await s.locator('#saldo-mercadoPago').fill('5000')
  await mp.locator('button', { hasText: 'Guardar el saldo' }).click(); await s.waitForTimeout(1000)
  debe((await leer(mp.locator('[aria-label="Debería haber en Mercado Pago"]'))).includes(pesos(5000)), 'Mercado Pago parte de lo anotado; el QR de ayer ya estaba')

  // 3) Gabi vende con QR a Mercado Pago, en el celular.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2000)
  const buscador = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscador.fill('M1'); await g.waitForTimeout(500); await buscador.press('Enter'); await g.waitForTimeout(500)
  await g.locator('#medio').selectOption('QR'); await g.waitForTimeout(200)
  await g.locator('#cuenta-cobro').selectOption('mercadoPago')
  await g.locator('button.boton-principal', { hasText: /^Agregar/ }).click()
  await esperar(g, async () => (await A.listar('ventas')).some((v) => v.codigo === 'M1'))
  await g.goto(A.URL + '#/caja-grande'); await g.waitForTimeout(1500)
  debe(!g.url().includes('caja-grande') && (await g.locator('[aria-label="Saldo de las cuentas"]').count()) === 0, 'la empleada no entra a Caja grande')
  await g.context().close()
  await esperar(s, async () => (await leer(mp.locator('[aria-label="Debería haber en Mercado Pago"]'))).includes(pesos(7000)))
  debe((await leer(mp.locator('[aria-label="Debería haber en Mercado Pago"]'))).includes(pesos(7000)), 'la venta con QR de Gabi se suma a Mercado Pago')

  // 4) Anota el del banco: ve la diferencia antes de guardar.
  await banco.locator('button', { hasText: 'Anotar el saldo de Banco Santander' }).click()
  await s.locator('#saldo-banco').click(); await s.locator('#saldo-banco').fill('12000')
  await s.locator('#nota-saldo-banco').fill('Comisión del banco')
  const dif = await leer(banco.locator('[aria-label="Diferencia de Banco Santander"]'))
  debe(dif.includes('1.200') && dif.includes('-'), `antes de guardar dice la diferencia (${dif})`)
  await banco.screenshot({ path: `${CAP}/saldo-de-las-cuentas-anotar.png` })
  await banco.locator('button', { hasText: 'Guardar el saldo' }).click(); await s.waitForTimeout(1000)
  debe((await leer(banco.locator('[aria-label="Debería haber en Banco Santander"]'))).includes(pesos(12000)), 'después, parte de lo anotado')
  await banco.locator('summary', { hasText: 'Saldos anotados antes' }).click()
  const antes = await leer(banco)
  debe(/Diferencia -?\$ -?1\.200 · «Comisión del banco»/.test(antes), 'los anotados antes dicen la diferencia y la nota')
  await esperar(s, async () => (await A.listar('arqueosCuenta')).length >= 3)
  const enServidor = (await A.listar('arqueosCuenta')).filter((x) => x.id !== 'saldo-banco-1').map((x) => `${x.cuenta} ${x.contado} esperado ${x.esperado} ${x.quienNombre}`).sort()
  console.log('en el servidor:', enServidor.join(' | '))
  debe(enServidor.join('|') === 'banco 12000 esperado 13200 Sandra|mercadoPago 5000 esperado null Sandra', 'en el servidor quedan los dos saldos, con lo esperado')

  // 5) En el celular de Sandra: entra sin correrse de costado.
  const c = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await c.goto(A.URL + '#/caja-grande'); await c.waitForTimeout(2500)
  const ancho = await c.evaluate(() => document.documentElement.scrollWidth)
  debe(ancho <= 390, `en el celular no se corre de costado (${ancho})`)
  await c.locator('[aria-label="Saldo de las cuentas"]').screenshot({ path: `${CAP}/saldo-de-las-cuentas-celular.png` })

  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
