// COD-033 (15/12): ver y corregir un ingreso de mercadería. La encargada
// abre el detalle desde «Cuentas corrientes», lo corrige (llegaron 12 y no
// 10 de uno, el otro venía más caro) y después saca un producto que ya se
// vendió: avisa el stock negativo y guarda igual. Se mira qué quedó en el
// servidor. Proveedor, productos y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const prod = (codigo, desc, costo, stock) => ({ id: codigo, codigo, descripcion: desc, proveedor: 'TITO MATES', proveedorId: 'tito', fechaCompra: '2026-12-10', precioCompra: costo, rentabilidad: 1.5, precioVenta: 1000, fechaPrecioVenta: '2026-12-01', busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock, activo: true })

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  await A.sembrar('proveedores', [{ id: 'tito', nombre: 'TITO MATES', activo: true, contacto: null, notas: null, alias: [] }])
  // Ya se vendieron 3 del MATE UNO y 2 de la BOMBILLA.
  await A.sembrar('productos', [prod('U1', 'MATE UNO', 100, 7), prod('B1', 'BOMBILLA', 200, 3)])
  await A.sembrar('movimientosProveedor', [{
    id: 'compra-1', proveedorId: 'tito', tipo: 'compra', fecha: '2026-12-10', monto: 2000, medioPago: null,
    items: [
      { codigo: 'U1', descripcion: 'MATE UNO', cantidad: 10, costoUnitario: 100, costoConFlete: null },
      { codigo: 'B1', descripcion: 'BOMBILLA', cantidad: 5, costoUnitario: 200, costoConFlete: null },
    ],
    flete: null, comprobante: 'R-77', notas: null, creadoEn: Date.now() - 86400000,
  }])

  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }), 'sandra@prueba.test')
  const preguntas = []
  p.on('dialog', async (d) => { preguntas.push(d.message()); await d.accept() })

  await p.goto(A.URL + '#/cuentas-corrientes'); await p.waitForTimeout(2500)
  const tarjeta = p.locator('.tarjeta', { hasText: 'Ingresos de mercadería recientes' })
  console.log('renglones en la lista:', await tarjeta.locator('.ingreso-reciente').count())
  await tarjeta.locator('button', { hasText: 'Ver detalle' }).click(); await p.waitForTimeout(400)
  console.log('detalle:', (await tarjeta.locator('.detalle-ingreso').innerText()).replace(/\s+/g, ' '))
  await tarjeta.screenshot({ path: `${CAP}/corregir-ingreso-detalle.png` })

  await tarjeta.locator('a', { hasText: 'Corregir' }).click(); await p.waitForTimeout(2000)
  console.log('título:', await p.locator('h2').first().innerText())
  console.log('proveedor fijo:', await p.locator('#ing-proveedor').isDisabled())
  console.log('cargado:', await p.locator('#ing-cant-0').inputValue(), await p.locator('#ing-cant-1').inputValue(), await p.locator('#ing-comprobante').inputValue())
  await p.locator('#ing-cant-0').fill('12')
  await p.locator('#ing-costo-1').fill('')
  await p.locator('#ing-costo-1').fill('220')
  await p.locator('button', { hasText: 'Guardar la corrección' }).click(); await p.waitForTimeout(500)
  console.log('sin motivo:', await p.locator('.aviso-error').innerText())
  await p.locator('#ing-motivo').fill('llegaron 12 mates, y la bombilla aumentó')
  await p.screenshot({ path: `${CAP}/corregir-ingreso-form.png`, fullPage: true })
  await p.locator('button', { hasText: 'Guardar la corrección' }).click(); await p.waitForTimeout(2000)
  console.log('pregunta 1:', JSON.stringify(preguntas.at(-1)))
  console.log('listo:', (await p.locator('[aria-label="Corrección guardada"]').innerText()).replace(/\s+/g, ' '))
  await p.waitForTimeout(2500)
  const ver = async () => {
    const pr = await A.listar('productos')
    const c = (await A.listar('movimientosProveedor'))[0]
    return `stock U1 ${pr.find((x) => x.id === 'U1').stock}, B1 ${pr.find((x) => x.id === 'B1').stock} · costo U1 ${pr.find((x) => x.id === 'U1').precioCompra}, B1 ${pr.find((x) => x.id === 'B1').precioCompra} · compra ${c.monto} · ${c.items.map((i) => `${i.codigo} ${i.cantidad}×${i.costoUnitario}`).join(', ')}`
  }
  console.log('servidor 1:', await ver())

  // Ahora saca la bombilla: ya se vendió parte, el stock queda negativo.
  await p.goto(A.URL + '#/cuentas-corrientes'); await p.waitForTimeout(1500)
  await p.locator('.tarjeta', { hasText: 'Ingresos de mercadería recientes' }).locator('a', { hasText: 'Corregir' }).click(); await p.waitForTimeout(2000)
  await p.locator('button[aria-label="Sacar BOMBILLA"]').click(); await p.waitForTimeout(300)
  await p.locator('#ing-motivo').fill('la bombilla era de otro proveedor')
  await p.locator('button', { hasText: 'Guardar la corrección' }).click(); await p.waitForTimeout(2000)
  console.log('pregunta 2:', JSON.stringify(preguntas.at(-1)))
  await p.waitForTimeout(2500)
  console.log('servidor 2:', await ver())

  // Y en la lista de Cuentas corrientes la compra ya dice el monto nuevo.
  await p.goto(A.URL + '#/cuentas-corrientes'); await p.waitForTimeout(2000)
  console.log('lista:', (await p.locator('.tarjeta', { hasText: 'Ingresos de mercadería recientes' }).locator('.ingreso-reciente').first().innerText()).replace(/\s+/g, ' '))
  const h = (await A.listar('historial')).filter((x) => x.tabla === 'productos' && x.clave === 'B1')
  console.log('historial B1:', h.map((x) => `${x.campo} ${x.valorAnterior}→${x.valorNuevo}`).join(' · '))
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
