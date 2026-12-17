// COD-049 punto 3 (17/12): un turno que no llegó al servidor, pero ya hay
// otro de esa fecha y horario allá. Un dueño ve «Pasar estas ventas al turno
// que ya está en el servidor», que pregunta con cuántas y qué cambia en el
// cierre; las ventas y los egresos pasan a ese turno, con su motivo en el
// historial. La encargada no ve el botón. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const fecha = A.dia(3)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('jornadas', [{ id: 'j-servidor', fecha, turno: 'T', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '16:30', horaCierre: '20:30', arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 3 }, monedas: 0 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const venta = (id, jornadaId, total) => ({ id, jornadaId, fecha, hora: '17:30', codigo: 'A', descripcion: 'MATE TITO', cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: 'Gabriela' })
  await A.sembrar('ventas', [venta('v1', 'colgado', 1500), venta('v2', 'colgado', 500), venta('v3', 'j-servidor', 700)])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }

  // La encargada ve el turno, pero no el botón.
  const s = await A.entrar(await b.newContext(base), 'sandra@prueba.test')
  await s.goto(A.URL + '#/turnos'); await s.waitForTimeout(4000)
  const tarjetaS = s.locator('[aria-label="Turnos que no llegaron al servidor"]')
  console.log('encargada: tarjeta', await tarjetaS.count(), '· botón', await tarjetaS.locator('button', { hasText: 'al turno que ya está en el servidor' }).count())

  // El dueño lo pasa.
  const e = await A.entrar(await b.newContext(base), 'emma@prueba.test')
  e.on('dialog', (d) => { console.log('PREGUNTA:', d.message().replace(/\n+/g, ' / ')); void d.accept() })
  await e.goto(A.URL + '#/turnos'); await e.waitForTimeout(4000)
  const tarjeta = e.locator('[aria-label="Turnos que no llegaron al servidor"]')
  console.log('tarjeta:', (await A.texto(tarjeta)).slice(0, 400))
  await tarjeta.screenshot({ path: `${CAP}/pasar-al-turno-antes.png` })
  await tarjeta.locator('button', { hasText: 'al turno que ya está en el servidor' }).click(); await e.waitForTimeout(2500)
  console.log('mensaje:', await tarjeta.locator('.aviso-ok').innerText().catch(() => '(sin mensaje)'))
  await e.waitForTimeout(2000)
  console.log('en el servidor:', (await A.listar('ventas')).map((v) => `${v.id}→${v.jornadaId}`).sort().join(' '))
  const historial = (await A.listar('historial')).filter((h) => h.campo === 'jornadaId')
  console.log('historial:', historial.length, 'renglones ·', [...new Set(historial.map((h) => h.motivo))].join(' / '))
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
