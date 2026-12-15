// COD-031 (15/12): un pago por transferencia cargado desde Caja → Egresos.
// Gabi carga un egreso del cajón y su semana pagada desde Mercado Pago: el
// pago queda aparte en la lista, como gasto de esa cuenta, y el efectivo
// esperado del cajón solo descuenta lo del cajón. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.poner('configuracion/cuentas', {
    id: 'cuentas',
    lista: [{ id: 'c-macro', nombre: 'Banco Macro', tipo: 'banco', titular: null, activa: true }],
  })
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  await A.sembrar('ventas', [{ id: 'v1', jornadaId: 'j-hoy', fecha: hoy, hora: '10:00', codigo: 'M1', descripcion: 'MATE M1', cantidad: 1, precioUnitario: 5000, costoUnitario: null, medioPago: 'EFECTIVO', total: 5000, vendedor: 'Gabriela' }])

  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const p = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2500)
  const esperado = async () => (await p.locator('.fila', { hasText: 'Efectivo esperado en caja' }).locator('.fila-valor').innerText()).replace(/\s/g, ' ')
  console.log('esperado al empezar:', await esperado())
  await p.locator('button.pestana', { hasText: 'Egresos' }).click(); await p.waitForTimeout(500)

  // Un egreso del cajón, como siempre.
  await p.locator('#concepto').fill('Bolsas')
  await p.locator('#monto-egreso').fill('500')
  await p.locator('button.boton-principal', { hasText: 'Registrar egreso' }).click(); await p.waitForTimeout(1200)
  console.log('esperado con el egreso del cajón:', await esperado())

  // El pago por transferencia.
  await p.locator('#tipo-egreso').selectOption('TRANSFERENCIA'); await p.waitForTimeout(300)
  const opciones = await p.locator('#cuenta-egreso option').allInnerTexts()
  console.log('cuentas que ofrece:', opciones.join(' · '))
  await p.locator('#monto-egreso').fill('7000')
  await p.locator('#cat-egreso').selectOption('SUELDOS'); await p.waitForTimeout(300)
  console.log('de quién (viene elegida):', await p.locator('#persona-egreso option:checked').innerText())
  await p.locator('button.boton-principal', { hasText: 'Registrar pago por transferencia' }).click(); await p.waitForTimeout(600)
  console.log('sin cuenta:', await p.locator('.aviso-error').innerText())
  await p.locator('#cuenta-egreso').selectOption({ label: 'Mercado Pago' })
  await p.screenshot({ path: `${CAP}/pago-transferencia-form.png`, fullPage: true })
  await p.locator('button.boton-principal', { hasText: 'Registrar pago por transferencia' }).click(); await p.waitForTimeout(1500)

  console.log('esperado con el pago por transferencia:', await esperado())
  const lista = p.locator('.tarjeta', { hasText: 'Egresos del turno' })
  console.log('lista:', (await lista.innerText()).replace(/\s+/g, ' '))
  await lista.screenshot({ path: `${CAP}/pago-transferencia-lista.png` })
  await p.waitForTimeout(2500)
  const movs = await A.listar('movimientos')
  for (const m of movs) console.log('guardado:', JSON.stringify([m.concepto, m.monto, m.tipo, m.cuenta ?? null, m.jornadaId, m.categoria, m.persona === gabi ? 'Gabriela' : m.persona ?? null]))

  // El cierre no lo descuenta: pasa al cierre y lo que se ve abajo, después de contar.
  await p.locator('button.pestana', { hasText: 'Cierre' }).click(); await p.waitForTimeout(500)
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
