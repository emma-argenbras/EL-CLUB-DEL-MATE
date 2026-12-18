// COD-061 (18/12): el aguinaldo y los extras van aparte del sueldo. Un
// aguinaldo cargado como sueldo (como pasó) baja lo que se le debe: la app
// pregunta «¿Es aguinaldo?» a quien está al mando, y al confirmar va aparte,
// con su motivo en el historial. Al cargar un gasto que dice «SAC», «¿Qué es?»
// viene en Aguinaldo. «Mi sueldo» lo muestra aparte. Montos inventados. Las
// fechas son de diciembre de 2026: los números que imprime dependen de hoy.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const uidE = await A.crearUsuario('emma@prueba.test')
  const uidS = await A.crearUsuario('sandra@prueba.test')
  const uidG = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${uidE}`, { id: uidE, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.poner(`usuarios/${uidS}`, { id: uidS, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  await A.poner(`usuarios/${uidG}`, { id: uidG, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.sembrar('sueldos', [
    { id: uidG, nombre: 'Gabriela', acuerdos: [{ desde: '2026-12', monto: 1000, cada: 'mes', anotadoEl: 1, por: 'emma@prueba.test' }], actualizadoEn: 1, forma: 2 },
  ])
  const pago = (id, fecha, concepto, monto, persona) => ({ id, fecha, tipo: 'GASTO_CAJA_GRANDE', concepto, monto, categoria: 'SUELDOS', cuenta: 'banco', jornadaId: null, esVariable: false, persona })
  await A.sembrar('movimientos', [
    pago('g1', '2026-12-05', 'SUELDO GABI', 300, uidG),
    // Cargado como sueldo, sin decir qué es: hoy baja lo que se le debe.
    pago('g2', '2026-12-18', 'aguinaldo Gabi', 500, uidG),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }

  // Sandra, de encargada.
  const s = await A.entrar(await b.newContext(base), 'sandra@prueba.test')
  const preguntas = []
  s.on('dialog', (d) => { preguntas.push(d.message()); void d.accept() })
  await s.goto(A.URL + '#/sueldos'); await s.waitForTimeout(4000)
  const deuda = s.locator('[aria-label="Lo que se debe a hoy"]')
  const tarjeta = s.locator('[aria-label="Sueldo de Gabriela"]')
  console.log('antes, lo que se debe:', (await A.texto(deuda).catch(() => '(no está)')).split(' | ').slice(0, 3).join(' | '))
  console.log('antes, la tarjeta:', (await A.texto(tarjeta).catch(() => '(no está)')).split(' | ').slice(0, 8).join(' | '))

  const boton = s.locator('button', { hasText: '¿Es aguinaldo?' })
  console.log('botones «¿Es aguinaldo?»:', await boton.count())
  await boton.first().click(); await s.waitForTimeout(2500)
  console.log('pregunta:', (preguntas.at(-1) ?? '(sin pregunta)').split('\n')[0])
  const g2 = (await A.listar('movimientos')).find((m) => m.id === 'g2')
  console.log('en el servidor, qué es:', g2?.tipoSueldo, '· categoría:', g2?.categoria)
  const historial = (await A.listar('historial')).filter((h) => h.clave === 'g2' && h.campo === 'tipoSueldo')
  console.log('historial:', historial.map((h) => h.motivo).join(' / '))
  await s.waitForTimeout(1000)
  console.log('después, lo que se debe:', (await A.texto(deuda).catch(() => '(no está)')).split(' | ').slice(0, 3).join(' | '))
  console.log('después, la tarjeta:', await A.texto(tarjeta).catch(() => '(no está)'))
  console.log('botones «¿Es aguinaldo?» después:', await boton.count())
  await tarjeta.screenshot({ path: `${CAP}/aguinaldo-sueldos.png` }).catch(() => {})

  // Cargar un gasto que dice «SAC»: «¿Qué es?» viene en Aguinaldo.
  await s.goto(A.URL + '#/gastos'); await s.waitForTimeout(2500)
  await s.locator('button', { hasText: '+ Cargar gasto' }).first().click()
  await s.locator('#g-cuenta').selectOption('banco').catch(() => {})
  await s.locator('#g-monto').fill('200')
  await s.locator('#g-concepto').fill('SAC Gabi resto')
  await s.locator('#g-cat').selectOption('SUELDOS')
  await s.locator('#g-persona').selectOption(uidG)
  console.log('¿qué es? propuesto:', await s.locator('#g-que-es').inputValue(), '·', await s.locator('#g-que-es').locator('xpath=..').locator('p').innerText())
  await s.locator('button', { hasText: 'Guardar' }).last().click(); await s.waitForTimeout(2500)
  const nuevo = (await A.listar('movimientos')).find((m) => m.concepto === 'SAC Gabi resto')
  console.log('el nuevo en el servidor:', nuevo?.categoria, nuevo?.tipoSueldo, nuevo?.persona === uidG ? 'de Gabriela' : '(otra persona)')

  // «Mi sueldo» de Gabriela.
  const g = await A.entrar(await b.newContext(base), 'gabi@prueba.test')
  await g.goto(A.URL + '#/mi-sueldo'); await g.waitForTimeout(4000)
  console.log('mi sueldo (Gabriela):', await A.texto(g.locator('[aria-label="Mi sueldo del mes"]')).catch(() => '(no está)'))
  console.log('lo que le deben a hoy:', (await A.texto(g.locator('[aria-label="Lo que te deben a hoy"]')).catch(() => '(no está)')).split(' | ').slice(0, 2).join(' | '))

  // En la Caja, Gabriela retira del cajón algo que dice «aguinaldo»: viene en Aguinaldo.
  const hoy = A.dia(0)
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(3000)
  await g.locator('button.pestana', { hasText: 'Egresos' }).click(); await g.waitForTimeout(500)
  await g.locator('#concepto').fill('aguinaldo del cajón')
  await g.locator('#monto-egreso').fill('40')
  await g.locator('#cat-egreso').selectOption('SUELDOS'); await g.waitForTimeout(300)
  console.log('caja, ¿qué es?:', await g.locator('#que-es-egreso').inputValue(), '· de quién:', await g.locator('#persona-egreso option:checked').innerText())
  await g.locator('button.boton-principal', { hasText: 'Registrar egreso' }).click(); await g.waitForTimeout(2500)
  // Y uno que no dice nada: sueldo, sin campo.
  await g.locator('#concepto').fill('semana')
  await g.locator('#monto-egreso').fill('60')
  await g.locator('#cat-egreso').selectOption('SUELDOS'); await g.waitForTimeout(300)
  console.log('caja, ¿qué es? (semana):', await g.locator('#que-es-egreso').inputValue())
  await g.locator('button.boton-principal', { hasText: 'Registrar egreso' }).click(); await g.waitForTimeout(2500)
  const movs = await A.listar('movimientos')
  for (const c of ['aguinaldo del cajón', 'semana']) {
    const m = movs.find((x) => x.concepto === c)
    console.log(`caja, «${c}» en el servidor:`, m?.tipo, m?.categoria, m?.tipoSueldo ?? '(sin qué es: sueldo)', m?.persona === uidG ? 'de Gabriela' : '(otra persona)')
  }
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
