// COD-016 (30/11): unir de una los proveedores repetidos con datos en más de
// una ficha, con la lista antes. Como lo pidió Sandra: el mismo proveedor
// con el mismo nombre o con mayúsculas y acentos distintos, productos y
// compras en las dos, uno con saldo. La encargada mira la lista, destilda
// uno y une el resto. Nombres y montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

const prov = (id, nombre, extra = {}) => ({ id, nombre, contacto: null, notas: null, activo: true, creadoEn: 1755500000000, ...extra })
const prod = (codigo, proveedorId, proveedor) => ({ id: codigo, codigo, descripcion: `Producto ${codigo}`, proveedor, proveedorId, fechaCompra: null, precioCompra: 100, rentabilidad: 1.3, precioVenta: 230, fechaPrecioVenta: null, busqueda: codigo.toLowerCase(), stock: null, activo: true })
const mov = (id, proveedorId, tipo, monto) => ({ id, proveedorId, tipo, fecha: '2026-11-10', monto, medioPago: null, items: null, notas: null })

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true })
  await A.sembrar('proveedores', [
    prov('is1', 'IMPORTER PRO'), prov('is2', 'Importer Pro', { contacto: '351 111 1111' }),
    prov('iv1', 'Iván Maderas'), prov('iv2', 'IVAN MADERAS', { aliasCbu: 'ivan.mp' }),
    prov('lf1', 'LA FAMA'), prov('lf2', 'LA FAMA'),
    prov('sa1', 'SALDO'), prov('sa2', 'SALDOS'),
  ])
  await A.sembrar('productos', [
    prod('A1', 'is1', 'IMPORTER PRO'), prod('A2', 'is1', 'IMPORTER PRO'), prod('A3', 'is2', 'Importer Pro'),
    prod('B1', 'iv1', 'Iván Maderas'), prod('B2', 'iv2', 'IVAN MADERAS'), prod('B3', 'iv2', 'IVAN MADERAS'),
    prod('C1', 'lf1', 'LA FAMA'), prod('C2', 'lf2', 'LA FAMA'),
    prod('D1', 'sa1', 'SALDO'), prod('D2', 'sa2', 'SALDOS'),
  ])
  await A.sembrar('movimientosProveedor', [mov('m1', 'is2', 'compra', 50000), mov('m2', 'is2', 'pago', 20000), mov('m3', 'iv1', 'compra', 9000), mov('m4', 'iv1', 'pago', 9000)])

  const b = await chromium.launch()
  const p = await A.entrar(await b.newContext({ timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  const preguntas = []
  p.on('dialog', async (d) => { preguntas.push(d.message()); await d.accept() })
  await p.goto(A.URL + '#/unir-proveedores'); await p.waitForTimeout(3000)
  const tarjeta = p.locator('[aria-label="Proveedores repetidos con datos"]')
  console.log('LISTA:\n' + (await tarjeta.innerText()).split('\n').filter(Boolean).join(' | '))
  await tarjeta.screenshot({ path: `${CAP}/repetidos-lista.png` })
  console.log('¿SALDO y SALDOS en la lista?', /SALDOS/.test(await tarjeta.innerText()) ? 'SÍ (mal)' : 'no')

  // Destilda LA FAMA y une el resto.
  await tarjeta.locator('input[aria-label="Unir LA FAMA"]').uncheck(); await p.waitForTimeout(300)
  console.log('BOTÓN:', await tarjeta.locator('button.boton-principal').innerText())
  await tarjeta.locator('button.boton-principal').click(); await p.waitForTimeout(3000)
  console.log('\nPREGUNTA:\n' + preguntas.join('\n---\n'))
  console.log('\nRESULTADO:', await A.texto(p.locator('.aviso-ok').first()))

  const fichas = await A.listar('proveedores')
  console.log('\nFICHAS en el servidor:', fichas.map((f) => `${f.id}${f.contacto ? ` tel ${f.contacto}` : ''}${f.aliasCbu ? ` alias ${f.aliasCbu}` : ''}${f.alias?.length ? ` otros nombres ${f.alias.join('/')}` : ''}`).sort().join(' · '))
  const prods = await A.listar('productos')
  console.log('PRODUCTOS por ficha:', JSON.stringify(Object.fromEntries(['is1', 'iv2', 'lf1', 'lf2'].map((id) => [id, prods.filter((x) => x.proveedorId === id).map((x) => x.codigo).sort()]))))
  console.log('CUENTA CORRIENTE:', (await A.listar('movimientosProveedor')).map((m) => `${m.id}→${m.proveedorId}`).sort().join(' '))
  console.log('CONSTANCIAS:', (await A.listar('borrados')).map((x) => `${x.clave} «${x.motivo}»`).join(' ; '))
  console.log('RECHAZOS:', (await A.listar('rechazos')).length)
  await p.screenshot({ path: `${CAP}/repetidos-despues.png`, fullPage: true })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
