// COD-037 (16/12): leer el negocio pide perfil activo. Lo que se mira:
// - por la API, sin la app: una cuenta sin perfil y una desactivada no leen
//   nada (con las reglas de main, sí: es el agujero);
// - en la app: sin perfil y desactivada van a su pantalla sin bajar nada
//   del negocio ni dejar escuchas caídas; la empleada activa trabaja como
//   siempre; y si la desactivan mientras usa la app, se entera sola.
// Se corre con las reglas de la rama y con las de main (REGLAS=main): la
// app tiene que andar con las dos. Montos inventados.
const { chromium } = require('playwright')
const A = require('./ayudas.cjs')
const CAP = A.CAPTURAS

;(async () => {
  console.log('reglas:', process.env.REGLAS || 'rama')
  const gabi = await A.crearUsuario('gabi@prueba.test')
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: true, secciones: null })
  const ex = await A.crearUsuario('ex@prueba.test')
  await A.poner(`usuarios/${ex}`, { id: ex, email: 'ex@prueba.test', nombre: 'Ex', rol: 'empleado', activo: false, secciones: null })
  await A.crearUsuario('intruso@prueba.test')
  await A.sembrar('productos', [
    { codigo: 'TM015', descripcion: 'MATE TITO', busqueda: 'tm015 mate tito', proveedor: 'LA ESTRELLA', proveedorId: null, precioCompra: 100, rentabilidad: 1.3, precioVenta: 230, fechaCompra: null, fechaPrecioVenta: null, stock: 3, activo: true },
  ])
  await A.sembrar('proveedores', [{ id: 'p1', nombre: 'LA ESTRELLA', contacto: null, notas: null, activo: true }])

  // 1) Por la API, sin la app (lo que haría alguien que se crea una cuenta).
  for (const email of ['intruso@prueba.test', 'ex@prueba.test', 'gabi@prueba.test']) {
    const yo = await A.tokenDe(email)
    const s = []
    for (const ruta of ['productos/TM015', 'proveedores/p1', `usuarios/${gabi}`]) s.push(`${ruta.split('/')[0]} ${await A.estado(ruta, yo)}`)
    console.log(`API ${email}:`, s.join(' · '))
  }

  const b = await chromium.launch()
  const base = { timezoneId: 'America/Argentina/Cordoba', locale: 'es-AR', viewport: { width: 390, height: 844 } }
  const conAvisos = async () => {
    const ctx = await b.newContext(base)
    const avisos = []
    ctx.on('console', (m) => { if (/Error escuchando/.test(m.text())) avisos.push(m.text().slice(0, 60)) })
    return { ctx, avisos }
  }
  async function entrarHasta(ctx, email, titulo) {
    const p = await ctx.newPage()
    await p.goto(A.URL)
    await p.locator('input[placeholder="tu-mail@elclubdelmate.com"]').fill(email)
    await p.locator('input[placeholder="Mínimo 6 caracteres"]').fill('clave123')
    await p.locator('button', { hasText: 'Entrar' }).click()
    await p.locator('.tarjeta-titulo', { hasText: titulo }).waitFor({ timeout: 30000 })
    await p.waitForTimeout(5000)
    return p
  }

  // 2) Sin perfil y desactivada, en la app.
  for (const [email, titulo] of [['intruso@prueba.test', 'Cuenta sin perfil asignado'], ['ex@prueba.test', 'Acceso desactivado']]) {
    const { ctx, avisos } = await conAvisos()
    const p = await entrarHasta(ctx, email, titulo)
    const r = await A.rastros(p, ['MATE TITO', 'LA ESTRELLA', 'Gabriela'])
    console.log(`app ${email}: «${titulo}» · escuchas caídas: ${avisos.length} · bajó del negocio: ${JSON.stringify(r.hallados.filter((h) => h.includes('el-club-del-mate/')))}`)
    await p.screenshot({ path: `${CAP}/acceso-lectura-${email.split('@')[0]}.png` })
    await ctx.close()
  }

  // 3) La empleada activa: trabaja como siempre.
  const { ctx, avisos } = await conAvisos()
  const p = await A.entrar(ctx, 'gabi@prueba.test')
  const r = await A.rastros(p, ['MATE TITO'])
  console.log('app gabi: bajó el producto:', r.hallados.some((h) => h.includes('el-club-del-mate/productos')), '· escuchas caídas:', avisos.length)

  // 4) La desactivan mientras usa la app.
  await A.poner(`usuarios/${gabi}`, { id: gabi, email: 'gabi@prueba.test', nombre: 'Gabriela', rol: 'empleado', activo: false, secciones: null })
  await p.locator('.tarjeta-titulo', { hasText: 'Acceso desactivado' }).waitFor({ timeout: 30000 })
  await p.waitForTimeout(3000)
  console.log('app gabi desactivada en el momento: «Acceso desactivado» · sesión cerrada:', await p.locator('button', { hasText: 'Entrar' }).count() === 0)
  await p.screenshot({ path: `${CAP}/acceso-lectura-gabi-desactivada.png` })
  await b.close()
})().catch((e) => { console.error('FALLO:', e); process.exit(1) })
