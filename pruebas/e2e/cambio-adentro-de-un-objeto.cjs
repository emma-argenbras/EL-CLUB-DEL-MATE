// COD-066 (22/12): un cambio adentro de un objeto llega al servidor. El caso
// real: con efectivo, débito y transferencia ya cargados, Sandra pone el % de
// QR en Ajustes. La pantalla decía «Listo», pero el servidor quedaba con el
// valor viejo y un campo suelto «porMedio.QR», y el aparato volvía a
// «sin descuento». Lo mismo con los billetes al corregir la apertura de un
// turno: el efectivo de arriba cambiaba y el conteo de billetes no.
// El documento del descuento arranca como quedó en el servidor: con un campo
// suelto «porMedio.QR» de un intento anterior. Ese campo no se toca (limpiarlo
// va aparte), y no tiene que estorbar a los cambios que vienen.
// Porcentajes y montos inventados.
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS
const hoy = A.dia(0)

const fallas = []
const debe = (cond, que) => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${que}`)
  if (!cond) fallas.push(que)
}
const conPunto = (doc) => Object.keys(doc ?? {}).filter((k) => k.includes('.'))
// La copia de este aparato (Dexie), leída directo de IndexedDB.
const copiaLocal = (p, tabla, id) => p.evaluate(([tabla, id]) => new Promise((listo, falla) => {
  const pedido = indexedDB.open('el-club-del-mate')
  pedido.onerror = () => falla(pedido.error)
  pedido.onsuccess = () => {
    const base = pedido.result
    const leer = base.transaction(tabla, 'readonly').objectStore(tabla).get(id)
    leer.onsuccess = () => { base.close(); listo(leer.result ?? null) }
    leer.onerror = () => falla(leer.error)
  }
}), [tabla, id])

;(async () => {
  const sandra = await A.crearUsuario('sandra@prueba.test')
  await A.poner(`usuarios/${sandra}`, { id: sandra, email: 'sandra@prueba.test', nombre: 'Sandra', rol: 'encargado', activo: true, secciones: null })
  await A.sembrar('configuracion', [{ id: 'descuento-efectivo', porcentaje: 12, medios: ['EFECTIVO'], porMedio: { EFECTIVO: 12, DEBITO: 7, TRANSFERENCIA: 7, QR: null, CREDITO: null }, 'porMedio.QR': 3 }])
  const turno = new Date(Date.now() - 3 * 3600 * 1000).getUTCHours() < 14 ? 'M' : 'T'
  // Un turno viejo como los que dejó el error: el conteo de cierre con el
  // valor viejo adentro y el nuevo en campos sueltos (uno distinto y uno
  // igual), para el conteo de solo lectura.
  await A.sembrar('jornadas', [{ id: 'j-viejo', fecha: A.dia(5), turno: 'T', estado: 'cerrado', vendedor: 'Gabriela', cajaInicial: 3000, horaApertura: '16:30', horaCierre: '20:30', arqueoApertura: { billetes: { 1000: 3 }, monedas: 0 }, arqueoCierre: { billetes: { 1000: 4, 500: 2 }, monedas: 0 }, 'arqueoCierre.billetes.1000': 5, 'arqueoCierre.billetes.500': 2, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  await A.sembrar('jornadas', [{ id: 'j-hoy', fecha: hoy, turno, estado: 'abierto', vendedor: 'Gabriela', cajaInicial: 8000, horaApertura: '09:00', horaCierre: null, arqueoApertura: { billetes: { 1000: 8 }, monedas: 0 }, arqueoCierre: null, notaCierre: null, cierreAutorizado: null, solicitudCierre: null, notas: null }])
  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR' }
  const s = await A.entrar(await b.newContext({ ...base, viewport: { width: 1280, height: 900 } }), 'sandra@prueba.test')
  s.on('dialog', (d) => void d.accept())

  // 1) Ajustes: con los otros medios ya cargados, el % de QR.
  await s.goto(A.URL + '#/ajustes'); await s.waitForTimeout(2500)
  const tarjeta = s.locator('[aria-label="Descuento por medio de pago"]')
  debe((await tarjeta.locator('#descuento-pct-DEBITO').inputValue()) === '7', 'Ajustes trae el 7 de débito')
  await tarjeta.locator('#descuento-pct-QR').fill('7')
  await tarjeta.locator('button', { hasText: 'Guardar' }).click(); await s.waitForTimeout(1500)
  console.log('ajustes:', await A.texto(tarjeta.locator('.aviso')))
  let doc = null
  for (let i = 0; i < 20 && doc?.porMedio?.QR !== 7; i++) { doc = await A.leer('configuracion/descuento-efectivo'); if (doc?.porMedio?.QR !== 7) await s.waitForTimeout(500) }
  console.log('en el servidor:', JSON.stringify(doc?.porMedio), '· sueltos:', JSON.stringify(conPunto(doc)))
  debe(doc?.porMedio?.QR === 7, 'el servidor tiene el 7 de QR adentro del descuento')
  debe(doc?.porMedio?.EFECTIVO === 12 && doc?.porMedio?.DEBITO === 7 && doc?.porMedio?.TRANSFERENCIA === 7, 'y los otros medios como estaban')
  debe(JSON.stringify(conPunto(doc)) === '["porMedio.QR"]' && doc['porMedio.QR'] === 3, 'ningún campo suelto nuevo, y el de antes quedó como estaba')
  debe(conPunto(await copiaLocal(s, 'configuracion', 'descuento-efectivo')).length === 0, 'la copia de este aparato no tiene el campo suelto')
  // Lo que baja del servidor no lo vuelve a «sin descuento».
  await s.waitForTimeout(3000)
  debe((await tarjeta.locator('#descuento-pct-QR').inputValue()) === '7', 'después de un rato, la pantalla sigue en 7')
  await s.reload(); await s.waitForTimeout(3000)
  debe((await s.locator('[aria-label="Descuento por medio de pago"] #descuento-pct-QR').inputValue()) === '7', 'y al volver a entrar, también')
  await s.locator('[aria-label="Descuento por medio de pago"]').screenshot({ path: `${CAP}/cambio-adentro-ajustes.png` })
  // Otro cambio después, en otro medio: el QR no se pierde (con el campo
  // suelto en la copia local, Dexie lo tomaba como «QR borrado»).
  await s.locator('[aria-label="Descuento por medio de pago"] #descuento-pct-DEBITO').fill('8')
  await s.locator('[aria-label="Descuento por medio de pago"] button', { hasText: 'Guardar' }).click()
  for (let i = 0; i < 20 && doc?.porMedio?.DEBITO !== 8; i++) { doc = await A.leer('configuracion/descuento-efectivo'); if (doc?.porMedio?.DEBITO !== 8) await s.waitForTimeout(500) }
  console.log('después del débito:', JSON.stringify(doc?.porMedio))
  debe(doc?.porMedio?.DEBITO === 8 && doc?.porMedio?.QR === 7, 'cambiar débito después deja el QR en 7')
  await s.waitForTimeout(3000)
  debe((await s.locator('[aria-label="Descuento por medio de pago"] #descuento-pct-QR').inputValue()) === '7', 'y la pantalla también')

  // 2) Los billetes de la apertura: había 6 de mil, no 8.
  await s.goto(A.URL + '#/caja'); await s.waitForTimeout(2500)
  await s.locator('button', { hasText: '✎ Corregir la apertura' }).click(); await s.waitForTimeout(300)
  const panel = s.locator('[aria-label="Corregir la apertura"]')
  const mil = panel.locator('.arqueo-fila').filter({ has: s.locator('.arqueo-denominacion', { hasText: /^\$\s1\.000$/ }) }).locator('input')
  await mil.click(); await mil.fill('6'); await panel.locator('.tarjeta-titulo').first().click()
  await s.locator('#apertura-motivo').fill('Conté mal los billetes de mil')
  await panel.locator('button', { hasText: 'Guardar la apertura' }).click()
  let j = null
  for (let i = 0; i < 30 && j?.arqueoApertura?.billetes?.['1000'] !== 6; i++) { j = await A.leer('jornadas/j-hoy'); if (j?.arqueoApertura?.billetes?.['1000'] !== 6) await s.waitForTimeout(500) }
  console.log('apertura en el servidor:', j?.cajaInicial, JSON.stringify(j?.arqueoApertura), '· sueltos:', JSON.stringify(conPunto(j)))
  debe(j?.cajaInicial === 6000, 'el servidor tiene el efectivo de la apertura corregido')
  debe(j?.arqueoApertura?.billetes?.['1000'] === 6, 'y el conteo de billetes también')
  debe(conPunto(j).length === 0, 'sin campos sueltos con punto en el turno')
  await s.waitForTimeout(3000)
  await s.reload(); await s.waitForTimeout(3000)
  await s.locator('button', { hasText: '✎ Corregir la apertura' }).click(); await s.waitForTimeout(300)
  const mil2 = s.locator('[aria-label="Corregir la apertura"] .arqueo-fila').filter({ has: s.locator('.arqueo-denominacion', { hasText: /^\$\s1\.000$/ }) }).locator('input')
  debe((await mil2.inputValue()) === '6', 'al volver a entrar, la apertura dice 6 billetes de mil')

  // 3) El historial anota los dos cambios.
  await s.waitForTimeout(1500)
  const historial = await A.listar('historial')
  const deDescuento = historial.filter((h) => h.tabla === 'configuracion' && h.campo === 'porMedio')
  const deApertura = historial.filter((h) => h.tabla === 'jornadas' && h.campo === 'arqueoApertura')
  console.log('historial:', deDescuento.length, 'del descuento ·', deApertura.length, 'de la apertura')
  const nuevos = deDescuento.sort((x, y) => x.cuando - y.cuando).map((h) => `QR ${h.valorNuevo?.QR} débito ${h.valorNuevo?.DEBITO}`)
  debe(JSON.stringify(nuevos) === '["QR 7 débito 7","QR 7 débito 8"]', `el historial anota los dos cambios del descuento (${nuevos.join(' · ')})`)
  debe(deApertura.length === 1 && deApertura[0].valorNuevo?.billetes?.['1000'] === 6, 'y el de los billetes de la apertura')
  await s.goto(A.URL + '#/historial'); await s.waitForTimeout(3000)
  const pantalla = await A.texto(s.locator('main'))
  console.log('pantalla del historial:', pantalla.split(' | ').filter((t) => /descuento de cada medio|conteo de apertura/.test(t)).join(' || ').slice(0, 400))
  debe(pantalla.includes('descuento de cada medio') && pantalla.includes('QR 7 %'), 'la pantalla del historial muestra el descuento, con el QR')
  await s.screenshot({ path: `${CAP}/cambio-adentro-historial.png` })

  // 4) El conteo de solo lectura (scripts/campos-con-punto.js), en la copia
  // de este aparato: encuentra el turno viejo y nada de lo de hoy.
  const conteo = await s.evaluate(fs.readFileSync(path.join(__dirname, '../../scripts/campos-con-punto.js'), 'utf8'))
  console.log('conteo:', JSON.stringify(conteo.resumen), JSON.stringify(conteo.porCampo))
  const tablas = conteo.resumen.map((r) => `${r.tabla}:${r.conCamposSueltos}`).sort().join(' ')
  debe(tablas === 'configuracion:1 jornadas:1', `el conteo encuentra el descuento y un turno, y nada más (${tablas})`)
  const viejo = conteo.detalle.filter((f) => f.id === 'j-viejo')
  debe(viejo.length === 2 && viejo.find((f) => f.campo === 'arqueoCierre.billetes.1000')?.distinto === true && viejo.find((f) => f.campo === 'arqueoCierre.billetes.500')?.distinto === false, 'y dice cuál quedó distinto (el de mil) y cuál no (el de quinientos)')
  debe(conteo.detalle.find((f) => f.tabla === 'configuracion')?.distinto === true, 'el del descuento también quedó distinto')
  debe(conPunto(await copiaLocal(s, 'jornadas', 'j-viejo')).length === 0 && (await copiaLocal(s, 'jornadas', 'j-viejo'))?.arqueoCierre?.billetes?.['1000'] === 4, 'la copia local del turno viejo, sin campos sueltos y con el conteo de adentro')
  debe(conteo.detalle.every((f) => !('suelto' in f)), 'sin valores, salvo que se pidan')

  await b.close()
  if (fallas.length) { console.error(`\nFALLARON ${fallas.length}:\n- ${fallas.join('\n- ')}`); process.exit(1) }
  console.log('\nTODO BIEN')
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
