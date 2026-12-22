// COD-067 (22/12): cobro por cobro, lo que entró en una cuenta, para saber
// qué facturar. Sandra entra desde la caja grande, elige el Macro y el mes:
// ve el titular, un QR, un ticket pagado mitad en efectivo y mitad con
// transferencia (solo la parte del Macro), y una tarjeta de un plan que
// acredita en el Macro con su recargo. No ve lo de Mercado Pago ni el
// efectivo. En el Santander (la de Ajustes) aparece un QR de antes del 9/12,
// marcado sin cuenta elegida. Baja la lista y se abre bien. Gabi (empleada)
// no entra. Todo inventado.
const fs = require('fs')
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

const fallas = []
const debe = (cond, que) => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${que}`)
  if (!cond) fallas.push(que)
}
const leer = (t) => t.replace(/\u00a0/g, ' ')

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.poner('configuracion/cuentas', {
    id: 'cuentas',
    lista: [{ id: 'cuenta-macro', nombre: 'Banco Macro', tipo: 'banco', titular: 'Titular de Prueba', activa: true }],
    acreditaEn: { QR: 'banco', TRANSFERENCIA: 'banco', DEBITO: 'banco', CREDITO: 'banco' },
  })
  const jornada = (id, fecha, turno) => ({ id, fecha, turno, estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 0, horaApertura: turno === 'M' ? '09:00' : '16:30', horaCierre: turno === 'M' ? '12:00' : '20:30', arqueoApertura: null, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
  await A.sembrar('jornadas', [jornada('j-05', '2026-12-05', 'T'), jornada('j-10m', '2026-12-10', 'M'), jornada('j-10t', '2026-12-10', 'T')])
  const v = (id, extra) => ({ id, jornadaId: 'j-10m', fecha: '2026-12-10', hora: '10:00', codigo: id.toUpperCase(), descripcion: `MATE ${id.toUpperCase()}`, cantidad: 1, precioUnitario: 1000, costoUnitario: null, medioPago: 'QR', total: 1000, vendedor: 'Gabriela', ...extra })
  const tarjeta = { medio: 'CREDITO', tarjeta: 'Tarjeta Uno', plan: '3 pagos', cuotas: 3, recargoPct: 15, cuenta: 'cuenta-macro' }
  await A.sembrar('ventas', [
    v('qr1', { hora: '10:15', pagos: [{ medio: 'QR', monto: 1000, cuenta: 'cuenta-macro' }] }),
    // Un ticket: mate y bombilla, 1.000 en efectivo y 2.500 por transferencia al Macro.
    v('t-mate', { hora: '11:00', ticketId: 'tk1', total: 3000, medioPago: 'TRANSFERENCIA', pagos: [{ medio: 'EFECTIVO', monto: 1000 }, { medio: 'TRANSFERENCIA', monto: 2000, cuenta: 'cuenta-macro' }] }),
    v('t-bomb', { hora: '11:00', ticketId: 'tk1', descripcion: 'BOMBILLA', cantidad: 2, total: 500, medioPago: 'TRANSFERENCIA', pagos: [{ medio: 'TRANSFERENCIA', monto: 500, cuenta: 'cuenta-macro' }] }),
    // Con tarjeta, en 3 pagos, con el recargo en su renglón.
    v('tj', { jornadaId: 'j-10t', hora: '17:30', ticketId: 'tk2', total: 2000, medioPago: 'CREDITO', pagos: [{ ...tarjeta, monto: 2000 }] }),
    v('rec', { jornadaId: 'j-10t', hora: '17:30', ticketId: 'tk2', codigo: 'REC-TARJETA', descripcion: 'Recargo tarjeta', total: 300, medioPago: 'CREDITO', pagos: [{ ...tarjeta, monto: 300 }] }),
    // No son del Macro.
    v('mp', { hora: '12:00', pagos: [{ medio: 'QR', monto: 7000, cuenta: 'mercadoPago' }], total: 7000 }),
    v('ef', { hora: '12:30', medioPago: 'EFECTIVO', total: 5000 }),
    // De antes del 9/12: QR sin cuenta guardada, va a la de Ajustes (Santander).
    v('viejo', { jornadaId: 'j-05', fecha: '2026-12-05', hora: '18:00', total: 4000 }),
  ])

  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 }, acceptDownloads: true }), 'sandra@prueba.test')
  await s.goto(A.URL + '#/caja-grande'); await s.waitForTimeout(2500)
  await s.locator('a', { hasText: 'Ver cobro por cobro, por cuenta' }).click(); await s.waitForTimeout(1500)
  debe(s.url().endsWith('#/cobros-por-cuenta'), 'el botón de la caja grande lleva a la lista')
  await s.locator('#cobros-cuenta').selectOption('cuenta-macro')
  await s.locator('#cobros-mes').fill('2026-12'); await s.waitForTimeout(1500)
  debe((await s.locator('#cobros-desde').inputValue()) === '2026-12-01' && (await s.locator('#cobros-hasta').inputValue()) === '2026-12-31', 'el mes pone del 1 al 31')
  debe((await A.texto(s.locator('[aria-label="Titular"]'))).includes('Titular de Prueba'), 'dice el titular del Macro')
  const lista = s.locator('[aria-label="Cobros en Banco Macro"]')
  const cobros = await lista.locator('[aria-label="Cobro"]').allInnerTexts()
  console.log('Macro:\n  ' + cobros.map((c) => leer(c).replace(/\n/g, ' | ')).join('\n  '))
  debe(cobros.length === 3, `tres cobros en el Macro (${cobros.length})`)
  debe(/10\/12\/2026 10:15 · mañana/.test(cobros[0]) && /\$ ?1\.000/.test(leer(cobros[0])) && cobros[0].includes('QR'), 'el QR, con fecha, hora y turno')
  debe(leer(cobros[1]).includes('$ 2.500') && cobros[1].includes('2 × BOMBILLA') && leer(cobros[1]).includes('del ticket de $ 3.500'), 'el ticket: solo la parte del Macro, y de cuánto era')
  debe(leer(cobros[2]).includes('$ 2.300') && cobros[2].includes('Tarjeta Uno 3 pagos') && cobros[2].includes('tarde') && !cobros[2].includes('Recargo'), 'la tarjeta con su recargo, sin el recargo como producto')
  const total = leer(await A.texto(lista.locator('[aria-label="Total"]')))
  debe(total.includes('3 cobros') && total.includes('$ 5.800'), `el total (${total})`)
  debe(!cobros.join(' ').includes('7.000') && !cobros.join(' ').includes('5.000'), 'ni Mercado Pago ni el efectivo')
  debe(await s.locator('[aria-label="Antes del 9/12"]').isVisible(), 'avisa lo de antes del 9/12')
  debe(await s.locator('[aria-label="Sin cuenta elegida"]').count() === 0, 'en el Macro no hay cobros sin cuenta elegida')
  await s.screenshot({ path: `${CAP}/cobros-por-cuenta.png`, fullPage: true })

  // La lista para Excel.
  const [bajada] = await Promise.all([s.waitForEvent('download'), s.locator('#cobros-csv').click()])
  const ruta = await bajada.path()
  const csv = fs.readFileSync(ruta, 'utf8').replace(/^\ufeff/, '').split('\n')
  console.log('archivo:', bajada.suggestedFilename(), '\n  ' + csv.join('\n  '))
  debe(bajada.suggestedFilename() === 'cobros-banco-macro-2026-12-01-a-2026-12-31.csv', 'el nombre del archivo')
  debe(csv.length === 5 && csv[0].startsWith('fecha;hora;turno;productos'), 'cabecera, tres cobros y el total')
  debe(csv[2].includes(';2500;3500;sí;sí') && csv[4].includes('Total en Banco Macro (Titular de Prueba);;5800'), 'la parte del Macro, el ticket entero y el total')

  // En el Santander, la de Ajustes: el QR de antes del 9/12, marcado.
  await s.locator('#cobros-cuenta').selectOption('banco'); await s.waitForTimeout(1000)
  const santander = await s.locator('[aria-label="Cobros en Banco Santander"] [aria-label="Cobro"]').allInnerTexts()
  console.log('Santander:', santander.map((c) => leer(c).replace(/\n/g, ' | ')))
  debe(santander.length === 1 && santander[0].includes('05/12/2026') && santander[0].includes('SIN CUENTA ELEGIDA'), 'el QR viejo, marcado sin cuenta elegida')
  debe((await s.locator('[aria-label="Sin cuenta elegida"]').innerText()).includes('1 cobro de esta lista no guardó la cuenta'), 'y el aviso lo cuenta')
  debe((await A.texto(s.locator('[aria-label="Titular"]'))).includes('no tiene el titular cargado'), 'sin titular, dice dónde se carga')
  // Del 9/12 en adelante, no avisa lo de antes.
  await s.locator('#cobros-desde').fill('2026-12-09'); await s.waitForTimeout(800)
  debe(await s.locator('[aria-label="Antes del 9/12"]').count() === 0, 'desde el 9/12, sin el aviso de antes')

  // En el celular.
  const c = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  await c.goto(A.URL + '#/cobros-por-cuenta'); await c.waitForTimeout(2500)
  await c.locator('#cobros-cuenta').selectOption('cuenta-macro'); await c.locator('#cobros-mes').fill('2026-12'); await c.waitForTimeout(1200)
  const ancho = await c.evaluate(() => document.documentElement.scrollWidth)
  debe(ancho <= 390, `en el celular no se corre de costado (${ancho})`)
  await c.screenshot({ path: `${CAP}/cobros-por-cuenta-celular.png`, fullPage: true })

  // La empleada no entra.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/cobros-por-cuenta'); await g.waitForTimeout(2500)
  debe(!g.url().endsWith('#/cobros-por-cuenta') && (await g.locator('h2', { hasText: 'Cobros por cuenta' }).count()) === 0, 'la empleada no entra')

  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
