// COD-027 (11/12, OK de Emmanuel): limpiar los turnos repetidos de la
// importación. El dueño arma la lista (no borra nada), confirma con los
// números, se borran solo las copias iguales con sus ventas y constancias,
// lo distinto no se toca, y se confirma con el servidor. La encargada no ve
// la herramienta. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const IMPORTADO = 'Importado desde la planilla de Google Sheets.'

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const turno = (id, fecha, t) => ({ id, fecha, turno: t, estado: 'cerrado', vendedor: null, cajaInicial: 1000, horaApertura: null, horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 2 }, monedas: 0 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: IMPORTADO })
  const venta = (id, j, fecha, total, codigo = 'A') => ({ id, jornadaId: j, fecha, hora: null, codigo, descripcion: `MATE ${codigo}`, cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: null })
  await A.sembrar('jornadas', [
    turno('a1', '2026-08-01', 'M'), turno('a2', '2026-08-01', 'M'), // iguales
    turno('b1', '2026-08-02', 'T'), turno('b2', '2026-08-02', 'T'), turno('b3', '2026-08-02', 'T'), // tres iguales
    turno('c1', '2026-08-03', 'M'), turno('c2', '2026-08-03', 'M'), // distintas
  ])
  await A.sembrar('ventas', [
    venta('a1v1', 'a1', '2026-08-01', 500), venta('a1v2', 'a1', '2026-08-01', 300, 'B'),
    venta('a2v1', 'a2', '2026-08-01', 500), venta('a2v2', 'a2', '2026-08-01', 300, 'B'),
    venta('b1v', 'b1', '2026-08-02', 400), venta('b2v', 'b2', '2026-08-02', 400), venta('b3v', 'b3', '2026-08-02', 400),
    venta('c1v', 'c1', '2026-08-03', 600), venta('c2v', 'c2', '2026-08-03', 650),
  ])
  await A.sembrar('movimientos', [
    { id: 'a1m', jornadaId: 'a1', tipo: 'EGRESO_CAJA', fecha: '2026-08-01', concepto: 'LIMPIEZA', monto: 100, categoria: 'OTROS', esVariable: true },
    { id: 'a2m', jornadaId: 'a2', tipo: 'EGRESO_CAJA', fecha: '2026-08-01', concepto: 'LIMPIEZA', monto: 100, categoria: 'OTROS', esVariable: true },
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const e = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  e.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.accept() })
  await e.goto(A.URL + '#/turnos'); await e.waitForTimeout(2500)
  const tarjeta = e.locator('[aria-label="Limpiar los turnos repetidos de la importación"]')
  await tarjeta.locator('button', { hasText: 'Armar la lista' }).click(); await e.waitForTimeout(1500)
  console.log('lista:', (await tarjeta.locator('[aria-label="Lo que se haría"] .fila').allInnerTexts()).map((t) => t.replace(/\n/g, ' ')).join(' || '))
  console.log('no se tocan:', (await tarjeta.locator('[aria-label="No se tocan"] li').allInnerTexts()).map((t) => t.replace(/\n/g, ' ')).join(' || '))
  console.log('en el servidor antes: turnos', (await A.listar('jornadas')).length, '· ventas', (await A.listar('ventas')).length)
  await tarjeta.screenshot({ path: `${CAP}/limpieza-importacion-lista.png` })
  await tarjeta.locator('button', { hasText: /^Borrar las \d+ copias iguales$/ }).click()
  await tarjeta.locator('[aria-label="Resultado de la limpieza"]').waitFor({ timeout: 30000 })
  for (let i = 0; i < 60 && /Confirmando/.test(await tarjeta.innerText()); i++) await e.waitForTimeout(500)
  console.log('resultado:', await A.texto(tarjeta.locator('[aria-label="Resultado de la limpieza"]')))
  await tarjeta.screenshot({ path: `${CAP}/limpieza-importacion-resultado.png` })
  const jornadas = (await A.listar('jornadas')).map((j) => j.id).sort()
  const ventas = (await A.listar('ventas')).map((v) => v.id).sort()
  const borrados = (await A.listar('borrados')).map((x) => x.id).sort()
  console.log('en el servidor después: turnos', JSON.stringify(jornadas), '· ventas', ventas.length, JSON.stringify(ventas))
  console.log('constancias:', JSON.stringify(borrados))
  console.log('movimientos:', JSON.stringify((await A.listar('movimientos')).map((m) => m.id)))
  const historial = (await A.listar('historial')).filter((h) => h.accion === 'borro')
  console.log('historial:', historial.length, 'borrados ·', [...new Set(historial.map((h) => h.motivo))].join(' / '))
  // La encargada no ve la herramienta.
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await s.goto(A.URL + '#/turnos'); await s.waitForTimeout(2500)
  console.log('\nla encargada ve la limpieza:', await s.locator('[aria-label="Limpiar los turnos repetidos de la importación"]').count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
