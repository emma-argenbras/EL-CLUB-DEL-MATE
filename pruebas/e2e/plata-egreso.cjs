// COD-010, segunda parte (28/11): el monto de un egreso de la Caja se ve en
// pesos al salir del campo, y se guarda el número. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2000)
  await p.locator('button.pestana', { hasText: 'Egresos' }).click(); await p.waitForTimeout(500)
  const monto = p.locator('#monto-egreso')
  const ver = async () => (await monto.inputValue()).replace(/\s/g, ' ')
  await p.locator('#concepto').fill('Café')
  await monto.fill('1500')
  console.log('escribiendo:', await ver())
  await p.locator('#concepto').click()
  console.log('al salir:', await ver())
  await p.screenshot({ path: `${CAP}/plata-egreso.png` })
  await p.locator('button.boton-principal', { hasText: 'Registrar egreso' }).first().click(); await p.waitForTimeout(1200)
  const movs = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction('movimientos').objectStore('movimientos').getAll(); g.onsuccess = () => r(g.result) } }))
  console.log('guardado:', JSON.stringify(movs.map((m) => [m.concepto, m.monto, m.tipo])))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
