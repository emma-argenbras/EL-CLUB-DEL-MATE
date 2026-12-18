// COD-056 (18/12): lo que se le debe a cada una a hoy. Arriba de Sueldos,
// por persona, «A hoy se le debe» con el detalle por mes; en el mes en curso,
// lo que falta partido en «a hoy» y «de los sábados que vienen»; un pago que
// nombra otro mes ofrece «¿Es de noviembre?» a quien está al mando; y «Mi
// sueldo» muestra lo mismo para quien entra. Montos inventados. Las fechas son
// de octubre a diciembre de 2026: los números que imprime dependen de hoy.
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
    { id: uidS, nombre: 'Sandra', acuerdos: [{ desde: '2026-10-01', monto: 100, cada: 'semana', anotadoEl: 1, por: 'emma@prueba.test' }], actualizadoEn: 1, forma: 2 },
    { id: uidG, nombre: 'Gabriela', acuerdos: [{ desde: '2026-11', monto: 1000, cada: 'mes', anotadoEl: 1, por: 'emma@prueba.test' }], actualizadoEn: 1, forma: 2 },
  ])
  const pago = (id, fecha, concepto, monto, persona) => ({ id, fecha, tipo: 'GASTO_CAJA_GRANDE', concepto, monto, categoria: 'SUELDOS', cuenta: 'cajaGrande', jornadaId: null, esVariable: false, persona })
  await A.sembrar('movimientos', [
    pago('s1', '2026-10-31', 'SUELDO SANDRA', 500, uidS),
    pago('s2', '2026-11-28', 'SUELDO SANDRA', 300, uidS),
    pago('s3', '2026-12-14', 'EXTRACCION SALDO SUELDO SANDRA NOVIEMBRE', 100, uidS),
    pago('s4', '2026-12-05', 'SEMANA SANDRA', 50, uidS),
    pago('g1', '2026-11-30', 'SUELDO GABI', 1000, uidG),
    pago('g2', '2026-12-10', 'ADELANTO GABI', 600, uidG),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }
  const e = await A.entrar(await b.newContext(base), 'emma@prueba.test')
  const preguntas = []
  e.on('dialog', (d) => { preguntas.push(d.message()); void d.accept() })
  await e.goto(A.URL + '#/sueldos'); await e.waitForTimeout(4000)
  const deuda = e.locator('[aria-label="Lo que se debe a hoy"]')
  await deuda.locator('summary').first().click().catch(() => {})
  await deuda.locator('summary').nth(1).click().catch(() => {})
  console.log('lo que se debe:', await A.texto(deuda).catch(() => '(no está)'))
  await deuda.screenshot({ path: `${CAP}/deuda-sueldos.png` }).catch(() => {})
  console.log('mes en curso partido:', await e.locator('[aria-label="Falta pagar de Sandra, partido"]').innerText().catch(() => '(no está)'))

  const boton = e.locator('button', { hasText: '¿Es de noviembre?' })
  console.log('botones «¿Es de noviembre?»:', await boton.count())
  // El pago está en diciembre: se ve en el mes en curso.
  await boton.first().click(); await e.waitForTimeout(2500)
  console.log('pregunta:', (preguntas.at(-1) ?? '(sin pregunta)').split('\n')[0])
  const s3 = (await A.listar('movimientos')).find((m) => m.id === 's3')
  console.log('en el servidor, el pago ahora cuenta para:', s3?.periodoSueldo)
  const historial = (await A.listar('historial')).filter((h) => h.clave === 's3' && h.campo === 'periodoSueldo')
  console.log('historial:', historial.map((h) => h.motivo).join(' / '))
  await e.waitForTimeout(1000)
  console.log('después:', await A.texto(deuda).catch(() => '(no está)'))

  // Mi sueldo de Gabriela.
  const g = await A.entrar(await b.newContext(base), 'gabi@prueba.test')
  await g.goto(A.URL + '#/mi-sueldo'); await g.waitForTimeout(4000)
  console.log('mi sueldo (Gabriela):', await A.texto(g.locator('[aria-label="Lo que te deben a hoy"]')).catch(() => '(no está)'))
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
