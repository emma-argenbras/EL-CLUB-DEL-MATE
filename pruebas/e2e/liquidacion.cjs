// COD-012 (8/12): el precio de liquidación. La dueña lo pone en la ficha,
// la Caja lo cobra con el de lista tachado y la venta queda marcada; una
// empleada carga stock de un producto en liquidación sin que se la borre ni
// se la rechace el servidor (con las reglas de firestore.rules); Reportes
// lo muestra; y «Sacar la liquidación» vuelve al precio de lista.
// Precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)
const enDiez = A.dia(-10)

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  await A.sembrar('productos', [
    { id: 'M1', codigo: 'M1', descripcion: 'MATE DE PRUEBA M1', proveedor: null, proveedorId: null, fechaCompra: hoy, precioCompra: 1000, rentabilidad: 1, precioVenta: 2000, fechaPrecioVenta: hoy, busqueda: 'm1 mate de prueba m1', stock: 5, activo: true },
  ])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 10000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 10 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const abrirFicha = async (p) => {
    await p.goto(A.URL + '#/productos'); await p.waitForTimeout(1500)
    await p.locator('input[placeholder="Buscar por código o nombre…"]').fill('M1'); await p.waitForTimeout(600)
    await p.locator('main li.item').first().click(); await p.waitForTimeout(800)
    // En la compu se abre la ficha y hay que tocar «Editar»; en el celular, el formulario directo.
    if (!(await p.locator('#p-stock').count())) { await p.locator('button', { hasText: 'Editar' }).first().click(); await p.waitForTimeout(800) }
  }
  const servidor = async () => { const d = await A.leer('productos/M1'); return `liquidación ${d.precioLiquidacion ?? '—'} hasta ${d.liquidacionHasta ?? '—'} · stock ${d.stock}` }

  // 1) La dueña la pone.
  const e = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'emma@prueba.test')
  e.on('dialog', (d) => void d.accept())
  await abrirFicha(e)
  await e.locator('#p-liquidacion').fill('2500')
  await e.locator('button', { hasText: /^Guardar$/ }).click(); await e.waitForTimeout(500)
  console.log('con 2500 (más que la lista):', await A.texto(e.locator('.aviso-error').first()))
  await e.locator('#p-liquidacion').fill('1500')
  await e.locator('#p-liquidacion-hasta').fill(enDiez)
  await e.locator('[aria-label="Liquidación"]').screenshot({ path: `${CAP}/liquidacion-ficha.png` })
  await e.locator('button', { hasText: /^Guardar$/ }).click()
  // Lo que tarda en llegar al servidor depende del emulador: se espera hasta 15 s.
  for (let i = 0; i < 30 && !(await A.leer('productos/M1')).precioLiquidacion; i++) await e.waitForTimeout(500)
  console.log('en el servidor:', await servidor())
  // En la compu, al guardar vuelve a la ficha del producto: tiene que mostrar la liquidación.
  console.log('en la ficha:', await A.texto(e.locator('[aria-label="En liquidación"]')), '· historial:', (await e.locator('main').innerText()).split(/HISTORIAL/i).pop().split('\n').filter(Boolean).slice(0, 2).join(' / '))
  await e.screenshot({ path: `${CAP}/liquidacion-ficha-compu.png` })
  await e.goto(A.URL + '#/panel'); await e.waitForTimeout(500)
  await e.goto(A.URL + '#/productos'); await e.waitForTimeout(1500)
  console.log('botón del filtro:', await A.texto(e.locator('button', { hasText: 'En liquidación' })))
  await e.locator('button', { hasText: 'En liquidación' }).click(); await e.waitForTimeout(800)
  console.log('filtrados:', (await e.locator('main li.item').allInnerTexts()).map((t) => t.replace(/\n+/g, ' ')).join(' || '))
  await e.screenshot({ path: `${CAP}/liquidacion-productos.png` })

  // 2) La empleada vende en el celular.
  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 390, height: 844 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/caja'); await g.waitForTimeout(2000)
  const buscador = g.locator('input[placeholder="Código o nombre del producto…"]').first()
  await buscador.fill('M1'); await g.waitForTimeout(500)
  console.log('\nen el buscador:', await A.texto(g.locator('.sugerencia').first()))
  await buscador.press('Enter'); await g.waitForTimeout(500)
  console.log('precio puesto:', await g.locator('#precio').inputValue(), '·', await A.texto(g.locator('[aria-label="En liquidación"]')))
  await g.screenshot({ path: `${CAP}/liquidacion-caja-celular.png` })
  await g.locator('button.boton-principal', { hasText: /^Agregar/ }).click(); await g.waitForTimeout(2000)
  const venta = (await A.listar('ventas')).find((v) => v.codigo === 'M1')
  console.log('venta en el servidor:', JSON.stringify({ precioUnitario: venta?.precioUnitario, liquidacion: venta?.liquidacion, precioLista: venta?.precioLista }))
  console.log('en Ventas del turno:', (await g.locator('li.item', { hasText: 'MATE DE PRUEBA M1' }).first().innerText()).replace(/\n+/g, ' '))

  // 3) La empleada carga stock: no se borra la liquidación ni se rechaza.
  await abrirFicha(g)
  console.log('\nla empleada ve:', await A.texto(g.locator('.aviso-ojo', { hasText: 'En liquidación' })), '· campo de liquidación:', await g.locator('#p-liquidacion').count())
  await g.locator('#p-stock').fill('3')
  await g.locator('button', { hasText: /^Guardar$/ }).click(); await g.waitForTimeout(2500)
  console.log('en el servidor:', await servidor(), '· rechazos:', (await A.listar('rechazos')).length)

  // 4) Reportes, y sacarla.
  await e.goto(A.URL + '#/reportes'); await e.waitForTimeout(2000)
  console.log('\nReportes:', await A.texto(e.locator('[aria-label="Vendido en liquidación"]')))
  await abrirFicha(e)
  await e.locator('button', { hasText: 'Sacar la liquidación' }).click()
  await e.locator('button', { hasText: /^Guardar$/ }).click(); await e.waitForTimeout(2000)
  console.log('sacada, en el servidor:', await servidor())
  await e.goto(A.URL + '#/caja'); await e.waitForTimeout(2000)
  const b2 = e.locator('input[placeholder="Código o nombre del producto…"]').first()
  await b2.fill('M1'); await e.waitForTimeout(500)
  console.log('en el buscador de la Caja:', await A.texto(e.locator('.sugerencia').first()))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
