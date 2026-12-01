// COD-003 (30/11): los tres turnos que no llegaron, como estaban de verdad.
// En el servidor están a medias: un documento con su id y algunos campos
// (el conteo y la hora del cierre, o el pedido de cierre pendiente) y sin
// la fecha ni el horario. El historial no tiene su «creó». Y el aparato del
// dueño tiene copias viejas de ventas de turnos que no existen: la lista
// tiene que salir del servidor, no de ahí. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

const arq = (billetes, monedas = 0) => ({ billetes, monedas })
const total = (a) => (a ? Object.entries(a.billetes).reduce((s, [d, n]) => s + Number(d) * n, a.monedas) : null)
const C02T = arq({ 10000: 3 }), C03M = arq({ 10000: 3, 1000: 4 }), C03T = arq({ 10000: 4 }, 50), C04M = arq({ 10000: 2, 1000: 5 }), C04T = arq({ 10000: 2, 2000: 1 })
const turno = (id, fecha, t, abre, cierra) => ({ id, fecha, turno: t, estado: 'cerrado', vendedor: 'Sandra', cajaInicial: total(abre), horaApertura: t === 'M' ? '09:00' : '16:00', horaCierre: t === 'M' ? '13:00' : '20:00', arqueoApertura: abre, arqueoCierre: cierra, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
const venta = (id, jornadaId, fecha, total, medioPago = 'EFECTIVO', hora = '10:00') => ({ id, jornadaId, fecha, hora, codigo: 'TM015', descripcion: 'MATE', cantidad: 1, precioUnitario: total, costoUnitario: 1000, medioPago, total, vendedor: 'Gabriela', creadoEn: Date.parse(`${fecha}T12:00:00-03:00`) })

;(async () => {
  const uid = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${uid}`, { id: uid, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('jornadas', [turno('02T', '2026-11-02', 'T', arq({ 10000: 2 }), C02T), turno('04M', '2026-11-04', 'M', C03T, C04M), turno('05M', '2026-11-05', 'M', C04T, C04T)])
  // Los tres, a medias: sin id adentro, sin fecha y sin horario.
  // Las horas como están en el servidor (1/12, COD-019): en 12 horas, con
  // los espacios que pone toLocaleTimeString.
  await A.poner('jornadas/3fbc0d84', { arqueoCierre: C03M, horaCierre: '11:53\u202fa.\u00a0m.' })
  await A.poner('jornadas/a75ebe2e', { solicitudCierre: { arqueo: C03T, motivo: 'FALTA DE TIEMPO', por: 'gabi@prueba.test', porNombre: 'Gabriela', cuando: new Date('2026-11-04T09:10:00-03:00').getTime(), estado: 'pendiente' } })
  await A.poner('jornadas/bf387987', { arqueoCierre: C04T, horaCierre: '06:41\u202fp.\u00a0m.' })
  await A.sembrar('ventas', [
    { ...venta('v1', '3fbc0d84', '2026-11-03', 5000, 'EFECTIVO', '11:36 a. m.'), creadoEn: Date.parse('2026-11-03T11:36:00-03:00') },
    { ...venta('v2', '3fbc0d84', '2026-11-03', 2000, 'TRANSFERENCIA', '11:37 a. m.'), creadoEn: Date.parse('2026-11-03T11:37:00-03:00') },
    // La tarde del 03/11, cargada desde el cuaderno a la mañana siguiente (COD-020).
    { ...venta('v3', 'a75ebe2e', '2026-11-03', 6000, 'EFECTIVO', '09:06 a. m.'), creadoEn: Date.parse('2026-11-04T09:06:00-03:00') },
    { ...venta('v4', 'bf387987', '2026-11-04', 3000, 'EFECTIVO', '06:02 p. m.'), creadoEn: Date.parse('2026-11-04T18:02:00-03:00') },
    venta('v5', '04M', '2026-11-04', 9000),
    // Una venta que quedó de un turno que se borró a propósito (COD-019).
    venta('v6', 'borrado-20', '2026-10-20', 4000, 'EFECTIVO', '05:10 p. m.'),
  ])
  // Su constancia, con el nombre como lo guarda el servidor (la barra escapada).
  await A.poner('borrados/jornadas%252Fborrado-20', { id: 'jornadas/borrado-20', tabla: 'jornadas', clave: 'borrado-20', cuando: Date.now(), quien: 'emma@prueba.test', motivo: 'Turno repetido' })
  await A.sembrar('movimientos', [{ id: 'e1', fecha: '2026-11-03', tipo: 'EGRESO_CAJA', concepto: 'Bolsas', monto: 1000, categoria: 'OTROS', jornadaId: '3fbc0d84', esVariable: true }])

  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  const p = await A.entrar(ctx, 'emma@prueba.test')
  const preguntas = []
  p.on('dialog', async (d) => { preguntas.push(d.message()); await d.accept() })
  await p.goto(A.URL + '#/'); await p.waitForTimeout(3500)

  // Copias viejas en este aparato: ventas de turnos que no existen en
  // ningún lado. Directo en la base del navegador, sin pasar por la app.
  await p.evaluate(() => new Promise((listo) => {
    const q = indexedDB.open('el-club-del-mate')
    q.onsuccess = () => {
      const tx = q.result.transaction('ventas', 'readwrite')
      for (let i = 0; i < 5; i++) tx.objectStore('ventas').put({ id: `copia-${i}`, jornadaId: `turno-viejo-${i}`, fecha: '2026-10-2' + i, hora: '10:00', codigo: 'TM015', descripcion: 'MATE', cantidad: 1, precioUnitario: 100, costoUnitario: null, medioPago: 'EFECTIVO', total: 100, vendedor: 'Otro' })
      tx.oncomplete = () => listo()
    }
  }))

  console.log('\n===== Turnos del día: la lista sale del servidor =====')
  await p.goto(A.URL + '#/turnos'); await p.waitForTimeout(4000)
  const tarjeta = p.locator('section[aria-label="Turnos que no llegaron al servidor"]')
  console.log(await A.texto(tarjeta))
  console.log('¿Aparece el turno borrado a propósito (20/10)?', /20\/10/.test(await tarjeta.innerText()) ? 'SÍ (mal)' : 'no')
  console.log('¿Aparecen las copias viejas del aparato?', /turno-viejo|Otro/.test(await tarjeta.innerText()) ? 'SÍ (mal)' : 'no')
  await p.screenshot({ path: `${CAP}/turnos-a-medias-antes.png`, fullPage: true })

  await tarjeta.locator('button', { hasText: /^Rearmar/ }).click(); await p.waitForTimeout(3500)
  console.log('\nPREGUNTA:\n' + preguntas.join('\n---\n'))
  console.log('\nMENSAJE:', await A.texto(tarjeta.locator('.aviso').first()))
  await p.screenshot({ path: `${CAP}/turnos-a-medias-despues.png`, fullPage: true })

  console.log('\n===== En el servidor =====')
  const js = await A.listar('jornadas')
  for (const id of ['3fbc0d84', 'a75ebe2e', 'bf387987']) {
    const j = js.find((x) => x.id === id)
    console.log(id, j ? `${j.fecha} ${j.turno} ${j.estado} abrió ${j.cajaInicial} cerró ${total(j.arqueoCierre)} ${j.horaApertura}-${j.horaCierre} pedido ${j.solicitudCierre ? `${j.solicitudCierre.estado} ${total(j.solicitudCierre.arqueo)}` : '-'} visto bueno ${JSON.stringify(j.cierreAutorizado)}` : 'NO ESTÁ (o sigue a medias)')
  }
  const altas = (await A.listar('historial')).filter((x) => x.quien === 'emma@prueba.test' && x.tabla === 'jornadas')
  console.log('HISTORIAL nuevo:', altas.map((x) => `${x.accion} ${x.clave} «${x.motivo}»`).join(' ; '))
  console.log('VENTAS en el servidor:', (await A.listar('ventas')).length, '(las copias viejas no tienen que haber subido)')

  console.log('\n===== Caja: el pedido de cierre para autorizar =====')
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(2500)
  const pedidos = p.locator('.tarjeta', { hasText: /espera(n)? que autorices/ }).first()
  console.log((await pedidos.count()) ? (await A.texto(pedidos)).slice(0, 400) : '(no aparece el pedido)')
  await p.screenshot({ path: `${CAP}/turnos-a-medias-caja.png`, fullPage: true })
  await p.goto(A.URL + '#/turnos'); await p.waitForTimeout(3000)
  console.log('¿Sigue la tarjeta al volver?', (await tarjeta.count()) ? await A.texto(tarjeta) : 'no')
  const rechazos = await A.listar('rechazos')
  console.log('\nRECHAZOS anotados en el servidor:', rechazos.length)
  for (const r of rechazos) console.log('  ', JSON.stringify(r).slice(0, 400))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
