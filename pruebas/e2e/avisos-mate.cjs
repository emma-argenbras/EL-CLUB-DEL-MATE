// COD-006 (28/11): el mate de arriba con «Por resolver» y «Resueltas», y los
// avisos que no se iban: la diferencia con visto bueno y el sueldo pagado
// del cajón. Con el dueño y con la empleada. Datos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, extra = {}) => ({ id: codigo, codigo, descripcion: `MATE ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1.3, precioVenta: 2300, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate`, stock: 5, activo: true, ...extra })
const turno = (id, fecha, sobra, vistoBueno) => ({
  id, fecha, turno: 'M', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: '13:00',
  arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 10 + sobra / 1000 }, monedas: 0 },
  notaCierre: null, solicitudCierre: null, notas: null,
  cierreAutorizado: vistoBueno ? { por: 'emma@prueba.test', porNombre: 'Emmanuel', cuando: Date.now() - 3600_000, comentario: null } : null,
})

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.sembrar('productos', [prod('M001'), prod('M002', { precioVenta: null })])
  // Dos cierres con diferencia este mes: uno con el visto bueno del dueño.
  await A.sembrar('jornadas', [turno('j-a', A.dia(10), 2000, true), turno('j-b', A.dia(9), -3000, false)])
  // El sueldo: el mes pasado de la caja grande, este mes del cajón del turno.
  await A.sembrar('movimientos', [
    { id: 'm-ant', fecha: '2026-10-15', tipo: 'GASTO_CAJA_GRANDE', concepto: 'Sueldo', monto: 1000, categoria: 'SUELDOS', jornadaId: null, esVariable: false },
    { id: 'm-hoy', fecha: A.dia(9), tipo: 'EGRESO_CAJA', concepto: 'Sueldo', monto: 1000, categoria: 'SUELDOS', jornadaId: 'j-b', esVariable: false },
  ])
  const b = await chromium.launch()
  const compu = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }

  const abrir = async (p) => { await p.locator('.campana').click(); await p.waitForTimeout(400) }
  const pestana = async (p, nombre) => { await p.locator('.panel-notificaciones [role="tab"]', { hasText: nombre }).click(); await p.waitForTimeout(300) }
  const lineas = async (p) => (await p.locator('.panel-notificaciones').innerText()).split('\n').map((l) => l.trim()).filter(Boolean)

  console.log('\n===== Emmanuel, dueño =====')
  const p = await A.entrar(await b.newContext(compu), 'emma@prueba.test')
  await p.goto(A.URL + '#/panel'); await p.waitForTimeout(3000)
  const tabla = (t) => p.evaluate((t) => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => r(g.result) } }), t)
  console.log('en el aparato: turnos', JSON.stringify((await tabla('jornadas')).map((j) => [j.id, j.fecha, j.estado, j.arqueoCierre, !!j.cierreAutorizado])))
  console.log('  movimientos', JSON.stringify((await tabla('movimientos')).map((m) => [m.id, m.fecha, m.tipo, m.categoria, m.jornadaId])))
  console.log('ícono:', JSON.stringify(await p.locator('.campana').innerText()), '· aria:', await p.locator('.campana').getAttribute('aria-label'))
  await abrir(p)
  const por = await lineas(p)
  console.log('Por resolver:', por.join(' | '))
  console.log('  ¿diferencias dos veces?', por.filter((l) => /cierres? con diferencia/.test(l)).length, '· ¿sueldo como faltante?', por.some((l) => /gasto habitual/.test(l)))
  await pestana(p, 'Resueltas')
  console.log('Resueltas:', (await lineas(p)).join(' | '))
  await p.screenshot({ path: `${CAP}/mate-dueno-resueltas.png` })

  // Le ponen precio al que no tenía, desde otro aparato: pasa a Resueltas.
  await A.poner('productos/M002', prod('M002', { precioVenta: 2300 }))
  await p.waitForTimeout(3000)
  await pestana(p, 'Por resolver')
  console.log('después de ponerle precio, Por resolver:', (await lineas(p)).filter((l) => /precio/.test(l)).join(' | ') || '(ya no está el de sin precio)')
  await pestana(p, 'Resueltas')
  console.log('Resueltas:', (await lineas(p)).join(' | '))
  await p.screenshot({ path: `${CAP}/mate-dueno-resuelto-recien.png` })

  console.log('\n===== Gabriela, empleada =====')
  const g = await A.entrar(await b.newContext(compu), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(3000)
  await abrir(g)
  console.log('Por resolver:', (await lineas(g)).join(' | '))
  await pestana(g, 'Resueltas')
  const res = await lineas(g)
  console.log('Resueltas:', res.join(' | '))
  console.log('  ¿ve algo de un dueño (precio, gastos)?', res.some((l) => /precio|gasto/.test(l)))
  await g.screenshot({ path: `${CAP}/mate-empleada.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
