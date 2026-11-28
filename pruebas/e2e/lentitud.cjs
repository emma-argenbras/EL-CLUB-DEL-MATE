// La app con el usuario de la empleada, con una base del tamaño de la del
// local (28/11, COD-011). Gabi está en la Caja buscando productos mientras
// otro aparato vende (llegan cambios del servidor), con la CPU frenada 6
// veces (una PC común). Mide el tiempo que el navegador queda trabado
// (tareas largas) y cuánto tarda en aparecer cada búsqueda.
// Productos, ventas y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const hoy = A.dia(0), mes = hoy.slice(0, 7)
const TIPOS = ['IMPERIAL', 'TORPEDO', 'CAMIONERO', 'CRIOLLO', 'URUGUAYO', 'PORONGO', 'GALLETA', 'BOMBILLA', 'TERMO', 'YERBERA']
const MATERIALES = ['ALPACA', 'CALABAZA', 'ACERO', 'MADERA', 'VIDRIO', 'CERAMICA', 'CUERO', 'SILICONA', 'ALGARROBO', 'PLASTICO']

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true })
  const productos = [], jornadas = [], ventas = [], movimientos = [], compras = []
  for (let i = 1; i <= 1400; i++) {
    const codigo = `C${String(i).padStart(4, '0')}`
    const desc = `${TIPOS[i % 10]} ${MATERIALES[Math.floor(i / 10) % 10]} ${i}`
    productos.push({ id: codigo, codigo, descripcion: desc, proveedor: `PROV ${i % 40}`, proveedorId: `prov-${i % 40}`, fechaCompra: i % 3 ? hoy : '2025-06-01', precioCompra: 1000 + i, rentabilidad: 1.3, precioVenta: i % 50 ? 2300 + i : null, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: i % 30 ? 5 : 0, activo: true })
  }
  const proveedores = Array.from({ length: 40 }, (_, i) => ({ id: `prov-${i}`, nombre: `PROV ${i}`, activo: true, contacto: null, notas: null, alias: [] }))
  // Ocho meses de turnos, dos por día, y las ventas de este mes.
  const inicio = new Date(Date.now() - 3 * 3600 * 1000 - 240 * 86400000)
  for (let d = 0; d < 240; d++) {
    const f = new Date(inicio.getTime() + d * 86400000).toISOString().slice(0, 10)
    if (f >= hoy) break
    for (const t of ['M', 'T']) jornadas.push({ id: `j-${f}-${t}`, fecha: f, turno: t, estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: '13:00', arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 10 }, monedas: 0 }, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
  }
  const turnoHoy = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  jornadas.push({ id: 'j-hoy', fecha: hoy, turno: turnoHoy, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null })
  let n = 0
  for (const j of jornadas.filter((x) => x.fecha.startsWith(mes))) {
    for (let k = 0; k < 20; k++) {
      const p = productos[(n * 7) % 1400]
      ventas.push({ id: `v${n++}`, jornadaId: j.id, fecha: j.fecha, hora: '10:00', codigo: p.codigo, descripcion: p.descripcion, cantidad: 1, precioUnitario: 2500, costoUnitario: 1000, medioPago: k % 3 ? 'EFECTIVO' : 'TRANSFERENCIA', total: 2500, vendedor: 'Gabriela' })
    }
    movimientos.push({ id: `m${n}`, fecha: j.fecha, tipo: 'EGRESO_CAJA', concepto: 'Bolsas', monto: 500, categoria: 'OTROS', jornadaId: j.id, esVariable: true })
  }
  // Ventas de meses anteriores y un historial como el de verdad: cada venta y
  // cada cambio deja renglones, y nunca se borran (HISTORIAL=n para cambiar cuántos).
  const viejas = Number(process.env.VIEJAS ?? 2000)
  for (let i = 0; i < viejas; i++) {
    const j = jornadas[i % Math.max(1, jornadas.length - 60)]
    ventas.push({ id: `vv${i}`, jornadaId: j.id, fecha: j.fecha, hora: '10:00', codigo: 'C0001', descripcion: 'X', cantidad: 1, precioUnitario: 2500, costoUnitario: 1000, medioPago: 'EFECTIVO', total: 2500, vendedor: 'Gabriela' })
  }
  const historial = []
  const cuantosRenglones = Number(process.env.HISTORIAL ?? 6000)
  for (let i = 0; i < cuantosRenglones; i++) historial.push({ id: `h${i}`, tabla: 'productos', clave: productos[i % 1400].codigo, accion: 'edito', queEs: productos[i % 1400].descripcion, campo: 'stock', valorAnterior: 5, valorNuevo: 4, quien: 'gabi@prueba.test', quienNombre: 'Gabriela', quienRol: 'empleado', cuando: Date.now() - (cuantosRenglones - i) * 60000, motivo: null })
  for (let i = 0; i < 400; i++) compras.push({ id: `c${i}`, proveedorId: `prov-${i % 40}`, tipo: i % 2 ? 'compra' : 'pago', monto: 10000, fecha: hoy, concepto: 'x' })
  for (const [col, docs] of [['productos', productos], ['proveedores', proveedores], ['jornadas', jornadas], ['ventas', ventas], ['movimientos', movimientos], ['movimientosProveedor', compras], ['historial', historial]]) await A.sembrar(col, docs)
  console.log(`BASE: ${productos.length} productos, ${jornadas.length} turnos, ${ventas.length} ventas (${ventas.length - viejas} del mes), ${movimientos.length} movimientos, ${compras.length} compras y pagos, ${historial.length} renglones de historial`)

  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  // Las tareas largas desde que arranca cada página, para medir también
  // el momento de abrir la app.
  await ctx.addInitScript(() => {
    window.__desdeElArranque = []
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__desdeElArranque.push(e.duration) }).observe({ type: 'longtask', buffered: true }) } catch {}
  })
  const tIngreso = Date.now()
  // Mientras entra, cada 15 s: qué dice la pantalla y cuánto bajó.
  let entrando = true
  const contar = async (pg) => pg.evaluate(() => new Promise((r) => {
    const q = indexedDB.open('el-club-del-mate')
    q.onsuccess = () => {
      const dbx = q.result; const ts = [...dbx.objectStoreNames].filter((t) => ['productos', 'ventas', 'jornadas', 'historial', 'usuarios'].includes(t))
      const tx = dbx.transaction(ts); const out = {}; let n = 0
      for (const t of ts) { const c = tx.objectStore(t).count(); c.onsuccess = () => { out[t] = c.result; if (++n === ts.length) { dbx.close(); r(out) } } }
    }
    q.onerror = () => r({})
  })).catch(() => ({}))
  const vigia = (async () => {
    while (entrando) {
      await new Promise((r) => setTimeout(r, 15000))
      const pg = ctx.pages()[0]
      if (!entrando || !pg) break
      const texto = await pg.evaluate(() => document.body.innerText.slice(0, 80).replace(/\s+/g, ' ')).catch(() => '?')
      console.log(`  entrando ${Math.round((Date.now() - tIngreso) / 1000)} s: «${texto}» ${JSON.stringify(await contar(pg))}`)
    }
  })()
  const p = await A.entrar(ctx, 'gabi@prueba.test', 'clave123', 300000).finally(() => { entrando = false })
  await vigia
  console.log(`PRIMER INGRESO: ${Math.round((Date.now() - tIngreso) / 1000) - 6} s hasta ver la app (aparato nuevo, sin datos)`)
  const cuantas = () => p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const c = q.result.transaction('ventas').objectStore('ventas').count(); c.onsuccess = () => r(c.result) } }))
  for (let i = 0; i < 240 && (await cuantas()) < ventas.length; i++) await p.waitForTimeout(1000)
  // Y que haya terminado de bajar el historial.
  const renglones = () => p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const c = q.result.transaction('historial').objectStore('historial').count(); c.onsuccess = () => r(c.result) } }))
  for (let i = 0; i < 240 && (await renglones()) < historial.length; i++) await p.waitForTimeout(1000)
  console.log('renglones de historial en el aparato:', await renglones())
  await p.waitForTimeout(5000)
  console.log('ventas en el aparato:', await cuantas())
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(4000)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  const entrada = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await entrada.waitFor({ timeout: 30000 })

  // VOLVER A ABRIR LA APP en la misma PC, que ya tiene todo guardado:
  // lo de todos los días (a la mañana, o cuando la app se actualiza).
  const reabrir = Date.now()
  await p.reload()
  await p.locator('main.contenido').waitFor({ timeout: 300000 })
  const hastaVerla = Date.now() - reabrir
  await p.goto(A.URL + '#/caja')
  await entrada.waitFor({ timeout: 120000 })
  // Y cuánto tarda en poder buscar de verdad: tipear y ver la lista.
  await entrada.click(); await entrada.pressSequentially('torpedo alpaca', { delay: 110 })
  const tecla = Date.now()
  for (let i = 0; i < 6000; i++) {
    const ok = await p.evaluate(() => [...document.querySelectorAll('.sugerencias .sugerencia')].some((x) => /torpedo/i.test(x.textContent)))
    if (ok) break
    await p.waitForTimeout(10)
  }
  const primeraBusqueda = Date.now() - tecla
  // Sesenta segundos desde que se abrió: lo que trabó en ese rato.
  await p.waitForTimeout(Math.max(0, 60000 - (Date.now() - reabrir)))
  const alAbrir = await p.evaluate(() => window.__desdeElArranque)
  const totalAlAbrir = alAbrir.reduce((s, x) => s + x, 0)
  console.log(`AL VOLVER A ABRIR (PC que ya tiene todo, CPU frenada 6 veces):`)
  console.log(`  ${Math.round(hastaVerla / 1000)} s hasta ver la app; primera búsqueda ${primeraBusqueda} ms después de la última tecla`)
  console.log(`  tiempo trabado en el primer minuto: ${Math.round(totalAlAbrir)} ms en ${alAbrir.length} tareas; la más larga ${Math.round(Math.max(0, ...alAbrir))} ms`)

  // Lo de todos los días con la app abierta: desde acá se cuentan de nuevo
  // las tareas largas.
  await p.waitForTimeout(5000)
  await p.evaluate(() => {
    window.__largas = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push(e.duration) }).observe({ type: 'longtask', buffered: false })
  })
  // Lo que baja del servidor en la ventana (la escucha de Firestore).
  await cdp.send('Network.enable')
  let bajado = 0, respuestas = 0
  cdp.on('Network.dataReceived', (e) => { bajado += e.dataLength })
  cdp.on('Network.responseReceived', () => { respuestas++ })
  // Lo que pide la app: si vuelve a pedir una tabla entera (addTarget),
  // el servidor se la manda de nuevo.
  let pedidos = 0, agregaTabla = 0, sacaTabla = 0
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!/Listen|Write/.test(e.request.url)) return
    pedidos++
    const cuerpo = decodeURIComponent(e.request.postData ?? '')
    agregaTabla += (cuerpo.match(/addTarget/g) ?? []).length
    sacaTabla += (cuerpo.match(/removeTarget/g) ?? []).length
  })
  // PERFIL=1: un perfil de CPU de la ventana, para ver qué se lleva el tiempo.
  if (process.env.PERFIL) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start') }
  const t0 = Date.now()
  const esperas = []
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    // Otro aparato vende: la venta y el stock llegan por el servidor.
    const prod = productos[(vuelta * 37) % 1400]
    await A.poner(`ventas/otra-${vuelta}`, { id: `otra-${vuelta}`, jornadaId: 'j-hoy', fecha: hoy, hora: '11:00', codigo: prod.codigo, descripcion: prod.descripcion, cantidad: 1, precioUnitario: 2500, costoUnitario: 1000, medioPago: 'EFECTIVO', total: 2500, vendedor: 'Sandra' })
    await A.poner(`productos/${prod.codigo}`, { ...prod, stock: 4 - (vuelta % 3) })
    await A.poner(`historial/otra-h-${vuelta}`, { id: `otra-h-${vuelta}`, tabla: 'productos', clave: prod.codigo, accion: 'edito', queEs: prod.descripcion, campo: 'stock', valorAnterior: 5, valorNuevo: 4, quien: 'sandra@prueba.test', quienNombre: 'Sandra', quienRol: 'encargado', cuando: Date.now(), motivo: null })
    // Y Gabi busca, como una persona.
    const que = `${TIPOS[vuelta % 10].toLowerCase()} ${MATERIALES[(vuelta * 3) % 10].toLowerCase()}`
    await entrada.fill(''); await entrada.click()
    await entrada.pressSequentially(que, { delay: 110 })
    const tecleado = Date.now()
    const partes = que.split(' ')
    let listo = 0
    for (let i = 0; i < 1500 && !listo; i++) {
      const ok = await p.evaluate((partes) => {
        const caja = document.querySelector('.sugerencias')
        if (!caja) return false
        const items = [...caja.querySelectorAll('.sugerencia')].map((x) => x.textContent.toLowerCase())
        return items.length > 0 && items.every((t) => partes.every((pa) => t.includes(pa)))
      }, partes)
      if (ok) listo = Date.now(); else await p.waitForTimeout(10)
    }
    esperas.push(listo - tecleado)
    await p.waitForTimeout(1500)
  }
  await p.waitForTimeout(4000)
  const largas = await p.evaluate(() => window.__largas)
  const total = largas.reduce((s, x) => s + x, 0)
  console.log(`VENTANA de ${Math.round((Date.now() - t0) / 1000)} s con 8 ventas de otro aparato y 8 búsquedas:`)
  console.log(`  tiempo trabado (tareas largas): ${Math.round(total)} ms en ${largas.length} tareas; la más larga ${Math.round(Math.max(0, ...largas))} ms`)
  console.log(`  búsqueda: ${esperas.join(', ')} ms después de la última tecla (peor ${Math.max(...esperas)} ms)`)
  console.log(`  bajó del servidor: ${Math.round(bajado / 1024)} KB en ${respuestas} respuestas`)
  console.log(`  la app pidió: ${pedidos} pedidos a la escucha, ${agregaTabla} veces «escuchá esta tabla», ${sacaTabla} «dejá de escucharla»`)
  if (process.env.PERFIL) {
    const { profile } = await cdp.send('Profiler.stop')
    const porId = new Map(profile.nodes.map((n) => [n.id, n]))
    const propio = new Map()
    profile.samples.forEach((id, i) => propio.set(id, (propio.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)))
    const porFuncion = new Map()
    for (const [id, us] of propio) {
      const f = porId.get(id).callFrame
      const clave = `${f.functionName || '(anónima)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`
      porFuncion.set(clave, (porFuncion.get(clave) ?? 0) + us)
    }
    console.log('PERFIL, tiempo propio por función (ms):')
    for (const [k, us] of [...porFuncion].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${Math.round(us / 1000)}\t${k}`)
    // Y por pila: quién llama a lo más caro.
    const padre = new Map()
    for (const n of profile.nodes) for (const c of n.children ?? []) padre.set(c, n.id)
    const total = new Map()
    for (const [id, us] of propio) {
      let actual = id; const vistos = new Set()
      while (actual) { const f = porId.get(actual).callFrame; const k = `${f.functionName || '(anónima)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; if (!vistos.has(k)) { total.set(k, (total.get(k) ?? 0) + us); vistos.add(k) } actual = padre.get(actual) }
    }
    console.log('PERFIL, tiempo total (con lo que llama) por función (ms):')
    for (const [k, us] of [...total].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\(root\)|^\(program\)|^\(idle\)/.test(k)).slice(0, 30)) console.log(`  ${Math.round(us / 1000)}\t${k}`)
  }
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
