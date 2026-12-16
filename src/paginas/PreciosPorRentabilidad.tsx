import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Producto } from '../db/db'
import { aplicarPreciosPorRentabilidad } from '../db/preciosPorRentabilidad'
import { leerCostoDeBolsa } from '../db/configuracion'
import { useCostoDeBolsa } from '../lib/useCostoDeBolsa'
import { leerNumero, plata } from '../lib/formato'
import {
  cambiosAAplicar,
  cuantosAfuera,
  motivoDePrecios,
  planDePrecios,
  preguntaDePrecios,
  rentabilidadDelCampo,
  type CambioDePrecio,
} from '../lib/preciosPorRentabilidad'
import { esDueno, soloMira } from '../sync/permisos'
import { useSesion } from '../sync/useSesion'

/**
 * «Actualizar precios de venta por rentabilidad» (16/12, COD-035): pone una
 * rentabilidad a muchos productos y el precio que pide, mirando la lista
 * antes de tocar nada. La cuenta está en lib/preciosPorRentabilidad.ts.
 * La ve quien está al mando; aplicarla, un dueño, porque cambia el precio
 * de venta de cientos de productos de una.
 */
export default function PreciosPorRentabilidad() {
  const sesion = useSesion()
  const puedeAplicar = esDueno(sesion.perfil) && !soloMira(sesion.perfil)
  const productos = useLiveQuery(() => db.productos.toArray(), [])
  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [])
  const bolsa = useCostoDeBolsa()
  const [porcentaje, setPorcentaje] = useState('')
  const [proveedorId, setProveedorId] = useState('')
  const [tambienBajar, setTambienBajar] = useState(false)
  const [destildados, setDestildados] = useState<Set<string>>(new Set())
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [aplicando, setAplicando] = useState(false)

  const pct = leerNumero(porcentaje)
  const rentabilidad = rentabilidadDelCampo(pct)
  const delProveedor = useMemo(
    () => (productos ?? []).filter((p) => !proveedorId || p.proveedorId === proveedorId),
    [productos, proveedorId],
  )
  const plan = useMemo(
    () => (rentabilidad ? planDePrecios(delProveedor, rentabilidad, bolsa) : null),
    [delProveedor, rentabilidad, bolsa],
  )
  const elegidos = plan ? cambiosAAplicar(plan, tambienBajar).filter((c) => !destildados.has(c.codigo)) : []
  const nombreDe = useMemo(() => new Map((proveedores ?? []).map((p) => [p.id, p.nombre])), [proveedores])

  function alternar(codigo: string) {
    setDestildados((d) => {
      const nuevo = new Set(d)
      if (nuevo.has(codigo)) nuevo.delete(codigo)
      else nuevo.add(codigo)
      return nuevo
    })
  }

  async function aplicar() {
    if (!plan || !rentabilidad || pct === null || elegidos.length === 0) return
    const soloLosElegidos = {
      ...plan,
      suben: plan.suben.filter((c) => !destildados.has(c.codigo)),
      bajarian: plan.bajarian.filter((c) => !destildados.has(c.codigo)),
    }
    if (!confirm(preguntaDePrecios(soloLosElegidos, pct, tambienBajar))) return
    setAplicando(true)
    setError('')
    try {
      const n = await aplicarPreciosPorRentabilidad({
        codigos: elegidos.map((c) => c.codigo),
        rentabilidad,
        // La de este momento, no la de cuando se abrió la pantalla.
        bolsa: await leerCostoDeBolsa(),
        tambienBajar,
        motivo: motivoDePrecios(pct, elegidos.length),
      })
      setMensaje(
        `Listo: se actualizó el precio de venta de ${n} ${n === 1 ? 'producto' : 'productos'}. ` +
          'El catálogo público no se actualiza solo: Ajustes → Catálogo público → «Exportar catálogo con los precios de hoy», y publicarlo.',
      )
      setDestildados(new Set())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAplicando(false)
    }
  }

  if (!productos) return <p className="vacio">Cargando…</p>

  const fila = (c: CambioDePrecio, activo: boolean) => (
    <li className="item" key={c.codigo} style={{ padding: '6px 0' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, fontWeight: 400, margin: 0 }}>
        <input
          type="checkbox"
          style={{ width: 'auto' }}
          disabled={!activo}
          checked={activo && !destildados.has(c.codigo)}
          onChange={() => alternar(c.codigo)}
        />
        <span style={{ minWidth: 0 }}>
          <span className="item-titulo">{c.descripcion}</span>
          <span className="item-sub" style={{ display: 'block' }}>
            {c.codigo}
            {!proveedorId && c.proveedorId && nombreDe.get(c.proveedorId) ? ` · ${nombreDe.get(c.proveedorId)}` : ''} · costo{' '}
            {plata(c.costo)}
          </span>
        </span>
      </label>
      <span className="item-monto" style={{ flexShrink: 0, textAlign: 'right' }}>
        <span className="silencio" style={{ fontWeight: 400 }}>
          {c.actual !== null ? plata(c.actual) : 'sin precio'} →
        </span>{' '}
        {plata(c.nuevo)}
      </span>
    </li>
  )

  const afuera = (titulo: string, lista: Producto[], nota: string) =>
    lista.length === 0 ? null : (
      <details style={{ marginTop: 6 }}>
        <summary>
          {titulo} ({lista.length})
        </summary>
        <p className="silencio" style={{ margin: '4px 0' }}>
          {nota}
        </p>
        <ul className="lista">
          {lista.map((p) => (
            <li className="item" key={p.codigo} style={{ padding: '4px 0' }}>
              <span>
                {p.descripcion} <span className="silencio">· {p.codigo}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    )

  return (
    <>
      <Link className="boton-chico" to="/productos" style={{ marginBottom: 10, display: 'inline-block' }}>
        ← Productos
      </Link>
      <h2>Actualizar precios de venta por rentabilidad</h2>

      <div className="tarjeta">
        <p className="silencio" style={{ marginTop: 0 }}>
          Pone la rentabilidad que escribas a los productos elegidos y les cambia el <strong>precio de venta</strong> al
          que pide: costo × (1 + rentabilidad) + la bolsa de regalo, redondeado para arriba a la centena, igual que el
          sugerido de cada producto. No cambia el costo. Antes de tocar nada muestra la lista.
        </p>
        {mensaje && <div className="aviso aviso-ok">{mensaje}</div>}
        {error && <div className="aviso aviso-error">{error}</div>}
        <div className="grilla grilla-2">
          <div className="campo">
            <label htmlFor="pr-rentabilidad">Rentabilidad (%)</label>
            <input
              id="pr-rentabilidad"
              inputMode="decimal"
              value={porcentaje}
              onChange={(e) => {
                setPorcentaje(e.target.value)
                setMensaje('')
              }}
              placeholder="Ej: 120"
            />
          </div>
          <div className="campo">
            <label htmlFor="pr-proveedor">Productos</label>
            <select
              id="pr-proveedor"
              value={proveedorId}
              onChange={(e) => {
                setProveedorId(e.target.value)
                setDestildados(new Set())
              }}
            >
              <option value="">Todos los proveedores</option>
              {(proveedores ?? [])
                .filter((p) => p.activo !== false)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={tambienBajar} onChange={(e) => setTambienBajar(e.target.checked)} />
          También bajar los que hoy están más caros que el precio nuevo
        </label>
        {porcentaje.trim() !== '' && !rentabilidad && (
          <p className="item-sub negativo">Escribí la rentabilidad en %, por ejemplo 120.</p>
        )}
      </div>

      {plan && (
        <div className="tarjeta" aria-label="Lo que cambiaría">
          <p className="tarjeta-titulo">Lo que cambiaría</p>
          <p style={{ margin: '0 0 8px' }} aria-live="polite">
            Suben <strong>{plan.suben.length}</strong> · {tambienBajar ? 'Bajan' : 'Quedarían más baratos (no se tocan)'}{' '}
            <strong>{plan.bajarian.length}</strong> · Ya están en ese precio {plan.iguales} · Quedan afuera {cuantosAfuera(plan)}
          </p>

          {plan.suben.length + plan.bajarian.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="silencio" style={{ flex: 1 }}>
                Se aplica a {elegidos.length}
              </span>
              <button className="boton-chico" style={{ width: 'auto', flex: 'none' }} onClick={() => setDestildados(new Set())}>
                Todos
              </button>
              <button
                className="boton-chico"
                style={{ width: 'auto', flex: 'none' }}
                onClick={() => setDestildados(new Set([...plan.suben, ...plan.bajarian].map((c) => c.codigo)))}
              >
                Ninguno
              </button>
            </div>
          )}

          {plan.suben.length > 0 && (
            <>
              <p className="silencio" style={{ margin: '8px 0 2px' }}>
                Suben
              </p>
              <ul className="lista" aria-label="Suben" style={{ maxHeight: 360, overflowY: 'auto' }}>
                {plan.suben.map((c) => fila(c, true))}
              </ul>
            </>
          )}
          {plan.bajarian.length > 0 && (
            <>
              <p className="silencio" style={{ margin: '10px 0 2px' }}>
                {tambienBajar ? 'Bajan' : 'Hoy están más caros: quedan como están (tildá «También bajar» para bajarlos)'}
              </p>
              <ul className="lista" aria-label="Más caros" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {plan.bajarian.map((c) => fila(c, tambienBajar))}
              </ul>
            </>
          )}

          {afuera(
            'Sin costo cargado',
            plan.afuera.sinCosto,
            'Sin costo no hay de dónde sacar el precio. Cargale el costo y volvé.',
          )}
          {afuera(
            'Con el costo viejo',
            plan.afuera.costoViejo,
            'Hace más de seis meses que no se actualiza el costo: conviene actualizarlo primero (en Productos, el aviso del costo vencido → «Corregirlos de a muchos»), si no el precio nuevo sale de un costo que ya no es.',
          )}
          {afuera('Descontinuados', plan.afuera.descontinuados, 'Se están liquidando: el precio lo decide quien está al mando, uno por uno.')}
          {afuera('Archivados', plan.afuera.archivados, 'No se venden.')}

          {puedeAplicar ? (
            <button
              className="boton-principal"
              style={{ marginTop: 12, width: '100%' }}
              disabled={aplicando || elegidos.length === 0}
              onClick={() => void aplicar()}
            >
              {aplicando ? 'Aplicando…' : `Aplicar a ${elegidos.length} ${elegidos.length === 1 ? 'producto' : 'productos'}`}
            </button>
          ) : (
            <p className="silencio" style={{ marginTop: 12 }}>
              Aplicarlo lo hace un dueño, porque cambia el precio de venta de muchos productos de una. Mirá la lista y avisá
              si algo no cierra.
            </p>
          )}
        </div>
      )}
    </>
  )
}
