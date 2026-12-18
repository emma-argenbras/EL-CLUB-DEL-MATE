// COD-052 (17/12): el pase de COD-049 se corrió sobre ventas que ya estaban
// en el turno del servidor (alguien las había vuelto a cargar). Ahora la
// tarjeta avisa que parecen copias, la pregunta del pase lo dice primero, y
// hay «Son copias: no pasarlas». Un pase ya hecho se deshace desde «Ventas
// pasadas al turno del servidor», sin reabrir el turno ni tocar su hora de
// cierre. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const fecha = A.dia(3)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const servidor = { id: 'j-servidor', fecha, turno: 'T', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '16:30', horaCierre: '20:30', arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 3 }, monedas: 0 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }
  await A.sembrar('jornadas', [servidor])
  const venta = (id, jornadaId, codigo, total, hora) => ({ id, jornadaId, fecha, hora, codigo, descripcion: `MATE TITO ${codigo}`, cantidad: 1, precioUnitario: total, costoUnitario: null, medioPago: 'EFECTIVO', total, vendedor: 'Gabriela' })
  // Las dos del turno que no llegó, y las mismas cargadas de nuevo en el del servidor.
  await A.sembrar('ventas', [
    venta('v1', 'colgado', 'A', 1500, '17:36'), venta('v2', 'colgado', 'B', 500, '17:36'),
    venta('c1', 'j-servidor', 'A', 1500, '20:15'), venta('c2', 'j-servidor', 'B', 500, '20:15'),
  ])
  const b = await chromium.launch()
  const e = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }), 'emma@prueba.test')
  const preguntas = []
  e.on('dialog', (d) => { preguntas.push(d.message()); void d.accept() })
  const abrir = async () => { await e.goto(A.URL + '#/turnos'); await e.reload(); await e.waitForTimeout(4500) }
  const tarjeta = e.locator('[aria-label="Turnos que no llegaron al servidor"]')
  const pases = e.locator('[aria-label="Pases de ventas hechos"]')
  const donde = async () => (await A.listar('ventas')).map((v) => `${v.id}→${v.jornadaId}`).sort().join(' ')

  // 1) La tarjeta avisa, y la pregunta del pase lo dice primero.
  await abrir()
  console.log('aviso:', await tarjeta.locator('[aria-label="Parecen copias"]').innerText().catch(() => '(no avisa)'))
  console.log('botones:', (await tarjeta.locator('button').allInnerTexts()).join(' | '))
  await tarjeta.screenshot({ path: `${CAP}/copias-del-pase.png` })

  // 2) Como pasó el 17/12: se pasan igual. Queda el pase para deshacer.
  await tarjeta.locator('button', { hasText: 'al turno que ya está en el servidor' }).click(); await e.waitForTimeout(2500)
  console.log('pregunta del pase:', preguntas.at(-1).split('\n')[0])
  await e.waitForTimeout(1500)
  console.log('después del pase:', await donde())
  console.log('pases hechos, sin salir de la pantalla:', await A.texto(pases).catch(() => '(no aparece)'))
  await abrir()
  console.log('pases hechos, al volver a abrir:', await A.texto(pases).catch(() => '(no aparece)'))
  await pases.screenshot({ path: `${CAP}/copias-pases-hechos.png` })

  // 3) Deshacer el pase.
  await pases.locator('button', { hasText: 'Deshacer este pase' }).click(); await e.waitForTimeout(2500)
  console.log('pregunta de deshacer:', preguntas.at(-1).replace(/\n+/g, ' / ').slice(0, 260))
  console.log('mensaje:', await pases.locator('.aviso').innerText().catch(() => '(sin mensaje)'))
  await e.waitForTimeout(1500)
  console.log('después de deshacer:', await donde())
  const turno = (await A.listar('jornadas')).find((j) => j.id === 'j-servidor')
  console.log('turno del servidor:', turno.estado, turno.horaCierre, turno.horaCierre === servidor.horaCierre && turno.estado === servidor.estado ? '(igual que antes)' : '(CAMBIÓ)')
  const vuelta = (await A.listar('historial')).filter((h) => h.campo === 'jornadaId' && /^Se deshace el pase/.test(h.motivo ?? ''))
  console.log('historial de deshacer:', vuelta.length, 'renglones')

  // 4) Vuelve a la lista, con el aviso: «Son copias: no pasarlas».
  await abrir()
  console.log('vuelve a la lista:', await tarjeta.locator('[aria-label="Parecen copias"]').count(), '· pases hechos:', await pases.count())
  await tarjeta.locator('button', { hasText: 'Son copias: no pasarlas' }).click(); await e.waitForTimeout(2500)
  console.log('pregunta de copias:', preguntas.at(-1).split('\n\n')[1])
  console.log('mensaje:', await tarjeta.locator('.aviso-ok').innerText().catch(() => '(sin mensaje)'))
  await e.waitForTimeout(2000)
  console.log('constancia:', JSON.stringify((await A.listar('borrados')).map((x) => [x.id, x.motivo])))
  console.log('ventas, sin tocar:', await donde())
  await abrir()
  console.log('al volver a abrir, en la lista:', await tarjeta.count())
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
