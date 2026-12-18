import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Producto } from '../db/db'
import { normalizar } from '../lib/formato'
import { buscarEnCatalogo, prepararCatalogo } from '../lib/buscarProductos'
import { esComodin, problemaDescripcionSuelta } from '../lib/ventaSinCodigo'
import PrecioConLiquidacion from './PrecioConLiquidacion'

interface Props {
  onElegir: (producto: Producto) => void
  autoFoco?: boolean
}

/**
 * Producto de una sola vez, para poder cobrar algo que todavia no esta
 * en el catalogo sin frenar la atencion al cliente. No se guarda como
 * producto: solo queda la venta, con su descripcion y su precio.
 */
function productoSuelto(descripcion: string): Producto {
  const nombre = descripcion.trim()
  return {
    codigo: '',
    descripcion: nombre,
    proveedor: null,
    proveedorId: null,
    fechaCompra: null,
    precioCompra: null,
    rentabilidad: null,
    precioVenta: null,
    fechaPrecioVenta: null,
    busqueda: normalizar(nombre),
    stock: null,
    activo: true,
  }
}

/** El catálogo de la última vez que se leyó, para el próximo buscador que se abra. */
let ultimaLectura: Producto[] | undefined

/**
 * Buscador de productos por codigo o por nombre.
 * Sirve escribir "mate calabaza" o el codigo exacto: si el codigo
 * coincide justo, se puede confirmar con Enter sin tocar la lista.
 */
export default function BuscadorProducto({ onElegir, autoFoco }: Props) {
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [marcado, setMarcado] = useState(0)
  const contenedor = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFoco) entrada.current?.focus()
  }, [autoFoco])

  // El catálogo se lee una vez, y otra solo si cambia algo; cada tecla busca
  // en memoria (28/11, ver lib/buscarProductos.ts).
  // Mientras se lee de nuevo (al volver a abrir el buscador después de una
  // venta), se busca en la última lectura: no se espera para escribir.
  const leidos = useLiveQuery(() => db.productos.toArray(), [])
  if (leidos) ultimaLectura = leidos
  const productos = leidos ?? ultimaLectura
  const catalogo = useMemo(() => prepararCatalogo(productos ?? []), [productos])
  const resultados = useMemo(() => buscarEnCatalogo(catalogo, texto), [catalogo, texto])

  useEffect(() => {
    function afuera(evento: MouseEvent) {
      if (contenedor.current && !contenedor.current.contains(evento.target as Node)) {
        setAbierto(false)
      }
    }
    document.addEventListener('mousedown', afuera)
    return () => document.removeEventListener('mousedown', afuera)
  }, [])

  function elegir(producto: Producto) {
    onElegir(producto)
    setTexto('')
    setAbierto(false)
    entrada.current?.focus()
  }

  function teclas(evento: React.KeyboardEvent<HTMLInputElement>) {
    if (!resultados.length) return
    if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      setMarcado((i) => Math.min(i + 1, resultados.length - 1))
      setAbierto(true)
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      setMarcado((i) => Math.max(i - 1, 0))
    } else if (evento.key === 'Enter') {
      evento.preventDefault()
      const elegido = resultados[marcado]
      if (elegido) elegir(elegido)
    } else if (evento.key === 'Escape') {
      setAbierto(false)
    }
  }

  return (
    <div className="buscador" ref={contenedor}>
      <input
        ref={entrada}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value)
          setMarcado(0)
          setAbierto(true)
        }}
        onFocus={() => setAbierto(true)}
        onKeyDown={teclas}
        placeholder="Código o nombre del producto…"
        autoComplete="off"
        inputMode="search"
      />
      {abierto && resultados.length > 0 && (
        <div className="sugerencias">
          {resultados.map((p, i) => (
            <div
              key={p.codigo}
              className={i === marcado ? 'sugerencia marcada' : 'sugerencia'}
              onMouseEnter={() => setMarcado(i)}
              onClick={() => elegir(p)}
            >
              <div className="item-titulo">{p.descripcion}</div>
              <div className="item-sub">
                {p.codigo} · <PrecioConLiquidacion producto={p} />
                {p.stock !== null && p.stock !== undefined ? ` · stock ${p.stock}` : ''}
              </div>
              {esComodin(p) && (
                <div className="item-sub negativo">
                  Producto genérico: al elegirlo, te pide qué salió.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {abierto && normalizar(texto).length >= 2 && productos !== undefined && resultados.length === 0 && (
        <div className="sugerencias">
          <div className="sugerencia silencio">Sin resultados para “{texto}”</div>
          {/* La descripcion tiene que decir que es: «saldos» o «varios»
              dejan una venta que nadie puede saber que fue (ver
              lib/ventaSinCodigo.ts). No se frena la venta: se pide un
              nombre que sirva. */}
          {problemaDescripcionSuelta(texto) === null ? (
            <div className="sugerencia" onClick={() => elegir(productoSuelto(texto))}>
              <div className="item-titulo">Vender igual, sin código</div>
              <div className="item-sub">
                Se registra como “{texto.trim()}” y le ponés el precio a mano. Sirve para algo que
                todavía no está en el catálogo, sin frenar la venta.
              </div>
            </div>
          ) : (
            <div className="sugerencia silencio">
              <div className="item-titulo">Para vender sin código, escribí qué es</div>
              <div className="item-sub">{problemaDescripcionSuelta(texto)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
