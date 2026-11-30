// COD-018 (30/11): la pantalla «Asistente», prendida solo para esta prueba
// (VITE_ASISTENTE=1). Sandra escribe; el mensaje queda en el servidor; la
// respuesta (que en producción escribe la función) aparece sola en la
// pantalla y queda como vista. Textos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const b = await chromium.launch()
  const compu = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }
  const p = await A.entrar(await b.newContext(compu), 'sandra@prueba.test')
  await p.goto(A.URL + '#/asistente'); await p.waitForTimeout(2500)
  console.log('¿Está en el menú?', await p.locator('nav a', { hasText: 'Asistente' }).count() > 0 ? 'sí' : 'no')
  await p.locator('#asistente-texto').fill('¿Me pasás cuánto se vendió ayer con tarjeta?')
  await p.locator('button', { hasText: 'Mandar' }).click(); await p.waitForTimeout(1500)
  const enServidor = await A.listar('mensajesAsistente')
  console.log('EN EL SERVIDOR:', JSON.stringify(enServidor.map((m) => ({ de: m.de, texto: m.texto, quienNombre: m.quienNombre, contestado: m.contestado }))))
  // Lo que en producción hace la función mensajesAsistente (POST).
  await A.poner('mensajesAsistente/r1', { id: 'r1', de: 'asistente', texto: 'Ayer con tarjeta: lo miro y te digo.', cuando: Date.now(), leido: false, contestado: true, enRespuestaA: enServidor[0].id })
  await p.waitForTimeout(22000)
  console.log('CONVERSACIÓN:', (await p.locator('[aria-label="Conversación con el asistente"]').innerText()).replace(/\n+/g, ' | '))
  console.log('¿Quedó vista la respuesta?', (await A.leer('mensajesAsistente/r1')).leido)
  await p.screenshot({ path: `${CAP}/asistente.png` })
  const g = await A.entrar(await b.newContext(compu), 'gabi@prueba.test')
  await g.goto(A.URL + '#/asistente'); await g.waitForTimeout(2000)
  console.log('La empleada que entra a #/asistente termina en:', g.url().split('#')[1])
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
