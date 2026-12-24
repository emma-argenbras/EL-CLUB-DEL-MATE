import { useMemo, useState } from 'react'
import { useCambiosSinGuardar } from '../lib/sinGuardar'
import { esComodin, VENTAS_SIN_CODIGO_DESDE } from '../lib/ventaSinCodigo'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  gruposRepetidos,
  productosParecidos,
  type ProductoParecido,
} from '../lib/descripcionesParecidas'
import { existeEnLaNube } from '../sync/motor'
import { decidirCodigoNuevo, mensajeDeCodigo } from '../lib/codigoNuevo'
import {
  armarCambioCodigo,
  cambiarCodigo,
  olvidarBorrado,
  textoDeConfirmacionCambioCodigo,
} from '../db/cambiarCodigo'
import {
  armarUnionProductos,
  textoDeConfirmacionUnionProductos,
  unirProductos,
} from '../db/unirProductos'
import { nubeConfigurada } from '../sync/config'
import { Link, useSearchParams } from 'react-router-dom'
import {
  asegurarProveedor,
  db,
  productoVisible,
  type Producto,
  type Proveedor,
} from '../db/db'
import {
  costoDesactualizado,
  margenPorcentual,
  precioAtrasado,
  costoSospechoso,
  precioBajoCosto,
  precioDesactualizado,
  redondearPrecio,
  sinStock,
} from '../lib/calculos'
import { fechaLinda, fechaLocalISO, hoyISO, leerNumero, normalizar, plata, porcentaje } from '../lib/formato'
import { asociarFantasma, fichaParecida, productosDelFantasma } from '../db/asociarFantasmas'
import { comprasDeProducto } from '../db/ingresoMercaderia'
import { cambiosDelProducto, comoSeLee, etiquetaCampo } from '../lib/historialLegible'
import {
  estadoDelProveedor,
  fantasmasDeLosProductos,
  textoDelProveedor,
  FILTRO_FANTASMA,
  FILTRO_SIN_PROVEEDOR,
} from '../lib/proveedorDeProducto'
import { useSesion } from '../sync/useSesion'
import { estaAlMando } from '../sync/permisos'
import { CompartirCatalogo, CompartirProducto } from '../componentes/BotonWhatsApp'
import FichaProducto from '../componentes/FichaProducto'
import { useEsCompu } from '../lib/useEsCompu'
import { resumenDeAvisos, textoDelResumen } from '../lib/avisosProductos'
import { rentabilidadDelPrecio } from '../lib/rentabilidadDelPrecio'
import { bolsaDe, costoConBolsa, llevaLaBolsa, type LlevaBolsa } from '../lib/bolsa'
import { useBolsa } from '../lib/useBolsa'
import CampoPlata from '../componentes/CampoPlata'
import { liquidacionTerminada, precioDeLiquidacion, problemaDeLaLiquidacion } from '../lib/liquidacion'
import PrecioConLiquidacion from '../componentes/PrecioConLiquidacion'

/** Las alertas que se pueden usar para filtrar el catalogo. */
type Filtro =
  | 'costoViejo'
  | 'precioViejo'
  | 'precioAtrasado'
  | 'sinStock'
  | 'bajoCosto'
  | 'costoSospechoso'
  | 'repetidos'
  | 'sinPrecio'
  | 'stockNegativo'
  | 'sinNombre'
  | 'liquidacion'
  | null

const DESCRIPCION_FILTRO: Record<Exclude<Filtro, null>, string> = {
  costoViejo: 'mostrando solo los de costo vencido',
  precioViejo: 'mostrando solo los que no se remarcan hace más de un año',
  precioAtrasado: 'mostrando solo los que están por debajo de su rentabilidad',
  sinStock: 'mostrando solo los que están sin stock',
  bajoCosto: 'mostrando solo los que se venden bajo costo',
  costoSospechoso: 'mostrando solo aquellos cuyo costo no cierra con el precio',
  repetidos: 'mostrando solo los que comparten descripción con otro',
  sinPrecio: 'mostrando solo los que no tienen precio de venta',
  stockNegativo: 'mostrando solo los que tienen el stock en negativo',
  sinNombre: 'mostrando solo los que figuran sin nombre',
  liquidacion: 'mostrando solo los que están en liquidación',
}

/** Los mismos criterios que usa el motor de auditoria. */
const sinPrecioDeVenta = (p: Producto) => !p.descontinuado && !p.precioVenta
const stockEnNegativo = (p: Producto) => typeof p.stock === 'number' && p.stock < 0
const sinNombrePropio = (p: Producto) => {
  const d = (p.descripcion ?? '').trim()
  return !d || d.toUpperCase() === (p.codigo ?? '').trim().toUpperCase()
}

/** El Panel enlaza a Productos con el filtro ya puesto. */
function filtroDeLaURL(parametros: URLSearchParams): Filtro {
  if (parametros.get('bajoCosto') === '1') return 'bajoCosto'
  if (parametros.get('costoSospechoso') === '1') return 'costoSospechoso'
  if (parametros.get('repetidos') === '1') return 'repetidos'
  if (parametros.get('sinPrecio') === '1') return 'sinPrecio'
  if (parametros.get('stockNegativo') === '1') return 'stockNegativo'
  if (parametros.get('sinNombre') === '1') return 'sinNombre'
  if (parametros.get('precioAtrasado') === '1') return 'precioAtrasado'
  if (parametros.get('precioViejo') === '1') return 'precioViejo'
  if (parametros.get('sinStock') === '1') return 'sinStock'
  if (parametros.get('alertas') === '1') return 'costoViejo'
  if (parametros.get('liquidacion') === '1') return 'liquidacion'
  return null
}

