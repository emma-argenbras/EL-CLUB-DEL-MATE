import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db, esRecargo } from '../db/db'
import { costoDesactualizado, desglosarGastos, resumirMes } from '../lib/calculos'
import { vendidoEnLiquidacion } from '../lib/liquidacion'
import { fechaLinda, mesActualISO, mesLindo, plata, porcentaje, numero } from '../lib/formato'
import DesgloseGastos from '../componentes/DesgloseGastos'
import ReporteAnual from '../componentes/ReporteAnual'
import { descontadoEn } from '../lib/descuentoEfectivo'
import { soloMira } from '../sync/permisos'
import { useSesion } from '../sync/useSesion'
import { costoDeLaVenta } from '../lib/bolsa'
import { useOpcionesDelMes } from '../lib/useOpcionesDelMes'

export default function Reportes() {
  const navegar = useNavigate()
  // Un dueño que solo mira (20/11) ve el reporte entero, sin los atajos
  // que llevan a corregir productos.
  const mira = soloMira(useSesion().perfil)
  const [vista, setVista] = useState<'mes' | 'anio'>('mes')
  const [mes, setMes] = useState(mesActualISO())
  const [anio, setAnio] = useState(mesActualISO().slice(0, 4))

  const ventas = useLiveQuery(
    () => db.ventas.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
    [mes],
  )
  const movimientos = useLiveQuery(
    () => db.movimientos.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
    [mes],
  )

  const opciones = useOpcionesDelMes()
  const resumen = useMemo(
    () => resumirMes(ventas ?? [], movimientos ?? [], opciones),
    [ventas, movimientos, opciones],
  )
  // Lo que resta después del margen, en palabras (COD-047).
  const loQueCubre = [
    resumen.comisionesTarjeta > 0 ? 'las comisiones de tarjeta' : null,
    resumen.impuestoDebitosCreditos > 0 ? 'el impuesto' : null,
    'los gastos fijos',
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/, ([^,]*)$/, ' y $1')
  const desglose = useMemo(() => desglosarGastos(movimientos ?? []), [movimientos])
  // Lo que se descontó por pago en efectivo (COD-050): ya está restado de lo vendido.
  const descontado = useMemo(() => descontadoEn(ventas ?? []), [ventas])
  // Lo vendido en liquidación (COD-012): para que el margen se entienda.
  const liquidacion = useMemo(() => vendidoEnLiquidacion(ventas ?? []), [ventas])

  const porDia = useMemo(() => {
    const mapa = new Map<string, { venta: number; costo: number }>()
    for (const v of ventas ?? []) {
      const actual = mapa.get(v.fecha) ?? { venta: 0, costo: 0 }
      actual.venta += v.total
      // Con la bolsa de regalo de cada unidad (COD-001).
      actual.costo += costoDeLaVenta(v) ?? 0
      mapa.set(v.fecha, actual)
    }
    return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [ventas])

  const masVendidos = useMemo(() => {
    const mapa = new Map<string, { desc: string; unidades: number; venta: number; margen: number }>()
    for (const v of ventas ?? []) {
      if (esRecargo(v)) continue
      // Una venta suelta no tiene codigo: se agrupa por su descripcion,
      // asi no quedan todas amontonadas en una sola fila del ranking.
      const clave = v.codigo || v.descripcion
      const actual = mapa.get(clave) ?? {
        desc: v.descripcion,
        unidades: 0,
        venta: 0,
        margen: 0,
      }
      actual.unidades += v.cantidad
      actual.venta += v.total
      const costo = costoDeLaVenta(v)
      if (costo !== null) actual.margen += v.precioUnitario * v.cantidad - costo
      mapa.set(clave, actual)
    }
    return [...mapa.entries()].sort((a, b) => b[1].venta - a[1].venta).slice(0, 12)
  }, [ventas])

  const productos = useLiveQuery(() => db.productos.toArray(), [])

  const aActualizar = useMemo(() => {
    if (!ventas || !productos) return { lista: [], monto: 0, montoTotal: 0 }
    const catalogo = new Map(productos.map((p) => [p.codigo, p]))
    const mapa = new Map<string, { desc: string; unidades: number; monto: number }>()
    let montoTotal = 0
    for (const v of ventas) {
      montoTotal += v.total
      // El recargo de tarjeta no tiene costo que actualizar.
      if (esRecargo(v)) continue
      const producto = v.codigo ? catalogo.get(v.codigo) : undefined
      if (producto && !costoDesactualizado(producto)) continue
      const actual = mapa.get(v.codigo || v.descripcion) ?? {
        desc: v.descripcion,
        unidades: 0,
        monto: 0,
      }
      actual.unidades += v.cantidad
      actual.monto += v.total
      mapa.set(v.codigo || v.descripcion, actual)
    }
    const lista = [...mapa.entries()].sort((a, b) => b[1].monto - a[1].monto)
    const monto = lista.reduce((s, [, d]) => s + d.monto, 0)
    return { lista, monto, montoTotal }
  }, [ventas, productos])

  const cargando = !ventas || !movimientos
  const sinDatos = !cargando && resumen.operaciones === 0

  return (
    <>
      <h2>Reportes</h2>

      <div className="tarjeta">
        <div className="pestanas" style={{ marginBottom: 10 }}>
          <button
            className={vista === 'mes' ? 'pestana activa' : 'pestana'}
            onClick={() => setVista('mes')}
          >
            Por mes
          </button>
          <button
            className={vista === 'anio' ? 'pestana activa' : 'pestana'}
            onClick={() => setVista('anio')}
          >
            Por año
          </button>
        </div>
        {vista === 'mes' ? (
          <div className="campo">
            <label htmlFor="mes-rep">Mes</label>
            <input id="mes-rep" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
          </div>
        ) : (
          <div className="campo">
            <label htmlFor="anio-rep">Año</label>
            <input
              id="anio-rep"
              type="number"
              inputMode="numeric"
              min={2020}
              max={2100}
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
            />
          </div>
        )}
      </div>

      {vista === 'anio' && <ReporteAnual anio={anio} />}

      {vista !== 'mes' ? null : cargando ? (
        <p className="vacio">Cargando…</p>
      ) : sinDatos ? (
        <p className="vacio">No hay ventas cargadas en {mesLindo(mes)}.</p>
      ) : (
        <>
          {/* ---- El número que importa ---- */}
          <div className="tarjeta">
            <p className="tarjeta-titulo">Margen de contribución · {mesLindo(mes)}</p>
            <div className="cifra">
              <div
                className={
                  resumen.margenContribucion >= 0
                    ? 'cifra-valor positivo'
                    : 'cifra-valor negativo'
                }
              >
                {plata(resumen.margenContribucion)}
              </div>
              <div className="cifra-etiqueta">
                {porcentaje(resumen.margenContribucionPorcentual)} sobre la venta
              </div>
            </div>
          </div>

          {/* ---- Cómo se llega a ese número ---- */}
          <div className="tarjeta">
            <p className="tarjeta-titulo">Cómo se arma</p>
            <div className="fila">
              <span className="fila-etiqueta">Ventas en efectivo</span>
              <span className="fila-valor">{plata(resumen.ventasEfectivo)}</span>
            </div>
            {descontado.ventas > 0 && (
              <div className="fila" aria-label="Descuento por pago en efectivo">
                <span className="fila-etiqueta silencio">
                  Descuento por pago en efectivo ({descontado.ventas} {descontado.ventas === 1 ? 'renglón' : 'renglones'}),
                  ya restado de lo vendido
                </span>
                <span className="fila-valor silencio">{plata(descontado.monto)}</span>
              </div>
            )}
            <div className="fila">
              <span className="fila-etiqueta">Ventas por banco (tarjetas, transferencias)</span>
              <span className="fila-valor">{plata(resumen.ventasBanco)}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">
                <strong>Ventas totales</strong>
              </span>
              <span className="fila-valor">{plata(resumen.ventasTotales)}</span>
            </div>
            {liquidacion.unidades !== 0 && (
              <div className="fila" aria-label="Vendido en liquidación">
                <span className="fila-etiqueta">
                  De eso, en liquidación ({liquidacion.unidades} {liquidacion.unidades === 1 ? 'unidad' : 'unidades'})
                  {liquidacion.rebaja > 0 && (
                    <span className="silencio"> · al precio de lista hubieran sido {plata(liquidacion.rebaja)} más</span>
                  )}
                </span>
                <span className="fila-valor">{plata(liquidacion.total)}</span>
              </div>
            )}
            <div className="fila">
              <span className="fila-etiqueta">− Costo de la mercadería vendida</span>
              <span className="fila-valor negativo">−{plata(resumen.costoMercaderia)}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">− Gastos variables</span>
              <span className="fila-valor negativo">−{plata(resumen.gastosVariables)}</span>
            </div>
            <div className="fila destacada">
              <span className="fila-etiqueta">Margen de contribución</span>
              <span
                className={
                  resumen.margenContribucion >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'
                }
              >
                {plata(resumen.margenContribucion)}
              </span>
            </div>
            {(resumen.comisionesTarjeta > 0 || resumen.cobrosSinComision > 0) && (
              <div className="fila" aria-label="Comisiones de tarjeta">
                <span className="fila-etiqueta">− Comisiones de tarjeta (lo que se queda la procesadora)</span>
                <span className="fila-valor negativo">−{plata(resumen.comisionesTarjeta)}</span>
              </div>
            )}
            {resumen.impuestoDebitosCreditos > 0 && (
              <div className="fila" aria-label="Impuesto a los débitos y créditos">
                <span className="fila-etiqueta">− Impuesto a los débitos y créditos</span>
                <span className="fila-valor negativo">−{plata(resumen.impuestoDebitosCreditos)}</span>
              </div>
            )}
            <div className="fila">
              <span className="fila-etiqueta">− Gastos fijos</span>
              <span className="fila-valor negativo">−{plata(resumen.gastosFijos)}</span>
            </div>
            <div className="fila destacada">
              <span className="fila-etiqueta">Resultado del mes</span>
              <span
                className={resumen.resultado >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'}
              >
                {plata(resumen.resultado)}
              </span>
            </div>
            <p className="silencio" style={{ marginTop: 10 }}>
              {resumen.resultado >= 0
                ? `El mes dio a favor: el margen alcanzó para cubrir ${loQueCubre}.`
                : `El mes dio en contra: faltaron ${plata(Math.abs(resumen.resultado))} para cubrir ${loQueCubre}.`}
            </p>
            {resumen.retirosDuenos > 0 && (
              <div aria-label="Retiros de los dueños">
                <div className="fila">
                  <span className="fila-etiqueta">− Retiros de los dueños</span>
                  <span className="fila-valor negativo">−{plata(resumen.retirosDuenos)}</span>
                </div>
                <div className="fila destacada">
                  <span className="fila-etiqueta">Lo que queda después de los retiros</span>
                  <span className={resumen.despuesDeRetiros >= 0 ? 'fila-valor positivo' : 'fila-valor negativo'}>
                    {plata(resumen.despuesDeRetiros)}
                  </span>
                </div>
                <p className="silencio" style={{ marginTop: 6 }}>
                  Los retiros no son un gasto del negocio: es plata que se llevan los dueños. Por eso van abajo del
                  resultado y no lo cambian.
                </p>
              </div>
            )}
            {resumen.pagosProveedores > 0 && (
              <p className="silencio" aria-label="Pagos a proveedores" style={{ marginTop: 6 }}>
                Pagos a proveedores del mes: {plata(resumen.pagosProveedores)}. No restan acá: la mercadería ya resta como
                costo de lo vendido, y restar también el pago la contaba dos veces. Se siguen viendo en Gastos y en la
                cuenta corriente de cada proveedor. Si alguno no es mercadería (un servicio, un flete aparte), pasalo a su
                categoría en Gastos para que reste.
              </p>
            )}
          </div>

          {resumen.cobrosSinComision > 0 && (
            <div className="aviso aviso-ojo" aria-label="Cobros sin comisión">
              <strong>{resumen.cobrosSinComision}</strong>{' '}
              {resumen.cobrosSinComision === 1 ? 'cobro con tarjeta' : 'cobros con tarjeta'} por{' '}
              <strong>{plata(resumen.montoSinComision)}</strong>{' '}
              {resumen.cobrosSinComision === 1 ? 'no tiene' : 'no tienen'} la comisión de la procesadora cargada: no
              restan nada, así que el resultado sale más alto que el real. Cargá el % de cada plan en Ajustes → Tarjetas
              y planes; vale para los cobros de ahí en adelante.
            </div>
          )}

          {/* ---- De que estan hechos esos dos totales de gastos ---- */}
          <DesgloseGastos desglose={desglose} />

          {/* ---- Advertencia de calidad de datos ---- */}
          {resumen.ventasSinCosto > 0 && (
            <div className="aviso aviso-ojo">
              <strong>{resumen.ventasSinCosto}</strong>{' '}
              {resumen.ventasSinCosto === 1 ? 'venta' : 'ventas'} por{' '}
              <strong>{plata(resumen.montoSinCosto)}</strong> no tienen precio de compra cargado.
              Ese monto entra completo como margen, así que el margen y el resultado reales son más
              bajos. Cargá el costo en Productos para que la cuenta cierre.
            </div>
          )}

          {/* ---- Que actualizar para que el margen sea real ---- */}
          {aActualizar.lista.length > 0 && (
            <div className="tarjeta">
              <p className="tarjeta-titulo">Para que este margen sea real</p>
              <p className="silencio" style={{ marginBottom: 10 }}>
                <strong>{plata(aActualizar.monto)}</strong> de lo vendido en {mesLindo(mes)} (
                {aActualizar.montoTotal > 0
                  ? porcentaje((aActualizar.monto / aActualizar.montoTotal) * 100, 0)
                  : '—'}
                ) corresponde a productos con el costo de compra vencido o sin cargar. Actualizando
                estos primeros, el margen se corrige solo:
              </p>
              <ul className="lista">
                {aActualizar.lista.slice(0, 15).map(([codigo, d]) => (
                  <li
                    className={mira ? 'item' : 'item notificacion'}
                    key={codigo}
                    onClick={mira ? undefined : () => navegar('/productos?alertas=1')}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="item-titulo">{d.desc}</div>
                      <div className="item-sub">
                        {codigo || 'sin código'} · {numero(d.unidades)} un.
                      </div>
                    </div>
                    <div className="item-monto">{plata(d.monto)}</div>
                  </li>
                ))}
              </ul>
              {aActualizar.lista.length > 15 && (
                <p className="silencio" style={{ marginTop: 8, marginBottom: 0 }}>
                  Y {aActualizar.lista.length - 15} productos más.
                </p>
              )}
            </div>
          )}

          {/* ---- Actividad ---- */}
          <div className="tarjeta">
            <p className="tarjeta-titulo">Actividad</p>
            <div className="fila">
              <span className="fila-etiqueta">Operaciones</span>
              <span className="fila-valor">{numero(resumen.operaciones)}</span>
            </div>
            {resumen.cambios > 0 && (
              <div className="fila">
                <span className="fila-etiqueta">
                  Cambios de producto ({numero(resumen.cambios)}), diferencia neta
                </span>
                <span className="fila-valor">{plata(resumen.diferenciaCambios)}</span>
              </div>
            )}
            <div className="fila">
              <span className="fila-etiqueta">Unidades vendidas</span>
              <span className="fila-valor">{numero(resumen.unidades)}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Días con ventas</span>
              <span className="fila-valor">{numero(resumen.diasConVentas)}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Venta promedio por operación</span>
              <span className="fila-valor">
                {plata(
                  resumen.operaciones ? resumen.ventasTotales / resumen.operaciones : 0,
                )}
              </span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Venta promedio por día abierto</span>
              <span className="fila-valor">
                {plata(
                  resumen.diasConVentas ? resumen.ventasTotales / resumen.diasConVentas : 0,
                )}
              </span>
            </div>
          </div>

          {/* ---- Ranking ---- */}
          <div className="tarjeta">
            <p className="tarjeta-titulo">Los que más facturan</p>
            <div className="tabla-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="num">Un.</th>
                    <th className="num">Venta</th>
                    <th className="num">Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {masVendidos.map(([codigo, d]) => (
                    <tr key={codigo}>
                      <td
                        style={{
                          whiteSpace: 'normal',
                          minWidth: 150,
                          maxWidth: 220,
                        }}
                      >
                        {d.desc}
                        <div className="item-sub">{codigo}</div>
                      </td>
                      <td className="num">{numero(d.unidades)}</td>
                      <td className="num">{plata(d.venta)}</td>
                      <td className="num">{plata(d.margen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ---- Día por día ---- */}
          <div className="tarjeta">
            <p className="tarjeta-titulo">Día por día</p>
            <div className="tabla-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th className="num">Venta</th>
                    <th className="num">Costo</th>
                    <th className="num">Margen bruto</th>
                  </tr>
                </thead>
                <tbody>
                  {porDia.map(([fecha, d]) => (
                    <tr key={fecha}>
                      <td>{fechaLinda(fecha)}</td>
                      <td className="num">{plata(d.venta)}</td>
                      <td className="num">{plata(d.costo)}</td>
                      <td className="num">{plata(d.venta - d.costo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  )
}
