// COD-034 y COD-047 (18/12): el resultado del mes. Los pagos a proveedores no
// restan (la mercadería ya resta como costo de lo vendido) y los retiros de
// los dueños van abajo del resultado. Las comisiones de tarjeta restan después
// del margen, con el % de cada cobro, y los cobros sin % se avisan. El
// impuesto a los débitos y créditos, en las cuentas marcadas en Ajustes.
// Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const fecha = A.dia(0)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const venta = (id, total, costo, pagos) => ({ id, jornadaId: 'j', fecha, hora: '10:00', codigo: id.toUpperCase(), descripcion: `MATE TITO ${id}`, cantidad: 1, precioUnitario: total, costoUnitario: costo, medioPago: pagos[0].medio, total, vendedor: 'Gabriela', pagos })
  await A.sembrar('ventas', [
    venta('a', 10000, 4000, [{ medio: 'EFECTIVO', monto: 10000 }]),
    venta('b', 5000, 2000, [{ medio: 'CREDITO', monto: 5000, comisionPct: 10 }]),
    // Un cobro viejo, sin el % guardado: se estima con el de hoy de su plan (COD-058).
    venta('c', 3000, 1000, [{ medio: 'CREDITO', monto: 3000, tarjeta: 'Consumax', plan: '1 pago', cuotas: 1 }]),
    // Uno de antes de los planes: dos tarjetas con distinto %, no se sabe cuál.
    venta('f', 1000, 300, [{ medio: 'CREDITO', monto: 1000 }]),
    venta('d', 2000, 500, [{ medio: 'QR', monto: 2000, cuenta: 'banco' }]),
  ])
  const gasto = (id, categoria, monto, esVariable) => ({ id, fecha, tipo: 'GASTO_CAJA_GRANDE', concepto: categoria, monto, categoria, jornadaId: null, esVariable })
  await A.sembrar('movimientos', [
    gasto('g1', 'PROVEEDORES', 3000, true),
    gasto('g2', 'OTROS', 500, true),
    gasto('g3', 'ALQUILER', 2000, false),
    gasto('g4', 'RETIRO SOCIOS', 1500, false),
  ])
  await A.sembrar('configuracion', [{ id: 'tarjetas', planes: [
    { id: 'consumax-1', tarjeta: 'Consumax', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 0, comisionPct: 10 },
    { id: 'otra-1', tarjeta: 'Otra', nombre: '1 pago', medio: 'CREDITO', cuotas: 1, recargoPct: 0, comisionPct: 7 },
  ] }])
  await A.sembrar('configuracion', [{ id: 'cuentas', lista: [{ id: 'banco', nombre: 'Banco Santander', tipo: 'banco', titular: null, activa: true, impuestoDebitosCreditos: true }], acreditaEn: {} }])

  const b = await chromium.launch()
  const e = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')

  await e.goto(A.URL + '#/reportes'); await e.waitForTimeout(3500)
  const arma = e.locator('.tarjeta', { hasText: 'Cómo se arma' })
  console.log('cómo se arma:', await A.texto(arma))
  console.log('sin comisión:', await e.locator('[aria-label="Cobros sin comisión"]').innerText().catch(() => '(no avisa)'))
  console.log('estimadas:', await e.locator('[aria-label="Comisiones estimadas"]').innerText().catch(() => '(no avisa)'))
  const renglonesDe = async (tarjeta) =>
    (await tarjeta.locator('.fila').allInnerTexts()).map((t) => t.replace(/\n/g, ' ').replace(/ · .*%$/, '')).filter((t) => !/^(Ventas|De eso)/.test(t))
  const delMes = await renglonesDe(arma)
  await arma.screenshot({ path: `${CAP}/resultado-del-mes.png` })
  // textContent, no innerText: los títulos van en mayúsculas por CSS.
  const pagina = await e.locator('body').evaluate((n) => n.textContent)
  console.log('el desglose de gastos nombra PROVEEDORES:', pagina.includes('PROVEEDORES'), '· RETIRO SOCIOS:', pagina.includes('RETIRO SOCIOS'), '· ALQUILER:', pagina.includes('ALQUILER'))

  // Por año: los mismos renglones (COD-057).
  await e.locator('button', { hasText: 'Por año' }).click(); await e.waitForTimeout(2500)
  const delAnio = await renglonesDe(e.locator('.tarjeta', { hasText: 'Cómo se arma el año' }))
  console.log('por año igual que por mes:', JSON.stringify(delAnio.map((t) => t.replace('del año', 'del mes'))) === JSON.stringify(delMes) ? 'sí' : `NO\n  mes: ${delMes.join(' | ')}\n  año: ${delAnio.join(' | ')}`)
  const filaDe = async (mes) => (await e.locator('tr', { hasText: mes }).first().innerText().catch(() => '')).replace(/\t/g, ' | ')
  console.log('tabla mes por mes:', await filaDe('Diciembre'))
  await e.locator('.tarjeta', { hasText: 'Cómo se arma el año' }).screenshot({ path: `${CAP}/resultado-del-anio.png` })

  await e.goto(A.URL + '#/gastos'); await e.waitForTimeout(2500)
  console.log('gastos:', await A.texto(e.locator('.tarjeta').filter({ hasText: 'Total de gastos' }).first()))

  await e.goto(A.URL + '#/ajustes'); await e.waitForTimeout(2500)
  const casilla = e.locator('input[aria-label="Impuesto a los débitos y créditos en Banco Santander"]')
  console.log('ajustes, impuesto en el banco:', await casilla.isChecked(), '· en Mercado Pago:', await e.locator('input[aria-label="Impuesto a los débitos y créditos en Mercado Pago"]').isChecked())
  await e.locator('[aria-label="Cuentas del negocio"]').screenshot({ path: `${CAP}/resultado-cuentas.png` })
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