export default function Productos() {
  const [parametros] = useSearchParams()
  const sesion = useSesion()
  const esOwner = estaAlMando(sesion.perfil)
  // La bolsa de regalo entra en el sugerido, el margen y el precio atrasado (COD-001).
  const bolsa = useBolsa()
  const [consulta, setConsulta] = useState('')
  const [editando, setEditando] = useState<Producto | null>(null)
  const [creando, setCreando] = useState(false)
  // En la compu, tocar un producto abre su ficha (opcion B, 06/11); desde
  // ahi, «Editar» abre el formulario, y al salir se vuelve a la ficha.
  const esCompu = useEsCompu()
  const [ficha, setFicha] = useState<string | null>(null)
  // Un solo filtro por vez. Antes era un booleano por alerta y cada
  // boton tenia que acordarse de apagar todos los demas a mano; con
  // cinco alertas eso ya no cerraba.
  const [filtro, setFiltro] = useState<Filtro>(filtroDeLaURL(parametros))
  // Los avisos vienen plegados (28/11), salvo si se llega con uno elegido.
  const [verAvisos, setVerAvisos] = useState(filtro !== null)
  // El filtro por proveedor va aparte del de alertas: son dos preguntas
  // distintas ("que proveedor" y "que problema") y se combinan.
  const [proveedorFiltro, setProveedorFiltro] = useState<string>(
    parametros.get('proveedor') ?? '',
  )
  const [verArchivados, setVerArchivados] = useState(false)
  // El aviso de "listo" vive aca y no en la tarjeta del proveedor:
  // apenas se asocian los productos, ese proveedor deja de ser un
  // fantasma y la tarjeta se va de la lista. Si el mensaje viviera
  // adentro, se iria con ella y el trabajo terminaria sin confirmacion.
  const [asociados, setAsociados] = useState<string[]>([])

  const total = useLiveQuery(() => db.productos.filter(productoVisible).count(), [])
  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [])
  const fichasPorId = useMemo(
    () => new Map((proveedores ?? []).map((p) => [p.id, p])),
    [proveedores],
  )

  /**
   * Los proveedores que los productos usan y que no existen como ficha.
   * Van al selector para que esos productos se puedan encontrar: antes
   * no aparecian ni en "sin proveedor" ni dentro de ningun proveedor.
   */
  const fantasmas = useLiveQuery(async () => {
    const todos = await db.productos.filter(productoVisible).toArray()
    return fantasmasDeLosProductos(todos, fichasPorId)
  }, [fichasPorId])

  const cuantosFantasmas = (fantasmas ?? []).reduce((s, f) => s + f.productos, 0)

  const solicitudes = useLiveQuery(
    () =>
      esOwner
        ? db.productos.filter((p) => !!p.solicitudBorrado).toArray()
        : Promise.resolve<Producto[]>([]),
    [esOwner],
  )

  const filtrando = filtro !== null || proveedorFiltro !== ''

  // Cuántos están en liquidación hoy (COD-012), para el filtro: lo ve cualquiera.
  const enLiquidacion = useLiveQuery(
    () => db.productos.filter((p) => productoVisible(p) && precioDeLiquidacion(p, hoyISO()) !== null).count(),
    [],
  )

  const resultados = useLiveQuery(async () => {
    if (verArchivados) {
      return db.productos.filter((p) => p.archivado === true).limit(200).toArray()
    }
    const partes = normalizar(consulta).split(/\s+/).filter(Boolean)
    if (!partes.length && !filtrando) {
      return db.productos.orderBy('descripcion').filter(productoVisible).limit(50).toArray()
    }
    let encontrados = await db.productos
      .filter(
        (p) => productoVisible(p) && partes.every((parte) => p.busqueda.includes(parte)),
      )
      .limit(filtrando ? 2000 : 100)
      .toArray()

    if (proveedorFiltro !== '') {
      encontrados = encontrados.filter((p) => {
        const estado = estadoDelProveedor(p, fichasPorId)
        if (proveedorFiltro === FILTRO_SIN_PROVEEDOR) return estado.tipo === 'sin'
        if (proveedorFiltro === FILTRO_FANTASMA) return estado.tipo === 'fantasma'
        return estado.tipo === 'ok' && estado.id === proveedorFiltro
      })
      if (filtro === null) return encontrados.slice(0, 300)
    }
    if (filtro === 'bajoCosto') return encontrados.filter((p) => precioBajoCosto(p, bolsa)).slice(0, 100)
    if (filtro === 'repetidos') {
      // Agrupados: los que comparten descripcion van juntos, que es
      // como se los mira. Sueltos y ordenados por codigo no se ve nada.
      const juntos = gruposRepetidos(encontrados).flatMap((g) => g.productos)
      return juntos.slice(0, 100)
    }
    if (filtro === 'costoSospechoso') {
      return encontrados
        .filter((p) => costoSospechoso(p))
        .sort((a, b) => (costoSospechoso(b)?.veces ?? 0) - (costoSospechoso(a)?.veces ?? 0))
        .slice(0, 100)
    }
    if (filtro === 'precioAtrasado') {
      // Los que mas plata dejan sobre la mesa, primero.
      return encontrados
        .filter((p) => precioAtrasado(p, bolsa))
        .sort((a, b) => (precioAtrasado(b, bolsa)?.falta ?? 0) - (precioAtrasado(a, bolsa)?.falta ?? 0))
        .slice(0, 100)
    }
    if (filtro === 'precioViejo') {
      return encontrados.filter((p) => precioDesactualizado(p)).slice(0, 100)
    }
    if (filtro === 'sinPrecio') return encontrados.filter(sinPrecioDeVenta).slice(0, 100)
    if (filtro === 'stockNegativo') return encontrados.filter(stockEnNegativo).slice(0, 100)
    if (filtro === 'sinNombre') return encontrados.filter(sinNombrePropio).slice(0, 100)
    if (filtro === 'sinStock') return encontrados.filter(sinStock).slice(0, 100)
    if (filtro === 'costoViejo') return encontrados.filter((p) => costoDesactualizado(p)).slice(0, 100)
    if (filtro === 'liquidacion') return encontrados.filter((p) => precioDeLiquidacion(p, hoyISO()) !== null).slice(0, 300)
    return encontrados
  }, [consulta, filtro, verArchivados, filtrando, proveedorFiltro, fichasPorId, bolsa])

  // Solo para quien está al mando, que es quien los ve (28/11): para el
  // mostrador era recorrer el catálogo entero diez veces para nada.
  const conteoAlertas = useLiveQuery(async () => {
    if (!esOwner) return null
    const todos = await db.productos.filter(productoVisible).toArray()
    return {
      desactualizados: todos.filter((p) => costoDesactualizado(p)).length,
      agotados: todos.filter(sinStock).length,
      bajoCosto: todos.filter((p) => precioBajoCosto(p, bolsa)).length,
      costoSospechoso: todos.filter((p) => costoSospechoso(p)).length,
      repetidos: gruposRepetidos(todos).reduce((s, g) => s + g.productos.length, 0),
      precioAtrasado: todos.filter((p) => precioAtrasado(p, bolsa)).length,
      precioViejo: todos.filter((p) => precioDesactualizado(p)).length,
      sinPrecio: todos.filter(sinPrecioDeVenta).length,
      stockNegativo: todos.filter(stockEnNegativo).length,
      sinNombre: todos.filter(sinNombrePropio).length,
    }
  }, [esOwner, bolsa])
  // Las ventas sin codigo y las de productos comodin, para resolverlas
  // desde su pagina (ver lib/ventaSinCodigo.ts).
  const porResolver = useLiveQuery(async () => {
    const ventas = await db.ventas.where('fecha').aboveOrEqual(VENTAS_SIN_CODIGO_DESDE).toArray()
    const comodines = new Set(
      (await db.productos.filter(esComodin).toArray()).map((p) => p.codigo),
    )
    return {
      sinCodigo: ventas.filter((v) => !v.codigo).length,
      deComodines: ventas.filter((v) => v.codigo && comodines.has(v.codigo)).length,
    }
  }, [])
  const desactualizados = conteoAlertas?.desactualizados
  const agotados = conteoAlertas?.agotados
  const bajoCosto = conteoAlertas?.bajoCosto
  const costoRaro = conteoAlertas?.costoSospechoso
  const repetidos = conteoAlertas?.repetidos
  const atrasados = conteoAlertas?.precioAtrasado
  const precioViejo = conteoAlertas?.precioViejo
  const sinPrecio = conteoAlertas?.sinPrecio
  const stockNegativo = conteoAlertas?.stockNegativo
  const sinNombre = conteoAlertas?.sinNombre
  const resumen = conteoAlertas
    ? textoDelResumen(
        resumenDeAvisos({
          bajoCosto: conteoAlertas.bajoCosto,
          costoSospechoso: conteoAlertas.costoSospechoso,
          repetidos: conteoAlertas.repetidos,
          sinPrecio: conteoAlertas.sinPrecio,
          stockNegativo: conteoAlertas.stockNegativo,
          precioAtrasado: conteoAlertas.precioAtrasado,
          sinStock: conteoAlertas.agotados,
          precioViejo: conteoAlertas.precioViejo,
          sinNombre: conteoAlertas.sinNombre,
          costoViejo: conteoAlertas.desactualizados,
        }),
      )
    : null

  async function aprobarSolicitud(p: Producto) {
    const queda = p.stock !== null && p.stock !== undefined && p.stock > 0
    const aviso = queda
      ? `Ojo: todavía figuran ${p.stock} en stock. Si lo archivás no se va a poder vender.\n\n`
      : ''
    if (
      !confirm(
        `${aviso}¿Archivar "${p.descripcion}"? Deja de verse en el catálogo y en Caja, pero se conserva su historial de ventas para siempre.`,
      )
    ) {
      return
    }
    await db.productos.update(p.codigo, { archivado: true, solicitudBorrado: null })
  }

  async function rechazarSolicitud(p: Producto) {
    await db.productos.update(p.codigo, { solicitudBorrado: null })
  }

  async function reactivar(p: Producto) {
    await db.productos.update(p.codigo, { archivado: false })
  }

  if (editando || creando) {
    return (
      <FormularioProducto
        producto={editando}
        onSalir={() => {
          setEditando(null)
          setCreando(false)
        }}
      />
    )
  }

  if (ficha) {
    return (
      <FichaProducto
        codigo={ficha}
        alMando={esOwner}
        onVolver={() => setFicha(null)}
        onEditar={(p) => setEditando(p)}
      />
    )
  }

  return (
    <>
      <div className="titulo-con-accion">
        <h2>Productos</h2>
        {/* Estaba solo en Ajustes, que un empleado no puede abrir: la
            persona que atiende el mostrador y contesta los mensajes era
            justamente la unica que no podia mandar el catalogo. */}
        <CompartirCatalogo chico />
      </div>
      {/* Los precios de venta de muchos productos de una (16/12, COD-035). */}
      {esOwner && (
        <Link className="boton-chico" to="/precios-por-rentabilidad" style={{ display: 'inline-block', marginBottom: 10 }}>
          📈 Actualizar precios de venta por rentabilidad
        </Link>
      )}

      <div className="tarjeta">
        <input
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          placeholder="Buscar por código o nombre…"
          inputMode="search"
          disabled={verArchivados}
        />
        <select
          aria-label="Filtrar por proveedor"
          style={{ marginTop: 8 }}
          value={proveedorFiltro}
          onChange={(e) => setProveedorFiltro(e.target.value)}
          disabled={verArchivados}
        >
          <option value="">Todos los proveedores</option>
          <option value={FILTRO_SIN_PROVEEDOR}>— Sin proveedor asignado —</option>
          {cuantosFantasmas > 0 && (
            <option value={FILTRO_FANTASMA}>
              — Proveedor inexistente ({cuantosFantasmas}) —
            </option>
          )}
          {(proveedores ?? [])
            .filter((prov) => prov.activo !== false || prov.id === proveedorFiltro)
            .map((prov) => (
              <option key={prov.id} value={prov.id}>
                {prov.nombre}
                {prov.activo === false ? ' (inactivo)' : ''}
              </option>
            ))}
        </select>
        {proveedorFiltro === FILTRO_FANTASMA && (
          <div className="aviso aviso-ojo" style={{ marginTop: 8, marginBottom: 0 }}>
            Estos productos tienen cargado un proveedor cuya ficha no existe. No figuran como
            "sin proveedor" y tampoco aparecen dentro de ningún proveedor, así que no se los
            encuentra de otra forma. Entrá a cada uno y elegile el proveedor que corresponde.
          </div>
        )}
        {proveedorFiltro === FILTRO_FANTASMA &&
          asociados.map((mensaje, i) => (
            <div className="aviso aviso-ok" key={i}>
              {mensaje}
            </div>
          ))}
        {proveedorFiltro === FILTRO_FANTASMA &&
          (fantasmas ?? []).map((f) => (
            <AsociarFantasma
              key={f.nombre ?? 'sin-nombre'}
              nombre={f.nombre}
              productos={f.productos}
              proveedores={proveedores ?? []}
              onHecho={(mensaje) => setAsociados((prev) => [...prev, mensaje])}
            />
          ))}
        {proveedorFiltro === FILTRO_FANTASMA &&
          (fantasmas ?? []).length === 0 &&
          asociados.length > 0 && (
            <div className="aviso aviso-ok">
              No queda ningún producto con un proveedor inexistente. 🎉
            </div>
          )}
        <div className="botonera" style={{ marginTop: 10 }}>
          <button className="boton-principal" onClick={() => setCreando(true)}>
            + Producto nuevo
          </button>
          {(!!enLiquidacion || filtro === 'liquidacion') && !verArchivados && (
            <button
              className={filtro === 'liquidacion' ? 'boton-chico pestana activa' : 'boton-chico'}
              onClick={() => setFiltro(filtro === 'liquidacion' ? null : 'liquidacion')}
              aria-pressed={filtro === 'liquidacion'}
            >
              🏷️ En liquidación ({enLiquidacion ?? 0})
            </button>
          )}
        </div>
        <p className="silencio" style={{ marginTop: 8, marginBottom: 0 }}>
          {verArchivados
            ? 'Mostrando productos archivados'
            : `${total ?? '…'} productos en el catálogo${filtro ? ` · ${DESCRIPCION_FILTRO[filtro]}` : ''}`}
          {esOwner && (
            <>
              {' · '}
              <button className="boton-chico" onClick={() => setVerArchivados(!verArchivados)}>
                {verArchivados ? 'Ver catálogo activo' : 'Ver archivados'}
              </button>
            </>
          )}
        </p>
      </div>

      {esOwner && !verArchivados && resumen && (
        <div className="aviso aviso-ojo" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 0 }}>{resumen}</span>
          <button className="boton-chico" onClick={() => setVerAvisos(!verAvisos)} aria-expanded={verAvisos}>
            {verAvisos ? 'Ocultar los avisos' : 'Ver los avisos'}
          </button>
        </div>
      )}
      {esOwner && !verArchivados && verAvisos && (
        <>
          <Alerta
            n={bajoCosto}
            tono="error"
            activo={filtro === 'bajoCosto'}
            onToggle={() => setFiltro(filtro === 'bajoCosto' ? null : 'bajoCosto')}
          >
            <strong>{bajoCosto}</strong>{' '}
            {bajoCosto === 1 ? 'producto se vende' : 'productos se venden'} al costo o por debajo
            {bolsa.costo > 0 ? `, contando la bolsa de ${plata(bolsa.costo)} en los que la llevan` : ''}: cada unidad que sale es plata perdida.
          </Alerta>

          <Alerta
            n={costoRaro}
            tono="error"
            activo={filtro === 'costoSospechoso'}
            onToggle={() => setFiltro(filtro === 'costoSospechoso' ? null : 'costoSospechoso')}
          >
            <strong>{costoRaro}</strong>{' '}
            {costoRaro === 1 ? 'producto tiene' : 'productos tienen'} un costo que no cierra con
            su precio: se venden mucho más caro de lo que ese costo explica, como si al costo le
            faltara un cero. Ojo que el precio sugerido de esos productos sale por el piso.
          </Alerta>

          <Alerta
            n={repetidos}
            tono="ojo"
            activo={filtro === 'repetidos'}
            onToggle={() => setFiltro(filtro === 'repetidos' ? null : 'repetidos')}
          >
            <strong>{repetidos}</strong>{' '}
            {repetidos === 1 ? 'producto comparte' : 'productos comparten'} la descripción con
            otro. No todos están mal —tres proveedores pueden vender lo mismo— pero ahí están
            los que se cargaron dos veces con códigos distintos.
          </Alerta>

          <Alerta
            n={sinPrecio}
            tono="error"
            activo={filtro === 'sinPrecio'}
            onToggle={() => setFiltro(filtro === 'sinPrecio' ? null : 'sinPrecio')}
          >
            <strong>{sinPrecio}</strong>{' '}
            {sinPrecio === 1 ? 'producto no tiene' : 'productos no tienen'} precio de venta: no se
            pueden cargar en una venta ni aparecen en el catálogo que ven los clientes.
          </Alerta>

          <Alerta
            n={stockNegativo}
            tono="error"
            activo={filtro === 'stockNegativo'}
            onToggle={() => setFiltro(filtro === 'stockNegativo' ? null : 'stockNegativo')}
          >
            <strong>{stockNegativo}</strong>{' '}
            {stockNegativo === 1 ? 'producto tiene' : 'productos tienen'} el stock en negativo: se
            vendieron más unidades de las que figuraban.
          </Alerta>

          <Alerta
            n={atrasados}
            tono="error"
            activo={filtro === 'precioAtrasado'}
            onToggle={() => setFiltro(filtro === 'precioAtrasado' ? null : 'precioAtrasado')}
          >
            <strong>{atrasados}</strong>{' '}
            {atrasados === 1 ? 'producto está más barato' : 'productos están más baratos'} de lo
            que dice su propia rentabilidad. Con el costo y el markup que ya tienen cargados, el
            precio debería ser más alto.
          </Alerta>

          <Alerta
            n={agotados}
            tono="error"
            activo={filtro === 'sinStock'}
            onToggle={() => setFiltro(filtro === 'sinStock' ? null : 'sinStock')}
          >
            <strong>{agotados}</strong>{' '}
            {agotados === 1 ? 'producto se quedó' : 'productos se quedaron'} sin stock. Conviene
            reponerlos: registrando la compra al proveedor, el stock se actualiza solo.
          </Alerta>

          <Alerta
            n={precioViejo}
            tono="ojo"
            activo={filtro === 'precioViejo'}
            onToggle={() => setFiltro(filtro === 'precioViejo' ? null : 'precioViejo')}
          >
            <strong>{precioViejo}</strong> de {total} productos no se remarcan hace más de un año.
            El <strong>precio de venta</strong> quedó donde estaba mientras todo aumentaba.
          </Alerta>

          <Alerta
            n={sinNombre}
            tono="ojo"
            activo={filtro === 'sinNombre'}
            onToggle={() => setFiltro(filtro === 'sinNombre' ? null : 'sinNombre')}
          >
            <strong>{sinNombre}</strong>{' '}
            {sinNombre === 1 ? 'producto figura' : 'productos figuran'} solo con su código, sin
            nombre. Así salen en las ventas, en los reportes y en el catálogo.
          </Alerta>

          <Alerta
            n={desactualizados}
            tono="ojo"
            activo={filtro === 'costoViejo'}
            onToggle={() => setFiltro(filtro === 'costoViejo' ? null : 'costoViejo')}
          >
            <strong>{desactualizados}</strong> de {total} productos tienen el{' '}
            <strong>costo</strong> vencido o sin cargar. Esto no cambia lo que le cobrás al
            cliente: hace que el margen del reporte salga más alto de lo real.
            {esOwner && (
              <>
                {' '}
                <Link to="/revision-costos">
                  Corregirlos de a muchos, filtrando por proveedor →
                </Link>
              </>
            )}
          </Alerta>
        </>
      )}

      {esOwner && porResolver && (porResolver.sinCodigo > 0 || porResolver.deComodines > 0) && (
        <div className="aviso aviso-ojo">
          {porResolver.sinCodigo > 0 && (
            <>
              <strong>{porResolver.sinCodigo}</strong>{' '}
              {porResolver.sinCodigo === 1 ? 'venta se cargó' : 'ventas se cargaron'} sin código.{' '}
            </>
          )}
          {porResolver.deComodines > 0 && (
            <>
              <strong>{porResolver.deComodines}</strong>{' '}
              {porResolver.deComodines === 1 ? 'venta es' : 'ventas son'} de productos comodín
              (sin proveedor, costo ni precio).{' '}
            </>
          )}
          No dicen qué salió: no tienen margen ni mueven stock.{' '}
          <Link to="/ventas-sin-codigo">Ver y resolver →</Link>
        </div>
      )}
      {esOwner && solicitudes && solicitudes.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">
            {solicitudes.length} {solicitudes.length === 1 ? 'solicitud' : 'solicitudes'} de
            archivado pendiente{solicitudes.length === 1 ? '' : 's'}
          </p>
          <ul className="lista">
            {solicitudes.map((p) => (
              <li className="item" key={p.codigo} style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">{p.descripcion}</div>
                  <div className="item-sub">
                    {p.codigo} · pedido por {p.solicitudBorrado?.porNombre}
                    {p.solicitudBorrado?.cuando
                      ? ` · ${fechaLinda(fechaLocalISO(p.solicitudBorrado.cuando))}`
                      : ''}
                    {p.solicitudBorrado?.motivo ? ` · "${p.solicitudBorrado.motivo}"` : ''}
                  </div>
                  {/* Lo que hay que mirar antes de decidir: si queda
                      stock, archivarlo es dejar de poder venderlo. */}
                  <div className="item-sub">
                    Se vende a {plata(p.precioVenta)} · costo {plata(p.precioCompra)} ·{' '}
                    {p.stock === null || p.stock === undefined
                      ? 'stock sin llevar'
                      : `quedan ${p.stock}`}
                    {precioBajoCosto(p, bolsa) && (
                      <span className="chip chip-alerta" style={{ marginLeft: 6 }} title={bolsaEnElTitulo(bolsaDe(p, bolsa))}>
                        BAJO COSTO
                      </span>
                    )}
                  </div>
                  {!p.descontinuado && (
                    <p className="silencio" style={{ margin: '6px 0 0' }}>
                      Si todavía queda stock para vender, conviene{' '}
                      <button
                        className="boton-chico"
                        onClick={() => setEditando(p)}
                        style={{ padding: '2px 6px', minHeight: 0 }}
                      >
                        marcarlo como descontinuado
                      </button>{' '}
                      en vez de archivarlo: deja de pedir costo nuevo pero se puede seguir
                      vendiendo.
                    </p>
                  )}
                </div>
                <div className="botonera" style={{ flexShrink: 0 }}>
                  <button className="boton-chico" onClick={() => rechazarSolicitud(p)}>
                    Rechazar
                  </button>
                  <button
                    className="boton-chico boton-peligro"
                    onClick={() => aprobarSolicitud(p)}
                  >
                    Archivar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="tarjeta">
        {!resultados ? (
          <p className="vacio">Buscando…</p>
        ) : resultados.length === 0 ? (
          <p className="vacio">{verArchivados ? 'No hay productos archivados.' : 'Sin resultados.'}</p>
        ) : (
          <ul className="lista">
            {resultados.map((p) => {
              const margen = p.precioVenta
                ? margenPorcentual(p.precioVenta, costoConBolsa(p.precioCompra, bolsaDe(p, bolsa)))
                : null
              return (
                <li
                  className="item"
                  key={p.codigo}
                  onClick={() => {
                    if (verArchivados) return
                    if (esCompu) setFicha(p.codigo)
                    else setEditando(p)
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{p.descripcion}</div>
                    <div className="item-sub">
                      {p.codigo}
                      {(() => {
                        const estado = estadoDelProveedor(p, fichasPorId)
                        const texto = textoDelProveedor(estado)
                        if (!texto) return ''
                        // El fantasma se marca distinto: no es un dato
                        // mas del producto, es algo para arreglar.
                        return estado.tipo === 'fantasma' ? (
                          <span className="negativo"> · {texto}</span>
                        ) : (
                          ` · ${texto}`
                        )
                      })()}
                      {p.stock !== null && p.stock !== undefined ? ` · stock ${p.stock}` : ''}
                      {sinStock(p) && (
                        <span className="chip chip-alerta" style={{ marginLeft: 6 }}>
                          SIN STOCK
                        </span>
                      )}
                    </div>
                    <div className="item-sub">
                      Costo {plata(p.precioCompra)}
                      {p.fechaCompra ? ` (${fechaLinda(p.fechaCompra)})` : ''} · Precio desde{' '}
                      {p.fechaPrecioVenta ? fechaLinda(p.fechaPrecioVenta) : 'siempre'}
                    </div>
                    <div className="item-sub">
                      Margen {margen === null ? '—' : porcentaje(margen)}
                      {precioBajoCosto(p, bolsa) && (
                        <span className="chip chip-alerta" style={{ marginLeft: 6 }} title={bolsaEnElTitulo(bolsaDe(p, bolsa))}>
                          BAJO COSTO
                        </span>
                      )}
                      {(() => {
                        const raro = costoSospechoso(p)
                        if (!raro) return null
                        return (
                          <span className="chip chip-alerta" style={{ marginLeft: 6 }}>
                            COSTO RARO: {raro.veces.toFixed(0)}× lo que debería
                            {raro.costoProbable ? ` · ¿será ${plata(raro.costoProbable)}?` : ''}
                          </span>
                        )
                      })()}
                      {p.descontinuado ? (
                        <span className="chip" style={{ marginLeft: 6 }}>
                          Descontinuado
                        </span>
                      ) : (
                        <>
                          {costoDesactualizado(p) && (
                            <span className="chip chip-alerta" style={{ marginLeft: 6 }}>
                              COSTO VIEJO
                            </span>
                          )}
                          {precioDesactualizado(p) && (
                            <span className="chip chip-alerta" style={{ marginLeft: 6 }}>
                              PRECIO VIEJO
                            </span>
                          )}
                          {precioAtrasado(p, bolsa) && (
                            <span className="chip chip-alerta" style={{ marginLeft: 6 }}>
                              BAJO SU MARKUP
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {verArchivados ? (
                    <button className="boton-chico" onClick={() => reactivar(p)}>
                      Reactivar
                    </button>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="item-monto">
                        <PrecioConLiquidacion producto={p} />
                      </div>
                      <CompartirProducto producto={p} chico />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */

function FormularioProducto({
  producto,
  onSalir,
}: {
  producto: Producto | null
  onSalir: () => void
}) {
  const sesion = useSesion()
  const esOwner = estaAlMando(sesion.perfil)
  // La bolsa de regalo entra en el sugerido, el margen y el precio atrasado (COD-001).
  const bolsa = useBolsa()
  const nuevo = !producto
  const [codigo, setCodigo] = useState(producto?.codigo ?? '')
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? '')
  const [proveedorId, setProveedorId] = useState(producto?.proveedorId ?? '')
  const [nuevoProveedor, setNuevoProveedor] = useState('')
  const [precioCompra, setPrecioCompra] = useState(
    producto?.precioCompra != null ? String(producto.precioCompra) : '',
  )
  const [rentabilidad, setRentabilidad] = useState(
    producto?.rentabilidad != null ? String(Math.round(producto.rentabilidad * 100)) : '',
  )
  const [precioVenta, setPrecioVenta] = useState(
    producto?.precioVenta != null ? String(producto.precioVenta) : '',
  )
  const [fechaCompra, setFechaCompra] = useState(producto?.fechaCompra ?? '')
  // COD-009 (28/11): el precio con que se entró al campo, para saber al
  // salir si se escribió uno a mano; y la rentabilidad que había antes de
  // ponerla al día, para poder volver.
  const [precioAlEntrar, setPrecioAlEntrar] = useState<string | null>(null)
  const [rentabilidadAntes, setRentabilidadAntes] = useState<string | null>(null)
  const [comprobando, setComprobando] = useState(false)
  // Los que ya existen con esta descripcion. Se recalcula mientras
  // escribe, asi el aviso aparece antes de guardar y no despues.
  const parecidos = useLiveQuery(
    async () =>
      descripcion.trim().length < 3
        ? []
        : productosParecidos(descripcion, await db.productos.toArray(), producto?.codigo),
    [descripcion, producto?.codigo],
    [] as ProductoParecido[],
  )
  const [stock, setStock] = useState(
    producto?.stock != null ? String(producto.stock) : '',
  )
  const [descontinuado, setDescontinuado] = useState(producto?.descontinuado ?? false)
  const [generico, setGenerico] = useState(producto?.generico ?? false)
  // El precio de liquidación (COD-012): lo pone quien está al mando.
  const [precioLiquidacion, setPrecioLiquidacion] = useState(
    producto?.precioLiquidacion != null ? String(producto.precioLiquidacion) : '',
  )
  const [liquidacionHasta, setLiquidacionHasta] = useState(producto?.liquidacionHasta ?? '')
  // Si lleva la bolsa de regalo (COD-069): '' es «según el monto» de Ajustes.
  const [llevaBolsa, setLlevaBolsa] = useState<LlevaBolsa | ''>(producto?.llevaBolsa ?? '')
  const [error, setError] = useState('')
  useCambiosSinGuardar(nuevo ? 'un producto nuevo' : `los cambios de ${producto?.codigo}`, [
    codigo, descripcion, proveedorId, nuevoProveedor, precioCompra, rentabilidad,
    precioVenta, fechaCompra, stock, descontinuado, generico, precioLiquidacion, liquidacionHasta, llevaBolsa,
  ])
  const [mensaje, setMensaje] = useState('')

  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [])
  // De la tabla `historial`: la vieja, `historialProductos`, no se escribe
  // desde la version 6, y esta tarjeta mostraba solo lo de antes (06/11).
  const historial = useLiveQuery(
    async () =>
      producto
        ? cambiosDelProducto(await db.historial.where('[tabla+clave]').equals(['productos', producto.codigo]).toArray())
        : [],
    [producto?.codigo],
  )
  // Las compras de este producto (historial por codigo, punto 17 del 06/11).
  const compras = useLiveQuery(
    async () =>
      producto
        ? comprasDeProducto(producto.codigo, await db.movimientosProveedor.where('tipo').equals('compra').toArray())
        : [],
    [producto?.codigo],
  )

  const compraNum = leerNumero(precioCompra)
  const ventaNum = leerNumero(precioVenta)
  const rentNum = leerNumero(rentabilidad)
  // La de este producto, con el precio escrito y lo elegido en la ficha (COD-069).
  const conLoEscrito = { precioVenta: ventaNum, llevaBolsa: llevaBolsa || null }
  const suBolsa = bolsaDe(conLoEscrito, bolsa)
  const porQueSinBolsa = bolsa.costo > 0 && suBolsa === 0 ? llevaLaBolsa(conLoEscrito, bolsa).porque : null

  const sugerido = useMemo(() => {
    if (!compraNum || !rentNum) return null
    // La bolsa de regalo va sin margen: suma su costo y nada más (COD-001).
    return redondearPrecio(compraNum * (1 + rentNum / 100) + suBolsa)
  }, [compraNum, rentNum, suBolsa])

  const margen = ventaNum && compraNum ? margenPorcentual(ventaNum, compraNum + suBolsa) : null

  async function guardar() {
    const cod = codigo.trim().toUpperCase()
    if (!cod) return setError('Falta el código.')
    if (!descripcion.trim()) return setError('Falta la descripción.')
    if (nuevo) {
      // Tres preguntas, y la tercera --"no se pudo saber"-- NO es lo
      // mismo que "esta libre": ver lib/codigoNuevo.ts.
      const existeAca = (await db.productos.get(cod)) !== undefined
      let enLaNube: boolean | null = false
      if (nubeConfigurada && !existeAca) {
        setComprobando(true)
        enLaNube = await existeEnLaNube('productos', cod)
        setComprobando(false)
      }
      const problema = mensajeDeCodigo(decidirCodigoNuevo(existeAca, enLaNube), cod)
      if (problema) return setError(problema)
    }

    let idProveedor = proveedorId || null
    if (idProveedor === 'nuevo') {
      const nombre = nuevoProveedor.trim()
      if (!nombre) return setError('Escribí el nombre del proveedor nuevo.')
      // Mismo camino que usa la importacion del Excel: el id sale del
      // nombre, y si el proveedor ya existe lo reusa en vez de crear
      // una copia.
      idProveedor = await asegurarProveedor(nombre)
    }
    const nombreProveedor = idProveedor
      ? ((await db.proveedores.get(idProveedor))?.nombre ?? null)
      : null

    // Un empleado no puede cambiar el precio de venta: si lo intenta (el
    // campo esta deshabilitado en la UI, esto es el resguardo del lado
    // de los datos) se conserva el que ya tenia el producto.
    const ventaFinal = esOwner ? ventaNum : (producto?.precioVenta ?? ventaNum)

    // La liquidacion (COD-012): la cambia solo quien esta al mando; a los
    // demas se les conserva la que tenia, asi una edicion de stock no la
    // borra. Vacio es «sin liquidacion».
    let liquidacion: Pick<Producto, 'precioLiquidacion' | 'liquidacionHasta'> = {
      precioLiquidacion: producto?.precioLiquidacion ?? null,
      liquidacionHasta: producto?.liquidacionHasta ?? null,
    }
    if (esOwner) {
      const precioLiq = precioLiquidacion.trim() === '' ? null : leerNumero(precioLiquidacion)
      if (precioLiq !== null || liquidacionHasta) {
        const problema = problemaDeLaLiquidacion(
          precioLiq,
          liquidacionHasta || null,
          ventaFinal,
          // Una fecha que no cambio no se vuelve a controlar: una vencida que
          // quedo cargada no tiene que impedir guardar el stock.
          liquidacionHasta === (producto?.liquidacionHasta ?? '') ? '0000-00-00' : hoyISO(),
        )
        if (problema) return setError(problema)
      }
      liquidacion = { precioLiquidacion: precioLiq, liquidacionHasta: precioLiq !== null ? liquidacionHasta || null : null }
    }

    const cambioElCosto = compraNum !== (producto?.precioCompra ?? null)
    const tocoLaFecha = (fechaCompra || null) !== (producto?.fechaCompra ?? null)
    const fechaCompraFinal =
      cambioElCosto && !tocoLaFecha ? hoyISO() : fechaCompra || null

    const registro: Producto = {
      codigo: cod,
      descripcion: descripcion.trim(),
      proveedor: nombreProveedor,
      proveedorId: idProveedor,
      // Las dos fechas se comportan igual: cada una marca cuando se
      // toco SU numero. La del costo se ponia a mano y quedaba vieja
      // aunque el costo hubiera cambiado, que es justo lo que hacia que
      // el aviso de "costo vencido" no fuera confiable.
      //
      // Si la persona edito la fecha ella misma, se respeta: sirve para
      // cargar una compra de la semana pasada.
      fechaCompra: fechaCompraFinal,
      precioCompra: compraNum,
      rentabilidad: rentNum != null ? rentNum / 100 : null,
      precioVenta: ventaFinal,
      fechaPrecioVenta:
        ventaFinal !== producto?.precioVenta ? hoyISO() : (producto?.fechaPrecioVenta ?? null),
      busqueda: normalizar(`${cod} ${descripcion}`),
      stock: stock.trim() === '' ? null : leerNumero(stock),
      activo: true,
      // Un producto que nacio de la semilla no tiene «archivado» en el
      // servidor. Mandarlo en false es, para la regla, tocarlo, y a un
      // empleado se le rechazaba la edicion entera (ver motivoRechazo.ts).
      // Se manda solo si ya estaba, o si el producto es nuevo.
      ...(nuevo || producto?.archivado !== undefined
        ? { archivado: producto?.archivado ?? false }
        : {}),
      // Lo mismo con descontinuado (16/12, COD-040): mandarlo en false a uno
      // que nunca lo tuvo llenaba el historial de «descontinuado — → no».
      ...(descontinuado || producto?.descontinuado !== undefined ? { descontinuado } : {}),
      // Se manda solo si se marco, o si ya estaba: un producto que nunca la
      // tuvo no viaja con un campo nuevo en falso.
      ...(generico || producto?.generico !== undefined ? { generico } : {}),
      // Lo mismo con la liquidacion: un producto que nunca la tuvo no viaja
      // con los campos en null.
      ...(liquidacion.precioLiquidacion != null || producto?.precioLiquidacion !== undefined ? liquidacion : {}),
      // La bolsa (COD-069), lo mismo: solo si se eligió, o si ya estaba.
      ...(llevaBolsa || producto?.llevaBolsa !== undefined ? { llevaBolsa: llevaBolsa || null } : {}),
    }
    await db.productos.put(registro)
    // Si el codigo fue de un producto que se borro (le cambiaron el
    // codigo), la constancia ya no habla de este: ver olvidarBorrado.
    if (nuevo) await olvidarBorrado(cod)
    onSalir()
  }

  async function archivar() {
    if (!producto) return
    if (!confirm(`¿Archivar "${producto.descripcion}"? Deja de verse en el catálogo y en Caja, pero se conserva su historial de ventas y ediciones para siempre.`)) return
    await db.productos.update(producto.codigo, { archivado: true, solicitudBorrado: null })
    onSalir()
  }

  async function solicitarArchivado() {
    if (!producto || !sesion.email || !sesion.perfil) return
    const motivo = prompt('¿Por qué querés archivar este producto? (opcional)') ?? ''
    await db.productos.update(producto.codigo, {
      solicitudBorrado: {
        por: sesion.email,
        porNombre: sesion.perfil.nombre,
        cuando: Date.now(),
        motivo: motivo.trim() || null,
      },
    })
    setMensaje('Listo, le queda avisado al dueño para que lo autorice.')
  }

  return (
    <>
      <h2>{nuevo ? 'Producto nuevo' : 'Editar producto'}</h2>

      {error && <div className="aviso aviso-error">{error}</div>}
      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}
      {producto?.solicitudBorrado && (
        <div className="aviso aviso-ojo">
          {producto.solicitudBorrado.porNombre} pidió archivar este producto
          {producto.solicitudBorrado.motivo ? `: "${producto.solicitudBorrado.motivo}"` : '.'}
          {esOwner ? ' Podés autorizarlo o rechazarlo desde el listado de Productos.' : ' Está a la espera de que un dueño lo autorice.'}
        </div>
      )}

      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="p-codigo">Código</label>
          <input
            id="p-codigo"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            disabled={!nuevo}
            placeholder="Ej: MR002"
          />
          {!nuevo && esOwner && producto && (
            <CambiarElCodigo producto={producto} onListo={onSalir} />
          )}
        </div>
        <div className="campo">
          <label htmlFor="p-desc">Descripción</label>
          <input
            id="p-desc"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej: MATE GALLETA"
          />
          {/* Avisa, no frena. Tres proveedores distintos venden "LIMPIA
              BOMBILLA" y son tres productos con su propio costo: quien
              esta cargando es el unico que sabe si es otro o el mismo. */}
          {parecidos.length > 0 && (
            <div className="aviso aviso-ojo" style={{ marginTop: 8 }}>
              Ya {parecidos.length === 1 ? 'existe' : 'existen'}{' '}
              {parecidos.length === 1 ? 'un producto' : `${parecidos.length} productos`} con{' '}
              {parecidos.length === 1 ? 'esa descripción' : 'esa descripción o una casi igual'}:
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {parecidos.slice(0, 5).map(({ producto: otro, por }) => (
                  <li key={otro.codigo}>
                    <strong>{otro.codigo}</strong> · {otro.descripcion}
                    {otro.precioCompra != null && ` · costo ${plata(otro.precioCompra)}`}
                    {por === 'casi-igual' && ' (casi igual)'}
                  </li>
                ))}
              </ul>
              <div className="silencio" style={{ marginTop: 6 }}>
                ¿Es otro producto? Si es el mismo, conviene editar el que ya está en vez de
                cargarlo de nuevo: si no, el stock y las ventas quedan repartidos entre los dos.
              </div>
            </div>
          )}
        </div>
        <div className="campo">
          <label htmlFor="p-prov">Proveedor</label>
          <select
            id="p-prov"
            value={proveedorId}
            onChange={(e) => setProveedorId(e.target.value)}
          >
            <option value="">Sin proveedor</option>
            {(proveedores ?? [])
              .filter((prov) => prov.activo !== false || prov.id === producto?.proveedorId)
              .map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.nombre}
                  {prov.activo === false ? ' (inactivo)' : ''}
                </option>
              ))}
            <option value="nuevo">+ Proveedor nuevo…</option>
          </select>
          {/* Sandra pregunto "¿por que no se ven todos los proveedores?":
              porque los inactivos no entran en esta lista, a proposito, y
              nada lo decia. Ahora lo dice, y dice donde se arregla. */}
          {(() => {
            const escondidos = (proveedores ?? []).filter(
              (prov) => prov.activo === false && prov.id !== producto?.proveedorId,
            ).length
            if (escondidos === 0) return null
            return (
              <p className="silencio" style={{ marginTop: 4, marginBottom: 0 }}>
                Acá aparecen solo los proveedores activos. Hay {escondidos}{' '}
                {escondidos === 1 ? 'inactivo que no se muestra' : 'inactivos que no se muestran'}
                : se reactivan desde Proveedores, entrando a la ficha.
              </p>
            )
          })()}
          {proveedorId === 'nuevo' && (
            <input
              style={{ marginTop: 8 }}
              value={nuevoProveedor}
              onChange={(e) => setNuevoProveedor(e.target.value)}
              placeholder="Nombre del proveedor nuevo"
              autoFocus
            />
          )}
        </div>
      </div>

      <div className="tarjeta">
        <p className="tarjeta-titulo">Precios</p>
        <div className="grilla grilla-2">
          <div className="campo">
            <label htmlFor="p-compra">Precio de compra</label>
            <CampoPlata id="p-compra" value={precioCompra} onChange={setPrecioCompra} placeholder="0" />
          </div>
          <div className="campo">
            <label htmlFor="p-fecha">Fecha de compra</label>
            <input
              id="p-fecha"
              type="date"
              value={fechaCompra}
              onChange={(e) => setFechaCompra(e.target.value)}
            />
          </div>
        </div>

        <div className="grilla grilla-2">
          <div className="campo">
            <label htmlFor="p-rent">Rentabilidad objetivo (%)</label>
            <input
              id="p-rent"
              inputMode="decimal"
              value={rentabilidad}
              onChange={(e) => {
                setRentabilidad(e.target.value)
                // La escribió a mano: el aviso de que se puso sola ya no va.
                setRentabilidadAntes(null)
              }}
              placeholder="130"
            />
          </div>
          <div className="campo">
            <label htmlFor="p-venta">Precio de venta</label>
            <CampoPlata
              id="p-venta"
              value={precioVenta}
              onChange={setPrecioVenta}
              onFocus={() => setPrecioAlEntrar(precioVenta)}
              onBlur={() => {
                // Un precio escrito a mano pone al día la rentabilidad
                // (COD-009): si no, el producto queda como «precio
                // atrasado» por una rentabilidad que ya no se quiere.
                const escrito = precioAlEntrar !== null && precioVenta !== precioAlEntrar
                setPrecioAlEntrar(null)
                if (!escrito) return
                const nueva = rentabilidadDelPrecio(leerNumero(precioVenta), leerNumero(precioCompra), suBolsa)
                if (nueva === null || nueva === leerNumero(rentabilidad)) return
                setRentabilidadAntes(rentabilidad)
                setRentabilidad(String(nueva))
              }}
              placeholder="0"
              disabled={!nuevo && !esOwner}
            />
            {!nuevo && !esOwner && (
              <p className="silencio" style={{ marginTop: 4 }}>
                Solo un dueño puede cambiar el precio de venta.
              </p>
            )}
          </div>
        </div>

        {sugerido !== null && (esOwner || nuevo) && (
          <div className="fila">
            <span className="fila-etiqueta">
              Precio sugerido según rentabilidad
              {suBolsa > 0 && <span className="silencio"> (con {plata(suBolsa)} de la bolsa de regalo)</span>}
            </span>
            <span className="fila-valor">
              {plata(sugerido)}{' '}
              <button
                className="boton-chico"
                style={{ marginLeft: 6 }}
                onClick={() => setPrecioVenta(String(sugerido))}
              >
                Usar
              </button>
            </span>
          </div>
        )}

        {rentabilidadAntes !== null && rentabilidad !== rentabilidadAntes && (
          <p className="aviso" role="status" style={{ margin: '8px 0' }}>
            Con el precio que pusiste, la rentabilidad quedó en {rentabilidad} %
            {rentabilidadAntes ? ` (antes ${rentabilidadAntes} %)` : ''}: así no aparece como precio
            atrasado.{' '}
            <button
              className="boton-chico"
              onClick={() => {
                setRentabilidad(rentabilidadAntes)
                setRentabilidadAntes(null)
              }}
            >
              {rentabilidadAntes ? `Dejar ${rentabilidadAntes} %` : 'Dejarla vacía'}
            </button>
          </p>
        )}

        {margen !== null && ventaNum && compraNum && (
          <div className="fila destacada" aria-label="Margen real">
            <span className="fila-etiqueta">
              Margen real
              {suBolsa > 0 && <span className="silencio"> (con {plata(suBolsa)} de la bolsa de regalo)</span>}
              {porQueSinBolsa && <span className="silencio"> (sin bolsa de regalo)</span>}
            </span>
            {/* El monto y el % de la misma cuenta, con la bolsa (COD-059). */}
            <span className={ventaNum - compraNum - suBolsa > 0 ? 'fila-valor' : 'fila-valor negativo'}>
              {plata(ventaNum - compraNum - suBolsa)} · {porcentaje(margen)}
            </span>
          </div>
        )}

        {esOwner ? (
          <div className="campo" style={{ marginTop: 10 }}>
            <label htmlFor="p-lleva-bolsa">Lleva bolsa de regalo</label>
            <select id="p-lleva-bolsa" value={llevaBolsa} onChange={(e) => setLlevaBolsa(e.target.value as LlevaBolsa | '')}>
              <option value="">Según el monto de Ajustes</option>
              <option value="si">Sí</option>
              <option value="no">No</option>
            </select>
            <div className="item-sub" aria-label="Bolsa de este producto">
              {bolsa.costo === 0
                ? 'Todavía no hay costo de bolsa cargado en Ajustes.'
                : suBolsa > 0
                  ? `Lleva la bolsa: suma ${plata(suBolsa)} al costo de cada venta.`
                  : porQueSinBolsa === 'monto'
                    ? `No lleva bolsa: su precio es de menos de ${plata(bolsa.sinBolsaDebajoDe)} (Ajustes → «Bolsa de regalo»).`
                    : 'No lleva bolsa: así está elegido acá.'}
            </div>
          </div>
        ) : (
          porQueSinBolsa && <p className="silencio" style={{ marginTop: 8 }}>Este producto no lleva bolsa de regalo.</p>
        )}

        {producto?.fechaPrecioVenta && (
          <p className="silencio" style={{ marginTop: 8 }}>
            Precio de venta actualizado el {fechaLinda(producto.fechaPrecioVenta)}.
          </p>
        )}
      </div>

      {esOwner ? (
        <div className="tarjeta" aria-label="Liquidación">
          <p className="tarjeta-titulo">Liquidación</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            Mientras vale, la Caja cobra este precio y muestra el de lista tachado, y el producto no cuenta como
            precio atrasado. Al pasar la fecha de fin vuelve solo al precio de lista. Dejalo vacío para que no
            esté en liquidación.
          </p>
          <div className="grilla grilla-2">
            <div className="campo">
              <label htmlFor="p-liquidacion">Precio de liquidación</label>
              <CampoPlata id="p-liquidacion" value={precioLiquidacion} onChange={setPrecioLiquidacion} placeholder="Sin liquidación" />
            </div>
            <div className="campo">
              <label htmlFor="p-liquidacion-hasta">Hasta (opcional)</label>
              <input id="p-liquidacion-hasta" type="date" value={liquidacionHasta} onChange={(e) => setLiquidacionHasta(e.target.value)} />
            </div>
          </div>
          {producto && liquidacionTerminada(producto, hoyISO()) && (
            <p className="silencio" style={{ marginBottom: 0 }}>
              La liquidación terminó el {fechaLinda(producto.liquidacionHasta)}: ya se cobra el precio de lista.
            </p>
          )}
          {(precioLiquidacion || liquidacionHasta) && (
            <button
              className="boton-chico"
              onClick={() => {
                setPrecioLiquidacion('')
                setLiquidacionHasta('')
              }}
            >
              Sacar la liquidación
            </button>
          )}
        </div>
      ) : (
        producto &&
        precioDeLiquidacion(producto, hoyISO()) !== null && (
          <div className="aviso aviso-ojo">
            En liquidación a {plata(producto.precioLiquidacion)}
            {producto.liquidacionHasta ? ` hasta el ${fechaLinda(producto.liquidacionHasta)}` : ''}. La pone o la saca
            quien está al mando.
          </div>
        )
      )}

      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="p-stock">Stock (dejalo vacío si no querés controlarlo)</label>
          <input
            id="p-stock"
            type="number"
            inputMode="numeric"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="Sin control de stock"
          />
        </div>
        <p className="silencio">
          Si cargás un número, cada venta lo descuenta sola.
        </p>
      </div>

      <div className="tarjeta">
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
            fontSize: '0.92rem',
          }}
        >
          <input
            type="checkbox"
            checked={descontinuado}
            onChange={(e) => setDescontinuado(e.target.checked)}
            style={{ width: 'auto' }}
          />
          Ya no se fabrica / no se repone
        </label>
        <p className="silencio" style={{ marginTop: 6, marginBottom: 0 }}>
          Sigue viéndose en el catálogo y se puede seguir vendiendo (por si queda stock), pero
          deja de figurar como "costo desactualizado" — nadie va a actualizar el costo de algo
          que no se vuelve a comprar.
        </p>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
            fontSize: '0.92rem',
            marginTop: 12,
          }}
        >
          <input
            type="checkbox"
            checked={generico}
            onChange={(e) => setGenerico(e.target.checked)}
            style={{ width: 'auto' }}
          />
          Producto genérico: pide qué salió al venderlo
        </label>
        <p className="silencio" style={{ marginTop: 6, marginBottom: 0 }}>
          Para productos como «SALDOS – DE TODO»: en Caja, la venta pide escribir qué se vendió y
          queda guardada con eso. Los comodines sin proveedor, costo ni precio ya lo piden solos.
        </p>
      </div>

      {compras && compras.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Compras ({compras.length})</p>
          <ul className="lista">
            {compras.slice(0, 8).map((c, i) => (
              <li className="item" key={`${c.fecha}-${i}`}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">
                    {(proveedores ?? []).find((x) => x.id === c.proveedorId)?.nombre ?? c.proveedorId}
                  </div>
                  <div className="item-sub">
                    {fechaLinda(c.fecha)} · {c.cantidad} u.{c.comprobante ? ` · ${c.comprobante}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className="item-monto">{plata(c.costoUnitario)}</div>
                  {c.costoConFlete != null && (
                    <div className="item-sub">con flete {plata(c.costoConFlete)}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {compras.length > 8 && (
            <p className="silencio" style={{ marginBottom: 0 }}>
              Y {compras.length - 8} más antes.
            </p>
          )}
        </div>
      )}

      {historial && historial.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Historial de ediciones</p>
          <ul className="lista">
            {historial.slice(0, 10).map((h) => (
              <li className="item-ayuda" key={h.id} style={{ padding: '8px 0' }}>
                <div className="item-sub">
                  <strong>{h.quienNombre}</strong> cambió <strong>{etiquetaCampo(h.campo)}</strong>:{' '}
                  {comoSeLee(h.valorAnterior, h.campo)} → {comoSeLee(h.valorNuevo, h.campo)}
                  <br />
                  {fechaLinda(fechaLocalISO(h.cuando))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!nuevo && producto && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Pasarle este producto a un cliente</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            Abre tu WhatsApp con el nombre, el precio y el enlace al catálogo ya escritos.
            Vos elegís a quién mandárselo.
          </p>
          <CompartirProducto
            producto={{ ...producto, precioVenta: ventaNum ?? producto.precioVenta }}
          />
        </div>
      )}

      <div className="botonera">
        <button onClick={onSalir}>Cancelar</button>
        <button className="boton-principal" onClick={guardar} disabled={comprobando}>
          {comprobando ? 'Comprobando…' : 'Guardar'}
        </button>
      </div>
      {!nuevo && !producto?.solicitudBorrado && (
        <button
          className="boton-peligro"
          style={{ width: '100%', marginTop: 8 }}
          onClick={esOwner ? archivar : solicitarArchivado}
        >
          {esOwner ? 'Archivar producto' : 'Solicitar archivado'}
        </button>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */

/**
 * Un aviso del catalogo con su boton para filtrar. Se desaparece solo
 * cuando no hay nada que avisar, asi el llamador no tiene que repetir
 * el chequeo en cada uno.
 */
function Alerta({
  n,
  tono,
  activo,
  onToggle,
  children,
}: {
  n: number | undefined
  tono: 'error' | 'ojo'
  activo: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  if (n === undefined || n === 0) return null
  return (
    <div className={tono === 'error' ? 'aviso aviso-error' : 'aviso aviso-ojo'}>
      {children}{' '}
      <button className="boton-chico" style={{ marginTop: 6 }} onClick={onToggle}>
        {activo ? 'Ver todos' : 'Ver esos productos'}
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ */

/**
 * Un proveedor que los productos usan y que no tiene ficha, con el
 * boton para engancharlos.
 *
 * Se resuelve de a un proveedor y mostrando antes que productos se van
 * a tocar. En la base real son 850 productos en 97 nombres: una
 * limpieza automatica de todo eso seria un cambio enorme hecho a
 * ciegas, y de a un producto no se termina nunca. El medio es este.
 */
function AsociarFantasma({
  nombre,
  productos,
  proveedores,
  onHecho,
}: {
  nombre: string | null
  productos: number
  proveedores: Proveedor[]
  onHecho: (mensaje: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lista = useLiveQuery(
    async () => (abierto && nombre ? productosDelFantasma(nombre) : []),
    [abierto, nombre],
  )
  const parecida = useMemo(
    () => (nombre ? fichaParecida(nombre, proveedores) : null),
    [nombre, proveedores],
  )

  if (!nombre) {
    return (
      <div className="aviso" style={{ marginTop: 8 }}>
        Hay {productos} {productos === 1 ? 'producto' : 'productos'} con un proveedor sin
        nombre. A esos hay que asignarles el proveedor de a uno, entrando a cada producto.
      </div>
    )
  }

  async function asociar(usarFicha?: Proveedor) {
    if (!nombre) return
    const aDonde = usarFicha ? usarFicha.nombre : nombre
    if (
      !confirm(
        `Vas a asociar ${productos} ${productos === 1 ? 'producto' : 'productos'} a "${aDonde}".\n\n${
          usarFicha
            ? `Se usa la ficha que ya existe, y "${nombre}" queda como otro nombre suyo para que no se vuelva a separar.`
            : 'Se crea la ficha con ese nombre.'
        }\n\nNo se tocan precios, costos ni stock. Queda en el historial.`,
      )
    )
      return

    setTrabajando(true)
    setError(null)
    try {
      const r = await asociarFantasma(nombre, usarFicha)
      onHecho(
        `${r.productos} ${r.productos === 1 ? 'producto quedó asociado' : 'productos quedaron asociados'} a "${r.fichaNombre}"${r.creada ? ', con la ficha recién creada' : ', reusando la ficha que ya existía'}.`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <div className="tarjeta" style={{ marginTop: 8 }}>
      <div className="fila" style={{ borderBottom: 'none' }}>
        <span className="fila-etiqueta">
          <strong style={{ color: 'var(--tinta)' }}>{nombre}</strong>
          <br />
          {productos} {productos === 1 ? 'producto' : 'productos'}
        </span>
        <button className="boton-chico" onClick={() => setAbierto((v) => !v)}>
          {abierto ? 'Cerrar' : 'Ver y asociar'}
        </button>
      </div>

      {abierto && (
        <>
          {error && <div className="aviso aviso-error">{error}</div>}

          {parecida && (
            <div className="aviso aviso-ojo">
              Ya existe un proveedor que se llama <strong>{parecida.nombre}</strong>. ¿Es el
              mismo?
              <div className="botonera" style={{ marginTop: 8 }}>
                <button
                  className="boton-principal"
                  disabled={trabajando}
                  onClick={() => asociar(parecida)}
                >
                  Sí, asociar a "{parecida.nombre}"
                </button>
              </div>
            </div>
          )}

          <p className="silencio" style={{ marginTop: 0 }}>
            Estos son los productos que se van a asociar. No se tocan precios, costos ni
            stock.
          </p>
          <ul className="lista" style={{ maxHeight: 260, overflowY: 'auto' }}>
            {(lista ?? []).slice(0, 100).map((p) => (
              <li className="item" key={p.codigo}>
                <div className="item-titulo">{p.descripcion}</div>
                <div className="item-sub">{p.codigo}</div>
              </li>
            ))}
          </ul>
          {(lista ?? []).length > 100 && (
            <p className="silencio">y {(lista ?? []).length - 100} más.</p>
          )}

          <button
            className="boton-principal"
            style={{ width: '100%', marginTop: 8 }}
            disabled={trabajando}
            onClick={() => asociar()}
          >
            {trabajando
              ? 'Asociando…'
              : parecida
                ? `No, crear ficha nueva "${nombre}"`
                : `Crear ficha "${nombre}" y asociar ${productos}`}
          </button>
        </>
      )}
    </div>
  )
}

/**
 * Cambiarle el código a un producto que ya existe.
 *
 * Vive adentro del formulario, debajo del campo que está deshabilitado:
 * es ahí donde alguien se da cuenta de que quiere cambiarlo.
 *
 * El código es la clave del producto, así que esto no edita un campo:
 * muda el producto con sus ventas y sus compras. Por eso pide
 * confirmación y muestra antes cuántos registros toca.
 */
function CambiarElCodigo({
  producto,
  onListo,
}: {
  producto: Producto
  onListo: () => void
}) {
  const sesion = useSesion()
  const [abierto, setAbierto] = useState(false)
  const [nuevoCodigo, setNuevoCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  // Si el codigo nuevo ya es de otro producto: puede ser el mismo
  // producto cargado dos veces (el caso de LST014 y LST016), y entonces
  // lo que hace falta no es cambiar el codigo sino unirlos.
  const [ocupadoPor, setOcupadoPor] = useState<Producto | null>(null)

  const cuentas = useLiveQuery(async () => {
    const [ventas, movimientos, historial] = await Promise.all([
      db.ventas.where('codigo').equals(producto.codigo).toArray(),
      db.movimientosProveedor.toArray(),
      db.historial.where('[tabla+clave]').equals(['productos', producto.codigo]).count(),
    ])
    return armarCambioCodigo(producto, '', ventas, movimientos, historial)
  }, [producto.codigo])

  if (!abierto) {
    return (
      <button
        className="boton-chico"
        style={{ marginTop: 6 }}
        onClick={() => setAbierto(true)}
      >
        Cambiar el código
      </button>
    )
  }

  async function cambiar() {
    const cod = nuevoCodigo.trim().toUpperCase()
    if (!cod) return setError('Escribí el código nuevo.')
    setError(null)
    setOcupadoPor(null)

    const elOtro = cod === producto.codigo ? undefined : await db.productos.get(cod)
    if (elOtro) {
      setOcupadoPor(elOtro)
      return
    }

    // La misma puerta que al crear: no pisar un código que ya existe
    // acá o en el servidor, y no hacerlo a ciegas sin conexión.
    setTrabajando(true)
    const existeAca = (await db.productos.get(cod)) !== undefined
    let enLaNube: boolean | null = false
    if (nubeConfigurada && !existeAca) enLaNube = await existeEnLaNube('productos', cod)
    setTrabajando(false)
    const problema = mensajeDeCodigo(decidirCodigoNuevo(existeAca, enLaNube), cod)
    if (problema) return setError(problema)

    if (!cuentas) return
    if (!confirm(textoDeConfirmacionCambioCodigo({ ...cuentas, codigoNuevo: cod }))) return

    setTrabajando(true)
    try {
      const r = await cambiarCodigo(producto.codigo, cod, sesion.email)
      if (r === 'ocupado') setError(`Ya existe un producto con el código ${cod}.`)
      else if (r === 'no-existe') setError('Ese producto ya no está. Actualizá la pantalla.')
      else if (r === 'es-el-mismo') setError('Es el mismo código.')
      else onListo()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  async function unir(queda: Producto) {
    setError(null)
    const [ventas, movimientos] = await Promise.all([
      db.ventas.where('codigo').equals(producto.codigo).toArray(),
      db.movimientosProveedor.toArray(),
    ])
    const vista = armarUnionProductos(queda, producto, ventas, movimientos)
    if (!confirm(textoDeConfirmacionUnionProductos(vista))) return
    setTrabajando(true)
    try {
      const r = await unirProductos(producto.codigo, queda.codigo)
      if (r === 'no-existe') setError('Uno de los dos productos ya no está. Actualizá la pantalla.')
      else if (r === 'es-el-mismo') setError('Es el mismo código.')
      else onListo()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <div className="aviso aviso-ojo" style={{ marginTop: 8 }}>
      <strong>Cambiar el código</strong>
      <p className="silencio" style={{ marginTop: 4 }}>
        El producto se lleva su{' '}
        {cuentas ? `${cuentas.ventas} ventas y ${cuentas.compras} compras` : 'historial de ventas'}{' '}
        al código nuevo, y <strong>{producto.codigo} queda libre</strong>.
        {cuentas && cuentas.historialQueQueda > 0 && (
          <>
            {' '}
            Los {cuentas.historialQueQueda} renglones de historial de {producto.codigo} quedan
            donde están: el historial no se puede editar, a propósito.
          </>
        )}
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          value={nuevoCodigo}
          onChange={(e) => setNuevoCodigo(e.target.value)}
          placeholder="Código nuevo"
          style={{ flexGrow: 1, minWidth: 0 }}
        />
        <button
          className="boton-chico"
          style={{ flex: 'none' }}
          disabled={trabajando}
          onClick={() => void cambiar()}
        >
          {trabajando ? 'Un momento…' : 'Cambiar'}
        </button>
      </div>
      {error && (
        <div className="item-sub negativo" style={{ marginTop: 6 }}>
          {error}
        </div>
      )}
      {ocupadoPor && (
        <div style={{ marginTop: 8 }}>
          <p style={{ margin: 0 }}>
            <strong>{ocupadoPor.codigo}</strong> ya es «{ocupadoPor.descripcion}»
            {ocupadoPor.archivado ? ' (archivado)' : ''}.
          </p>
          <p className="silencio" style={{ marginTop: 4 }}>
            Si es el mismo producto cargado dos veces, se pueden unir: las ventas, las compras y
            el stock de {producto.codigo} pasan a {ocupadoPor.codigo}, que conserva su
            descripción, su costo y su precio. {producto.codigo} queda archivado.
          </p>
          <button
            className="boton-chico"
            disabled={trabajando}
            onClick={() => void unir(ocupadoPor)}
          >
            Unir {producto.codigo} con {ocupadoPor.codigo}
          </button>
        </div>
      )}
      <button
        className="boton-chico"
        style={{ marginTop: 6 }}
        onClick={() => {
          setAbierto(false)
          setError(null)
          setOcupadoPor(null)
        }}
      >
        Dejarlo como está
      </button>
    </div>
  )
}

/** El título del cartel BAJO COSTO: contra qué se compara (COD-059). */
function bolsaEnElTitulo(bolsa: number): string {
  return bolsa > 0 ? `Contando la bolsa de regalo de ${plata(bolsa)}` : 'Al costo o por debajo'
}
