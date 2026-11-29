// COD-011 (28/11): con el control automático compartido, los avisos del
// Panel y del ícono de arriba se siguen poniendo al día solos cuando
// cambia algo en otro aparato, y «Recordar…» los saca en el momento.
// Productos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const prod = (codigo, extra = {}) => ({ id: codigo, codigo, descripcion: `MATE ${codigo}`, proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1.3, precioVenta: 2300, fechaPrecioVenta: hoy, busqueda: `${codigo.toLowerCase()} mate`, stock: 5, activo: true, ...extra })

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  await A.sembrar('productos', [prod('A001'), prod('A002')])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  await p.goto(A.URL + '#/panel'); await p.waitForTimeout(3000)

  const sinPrecio = () => p.locator('main .aviso', { hasText: /no tienen? precio de venta/ })
  const esperar = async (que, cond, ms = 15000) => {
    const t = Date.now()
    while (Date.now() - t < ms) { if (await cond()) return Date.now() - t; await p.waitForTimeout(200) }
    return `NO EN ${ms / 1000} s`
  }
  console.log('al abrir el Panel, aviso de sin precio:', await sinPrecio().count())

  // Otro aparato carga un producto sin precio.
  await A.poner('productos/A003', prod('A003', { precioVenta: null }))
  console.log('otro aparato carga uno sin precio → aparece en el Panel en', await esperar('aparece', async () => (await sinPrecio().count()) > 0), 'ms')
  await p.locator('.campana').click(); await p.waitForTimeout(400)
  console.log('en el ícono de arriba:', (await p.locator('.panel-notificaciones').innerText()).split('\n').filter((l) => /precio/.test(l)).join(' | ') || 'NO ESTÁ')
  await p.locator('.campana').click()
  await p.screenshot({ path: `${CAP}/avisos-al-dia.png` })

  // Le ponen precio desde el otro aparato → se va solo.
  await A.poner('productos/A003', prod('A003', { precioVenta: 2300 }))
  console.log('le ponen precio en el otro aparato → se va del Panel en', await esperar('se va', async () => (await sinPrecio().count()) === 0), 'ms')

  // Otro sin precio, y «Recordar mañana» lo saca en el momento.
  await A.poner('productos/A004', prod('A004', { precioVenta: null }))
  await esperar('aparece', async () => (await sinPrecio().count()) > 0)
  const boton = sinPrecio().locator('button', { hasText: /Recordar/ })
  if (await boton.count()) {
    await boton.click()
    console.log('«Recordar…» → se va en', await esperar('se va', async () => (await sinPrecio().count()) === 0, 5000), 'ms')
  } else {
    console.log('(es urgente: no tiene «Recordar»)')
  }
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
