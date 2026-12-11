// COD-029, primera parte (11/12): «Registrar pago» no viene con ninguna
// cuenta elegida; con un turno abierto, el cajón aparece primero, y el pago
// con plata del cajón se descuenta del turno. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('proveedores', [{ id: 'alfa', nombre: 'ALFA MATES', activo: true, contacto: null, notas: null, alias: [] }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Sandra', cajaInicial: 5000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 5 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  await p.goto(A.URL + '#/proveedores?ver=alfa&cuenta=1'); await p.waitForTimeout(2500)
  await p.locator('button', { hasText: '+ Registrar pago' }).click(); await p.waitForTimeout(300)
  const origen = p.locator('#p-origen')
  console.log('viene elegida:', JSON.stringify(await origen.inputValue()), '· opciones:', (await origen.locator('option').allInnerTexts()).join(', '))
  console.log('texto de abajo:', await A.texto(origen.locator('xpath=following-sibling::p')))
  const monto = p.locator('#p-monto-pago')
  await monto.click(); await monto.fill('1500'); await p.locator('#p-notas-pago').click()
  await p.locator('button', { hasText: 'Guardar pago' }).click(); await p.waitForTimeout(300)
  console.log('sin elegir:', await A.texto(p.locator('.aviso-error').first()))
  await origen.selectOption('cajon')
  console.log('con el cajón:', await A.texto(origen.locator('xpath=following-sibling::p')))
  await p.locator('.tarjeta', { hasText: 'Registrar pago' }).last().screenshot({ path: `${CAP}/pago-proveedor.png` })
  await p.locator('button', { hasText: 'Guardar pago' }).click()
  for (let i = 0; i < 30 && (await A.listar('movimientos')).length === 0; i++) await p.waitForTimeout(500)
  const [gasto] = await A.listar('movimientos')
  const [pago] = (await A.listar('movimientosProveedor')).filter((m) => m.tipo === 'pago')
  console.log('gasto en el servidor:', JSON.stringify({ tipo: gasto?.tipo, cuenta: gasto?.cuenta, jornadaId: gasto?.jornadaId, categoria: gasto?.categoria }), '· pago enganchado:', pago?.movimientoGastoId === gasto?.id)
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2000)
  console.log('en la Caja:', (await p.locator('.fila', { hasText: 'Efectivo esperado' }).first().innerText()).replace(/\n/g, ' '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
