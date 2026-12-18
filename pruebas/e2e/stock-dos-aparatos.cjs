// COD-054 (18/12): el stock como diferencia. Dos aparatos venden el mismo
// producto: uno sin conexión vende 1, el otro vende 2, y cuando el primero
// vuelve el servidor tiene que quedar con 3 menos (antes ganaba el último
// que subía: quedaba con 1 o con 2 menos). Después los dos venden a la vez.
// Y lo que se escribe a mano en Productos sigue yendo como número. Montos
// inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const hoy = A.dia(0)

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('productos', [{ id: 'M1', codigo: 'M1', descripcion: 'MATE TITO M1', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 500, rentabilidad: 1, precioVenta: 1500, fechaPrecioVenta: hoy, busqueda: 'm1 mate tito m1', stock: 10, activo: true }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }
  const stockEnElServidor = async () => (await A.listar('productos')).find((p) => p.codigo === 'M1').stock
  const esperar = async (cond) => { for (let i = 0; i < 40 && !(await cond()); i++) await new Promise((r) => setTimeout(r, 500)) }
  const vender = async (p, cantidad) => {
    const q = p.locator('input[placeholder="Código o nombre del producto…"]').first()
    await q.fill('M1'); await p.waitForTimeout(400); await q.press('Enter'); await p.waitForTimeout(600)
    await p.locator('#cant').fill(String(cantidad))
    await p.waitForTimeout(200)
    await p.locator('button.boton-principal', { hasText: 'Agregar' }).click(); await p.waitForTimeout(800)
  }

  const ctxA = await b.newContext(base)
  const a = await A.entrar(ctxA, 'gabi@prueba.test')
  a.on('dialog', (d) => void d.accept())
  await a.goto(A.URL + '#/caja'); await a.waitForTimeout(3000)
  const s = await A.entrar(await b.newContext(base), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(3000)

  // 1) A sin conexión vende 1; S vende 2; A vuelve.
  await ctxA.setOffline(true); await a.waitForTimeout(500)
  await vender(a, 1)
  await vender(s, 2)
  await esperar(async () => (await stockEnElServidor()) === 8)
  console.log('con A sin conexión, el servidor:', await stockEnElServidor())
  await ctxA.setOffline(false)
  await esperar(async () => (await stockEnElServidor()) === 7)
  console.log('A volvió, el servidor:', await stockEnElServidor(), '(tiene que ser 7)')
  await a.waitForTimeout(2500)
  const stockEnLaPantalla = async (p) => {
    const q = p.locator('input[placeholder="Código o nombre del producto…"]').first()
    await q.fill('M1'); await p.waitForTimeout(700)
    const t = await p.locator('body').innerText()
    await q.fill('')
    return (t.match(/stock (-?\d+)/) || [])[1]
  }
  console.log('en A:', await stockEnLaPantalla(a), '· en S:', await stockEnLaPantalla(s))

  // 2) Los dos a la vez.
  await Promise.all([vender(a, 1), vender(s, 1)])
  await esperar(async () => (await stockEnElServidor()) === 5)
  console.log('los dos a la vez, el servidor:', await stockEnElServidor(), '(tiene que ser 5)')
  console.log('ventas en el servidor:', (await A.listar('ventas')).length, '(tienen que ser 4)')

  // 3) A mano en Productos (la encargada cuenta y pone 20): va como número.
  await s.goto(A.URL + '#/productos'); await s.waitForTimeout(2500)
  console.log('historial del stock:', (await A.listar('historial')).filter((h) => h.clave === 'M1' && h.campo === 'stock').map((h) => `${h.valorAnterior}→${h.valorNuevo}`).join(' '))
  await b.close()
})().catch((err) => { console.error('FALLO:', err); process.exit(1) })
