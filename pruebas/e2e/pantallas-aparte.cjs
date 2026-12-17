// COD-039 (16/12): las pantallas que no se usan al vender se cargan aparte.
// Se abren igual; quedan guardadas por el service worker y se abren sin
// conexión aunque nunca se hayan abierto; y si el archivo de una no llega,
// la app avisa con «Recargar» en vez de quedar en blanco, y las demás siguen.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }
  const titulo = async (p) => (await p.locator('main.contenido h2').first().innerText({ timeout: 15000 }).catch(() => '(sin título)')).trim()
  const fallo = (p) => p.locator('[role="alert"]', { hasText: 'No se pudo abrir esta pantalla' })

  // 1) Con conexión: cada pantalla aparte abre.
  const ctx = await b.newContext(base)
  const p = await A.entrar(ctx, 'emma@prueba.test')
  console.log('service worker listo:', await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)))
  const archivos = []
  p.on('request', (r) => { const m = r.url().match(/assets\/([A-Za-z]+)-[^/]*\.js$/); if (m) archivos.push(m[1]) })
  for (const ruta of ['historial', 'turnos', 'ajustes', 'reportes', 'ayuda', 'sueldos']) {
    await p.goto(A.URL + '#/' + ruta); await p.waitForTimeout(1200)
    console.log(`#/${ruta}:`, await titulo(p), '· falla:', await fallo(p).count())
  }
  console.log('archivos pedidos al abrir:', [...new Set(archivos)].join(', '))

  // 2) Sin conexión: una pantalla aparte que nunca se abrió en este aparato.
  await ctx.setOffline(true)
  await p.reload(); await p.waitForTimeout(3000)
  await p.goto(A.URL + '#/vencimientos'); await p.waitForTimeout(1500)
  console.log('sin conexión #/vencimientos:', await titulo(p), '· falla:', await fallo(p).count())
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(1000)
  console.log('sin conexión #/caja:', await titulo(p))
  await ctx.close()

  // 3) Si el archivo no llega (sin service worker, y bloqueado a propósito).
  const ctx2 = await b.newContext({ ...base, serviceWorkers: 'block' })
  const q = await A.entrar(ctx2, 'emma@prueba.test')
  await q.route(/assets\/Pedidos-[^/]*\.js$/, (r) => r.abort())
  await q.goto(A.URL + '#/pedidos'); await q.waitForTimeout(2000)
  console.log('#/pedidos sin su archivo:', await A.texto(fallo(q)).catch(() => '(no avisó)'))
  await q.screenshot({ path: `${CAP}/pantallas-aparte-falla.png` })
  await q.goto(A.URL + '#/historial'); await q.waitForTimeout(1500)
  console.log('después, #/historial:', await titulo(q), '· falla:', await fallo(q).count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
