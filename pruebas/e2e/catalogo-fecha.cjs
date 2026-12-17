// COD-043 (16/12): la página del catálogo público dice de cuándo son los
// precios. Sin login, como la ve un cliente.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ locale: 'es-AR', viewport: { width: 390, height: 844 } })).newPage()
  const base = A.URL.replace(/\/?#?\/?$/, '')
  await p.goto(`${base}/catalogo/`); await p.waitForTimeout(2500)
  console.log('fecha:', await p.locator('.fecha-precios').innerText())
  console.log('conteo:', await p.locator('.conteo').nth(1).innerText())
  await p.screenshot({ path: `${A.CAPTURAS}/catalogo-fecha.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
