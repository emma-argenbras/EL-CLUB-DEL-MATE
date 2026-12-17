// COD-041 (16/12): la versión nueva se aplica sola cuando no molesta. Se
// abre la app, se publica «otra versión» (se cambia el service worker que
// sirve el preview) y la app, recién abierta y sin nada a medio cargar, se
// recarga sola con la nueva. Con algo a medio cargar, espera.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')

const SW = path.join(os.tmpdir(), 'ecdm-e2e', 'dist', 'sw.js')
const original = fs.readFileSync(SW, 'utf8')
let version = 0
function publicarOtraVersion() {
  version += 1
  fs.writeFileSync(SW, `${original}\n// versión de prueba ${version}\n`)
}

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  const b = await chromium.launch()
  try {
    const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
    await p.goto(A.URL + '#/productos'); await p.waitForTimeout(3000)
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.reload(); await p.waitForTimeout(3000) // que el service worker ya controle la página

    // 1) Sin nada a medio cargar: se recarga sola.
    await p.evaluate(() => { window.__marca = 'antes' })
    publicarOtraVersion()
    await p.locator('button[aria-label="Actualizar app"]').click() // busca la versión nueva
    await p.waitForTimeout(8000)
    console.log('sin nada a medio cargar, se recargó sola:', (await p.evaluate(() => window.__marca)) === undefined)

    // 2) Con algo a medio cargar (un producto nuevo a medio escribir): espera, y queda el cartel.
    await p.goto(A.URL + '#/productos'); await p.waitForTimeout(2500)
    await p.locator('button', { hasText: '+ Producto nuevo' }).click(); await p.waitForTimeout(500)
    await p.locator('#p-desc').fill('MATE A MEDIO CARGAR')
    await p.evaluate(() => { window.__marca = 'antes' })
    publicarOtraVersion()
    await p.locator('button[aria-label="Actualizar app"]').click()
    await p.waitForTimeout(8000)
    console.log('con algo a medio cargar, esperó:', (await p.evaluate(() => window.__marca)) === 'antes')
    console.log('cartel:', await p.locator('.barra-actualizar').innerText().catch(() => '(no está)'))
  } finally {
    fs.writeFileSync(SW, original)
    await b.close()
  }
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
