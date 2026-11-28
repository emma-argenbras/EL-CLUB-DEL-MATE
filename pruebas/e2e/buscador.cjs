// El buscador de la Caja con un catálogo como el del local (28/11, pedido de
// Sandra: en la PC del local tarda mucho). 1.400 productos, la empleada, la
// CPU frenada 6 veces (una PC común) y se escribe como una persona. Mide
// cuánto tarda en aparecer el resultado después de la última tecla.
// Productos y precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const TIPOS = ['IMPERIAL', 'TORPEDO', 'CAMIONERO', 'CRIOLLO', 'URUGUAYO', 'PORONGO', 'GALLETA', 'BOMBILLA', 'TERMO', 'YERBERA']
const MATERIALES = ['ALPACA', 'CALABAZA', 'ACERO', 'MADERA', 'VIDRIO', 'CERAMICA', 'CUERO', 'SILICONA', 'ALGARROBO', 'PLASTICO']
const COLORES = ['NEGRO', 'MARRON', 'BLANCO', 'ROJO', 'AZUL', 'VERDE', 'NATURAL']

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true })
  const productos = []
  for (let i = 1; i <= 1400; i++) {
    const codigo = `C${String(i).padStart(4, '0')}`
    const desc = `${TIPOS[i % 10]} ${MATERIALES[Math.floor(i / 10) % 10]} ${COLORES[i % 7]} ${i}`
    productos.push({ id: codigo, codigo, descripcion: desc, proveedor: 'PROV', proveedorId: null, fechaCompra: hoy, precioCompra: 1000 + i, rentabilidad: 1.3, precioVenta: 2300 + i, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: 5, activo: true, notas: 'Un texto de ficha como los de verdad, para que cada producto pese lo que pesa.' })
  }
  await A.sembrar('productos', productos)
  const ahora = new Date(Date.now() - 3 * 3600 * 1000)
  const turno = ahora.getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 1000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 1 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])

  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  const p = await A.entrar(ctx, 'gabi@prueba.test')
  // Que estén los 1.400 en el aparato antes de medir.
  const cuantos = () => p.evaluate(() => new Promise((r) => { const q = indexedDB.open('el-club-del-mate'); q.onsuccess = () => { const c = q.result.transaction('productos').objectStore('productos').count(); c.onsuccess = () => r(c.result) } }))
  for (let i = 0; i < 60 && (await cuantos()) < 1400; i++) await p.waitForTimeout(1000)
  console.log('productos en el aparato:', await cuantos())
  await p.goto(A.URL + '#/caja'); await p.waitForTimeout(3000)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  const entrada = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  await entrada.waitFor({ timeout: 30000 })

  const medir = async (que, esperado, retraso) => {
    await entrada.fill(''); await p.waitForTimeout(800)
    await entrada.click()
    const t0 = Date.now()
    await entrada.pressSequentially(que, { delay: retraso })
    const tecleado = Date.now()
    // Listo = la lista corresponde a lo escrito: cada sugerencia tiene todas
    // las palabras (o dice «Sin resultados»), no lo de una tecla anterior.
    const partes = que.toLowerCase().split(/\s+/)
    let listo = 0
    for (let i = 0; i < 1200 && !listo; i++) {
      const estado = await p.evaluate((partes) => {
        const caja = document.querySelector('.sugerencias')
        if (!caja) return 'nada'
        if (caja.textContent.includes('Sin resultados')) return 'sin'
        const items = [...caja.querySelectorAll('.sugerencia')].map((x) => x.textContent.toLowerCase())
        return items.length && items.every((t) => partes.every((pa) => t.includes(pa))) ? 'ok' : 'viejo'
      }, partes)
      if ((estado === 'ok' && esperado !== 'Sin resultados') || (estado === 'sin' && esperado === 'Sin resultados')) listo = Date.now()
      else await p.waitForTimeout(10)
    }
    const primero = (await p.locator('.sugerencias .sugerencia .item-titulo').first().innerText().catch(() => '—'))
    console.log(`«${que}» (${que.length} teclas, una cada ${retraso} ms): escribir ${tecleado - t0} ms · el resultado aparece ${listo - tecleado} ms después de la última tecla · primero: ${primero}`)
    return listo - tecleado
  }
  const tiempos = []
  tiempos.push(await medir('C0777', 'C0777', 120))
  tiempos.push(await medir('torpedo alpaca negro', 'TORPEDO ALPACA NEGRO', 120))
  tiempos.push(await medir('algarrobo verde 12', 'ALGARROBO VERDE', 120))
  tiempos.push(await medir('zzz no existe', 'Sin resultados', 120))
  tiempos.push(await medir('camionero', 'CAMIONERO', 60))
  console.log('PEOR espera después de la última tecla:', Math.max(...tiempos), 'ms')
  // Y que se siga eligiendo como siempre: el código exacto, con Enter.
  await entrada.fill(''); await entrada.pressSequentially('c0777', { delay: 80 }); await p.waitForTimeout(300)
  await entrada.press('Enter'); await p.waitForTimeout(1000)
  console.log('con Enter quedó elegido:', (await p.locator('main .item-titulo').first().innerText().catch(() => '—')), '·', (await p.locator('main .item-sub').first().innerText().catch(() => '—')))
  await p.screenshot({ path: `${CAP}/buscador-caja.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
