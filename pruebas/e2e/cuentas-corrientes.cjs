// COD-023 (7/12): las cuentas corrientes de todos los proveedores en una
// pantalla, para quien está al mando. El total que se les debe, los que
// tienen saldo, los ingresos recientes, y desde ahí la cuenta de cada uno
// (donde se borra una compra cargada mal). Una empleada con Proveedores no
// ve el botón ni entra por la dirección. Proveedores y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

const prov = (id, nombre) => ({ id, nombre, activo: true, contacto: null, notas: null, alias: [] })
const mov = (id, proveedorId, tipo, monto, fecha, extra = {}) => ({
  id, proveedorId, tipo, monto, fecha, medioPago: tipo === 'pago' ? 'EFECTIVO' : null,
  items: tipo === 'compra' ? [{ codigo: 'X1', descripcion: 'PRODUCTO X', cantidad: 1, costoUnitario: monto }] : null,
  comprobante: null, notas: null, creadoEn: Date.parse(`${fecha}T12:00:00-03:00`), ...extra,
})

;(async () => {
  const emma = await A.crearUsuario('emma@prueba.test')
  await A.poner(`usuarios/${emma}`, { id: emma, email: 'emma@prueba.test', nombre: 'Emmanuel', rol: 'owner', activo: true })
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: ['caja', 'proveedores'] })
  await A.sembrar('proveedores', [prov('alfa', 'ALFA MATES'), prov('beta', 'BETA BOMBILLAS'), prov('gama', 'GAMA TERMOS'), prov('delta', 'DELTA YERBAS')])
  await A.sembrar('movimientosProveedor', [
    mov('m1', 'alfa', 'compra', 10000, A.dia(20), { comprobante: 'R-0001' }),
    mov('m2', 'alfa', 'pago', 4000, A.dia(10)),
    mov('m3', 'beta', 'compra', 25000, A.dia(3), { comprobante: 'F-A-123' }),
    mov('m4', 'gama', 'compra', 2000, A.dia(30)),
    mov('m5', 'gama', 'pago', 3500, A.dia(25)),
    mov('m6', 'delta', 'compra', 7000, A.dia(15)),
    mov('m7', 'delta', 'pago', 7000, A.dia(14)),
    mov('m8', 'beta', 'compra', 1200, A.dia(1)),
  ])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }

  for (const [nombre, viewport] of [['compu', { width: 1280, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    const p = await A.entrar(await b.newContext({ ...base, viewport }), 'emma@prueba.test')
    p.on('dialog', (d) => { console.log('PREGUNTA:', d.message()); void d.accept() })
    await p.goto(A.URL + '#/proveedores'); await p.waitForTimeout(2000)
    await p.locator('a', { hasText: 'Cuentas corrientes' }).click(); await p.waitForTimeout(1500)
    console.log(`\n===== ${nombre} =====`)
    console.log('dirección:', p.url().split('#')[1])
    console.log('total:', (await p.locator('[aria-label="Total de las cuentas corrientes"]').innerText()).replace(/\n/g, ' | '))
    console.log('con saldo:', (await p.locator('[aria-label="Proveedores con saldo"] li').allInnerTexts()).map((t) => t.replace(/\n/g, ' ')).join(' || '))
    console.log('ingresos:', (await p.locator('[aria-label="Ingresos de mercadería recientes"] li').allInnerTexts()).map((t) => t.replace(/\n/g, ' ')).join(' || '))
    await p.screenshot({ path: `${CAP}/cuentas-corrientes-${nombre}.png`, fullPage: true })

    if (nombre === 'compu') {
      // Tocar un proveedor abre su cuenta corriente.
      await p.locator('[aria-label="Proveedores con saldo"] a', { hasText: 'ALFA MATES' }).click(); await p.waitForTimeout(1500)
      const cuenta = p.locator('[aria-label="Cuenta corriente"]')
      const caja = await cuenta.boundingBox()
      console.log('al tocar ALFA: dirección', p.url().split('#')[1], '· cuenta a la vista:', caja !== null && caja.y >= -5 && caja.y < 900, '·', (await cuenta.locator('.fila.destacada').innerText()).replace(/\n/g, ' '))
      // Corregir un ingreso: «Ver la cuenta» de la compra de BETA y borrarla.
      await p.goto(A.URL + '#/cuentas-corrientes'); await p.waitForTimeout(1500)
      await p.locator('[aria-label="Ingresos de mercadería recientes"] li', { hasText: 'F-A-123' }).locator('a', { hasText: 'Ver la cuenta' }).click(); await p.waitForTimeout(1500)
      const compra = p.locator('[aria-label="Cuenta corriente"] li', { hasText: 'F-A-123' })
      await compra.locator('button', { hasText: 'Borrar' }).click(); await p.waitForTimeout(1500)
      console.log('después de borrar, en la ficha de BETA:', (await p.locator('[aria-label="Cuenta corriente"] .fila.destacada').innerText()).replace(/\n/g, ' '))
      await p.goto(A.URL + '#/cuentas-corrientes'); await p.waitForTimeout(1500)
      console.log('y en Cuentas corrientes:', (await p.locator('[aria-label="Total de las cuentas corrientes"]').innerText()).replace(/\n/g, ' | '), '·', (await p.locator('[aria-label="Ingresos de mercadería recientes"] li').count()), 'ingresos')
      // El aviso «Se le debe plata…» del Panel («Cuando puedas») lleva a esta pantalla.
      await p.goto(A.URL + '#/panel'); await p.waitForTimeout(3000)
      const mostrar = p.locator('button', { hasText: /Mostrar (el aviso|los \d+ avisos)/ })
      if (await mostrar.count()) await mostrar.first().click()
      const aviso = p.locator('li, div', { hasText: /Se le debe plata/ }).filter({ has: p.locator('button', { hasText: 'Ir a resolverlo' }) }).last()
      if (await aviso.count()) {
        await aviso.locator('button', { hasText: 'Ir a resolverlo' }).click(); await p.waitForTimeout(1500)
        console.log('el aviso «Se le debe plata» lleva a:', p.url().split('#')[1])
      } else console.log('el aviso «Se le debe plata» no apareció')
    }
    await p.context().close()
  }

  const g = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'gabi@prueba.test')
  await g.goto(A.URL + '#/proveedores'); await g.waitForTimeout(2000)
  console.log('\n===== empleada con Proveedores =====')
  console.log('ve el botón:', await g.locator('a', { hasText: 'Cuentas corrientes' }).count())
  await g.goto(A.URL + '#/cuentas-corrientes'); await g.waitForTimeout(1500)
  console.log('por la dirección termina en:', g.url().split('#')[1])
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
