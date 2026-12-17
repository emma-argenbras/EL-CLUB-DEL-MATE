import { useEffect, useMemo, useRef, useState } from 'react'
import { useUnaVez } from '../lib/unaVez'
import { useCambiosSinGuardar } from '../lib/sinGuardar'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useSearchParams } from 'react-router-dom'
import {
  conMotivo,
  db,
  nuevoId,
  olvidarBorradoDeProveedor,
  productoVisible,
  MEDIOS_PAGO,
  type MedioPago,
  type MovimientoProveedor,
  type Producto,
  type Proveedor,
} from '../db/db'
import { costoDesactualizado } from '../lib/calculos'
import {
  avisoDeAumentoGrande,
  costoAumentado,
  esAumentoGrande,
  motivoDelAumento,
  productosElegidos,
  textoDeConfirmacionAumento,
  textoDelAumentoHecho,
} from '../lib/aumentoCostos'
import { FORMAS_DE_COMPRA, tipoSegunCuenta, type CuentaDePago } from '../db/db'
import { useCuentas } from '../lib/useCuentas'
import { cuentasParaElPago, problemaDelPago, queDescuenta } from '../lib/pagoProveedor'
import { deshacerPase } from '../db/pagosComoGasto'
import { idDeProveedor } from '../lib/idProveedor'
import { enlaceWhatsApp, soloDigitos } from '../lib/whatsapp'
import { fechaLinda, hoyISO, leerNumero, normalizar, plata } from '../lib/formato'
import { egresoIgual, preguntaPagoRepetido } from '../lib/egresoRepetido'
import { useSesion } from '../sync/useSesion'
import { estaAlMando } from '../sync/permisos'
import CampoPlata from '../componentes/CampoPlata'
import { saldoDeMovimientos } from '../lib/cuentasCorrientes'

