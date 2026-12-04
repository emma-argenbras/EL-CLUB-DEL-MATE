// COD-021 (3/12): en Ajustes → «Tarjetas y planes», el recargo mínimo que
// cubre lo que se queda la procesadora, y el aviso si el recargo cargado no
// alcanza. Solo pantalla: no se guarda nada. Porcentajes inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const b = await chromium.launch()
  for (const [nombre, viewport] of [['compu', { width: 1280, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport }), 'emma@prueba.test')
    await p.goto(A.URL + '#/ajustes'); await p.waitForTimeout(2000)
    const t = p.locator('[aria-label="Tarjetas y planes"]')
    const minimo = (plan) => t.locator(`[aria-label="Recargo mínimo de ${plan}"]`).innerText()
    const avisos = async () => ((await t.locator('[aria-label="Recargos que no alcanzan"]').count()) ? await t.locator('[aria-label="Recargos que no alcanzan"]').innerText() : '(ninguno)')

    console.log(`\n===== ${nombre} =====`)
    console.log('sin procesadora cargada, mínimo de Consumax 3 pagos:', await minimo('Consumax 3 pagos'), '| avisos:', await avisos())
    await t.locator('input[aria-label="Procesadora de Consumax 3 pagos"]').fill('20')
    await t.locator('input[aria-label="Procesadora de Consumax 1 pago"]').fill('4')
    await t.locator('input[aria-label="Procesadora de Débito débito"]').fill('2')
    console.log('mínimos: Consumax 3 pagos', await minimo('Consumax 3 pagos'), '· Consumax 1 pago', await minimo('Consumax 1 pago'), '· Débito', await minimo('Débito débito'))
    console.log('en rojo, Consumax 3 pagos:', await t.locator('[aria-label="Recargo mínimo de Consumax 3 pagos"]').getAttribute('class'), '· Consumax 1 pago:', await t.locator('[aria-label="Recargo mínimo de Consumax 1 pago"]').getAttribute('class'))
    console.log('avisos:', await avisos())
    console.log('sin recargo:', (await t.locator('[aria-label="Planes sin recargo"]').innerText()).replace(/\n/g, ' | '))
    await t.screenshot({ path: `${CAP}/recargo-minimo-${nombre}.png` })
    await t.locator('input[aria-label="Recargo de Consumax 3 pagos"]').fill('25')
    console.log('con el recargo en el mínimo, avisos:', await avisos())
    await p.context().close()
  }
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
