import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import { fechaLinda, plata } from '../lib/formato'
import { ingresosRecientes, INGRESOS_A_MOSTRAR, resumenDeCuentas } from '../lib/cuentasCorrientes'
import DetalleDelIngreso from '../componentes/DetalleDelIngreso'

/**
 * Las cuentas corrientes de todos los proveedores en una pantalla (7/12,
 * COD-023), para quien está al mando: cuánto se les debe, a quién, y las
 * últimas compras de todos. Ver lib/cuentasCorrientes.ts. Cada proveedor
 * abre su cuenta corriente de siempre, donde se cargan pagos y se borra lo
 * que se cargó mal: acá no se escribe nada.
 *
 * Desde el 15/12 (COD-033) cada ingreso abre su detalle acá mismo, y
 * «✎ Corregir» lo abre en el formulario del ingreso con lo cargado (ver
 * lib/corregirIngreso.ts). La pantalla es solo para quien está al mando.
 */
export default function CuentasCorrientes() {
  const movimientos = useLiveQuery(() => db.movimientosProveedor.toArray(), [])
  const proveedores = useLiveQuery(() => db.proveedores.toArray(), [])
  const [cuantos, setCuantos] = useState(INGRESOS_A_MOSTRAR)
  const [abierto, setAbierto] = useState<string | null>(null)
  const compraDe = useMemo(() => new Map((movimientos ?? []).map((m) => [m.id, m])), [movimientos])

  const resumen = useMemo(() => resumenDeCuentas(movimientos ?? [], proveedores ?? []), [movimientos, proveedores])
  const ingresos = useMemo(() => ingresosRecientes(movimientos ?? [], proveedores ?? [], cuantos), [movimientos, proveedores, cuantos])
  const totalCompras = useMemo(() => (movimientos ?? []).filter((m) => m.tipo === 'compra').length, [movimientos])
  const cuentaDe = (proveedorId: string) => `/proveedores?ver=${encodeURIComponent(proveedorId)}&cuenta=1`

  if (!movimientos || !proveedores) return <p className="vacio">Cargando…</p>

  return (
    <>
      <Link className="boton-chico" to="/proveedores" style={{ marginBottom: 10, display: 'inline-block' }}>
        ← Proveedores
      </Link>
      <h2>Cuentas corrientes</h2>

      <div className="tarjeta" aria-label="Total de las cuentas corrientes">
        <div className="fila destacada">
          <span className="fila-etiqueta">Les debemos a los proveedores</span>
          <span className={resumen.debemos > 0 ? 'fila-valor negativo' : 'fila-valor'}>{plata(resumen.debemos)}</span>
        </div>
        {resumen.aFavor > 0 && (
          <div className="fila">
            <span className="fila-etiqueta">A favor nuestro (pagado de más)</span>
            <span className="fila-valor positivo">{plata(resumen.aFavor)}</span>
          </div>
        )}
      </div>

      <div className="tarjeta" aria-label="Proveedores con saldo">
        <p className="tarjeta-titulo">Proveedores con saldo</p>
        {resumen.conSaldo.length === 0 ? (
          <p className="vacio">Ningún proveedor tiene saldo: no se le debe nada a nadie.</p>
        ) : (
          <ul className="lista">
            {resumen.conSaldo.map((c) => {
              const contenido = (
                <>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{c.nombre}</div>
                    <div className="item-sub">
                      {c.saldo > 0 ? 'Le debemos' : 'A favor nuestro'} · último movimiento {fechaLinda(c.ultimoMovimiento)}
                      {c.tieneFicha ? '' : ' · ya no tiene ficha'}
                    </div>
                  </div>
                  <div className={`item-monto ${c.saldo > 0 ? 'negativo' : 'positivo'}`}>{plata(Math.abs(c.saldo))}</div>
                </>
              )
              return c.tieneFicha ? (
                <li key={c.proveedorId}>
                  <Link className="item" to={cuentaDe(c.proveedorId)} style={{ color: 'inherit', textDecoration: 'none' }}>
                    {contenido}
                  </Link>
                </li>
              ) : (
                <li className="item" key={c.proveedorId}>
                  {contenido}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="tarjeta" aria-label="Ingresos de mercadería recientes">
        <p className="tarjeta-titulo">Ingresos de mercadería recientes</p>
        <p className="silencio" style={{ marginTop: 0 }}>
          Las últimas compras de todos los proveedores. «Ver detalle» muestra qué llegó; «✎ Corregir» abre el ingreso con lo
          cargado y, al guardar, ajusta solo la diferencia de stock, costo y cuenta corriente.
        </p>
        {ingresos.length === 0 ? (
          <p className="vacio">Todavía no se cargó ningún ingreso de mercadería.</p>
        ) : (
          <ul className="lista">
            {ingresos.map((i) => {
              const compra = compraDe.get(i.id)
              return (
              <li className="ingreso-reciente" key={i.id}>
                <div className="item" style={{ borderBottom: 'none', paddingBottom: 4 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{i.nombre}</div>
                    <div className="item-sub">
                      {fechaLinda(i.fecha)}
                      {i.comprobante ? ` · ${i.comprobante}` : ' · sin comprobante'}
                      {` · ${i.productos} ${i.productos === 1 ? 'producto' : 'productos'}`}
                    </div>
                  </div>
                  <div className="item-monto" style={{ flexShrink: 0 }}>
                    {plata(i.monto)}
                  </div>
                </div>
                <div className="botonera" style={{ gap: 6, paddingBottom: 8 }}>
                  <button
                    className="boton-chico"
                    aria-expanded={abierto === i.id}
                    onClick={() => setAbierto(abierto === i.id ? null : i.id)}
                  >
                    {abierto === i.id ? 'Cerrar detalle' : 'Ver detalle'}
                  </button>
                  {i.tieneFicha && (
                    <Link className="boton-chico" to={`/ingreso?corregir=${encodeURIComponent(i.id)}`}>
                      ✎ Corregir
                    </Link>
                  )}
                  {i.tieneFicha && (
                    <Link className="boton-chico" to={cuentaDe(i.proveedorId)}>
                      Ver la cuenta
                    </Link>
                  )}
                </div>
                {abierto === i.id && compra && <DetalleDelIngreso compra={compra} />}
              </li>
              )
            })}
          </ul>
        )}
        {totalCompras > ingresos.length && (
          <button className="boton-chico" style={{ marginTop: 8 }} onClick={() => setCuantos(cuantos + INGRESOS_A_MOSTRAR)}>
            Ver {Math.min(INGRESOS_A_MOSTRAR, totalCompras - ingresos.length)} más
          </button>
        )}
      </div>
    </>
  )
}
