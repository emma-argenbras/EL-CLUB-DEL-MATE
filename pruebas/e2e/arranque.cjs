// COD-049 punto 4 / COD-011 (17/12): cuánto tarda en arrancar la app con la
// sesión ya iniciada, y en qué se va el tiempo. Mide, desde que se pide la
// página hasta que se ve la Caja, cuánto está en «Preparando…» (la base del
// aparato y el catálogo) y cuánto en «Verificando tu sesión…» (Firebase Auth
// y el perfil). Tres casos: la compu de la prueba tal cual, con el
// procesador 4 veces más lento, y además con internet lento (300 ms por
// pedido), que es lo más parecido a la PC del local.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')

;(async () => {
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const prods = Array.from({ length: 300 }, (_, i) => ({ id: `P${i}`, codigo: `P${i}`, descripcion: `MATE TITO ${i}`, proveedor: null, proveedorId: null, fechaCompra: null, precioCompra: 100, rentabilidad: 1, precioVenta: 200, fechaPrecioVenta: null, busqueda: `p${i} mate tito`, stock: null, activo: true }))
  await A.sembrar('productos', prods)
  const b = await chromium.launch()
  const ctx = await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } })
  const p = await A.entrar(ctx, 'gabi@prueba.test')

  async function medir(nombre, { cpu = 1, latencia = 0 } = {}) {
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: latencia, downloadThroughput: -1, uploadThroughput: -1 })
    const marcas = await p.evaluate(() => new Promise((listo) => {
      // Se anota cuándo cambia lo que se ve, desde el arranque de la página nueva.
      sessionStorage.setItem('medir', '1')
      listo(null)
    }))
    void marcas
    await p.addInitScript(() => {
      if (!sessionStorage.getItem('medir')) return
      const t0 = performance.now()
      const vistos = {}
      const mirar = () => {
        const txt = document.body ? document.body.innerText : ''
        const ahora = Math.round(performance.now() - t0)
        if (txt.includes('Preparando') && vistos.preparando === undefined) vistos.preparando = ahora
        if (txt.includes('Verificando tu sesión') && vistos.verificando === undefined) vistos.verificando = ahora
        if (document.querySelector('main.contenido') && vistos.app === undefined) vistos.app = ahora
        window.__arranque = vistos
        if (vistos.app === undefined) requestAnimationFrame(mirar)
      }
      requestAnimationFrame(mirar)
    })
    const t = Date.now()
    await p.reload()
    await p.locator('main.contenido').waitFor({ timeout: 60000 })
    const total = Date.now() - t
    const v = await p.evaluate(() => window.__arranque || {})
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    const verif = v.verificando !== undefined && v.app !== undefined ? v.app - v.verificando : null
    console.log(`${nombre}: hasta ver la app ${total} ms · «Preparando» desde ${v.preparando ?? '-'} ms · «Verificando tu sesión» desde ${v.verificando ?? '-'} ms, ${verif ?? '-'} ms en pantalla`)
  }

  await medir('compu de la prueba')
  await medir('procesador 4× más lento', { cpu: 4 })
  await medir('procesador 4× más lento e internet lento (300 ms)', { cpu: 4, latencia: 300 })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