export default function Proveedores() {
  const [params] = useSearchParams()
  const [consulta, setConsulta] = useState('')
  // ?ver=<id> abre la ficha directo (lo usa el ingreso de mercaderia).
  const [seleccionado, setSeleccionado] = useState<string | null>(params.get('ver'))
  const [creando, setCreando] = useState(false)
  // ?cuenta=1 baja directo a la cuenta corriente (lo usa Cuentas corrientes).
  const irALaCuenta = params.get('cuenta') === '1'
  const alMando = estaAlMando(useSesion().perfil)

  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [])
  const productos = useLiveQuery(
    () => db.productos.filter(productoVisible).toArray(),
    [],
  )

  const resumen = useMemo(() => {
    const mapa = new Map<string, { cantidad: number; vencidos: number }>()
    for (const p of productos ?? []) {
      if (!p.proveedorId) continue
      const actual = mapa.get(p.proveedorId) ?? { cantidad: 0, vencidos: 0 }
      actual.cantidad += 1
      if (costoDesactualizado(p)) actual.vencidos += 1
      mapa.set(p.proveedorId, actual)
    }
    return mapa
  }, [productos])

  const sinProveedor = useMemo(
    () => (productos ?? []).filter((p) => !p.proveedorId).length,
    [productos],
  )

  const proveedor = seleccionado ? (proveedores ?? []).find((p) => p.id === seleccionado) : null

  if (proveedor) {
    return (
      <DetalleProveedor
        proveedor={proveedor}
        productos={(productos ?? []).filter((p) => p.proveedorId === proveedor.id)}
        onVolver={() => setSeleccionado(null)}
        irALaCuenta={irALaCuenta && proveedor.id === params.get('ver')}
      />
    )
  }

  const lista = (proveedores ?? []).filter((p) =>
    consulta ? normalizar(p.nombre).includes(normalizar(consulta)) : true,
  )

  return (
    <>
      <h2>Proveedores</h2>

      <div className="tarjeta">
        <input
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          placeholder="Buscar proveedor…"
        />
        <div className="botonera" style={{ marginTop: 10 }}>
          <Link className="boton-chico" to="/ingreso" style={{ fontWeight: 700 }}>
            📦 Ingreso de mercadería
          </Link>
          {alMando && (
            <Link className="boton-chico" to="/cuentas-corrientes" style={{ fontWeight: 700 }}>
              💰 Cuentas corrientes
            </Link>
          )}
          <button className="boton-principal" onClick={() => setCreando(true)}>
            + Proveedor nuevo
          </button>
        </div>
      </div>

      {creando && <FormularioProveedor onSalir={() => setCreando(false)} />}

      {sinProveedor > 0 && (
        <div className="aviso aviso-ojo">
          <strong>{sinProveedor}</strong> productos todavía no tienen proveedor asignado. Podés
          asignarlo desde Productos, al editar cada uno.
        </div>
      )}

      <div className="tarjeta">
        {!proveedores ? (
          <p className="vacio">Cargando…</p>
        ) : lista.length === 0 ? (
          <p className="vacio">Sin resultados.</p>
        ) : (
          <ul className="lista">
            {lista.map((p) => {
              const datos = resumen.get(p.id) ?? { cantidad: 0, vencidos: 0 }
              return (
                <li className="item" key={p.id} onClick={() => setSeleccionado(p.id)}>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{p.nombre}</div>
                    <div className="item-sub">
                      {datos.cantidad} {datos.cantidad === 1 ? 'producto' : 'productos'}
                      {p.contacto ? ` · ${p.contacto}` : ''}
                    </div>
                  </div>
                  {p.activo === false && <span className="chip">Inactivo</span>}
                  {datos.vencidos > 0 && (
                    <span className="chip chip-alerta">{datos.vencidos} costo vencido</span>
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

/**
 * Los campos de la ficha de un proveedor. Uno solo, para el alta y para
 * la edicion.
 *
 * Antes eran dos formularios distintos: el alta pedia nombre y
 * contacto, la edicion agregaba los otros nombres. Resultado: un
 * proveedor cargado nuevo nacia a medias y habia que entrar a editarlo
 * para completarlo, cosa que nadie hace. Con la carga a mano eso es la
 * diferencia entre tener la ficha del proveedor o no tenerla.
 *
 * Los datos son los que hacen falta para COMPRARLE: por donde se le
 * escribe, a quien, a que cuenta se le transfiere y con que
 * condiciones. No es una agenda: es lo que se necesita a la hora de
 * reponer.
 */
function CamposProveedor({
  valores,
  alCambiar,
}: {
  valores: FichaProveedor
  alCambiar: (cambios: Partial<FichaProveedor>) => void
}) {
  const campo = (
    clave: keyof FichaProveedor,
    etiqueta: string,
    extra: { placeholder?: string; autoFocus?: boolean } = {},
  ) => (
    <div className="campo">
      <label htmlFor={`pf-${clave}`}>{etiqueta}</label>
      <input
        id={`pf-${clave}`}
        value={valores[clave] ?? ''}
        onChange={(e) => alCambiar({ [clave]: e.target.value })}
        {...extra}
      />
    </div>
  )

  return (
    <>
      {campo('nombre', 'Nombre', { placeholder: 'Ej: MOHICANO', autoFocus: true })}
      {campo('contacto', 'Teléfono / WhatsApp', { placeholder: 'Ej: 345 4123456' })}

      <div className="campo">
        <label htmlFor="pf-comoSeCompra">¿Cómo se le compra?</label>
        <select
          id="pf-comoSeCompra"
          value={valores.comoSeCompra ?? ''}
          onChange={(e) => alCambiar({ comoSeCompra: e.target.value })}
        >
          <option value="">Sin especificar</option>
          {FORMAS_DE_COMPRA.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {campo('web', 'Página web o Instagram', { placeholder: '@mohicano o mohicano.com.ar' })}
      {campo('ciudad', 'Ciudad', { placeholder: 'Ej: Concordia' })}
      {campo('aliasCbu', 'Alias o CBU para transferir')}
      {campo('titular', 'Titular de esa cuenta', { placeholder: 'A nombre de quién' })}

      <div className="campo">
        <label htmlFor="pf-notas">Condiciones</label>
        <textarea
          id="pf-notas"
          rows={3}
          value={valores.notas ?? ''}
          onChange={(e) => alCambiar({ notas: e.target.value })}
          placeholder="Forma de pago, plazo, mínimo de compra…"
        />
      </div>

      <div className="campo">
        <label htmlFor="pf-alias">Otros nombres</label>
        <input
          id="pf-alias"
          value={valores.alias ?? ''}
          onChange={(e) => alCambiar({ alias: e.target.value })}
          placeholder="Separados por coma"
        />
        <p className="silencio" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
          Otras formas en las que aparece escrito este mismo proveedor. La app las reconoce
          como la misma ficha, así que no se crea una copia.
        </p>
      </div>
    </>
  )
}

/** La ficha tal como se edita: todo texto, incluidos los otros nombres. */
interface FichaProveedor {
  nombre: string
  contacto: string
  comoSeCompra: string
  web: string
  ciudad: string
  aliasCbu: string
  titular: string
  notas: string
  alias: string
}

function fichaVacia(): FichaProveedor {
  return {
    nombre: '',
    contacto: '',
    comoSeCompra: '',
    web: '',
    ciudad: '',
    aliasCbu: '',
    titular: '',
    notas: '',
    alias: '',
  }
}

function fichaDe(p: Proveedor): FichaProveedor {
  return {
    nombre: p.nombre,
    contacto: p.contacto ?? '',
    comoSeCompra: p.comoSeCompra ?? '',
    web: p.web ?? '',
    ciudad: p.ciudad ?? '',
    aliasCbu: p.aliasCbu ?? '',
    titular: p.titular ?? '',
    notas: p.notas ?? '',
    alias: (p.alias ?? []).join(', '),
  }
}

/** Lo que se guarda en la base a partir de lo que se escribio. */
function datosDeLaFicha(f: FichaProveedor) {
  const limpio = (v: string) => v.trim() || null
  return {
    nombre: f.nombre.trim(),
    contacto: limpio(f.contacto),
    comoSeCompra: limpio(f.comoSeCompra),
    web: limpio(f.web),
    ciudad: limpio(f.ciudad),
    aliasCbu: limpio(f.aliasCbu),
    titular: limpio(f.titular),
    notas: limpio(f.notas),
    alias: f.alias
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean),
  }
}

function FormularioProveedor({
  onSalir,
  onCreado,
}: {
  onSalir: () => void
  onCreado?: (id: string) => void
}) {
  const [ficha, setFicha] = useState<FichaProveedor>(fichaVacia)
  const [error, setError] = useState('')
  useCambiosSinGuardar('la ficha del proveedor', ficha)

  async function guardar() {
    if (!ficha.nombre.trim()) return setError('Ponele un nombre al proveedor.')
    // El id sale del nombre (ver lib/idProveedor.ts), asi que buscar
    // por id ya es buscar por nombre: encuentra tambien a "Mohicano "
    // cuando el que existe se llama "MOHICANO".
    const id = idDeProveedor(ficha.nombre)
    const existe =
      (await db.proveedores.get(id)) ??
      (await db.proveedores.where('nombre').equalsIgnoreCase(ficha.nombre.trim()).first())
    if (existe) return setError(`Ya existe un proveedor "${existe.nombre}".`)

    await olvidarBorradoDeProveedor(id)
    await db.proveedores.add({
      id,
      ...datosDeLaFicha(ficha),
      activo: true,
      creadoEn: Date.now(),
      actualizadoEn: Date.now(),
    })
    onCreado?.(id)
    onSalir()
  }

  return (
    <div className="tarjeta">
      <p className="tarjeta-titulo">Proveedor nuevo</p>
      {error && <div className="aviso aviso-error">{error}</div>}
      <CamposProveedor
        valores={ficha}
        alCambiar={(cambios) => setFicha((prev) => ({ ...prev, ...cambios }))}
      />
      <div className="botonera">
        <button onClick={onSalir}>Cancelar</button>
        <button className="boton-principal" onClick={guardar}>
          Guardar
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function DetalleProveedor({
  proveedor,
  productos,
  onVolver,
  irALaCuenta = false,
}: {
  proveedor: Proveedor
  productos: Producto[]
  onVolver: () => void
  irALaCuenta?: boolean
}) {
  const [editando, setEditando] = useState(false)
  const alMando = estaAlMando(useSesion().perfil)
  const [ficha, setFicha] = useState<FichaProveedor>(() => fichaDe(proveedor))
  const [porcentaje, setPorcentaje] = useState('')
  // Los productos que NO se aumentan (28/11): todos marcados de entrada.
  const [destildados, setDestildados] = useState<Set<string>>(() => new Set())
  const [mensaje, setMensaje] = useState('')

  const ordenados = [...productos].sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'))
  const conCosto = ordenados.filter((p) => p.precioCompra != null)
  const sinCosto = ordenados.filter((p) => p.precioCompra == null)
  const vencidos = ordenados.filter((p) => costoDesactualizado(p)).length

  async function guardarDatos() {
    const datos = datosDeLaFicha(ficha)
    await db.proveedores.update(proveedor.id, {
      ...datos,
      nombre: datos.nombre || proveedor.nombre,
      actualizadoEn: Date.now(),
    })
    setEditando(false)
  }

  async function borrarProveedor() {
    if (productos.length > 0) {
      alert('No se puede borrar: todavía tiene productos asignados. Reasignalos primero desde Productos.')
      return
    }
    if (!confirm(`¿Borrar el proveedor "${proveedor.nombre}"?`)) return
    await db.proveedores.delete(proveedor.id)
    onVolver()
  }

  /**
   * Marca el proveedor inactivo, o lo reactiva.
   *
   * Marcar inactivo arrastra a sus productos: los deja descontinuados,
   * que es lo que apaga el aviso de "costo desactualizado" --nadie va a
   * actualizar el costo de algo que no se vuelve a comprar--.
   *
   * El problema era la vuelta: reactivar devolvia el proveedor pero
   * dejaba a los productos descontinuados para siempre, y nada lo
   * decia. Con el orden de proveedores hecho a mano, marcar uno
   * inactivo por error y reactivarlo dejaba 40 productos marcados sin
   * que se notara. Ahora la reactivacion ofrece deshacerlo, y la
   * confirmacion de marcar inactivo dice que eso es lo que va a pasar.
   */
  async function alternarActivo() {
    if (proveedor.activo === false) {
      const marcados = productos.filter((p) => p.descontinuado)
      let desmarcar = false
      if (marcados.length > 0) {
        desmarcar = confirm(
          `Reactivar "${proveedor.nombre}".\n\n${marcados.length} de sus productos están marcados como descontinuados, probablemente de cuando se lo marcó inactivo.\n\n¿Querés sacarles también esa marca?\n\nAceptar: se reactiva el proveedor y sus ${marcados.length} productos vuelven a figurar normales.\nCancelar: se reactiva el proveedor y los productos quedan descontinuados.`,
        )
      }
      await db.transaction('rw', db.proveedores, db.productos, async () => {
        await db.proveedores.update(proveedor.id, { activo: true })
        if (desmarcar) {
          for (const p of marcados) {
            await db.productos.update(p.codigo, { descontinuado: false })
          }
        }
      })
      setMensaje(
        desmarcar
          ? `"${proveedor.nombre}" vuelve a estar activo y ${marcados.length} productos dejaron de estar descontinuados.`
          : `"${proveedor.nombre}" vuelve a estar activo.`,
      )
      return
    }

    const sinMarcar = productos.filter((p) => !p.descontinuado)
    const avisoProductos =
      sinMarcar.length > 0
        ? `\n\nSus ${sinMarcar.length} productos quedan marcados como DESCONTINUADOS: siguen viéndose y vendiéndose igual, pero dejan de pedir que les actualices el costo.\n\nSi después lo reactivás, la app te va a preguntar si querés sacarles esa marca.`
        : ''
    if (!confirm(`¿Marcar "${proveedor.nombre}" como inactivo?${avisoProductos}`)) return
    await db.transaction('rw', db.proveedores, db.productos, async () => {
      await db.proveedores.update(proveedor.id, { activo: false })
      for (const p of sinMarcar) {
        await db.productos.update(p.codigo, { descontinuado: true })
      }
    })
    setMensaje(
      sinMarcar.length > 0
        ? `"${proveedor.nombre}" queda inactivo y se marcaron ${sinMarcar.length} productos como descontinuados.`
        : `"${proveedor.nombre}" queda inactivo.`,
    )
  }

  async function actualizarCosto(codigo: string, valor: string) {
    const numero = leerNumero(valor)
    await db.productos.update(codigo, {
      precioCompra: numero,
      fechaCompra: numero != null ? hoyISO() : null,
    })
  }

  /**
   * Sube el costo de todo el catalogo de un proveedor de una.
   *
   * Es la unica accion de la app que escribe en cientos de productos con
   * un solo toque, y antes lo hacia sin preguntar nada: se apretaba el
   * boton y 300 costos cambiaban. Un numero mal tecleado --un 50 donde
   * iba un 5-- no tenia vuelta atras mas que a mano, producto por
   * producto.
   *
   * Por eso ahora avisa CUANTOS productos va a tocar antes de tocarlos,
   * y muestra un ejemplo concreto con el producto mas caro: un
   * porcentaje es abstracto, "de $ 20.000 a $ 30.000" no.
   *
   * Y queda en el historial con motivo, para que los 300 renglones se
   * lean como un aumento y no como 300 ediciones sueltas del mismo
   * segundo.
   */
  async function aplicarAumento() {
    const pct = leerNumero(porcentaje)
    if (!pct) return
    const elegidos = productosElegidos(conCosto, destildados)
    if (elegidos.length === 0) return
    if (!confirm(textoDeConfirmacionAumento(proveedor.nombre, pct, elegidos, conCosto.length))) return

    await conMotivo(motivoDelAumento(proveedor.nombre, pct, elegidos.length, conCosto.length), async () => {
      await db.transaction('rw', db.productos, async () => {
        for (const p of elegidos) {
          await db.productos.update(p.codigo, { precioCompra: costoAumentado(p.precioCompra!, pct), fechaCompra: hoyISO() })
        }
      })
    })
    setMensaje(textoDelAumentoHecho(pct, elegidos.length, conCosto.length - elegidos.length, sinCosto.length))
    setPorcentaje('')
    setDestildados(new Set())
  }

  function alternarElegido(codigo: string) {
    setDestildados((prev) => {
      const nuevo = new Set(prev)
      if (nuevo.has(codigo)) nuevo.delete(codigo)
      else nuevo.add(codigo)
      return nuevo
    })
  }

  return (
    <>
      <button className="boton-chico" onClick={onVolver} style={{ marginBottom: 10 }}>
        ← Proveedores
      </button>

      {editando ? (
        <div className="tarjeta">
          <CamposProveedor
            valores={ficha}
            alCambiar={(cambios) => setFicha((prev) => ({ ...prev, ...cambios }))}
          />
          <div className="botonera">
            <button onClick={() => setEditando(false)}>Cancelar</button>
            <button className="boton-principal" onClick={guardarDatos}>
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <div className="tarjeta">
          <div className="fila" style={{ borderBottom: 'none' }}>
            <span className="fila-etiqueta">
              <strong style={{ color: 'var(--tinta)', fontSize: '1.05rem' }}>{proveedor.nombre}</strong>
              {/* Si no hay contacto se dice, en vez de no mostrar nada:
                  sin esto el campo parecia no existir, y se reporto
                  justamente asi ("al editar no me aparece el contacto").
                  Aparecia: lo que no aparecia era el renglon vacio. */}
              {proveedor.contacto ? (
                ` · ${proveedor.contacto}`
              ) : (
                <span className="silencio"> · sin contacto cargado</span>
              )}
              {proveedor.activo === false && (
                <span className="chip" style={{ marginLeft: 6 }}>
                  Inactivo
                </span>
              )}
            </span>
            <div className="botonera" style={{ flexShrink: 0 }}>
              <button className="boton-chico" onClick={() => setEditando(true)}>
                Editar
              </button>
              <button className="boton-chico" onClick={alternarActivo}>
                {proveedor.activo === false ? 'Reactivar' : 'Marcar inactivo'}
              </button>
            </div>
          </div>
          <p className="silencio" style={{ marginTop: 6, marginBottom: 0 }}>
            {productos.length} productos
            {vencidos > 0 ? ` · ${vencidos} con costo vencido` : ''}
          </p>
          {/* La planilla del proveedor (19/11): todos sus productos para
              cargar los costos de una entrega, como se hacia en el Excel.
              Solo al mando, que es quien puede entrar a esa pantalla. */}
          {alMando && productos.length > 0 && (
            <Link
              className="boton-chico"
              style={{ display: 'inline-block', marginTop: 8 }}
              to={`/revision-costos?proveedor=${encodeURIComponent(proveedor.id)}&todos=1`}
            >
              Actualizar costos (planilla)
            </Link>
          )}

          {/* La ficha se lee acá. Si estos datos solo se vieran al
              editar, cargarlos no serviría de nada: se cargan para
              usarlos en el momento de comprar. */}
          {proveedor.comoSeCompra && (
            <div className="fila">
              <span className="fila-etiqueta">Se le compra por</span>
              <span className="fila-valor">{proveedor.comoSeCompra}</span>
            </div>
          )}
          {proveedor.contacto && (
            <div className="fila">
              <span className="fila-etiqueta">Teléfono / WhatsApp</span>
              <span className="fila-valor">
                <a
                  href={enlaceWhatsApp('', soloDigitos(proveedor.contacto))}
                  target="_blank"
                  rel="noreferrer"
                >
                  {proveedor.contacto}
                </a>
              </span>
            </div>
          )}
          {proveedor.web && (
            <div className="fila">
              <span className="fila-etiqueta">Web / Instagram</span>
              <span className="fila-valor">{proveedor.web}</span>
            </div>
          )}
          {proveedor.ciudad && (
            <div className="fila">
              <span className="fila-etiqueta">Ciudad</span>
              <span className="fila-valor">{proveedor.ciudad}</span>
            </div>
          )}
          {proveedor.aliasCbu && (
            <div className="fila">
              <span className="fila-etiqueta">Para transferir</span>
              <span className="fila-valor">
                {proveedor.aliasCbu}
                {proveedor.titular ? ` · ${proveedor.titular}` : ''}
              </span>
            </div>
          )}
          {proveedor.notas && (
            <div className="fila" style={{ display: 'block' }}>
              <span className="fila-etiqueta">Condiciones</span>
              <div style={{ marginTop: 2 }}>{proveedor.notas}</div>
            </div>
          )}
          {(proveedor.alias ?? []).length > 0 && (
            <div className="fila">
              <span className="fila-etiqueta">Otros nombres</span>
              <span className="fila-valor">{(proveedor.alias ?? []).join(', ')}</span>
            </div>
          )}
          {proveedor.activo === false && (
            <p className="silencio" style={{ marginTop: 6, marginBottom: 0 }}>
              Ya no trabajamos con este proveedor. No aparece para elegir en productos nuevos.
            </p>
          )}
        </div>
      )}

      {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}

      <CuentaCorriente proveedor={proveedor} productos={productos} irALaCuenta={irALaCuenta} />

      {conCosto.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Aumentar los costos de este proveedor</p>
          <p className="silencio" style={{ marginBottom: 10 }}>
            Útil cuando el proveedor te avisa una lista nueva con un aumento. Cambia el costo (lo que te
            cobra el proveedor), no el precio de venta. Se aplica a los productos marcados, que tienen
            costo cargado. Si no aumentó todo, destildá los que quedan igual.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="silencio" style={{ flex: 1 }} aria-live="polite">
              Se aplica a {productosElegidos(conCosto, destildados).length} de {conCosto.length}
            </span>
            <button className="boton-chico" style={{ width: 'auto', flex: 'none' }} onClick={() => setDestildados(new Set())}>
              Todos
            </button>
            <button className="boton-chico" style={{ width: 'auto', flex: 'none' }} onClick={() => setDestildados(new Set(conCosto.map((p) => p.codigo)))}>
              Ninguno
            </button>
          </div>
          <ul className="lista" aria-label="Productos a los que se aplica el aumento" style={{ maxHeight: 320, overflowY: 'auto', marginBottom: 10 }}>
            {conCosto.map((p) => (
              <li className="item" key={p.codigo} style={{ padding: '6px 0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, fontWeight: 400, margin: 0 }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    checked={!destildados.has(p.codigo)}
                    onChange={() => alternarElegido(p.codigo)}
                  />
                  <span style={{ minWidth: 0 }}>
                    <span className="item-titulo">{p.descripcion}</span>
                    <span className="item-sub" style={{ display: 'block' }}>
                      {p.codigo} · costo {plata(p.precioCompra)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {esAumentoGrande(leerNumero(porcentaje)) && (
            <div className="aviso aviso-error" role="alert">
              {avisoDeAumentoGrande(leerNumero(porcentaje)!)}
            </div>
          )}
          <div className="grilla grilla-2">
            <div className="campo">
              <label htmlFor="pct">Aumento (%)</label>
              <input
                id="pct"
                inputMode="decimal"
                value={porcentaje}
                onChange={(e) => setPorcentaje(e.target.value)}
                placeholder="Ej: 8"
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button
                className="boton-principal"
                style={{ width: '100%' }}
                onClick={aplicarAumento}
                disabled={!porcentaje || productosElegidos(conCosto, destildados).length === 0}
              >
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="tarjeta">
        <p className="tarjeta-titulo">Productos y costos</p>
        {ordenados.length === 0 ? (
          <p className="vacio">Este proveedor todavía no tiene productos asignados.</p>
        ) : (
          <div className="tabla-scroll">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="num">Costo</th>
                  <th>Actualizado</th>
                  <th className="num">Venta</th>
                </tr>
              </thead>
              <tbody>
                {ordenados.map((p) => (
                  <tr key={p.codigo}>
                    <td style={{ whiteSpace: 'normal', minWidth: 160 }}>
                      {p.descripcion}
                      <div className="item-sub">{p.codigo}</div>
                    </td>
                    <td className="num">
                      <CostoEnLaTabla
                        // La key incluye el precio: si se actualiza desde afuera
                        // (aumento en bloque), React vuelve a montar el campo con
                        // el valor nuevo en vez de dejar el viejo pisado.
                        key={`${p.codigo}-${p.precioCompra ?? 'sin'}`}
                        codigo={p.codigo}
                        descripcion={p.descripcion}
                        costo={p.precioCompra ?? null}
                        onGuardar={actualizarCosto}
                      />
                    </td>
                    <td>
                      <span className={costoDesactualizado(p) ? 'chip chip-alerta' : 'chip'}>
                        {fechaLinda(p.fechaCompra)}
                      </span>
                    </td>
                    <td className="num">{plata(p.precioVenta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <button className="boton-peligro" style={{ width: '100%' }} onClick={borrarProveedor}>
        Borrar proveedor
      </button>
    </>
  )
}

/* ------------------------------------------------------------------ */

/**
 * Cuenta corriente con el proveedor: cada compra suma a lo que se le
 * debe (y ademas suma stock y actualiza el costo de cada producto),
 * cada pago lo descuenta (y ademas genera un gasto de caja grande,
 * categoria PROVEEDORES, para que aparezca solo en Gastos y en el
 * margen del mes sin cargarlo dos veces).
 */
function CuentaCorriente({
  proveedor,
  productos,
  irALaCuenta = false,
}: {
  proveedor: Proveedor
  productos: Producto[]
  irALaCuenta?: boolean
}) {
  const [accion, setAccion] = useState<'pago' | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  // Corregir un ingreso (15/12, COD-033): solo quien está al mando.
  const corrigeIngresos = estaAlMando(useSesion().perfil)

  const movimientos = useLiveQuery(
    () =>
      db.movimientosProveedor
        .where('proveedorId')
        .equals(proveedor.id)
        .reverse()
        .sortBy('fecha'),
    [proveedor.id],
  )

  const saldo = useMemo(() => saldoDeMovimientos(movimientos ?? []), [movimientos])

  // Desde Cuentas corrientes (COD-023): la ficha se abre en la cuenta, una vez.
  const yaBajo = useRef(false)
  useEffect(() => {
    if (!irALaCuenta || yaBajo.current || !movimientos) return
    yaBajo.current = true
    tarjeta.current?.scrollIntoView({ block: 'start' })
  }, [irALaCuenta, movimientos])

  /**
   * Deshace un movimiento cargado por error. Un pago se lleva tambien el
   * gasto que genero en Gastos; una compra devuelve el stock que habia
   * sumado. El costo que la compra dejo cargado en cada producto NO se
   * revierte: no sabemos cual era el anterior, y avisamos de eso.
   */
  async function borrarMovimiento(m: MovimientoProveedor) {
    // Un pago que se paso desde Gastos (COD-029) se saca solo: el gasto
    // estaba antes y sigue siendo lo que salio de la caja.
    if (m.tipo === 'pago' && m.pasadoDesdeGasto) {
      if (!confirm(`¿Sacar el pago de ${plata(m.monto)} de esta cuenta? Se había pasado desde Gastos: el gasto queda como estaba.`)) return
      await deshacerPase(m.id)
      return
    }
    if (m.tipo === 'pago') {
      if (!confirm(`¿Borrar el pago de ${plata(m.monto)}? También se borra el gasto que generó en Gastos.`)) return
      await db.transaction('rw', db.movimientosProveedor, db.movimientos, async () => {
        await db.movimientosProveedor.delete(m.id)
        if (m.movimientoGastoId) await db.movimientos.delete(m.movimientoGastoId)
      })
      return
    }

    const items = m.items ?? []
    const conStock = items.filter((it) => productos.some((p) => p.codigo === it.codigo && p.stock != null))
    const aviso = conStock.length > 0
      ? ` Se va a descontar del stock lo que esta compra había sumado (${conStock.length} ${conStock.length === 1 ? 'producto' : 'productos'}).`
      : ''
    if (!confirm(`¿Borrar la compra de ${plata(m.monto)}?${aviso} El costo que quedó cargado en los productos no se revierte solo: si hace falta, corregilo a mano.`)) return

    await db.transaction('rw', db.movimientosProveedor, db.productos, async () => {
      await db.movimientosProveedor.delete(m.id)
      for (const it of items) {
        const producto = await db.productos.get(it.codigo)
        if (!producto || producto.stock == null) continue
        await db.productos.update(it.codigo, { stock: producto.stock - it.cantidad })
      }
    })
  }

  return (
    <div className="tarjeta" ref={tarjeta} aria-label="Cuenta corriente">
      <p className="tarjeta-titulo">Cuenta corriente</p>

      <div className="fila destacada">
        <span className="fila-etiqueta">
          {saldo > 0 ? 'Le debemos' : saldo < 0 ? 'A favor nuestro' : 'Saldo'}
        </span>
        <span className={saldo > 0 ? 'fila-valor negativo' : 'fila-valor positivo'}>
          {plata(Math.abs(saldo))}
        </span>
      </div>

      {accion === null ? (
        <div className="botonera" style={{ marginTop: 10 }}>
          {/* Desde el 06/11 la compra se carga en el ingreso de mercaderia:
              buscador en vez de una lista con todo el catalogo, y el flete. */}
          <Link
            className="boton-chico"
            style={{ fontWeight: 700 }}
            to={`/ingreso?proveedor=${encodeURIComponent(proveedor.id)}`}
          >
            📦 Registrar compra (ingreso)
          </Link>
          <button onClick={() => setAccion('pago')}>+ Registrar pago</button>
        </div>
      ) : (
        <FormularioPago proveedor={proveedor} onSalir={() => setAccion(null)} />
      )}

      {movimientos && movimientos.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p className="tarjeta-titulo" style={{ marginBottom: 6 }}>
            Movimientos
          </p>
          <ul className="lista">
            {movimientos.map((m) => (
              <li className="item" key={m.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">
                    {m.tipo === 'compra' ? `Compra${m.comprobante ? ` · ${m.comprobante}` : ''}` : `Pago · ${m.medioPago}`}
                  </div>
                  <div className="item-sub">
                    {fechaLinda(m.fecha)}
                    {m.tipo === 'compra' && m.items
                      ? ` · ${m.items.length} ${m.items.length === 1 ? 'producto' : 'productos'}`
                      : ''}
                    {m.flete ? ` · flete ${plata(m.flete.monto)}${m.flete.transportista ? ` (${m.flete.transportista})` : ''}, en el costo` : ''}
                    {m.notas ? ` · ${m.notas}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className={`item-monto ${m.tipo === 'compra' ? 'negativo' : 'positivo'}`}>
                    {m.tipo === 'compra' ? '+' : '−'}
                    {plata(m.monto)}
                  </div>
                  {m.tipo === 'compra' && corrigeIngresos && (
                    <Link
                      className="boton-chico"
                      style={{ marginTop: 4, marginRight: 4, display: 'inline-block' }}
                      to={`/ingreso?corregir=${encodeURIComponent(m.id)}`}
                    >
                      ✎ Corregir
                    </Link>
                  )}
                  <button
                    className="boton-chico"
                    style={{ marginTop: 4 }}
                    onClick={() => borrarMovimiento(m)}
                  >
                    Borrar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function FormularioPago({ proveedor, onSalir }: { proveedor: Proveedor; onSalir: () => void }) {
  // Un toque por vez (COD-046): ver lib/unaVez.ts.
  const unaVez = useUnaVez()
  const cuentas = useCuentas()
  const sesion = useSesion()
  const [fecha, setFecha] = useState(hoyISO())
  const [monto, setMonto] = useState('')
  const [medioPago, setMedioPago] = useState<MedioPago>('EFECTIVO')
  const [notas, setNotas] = useState('')
  const [error, setError] = useState('')
  // Sin ninguna elegida (11/12, COD-029): venía la caja grande y, con
  // plata del cajón, el turno cerraba con faltante.
  const [cuenta, setCuenta] = useState<CuentaDePago>('')
  useCambiosSinGuardar('el pago', [fecha, monto, medioPago, notas, cuenta])

  /**
   * El turno abierto, si hay. Sin esto, un pago hecho con la plata del
   * cajon se registraba igual como salido de la caja grande, y el turno
   * cerraba con un faltante por el monto del pago: la plata ya no
   * estaba en el cajon y nada lo explicaba.
   */
  const turnoAbierto = useLiveQuery(
    async () => (await db.jornadas.where('estado').equals('abierto').first()) ?? null,
    [],
  )

  async function guardar() {
    const numero = leerNumero(monto)
    const problema = problemaDelPago(numero, cuenta, Boolean(turnoAbierto))
    if (problema || !numero) {
      setError(problema ?? 'Cargá un monto válido.')
      return
    }

    const delCajon = cuenta === 'cajon' && turnoAbierto
    // Al reves que en Caja: el egreso ya se cargo a mano y ahora se
    // registra el pago con plata del cajon (ver lib/egresoRepetido.ts).
    if (delCajon) {
      const delDia = await db.movimientos.where('fecha').equals(fecha).toArray()
      const igual = egresoIgual(numero, fecha, delDia)
      if (igual && !confirm(preguntaPagoRepetido(igual))) return
    }

    const idGasto = nuevoId()
    await db.transaction('rw', db.movimientosProveedor, db.movimientos, async () => {
      const registro: MovimientoProveedor = {
        id: nuevoId(),
        proveedorId: proveedor.id,
        tipo: 'pago',
        fecha,
        monto: numero,
        medioPago,
        items: null,
        notas: notas.trim() || null,
        movimientoGastoId: idGasto,
        creadoPor: sesion.email,
      }
      await db.movimientosProveedor.add(registro)
      // Un solo movimiento, siempre: lo que cambia es de que caja
      // sale. Contra el turno, el cierre lo descuenta solo del efectivo
      // esperado; contra la caja grande, no toca el arqueo. En los dos
      // casos el gasto aparece una vez en Gastos, no dos.
      await db.movimientos.add({
        id: idGasto,
        fecha,
        // El tipo sale de la cuenta: el cajon es lo unico que toca el
        // turno. Banco y Mercado Pago no tocan ninguna caja, pero el
        // gasto se registra igual --una sola vez-- con su cuenta, para
        // poder conciliar cada una con su resumen.
        tipo: tipoSegunCuenta(cuenta),
        cuenta,
        concepto: `Pago a ${proveedor.nombre}${notas.trim() ? ` (${notas.trim()})` : ''}`,
        monto: numero,
        categoria: 'PROVEEDORES',
        jornadaId: delCajon ? turnoAbierto.id : null,
        esVariable: true,
      })
    })
    onSalir()
  }

  return (
    <div className="tarjeta" style={{ marginTop: 10, background: 'var(--crema)' }}>
      <p className="tarjeta-titulo">Registrar pago</p>
      {error && <div className="aviso aviso-error">{error}</div>}

      <div className="grilla grilla-2">
        <div className="campo">
          <label htmlFor="p-fecha-pago">Fecha</label>
          <input
            id="p-fecha-pago"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="p-monto-pago">Monto</label>
          <CampoPlata id="p-monto-pago" value={monto} onChange={setMonto} placeholder="0" />
        </div>
      </div>

        <div className="campo">
          <label htmlFor="p-origen">¿De dónde sale la plata?</label>
          <select
            id="p-origen"
            value={cuenta}
            onChange={(e) => {
              setError('')
              setCuenta(e.target.value as CuentaDePago)
            }}
          >
            <option value="" disabled>
              Elegí de dónde salió…
            </option>
            {cuentasParaElPago(cuentas.todas, Boolean(turnoAbierto), cuenta).map((c) => (
              <option key={c.id} value={c.id} disabled={c.id === 'cajon' && !turnoAbierto}>
                {c.nombre}
                {c.id === 'cajon' && !turnoAbierto ? ' (no hay turno abierto)' : ''}
              </option>
            ))}
          </select>
          <p className="silencio" style={{ margin: '4px 0 0', fontSize: '0.8rem' }} aria-live="polite">
            {queDescuenta(cuenta, cuentas.nombre)}
          </p>
        </div>
      <div className="campo">
        <label htmlFor="p-medio">Medio de pago</label>
        <select id="p-medio" value={medioPago} onChange={(e) => setMedioPago(e.target.value as MedioPago)}>
          {MEDIOS_PAGO.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="p-notas-pago">Notas (opcional)</label>
        <input id="p-notas-pago" value={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>

      <p className="silencio">
        Este pago va a descontar la deuda y también va a aparecer en Gastos, como gasto variable de
        categoría PROVEEDORES.
      </p>

      <div className="botonera">
        <button onClick={onSalir}>Cancelar</button>
        <button className="boton-principal" onClick={() => void unaVez.correr(guardar)} disabled={unaVez.guardando}>
          {unaVez.guardando ? 'Guardando…' : 'Guardar pago'}
        </button>
      </div>
    </div>
  )
}

/**
 * El costo de un producto en la tabla del proveedor (28/11, COD-010): se
 * ve en pesos y se guarda al salir del campo, solo si se escribió algo.
 * Hasta ese día se guardaba en cada salida, aunque no se hubiera tocado:
 * pasar por el campo renovaba la fecha de compra (y dejaba un renglón en
 * el historial) sin que nadie hubiera revisado el costo. Escribir el mismo
 * número sí la renueva: es confirmarlo.
 */
function CostoEnLaTabla({
  codigo,
  descripcion,
  costo,
  onGuardar,
}: {
  codigo: string
  descripcion: string
  costo: number | null
  onGuardar: (codigo: string, texto: string) => void
}) {
  const inicial = costo != null ? String(costo) : ''
  const [texto, setTexto] = useState(inicial)
  return (
    <CampoPlata
      value={texto}
      onChange={setTexto}
      placeholder="—"
      aria-label={`Costo de ${descripcion}`}
      style={{ width: 110, textAlign: 'right', padding: '6px 8px' }}
      onBlur={() => {
        if (texto !== inicial) onGuardar(codigo, texto)
      }}
    />
  )
}
