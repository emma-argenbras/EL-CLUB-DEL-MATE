// COD-020 (1/12): que la app encuentre sola una versión nueva, sin que nadie
// toque 🔄 ni entre de nuevo. Arma dos versiones de la app (A y B), las sirve
// desde un servidor propio (puerto 4175) para poder cambiar una por la otra,
// entra con la A y publica la B por debajo:
// - con la app abierta y quieta, a la media hora tiene que aparecer el cartel;
// - al volver a la app (foco) después de un rato, también.
// En los dos casos el cartel aparece sin recargar: la versión nueva se aplica
// cuando se toca «Actualizar».
//
//   bash pruebas/e2e/correr.sh version-nueva
//   (ARMADAS=1 usa las dos versiones ya armadas)
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const fs = require('fs')
const http = require('http')
const path = require('path')
const A = require('./ayudas.cjs')

const RAIZ = path.resolve(__dirname, '../..')
const T = path.join(process.env.TMPDIR || '/tmp', 'ecdm-e2e', 'version-nueva')
const SITIO = path.join(T, 'sitio')
const URL = 'http://localhost:4175/'
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }

function armar(nombre) {
  const dir = path.join(T, nombre)
  if (process.env.ARMADAS && fs.existsSync(path.join(dir, 'index.html'))) return dir
  console.log(`armando la versión ${nombre}…`)
  execSync(`npx vite build --outDir "${dir}" --emptyOutDir`, {
    cwd: RAIZ,
    stdio: 'ignore',
    env: {
      ...process.env, GITHUB_SHA: nombre.repeat(7), VITE_FIREBASE_EMULADOR: '1', VITE_FIREBASE_API_KEY: 'fake-key',
      VITE_FIREBASE_PROJECT_ID: 'demo-ecdm', VITE_FIREBASE_APP_ID: 'fake-app', VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
    },
  })
  return dir
}

/** Publica una versión: copia sus archivos encima de lo que había (como el deploy, sin borrar). */
const publicar = (dir) => fs.cpSync(dir, SITIO, { recursive: true })

// Cuántas veces el navegador pidió el service worker (cada búsqueda lo pide).
let pedidosDelSW = 0
function servir() {
  return http.createServer((req, res) => {
    let ruta = decodeURIComponent(new globalThis.URL(req.url, URL).pathname)
    if (ruta.endsWith('/')) ruta += 'index.html'
    if (ruta === '/sw.js') pedidosDelSW++
    const archivo = path.join(SITIO, ruta)
    if (!archivo.startsWith(SITIO) || !fs.existsSync(archivo)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    res.end(fs.readFileSync(archivo))
  }).listen(4175)
}

async function entrar(b, email) {
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log('ERROR DE PAGINA:', e.message))
  // El reloj de la página lo maneja la prueba: así «media hora» dura un instante.
  await p.clock.install()
  await p.goto(URL)
  await p.locator('input[placeholder="tu-mail@elclubdelmate.com"]').fill(email)
  await p.locator('input[placeholder="Mínimo 6 caracteres"]').fill('clave123')
  await p.locator('button', { hasText: 'Entrar' }).click()
  await p.locator('main.contenido').waitFor({ timeout: 60000 })
  await p.evaluate(() => navigator.serviceWorker.ready)
  // Como en el local: la app ya se había abierto antes, así que la maneja su
  // service worker (en la primera visita no, y el «Actualizar» no recarga).
  const antes = pedidosDelSW
  await p.reload()
  await p.locator('main.contenido').waitFor({ timeout: 60000 })
  if (!(await p.evaluate(() => Boolean(navigator.serviceWorker.controller)))) console.log('OJO: la página no quedó con su service worker')
  // Al entrar, el navegador busca por su cuenta, pero unos segundos después
  // (cuando la página deja de pedir cosas). Se espera esa búsqueda (o 40 s)
  // antes de publicar la otra versión: si no, la encuentra él y no la app.
  for (let i = 0; i < 40 && pedidosDelSW - antes < 2; i++) await p.waitForTimeout(1000)
  await p.waitForTimeout(3000)
  // Si la página se recarga sola, esta marca se pierde.
  await p.evaluate(() => { window.__sinRecargar = true })
  return p
}

const cartel = (p) => p.locator('.barra-actualizar')
async function esperarCartel(p) {
  try { await cartel(p).waitFor({ timeout: 20000 }); return (await cartel(p).innerText()).replace(/\s+/g, ' ') } catch { return null }
}
/** La versión que dice Ajustes (cada una se armó con su «sha»: aaaaaaa o bbbbbbb). */
async function version(p) {
  await p.evaluate(() => { location.hash = '#/ajustes' })
  await p.waitForTimeout(2000)
  return p.evaluate(() => [...document.querySelectorAll('.fila-valor')].map((e) => e.textContent).find((t) => /· (a{7}|b{7})$/.test(t || '')) ?? '(no se ve)')
}

;(async () => {
  const a = armar('a')
  const b = armar('b')
  const uid = await A.crearUsuario('dueno@prueba.test')
  await A.poner(`usuarios/${uid}`, { id: uid, email: 'dueno@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true, secciones: null })
  fs.rmSync(SITIO, { recursive: true, force: true })
  const servidor = servir()
  const nav = await chromium.launch()

  console.log('\n===== con la app abierta y quieta =====')
  publicar(a)
  let p = await entrar(nav, 'dueno@prueba.test')
  publicar(b)
  await p.waitForTimeout(5000)
  console.log('recién publicada la B, cartel:', (await cartel(p).count()) ? 'sí' : 'no')
  await p.clock.fastForward('29:00')
  await p.waitForTimeout(5000)
  console.log('a los 29 minutos, cartel:', (await cartel(p).count()) ? 'sí' : 'no')
  await p.clock.fastForward('01:00')
  console.log('a la media hora, cartel:', (await esperarCartel(p)) ?? 'NO APARECIÓ')
  console.log('sin recargar:', await p.evaluate(() => window.__sinRecargar === true))
  await p.screenshot({ path: `${A.CAPTURAS}/version-nueva-reloj.png` })
  await p.context().close()

  console.log('\n===== al volver a la app =====')
  publicar(a)
  p = await entrar(nav, 'dueno@prueba.test')
  publicar(b)
  await p.clock.fastForward('02:00')
  await p.waitForTimeout(5000)
  console.log('a los 2 minutos, sin volver, cartel:', (await cartel(p).count()) ? 'sí' : 'no')
  await p.evaluate(() => window.dispatchEvent(new Event('focus')))
  console.log('al volver (foco), cartel:', (await esperarCartel(p)) ?? 'NO APARECIÓ')
  console.log('sin recargar:', await p.evaluate(() => window.__sinRecargar === true))
  console.log('versión que corre antes de tocar:', await version(p))
  if (await cartel(p).count()) {
    p.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.dismiss() })
    const recarga = p.waitForEvent('load', { timeout: 20000 }).then(() => true, () => false)
    await cartel(p).locator('button').click()
    console.log('al tocar «Actualizar», se recargó:', await recarga)
    console.log('después, versión:', await version(p))
  }
  await p.screenshot({ path: `${A.CAPTURAS}/version-nueva-foco.png` })

  await nav.close()
  servidor.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
