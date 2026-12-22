// Campos sueltos con punto en el nombre (22/12, COD-066). SOLO LECTURA.
//
// Hasta el 22/12, un cambio adentro de un objeto llegaba al servidor como un
// campo SUELTO, con el nombre de la ruta: «porMedio.QR», o
// «arqueoApertura.billetes.1000». El objeto de verdad se quedaba con el valor
// viejo. Esto los cuenta, y para cada uno dice si el valor suelto es distinto
// del que quedó adentro del objeto. Si es distinto, o ese cambio se perdió o
// después llegó otro: el historial dice cuál.
//
// Cómo se usa: en la app, con el usuario dueño, tocar 🔄 y esperar a que
// diga sincronizado. Después abrir la consola del navegador (F12 → Consola),
// pegar este archivo entero y Enter.
//
// No lee el servidor, así que no gasta lecturas de Firestore: mira el caché
// que Firebase guarda en este aparato, con cada documento tal como está en el
// servidor (la copia de la app ya no los guarda desde el 22/12). No escribe
// nada. Muestra los nombres de los campos y cuántos hay; los valores, solo si
// se cambia mostrarValores a true en el último renglón.
(async (mostrarValores = false) => {
  const abrir = (nombre) =>
    new Promise((listo, falla) => {
      const pedido = indexedDB.open(nombre)
      pedido.onsuccess = () => listo(pedido.result)
      pedido.onerror = () => falla(pedido.error)
    })
  const leerTodo = (base, almacen) =>
    new Promise((listo, falla) => {
      const pedido = base.transaction(almacen, 'readonly').objectStore(almacen).getAll()
      pedido.onsuccess = () => listo(pedido.result)
      pedido.onerror = () => falla(pedido.error)
    })
  // Un valor de Firestore como lo guarda el caché ({ integerValue: '7' }), en criollo.
  const valor = (v) => {
    if (v == null || 'nullValue' in v) return null
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, valor(x)]))
    if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(valor)
    if ('integerValue' in v || 'doubleValue' in v) return Number(v.integerValue ?? v.doubleValue)
    return v.booleanValue ?? v.stringValue ?? v.timestampValue ?? v
  }
  // El valor que quedó adentro del objeto, siguiendo la ruta.
  const adentro = (campos, ruta) => {
    let v = { mapValue: { fields: campos } }
    for (const parte of ruta.split('.')) v = v?.mapValue?.fields?.[parte]
    return v
  }

  const nombres = (await indexedDB.databases()).map((d) => d.name).filter((n) => n?.startsWith('firestore/') && n.endsWith('/main'))
  if (nombres.length === 0) throw new Error('No encuentro el caché de Firebase en este navegador: ¿se entró a la app con este usuario?')

  const porTabla = {}
  const detalle = []
  for (const nombre of nombres) {
    const base = await abrir(nombre)
    try {
      const almacen = Array.from(base.objectStoreNames).find((n) => n.startsWith('remoteDocuments'))
      if (!almacen) continue
      for (const registro of await leerTodo(base, almacen)) {
        const doc = registro?.document
        const ruta = doc?.name?.split('/documents/')[1]?.split('/') ?? []
        if (ruta[0] !== 'negocios' || ruta[1] !== 'el-club-del-mate' || ruta.length !== 4) continue
        const [, , tabla, id] = ruta
        porTabla[tabla] ??= { documentos: 0, conCamposSueltos: 0 }
        porTabla[tabla].documentos++
        const campos = doc.fields ?? {}
        const sueltos = Object.keys(campos).filter((k) => k.includes('.'))
        if (sueltos.length === 0) continue
        porTabla[tabla].conCamposSueltos++
        for (const campo of sueltos) {
          const fila = {
            tabla,
            id: decodeURIComponent(id),
            fecha: campos.fecha?.stringValue ?? null,
            campo,
            distinto: JSON.stringify(valor(campos[campo])) !== JSON.stringify(valor(adentro(campos, campo))),
          }
          if (mostrarValores) Object.assign(fila, { suelto: valor(campos[campo]), adentro: valor(adentro(campos, campo)) })
          detalle.push(fila)
        }
      }
    } finally {
      base.close()
    }
  }

  const resumen = Object.entries(porTabla)
    .filter(([, t]) => t.conCamposSueltos > 0)
    .map(([tabla, t]) => ({ tabla, ...t }))
  const porCampo = {}
  for (const f of detalle) {
    const nombre = `${f.tabla} · ${f.campo.split('.').slice(0, -1).join('.')}`
    porCampo[nombre] ??= { campos: 0, distintos: 0 }
    porCampo[nombre].campos++
    if (f.distinto) porCampo[nombre].distintos++
  }
  const leidos = Object.values(porTabla).reduce((s, t) => s + t.documentos, 0)
  console.log(
    `Mirados ${leidos} documentos del caché. Campos sueltos con punto: ${detalle.length}, ` +
      `en ${resumen.reduce((s, r) => s + r.conCamposSueltos, 0)} documentos.`,
  )
  if (resumen.length) {
    console.table(resumen)
    console.table(porCampo)
    console.table(detalle)
  }
  return { leidos, resumen, porCampo, detalle }
})()
