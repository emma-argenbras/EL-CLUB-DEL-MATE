// COD-026 (10/12): los turnos repetidos de la importación de la planilla
// vieja no van a «Por resolver». La encargada ve en el Panel solo el
// repetido de verdad, la revisión completa cuenta los de la importación en
// una línea, y Turnos del día los separa. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const IMPORTADO = 'Importado desde la planilla de Google Sheets.'

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const turno = (id, fecha, t, notas) => ({ id, fecha, turno: t, estado: 'cerrado', vendedor: null, cajaInicial: 1000, horaApertura: null, horaCierre: null, arqueoApertura: { billetes: {}, monedas: 1000 }, arqueoCierre: { billetes: {}, monedas: 1000 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas })
  const reciente = A.dia(5)
  await A.sembrar('jornadas', [
    // De la importación: dos pares del 30 y el 31/08.
    turno('imp-1', '2026-08-30', 'T', IMPORTADO), turno('imp-2', '2026-08-30', 'T', IMPORTADO),
    turno('imp-3', '2026-08-31', 'M', IMPORTADO), turno('imp-4', '2026-08-31', 'M', IMPORTADO),
    // Uno de verdad: el mismo turno desde dos aparatos.
    turno('mac', reciente, 'M', null), turno('celu', reciente, 'M', null),
  ])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  await p.goto(A.URL + '#/panel'); await p.waitForTimeout(3000)
  const aviso = p.locator('text=/turnos? (está|están) cargados? más de una vez/').first()
  console.log('aviso en el Panel:', (await aviso.count()) ? await aviso.innerText() : '(ninguno)')
  await p.locator('button', { hasText: /^Ver los \d+ controles$/ }).click(); await p.waitForTimeout(400)
  const control = p.locator('li.control', { hasText: 'Que ningún turno esté cargado dos veces' })
  console.log('revisión completa:', await A.texto(control))
  await p.goto(A.URL + '#/turnos'); await p.waitForTimeout(1500)
  await p.locator('#t-mes').fill('2026-08'); await p.waitForTimeout(800)
  const mes = p.locator('.tarjeta', { hasText: 'Buscar días con turnos repetidos' })
  console.log('\nTurnos del día, agosto:', await A.texto(mes))
  await mes.screenshot({ path: `${CAP}/repetidos-importacion-mes.png` })
  await p.locator('#t-fecha').fill('2026-08-30'); await p.waitForTimeout(1200)
  console.log('el 30/08:', await A.texto(p.locator('.aviso').first()), '· títulos:', (await p.locator('.tarjeta-titulo', { hasText: /Mañana|Tarde/ }).allInnerTexts()).join(' / '))
  await p.screenshot({ path: `${CAP}/repetidos-importacion-dia.png`, fullPage: true })
  await p.locator('#t-mes').fill(reciente.slice(0, 7)); await p.waitForTimeout(800)
  console.log('\nTurnos del día, mes del de verdad:', await A.texto(mes))
  await p.locator('#t-fecha').fill(reciente); await p.waitForTimeout(1200)
  console.log(`el ${reciente}:`, await A.texto(p.locator('.aviso').first()))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
