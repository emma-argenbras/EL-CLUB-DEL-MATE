// COD-045 (17/12): un ingreso con fecha vieja no pisa el costo de hoy; un
// producto bonificado no queda con costo 0; el mismo producto en dos
// renglones queda con el promedio (eso, en las pruebas de la lógica); y un producto que nunca se contó no
// arranca su stock desde el ingreso. El resumen dice qué no se tocó.
// Precios inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('proveedores', [{ id: 'tito', nombre: 'TITO MATES', contacto: null, notas: null, activo: true }])
  const prod = (codigo, desc, otros) => ({ id: codigo, codigo, descripcion: desc, proveedor: 'TITO MATES', proveedorId: 'tito', fechaCompra: '2026-12-10', precioCompra: 1000, rentabilidad: 1, precioVenta: 3000, fechaPrecioVenta: '2026-12-10', busqueda: `${codigo.toLowerCase()} ${desc.toLowerCase()}`, stock: 5, activo: true, ...otros })
  await A.sembrar('productos', [
    prod('V1', 'MATE VIEJO'),
    prod('R1', 'MATE REGALO', { fechaCompra: '2026-01-01' }),
    prod('D1', 'MATE DOBLE', { fechaCompra: '2026-01-01' }),
    prod('S1', 'BOMBILLA SIN CONTAR', { fechaCompra: '2026-01-01', stock: null }),
  ])
  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  p.on('dialog', (d) => void d.accept())
  await p.goto(A.URL + '#/ingreso'); await p.waitForTimeout(2000)
  await p.locator('#ing-proveedor').selectOption('tito'); await p.waitForTimeout(500)
  await p.locator('#ing-fecha').fill('2026-11-20')
  const buscar = p.locator('input[placeholder="Código o nombre del producto…"]').first()
  // V1 a 1200 (pero el ingreso es anterior a su costo del 10/12), R1 bonificado,
  // D1 a 1100 (su costo es de enero: cambia), S1 que nunca se contó. (La
  // pantalla junta el mismo producto en un renglón: el caso de dos renglones
  // lo prueban las pruebas de la lógica.)
  const filas = [['V1', '1', '1200'], ['R1', '2', '0'], ['D1', '2', '1100'], ['S1', '4', '500']]
  for (const [i, [cod, cant, costo]] of filas.entries()) {
    await buscar.fill(cod); await p.waitForTimeout(400); await buscar.press('Enter'); await p.waitForTimeout(500)
    await p.locator(`#ing-cant-${i}`).fill(cant)
    await p.locator(`#ing-costo-${i}`).fill(''); await p.locator(`#ing-costo-${i}`).fill(costo)
  }
  console.log('renglones cargados:', await p.locator('[id^="ing-cant-"]').count())
  await p.locator('button', { hasText: 'Confirmar ingreso' }).click(); await p.waitForTimeout(2500)
  const noSeToco = p.locator('[aria-label="Lo que no se tocó"]')
  console.log('resumen:', await A.texto(noSeToco).catch(() => '(no aparece)'))
  await noSeToco.screenshot({ path: `${CAP}/ingreso-costos-resumen.png` }).catch(() => {})
  await p.waitForTimeout(2000)
  const enServidor = Object.fromEntries((await A.listar('productos')).map((x) => [x.codigo, x]))
  for (const c of ['V1', 'R1', 'D1', 'S1']) {
    const x = enServidor[c]
    console.log(`servidor ${c}: costo ${x.precioCompra} · fecha ${x.fechaCompra} · stock ${x.stock}`)
  }
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
