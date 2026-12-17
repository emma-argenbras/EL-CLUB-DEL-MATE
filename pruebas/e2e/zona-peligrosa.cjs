// COD-049 (17/12): «Zona peligrosa» dice que borra la copia de este aparato
// y cuánto hay sin subir. Se lee la pregunta y se cancela: no se borra nada.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }), 'emma@prueba.test')
  const preguntas = []
  p.on('dialog', (d) => { preguntas.push(d.message().replace(/\n+/g, ' / ')); void d.dismiss() })
  await p.goto(A.URL + '#/ajustes'); await p.waitForTimeout(2500)
  const zona = p.locator('.tarjeta', { hasText: 'Zona peligrosa' })
  console.log('tarjeta:', await A.texto(zona))
  await zona.screenshot({ path: `${CAP}/zona-peligrosa.png` })
  await zona.locator('button', { hasText: 'Borrar los datos de este aparato' }).click(); await p.waitForTimeout(800)
  console.log('pregunta:', preguntas.join(' || '))
  console.log('sigue la app con datos:', await p.locator('h2', { hasText: 'Ajustes' }).count())
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
