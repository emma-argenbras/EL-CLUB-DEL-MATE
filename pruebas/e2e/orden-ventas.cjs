// COD-032 (15/12): «Ventas del turno» en orden de hora, la más nueva arriba,
// en la compu y en el celular, con horas viejas en 12 h y un ticket con la
// hora de su primer producto. Las ventas se siembran mezcladas, como las
// traía el aparato. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const v = (id, hora, extra = {}) => ({ id, jornadaId: 'j-hoy', fecha: hoy, hora, codigo: id.toUpperCase(), descripcion: `MATE ${id.toUpperCase()}`, cantidad: 1, precioUnitario: 100, costoUnitario: null, medioPago: 'EFECTIVO', total: 100, vendedor: 'Gabriela', ...extra })
  // Los ids están puestos para que el orden de guardado NO sea el de la hora.
  await A.sembrar('ventas', [
    v('a', '20:11'), v('b', '08:21 p. m.'), v('c', '18:45'), v('d', '20:34'), v('e', '5:24 p. m.'), v('f', '18:00'),
    v('t2', '19:10', { ticketId: 'tk' }), v('t1', '19:05', { ticketId: 'tk' }),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const compu = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  await compu.goto(A.URL + '#/caja'); await compu.waitForTimeout(2500)
  const horas = await compu.locator('.tabla-turno tbody tr td:first-child').allInnerTexts()
  console.log('compu:', horas.join(' · '))
  await compu.locator('.tabla-turno').screenshot({ path: `${CAP}/orden-ventas-compu.png` })
  const celu = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await celu.goto(A.URL + '#/caja'); await celu.waitForTimeout(2500)
  const lista = await celu.locator('.tarjeta', { hasText: 'Ventas del turno' }).locator('li.item').allInnerTexts()
  console.log('celular:', lista.map((t) => (t.match(/\b\d{1,2}:\d{2}\b/) ?? ['?'])[0]).join(' · '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
