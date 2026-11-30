import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { plata } from '../lib/formato'
import { fichasParecidas } from '../lib/fichasParecidas'
import { planDeRepetidas, planDeUnionDeRepetidas } from '../lib/fichasRepetidas'
import { useSesion } from '../sync/useSesion'
import { nubeConfigurada } from '../sync/config'
import {
  avisoDeConstancias,
  resumenDeConstancias,
  type Aviso,
  type RevisionConstancias,
} from '../sync/constancias'
import {
  armarUnion,
  MOTIVO_FICHAS_VACIAS,
  MOTIVO_REPETIDAS,
  textoDeConfirmacionRepetidas,
  textoDeConfirmacionUnion,
  textoDeConfirmacionVacias,
  unirFichasVacias,
  unirProveedores,
  unirRepetidas,
  type ResultadoUnion,
} from '../db/unirProveedores'

/**
 * Unir dos fichas de proveedor que son el mismo.
 *
 * Despues de que Sandra asociara los productos quedaron fichas
 * repetidas que el id derivado del nombre no junta solo: SALDO y
 * SALDOS, VICTOR ESTEBANEZ y VICTOR ESTEVANEZ.
 *
 * La pantalla sugiere los pares sospechosos, pero no une nada sola:
 * si dos fichas son el mismo proveedor lo sabe una persona, no una
 * regla. La sugerencia ahorra el trabajo de buscarlos; la decision es
 * de quien está mirando.
 */
export default function UnirProveedores() {
  const [idQueda, setIdQueda] = useState('')
  const [idSeAbsorbe, setIdSeAbsorbe] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sesion = useSesion()
  // Las constancias, contra el servidor (13/11): el aviso de la ultima
  // union y el renglon fijo de arriba.
  const [avisoUnion, setAvisoUnion] = useState<Aviso | null>(null)
  const [resumen, setResumen] = useState<Aviso | 'mirando' | null>(null)

  async function revisarConstancias(ids?: string[]): Promise<RevisionConstancias | null> {
    if (!nubeConfigurada) return null
    const { revisarConstanciasDeProveedores } = await import('../sync/motor')
    return revisarConstanciasDeProveedores(ids)
  }

  async function actualizarResumen() {
    if (!nubeConfigurada) return
    setResumen('mirando')
    const r = await revisarConstancias()
    setResumen(
      r
        ? resumenDeConstancias(r)
        : { tipo: 'ojo', texto: 'No se pudo preguntar al servidor: fijate que haya internet.' },
    )
  }

  /** Despues de unir: si las constancias de ESTAS fichas llegaron. */
  async function confirmarConstancias(ids: string[]) {
    if (!nubeConfigurada || ids.length === 0) return
    setAvisoUnion({ tipo: 'ojo', texto: 'Confirmando con el servidor que las constancias llegaron…' })
    setAvisoUnion(avisoDeConstancias(await revisarConstancias(ids)))
    void actualizarResumen()
  }

  useEffect(() => {
    void actualizarResumen()
    // Una vez al entrar: es una pregunta al servidor, no hace falta mas.
  }, [])

  const datos = useLiveQuery(async () => {
    const [proveedores, productos, movimientos] = await Promise.all([
      db.proveedores.toArray(),
      db.productos.toArray(),
      db.movimientosProveedor.toArray(),
    ])
    return { proveedores, productos, movimientos }
  }, [])

  const sugeridos = useMemo(
    () => (datos ? fichasParecidas(datos.proveedores) : []),
    [datos],
  )
  // Las de mismo nombre EXACTO (10/11): las vacias se unen de una, las
  // que tienen datos de los dos lados se eligen a mano.
  const repetidas = useMemo(
    () => (datos ? planDeRepetidas(datos.proveedores, datos.productos, datos.movimientos) : null),
    [datos],
  )

  // Los que tienen datos en más de una ficha, para unir de una (30/11, COD-016).
  const grupos = useMemo(
    () =>
      datos && repetidas
        ? planDeUnionDeRepetidas(
            datos.proveedores,
            datos.productos,
            datos.movimientos,
            new Set(repetidas.vacias.map((r) => r.vacia.id)),
          )
        : [],
    [datos, repetidas],
  )
  const [destildados, setDestildados] = useState<Set<string>>(new Set())
  const elegidos = grupos.filter((g) => !destildados.has(g.clave))
  const conSaldo = elegidos.reduce((s, g) => s + g.seUnen.filter((f) => f.saldo !== 0).length, 0)

  if (!datos) return <p className="vacio">Mirando las fichas…</p>

  const porId = new Map(datos.proveedores.map((p) => [p.id, p]))
  const queda = porId.get(idQueda)
  const seAbsorbe = porId.get(idSeAbsorbe)
  const vista =
    queda && seAbsorbe && queda.id !== seAbsorbe.id
      ? armarUnion(queda, seAbsorbe, datos.productos, datos.movimientos)
      : null

  const ordenadas = [...datos.proveedores].sort((a, b) => a.nombre.localeCompare(b.nombre))
  // Dos fichas con el mismo nombre se ven iguales en la lista: la cantidad
  // de productos es lo que las distingue.
  const productosDe = new Map<string, number>()
  for (const p of datos.productos) {
    if (p.proveedorId) productosDe.set(p.proveedorId, (productosDe.get(p.proveedorId) ?? 0) + 1)
  }
  // Los pares de nombre identico ya estan arriba (vacias o a mano): en las
  // sugerencias serian dos botones iguales, y con las 94 del 10/11, casi cien.
  const cubiertos = new Set([
    ...(repetidas?.vacias.map((r) => r.vacia.nombre.trim()) ?? []),
    ...(repetidas?.aMano.map((g) => g.nombre) ?? []),
  ])
  // Y los que ya están en la lista de repetidos con datos (30/11).
  const grupoDe = new Map(grupos.flatMap((g) => [g.queda, ...g.seUnen].map((f) => [f.proveedor.id, g.clave] as const)))
  const sugeridosVisibles = sugeridos.filter(
    (par) =>
      !(par.a.nombre.trim() === par.b.nombre.trim() && cubiertos.has(par.a.nombre.trim())) &&
      !(grupoDe.has(par.a.id) && grupoDe.get(par.a.id) === grupoDe.get(par.b.id)),
  )
  const conProductos = (p: { id: string; nombre: string }) =>
    `${p.nombre}» · ${productosDe.get(p.id) ?? 0} ${productosDe.get(p.id) === 1 ? 'producto' : 'productos'}`
  const etiqueta = (p: { id: string; nombre: string; activo?: boolean }) =>
    `${p.nombre} · ${productosDe.get(p.id) ?? 0} ${productosDe.get(p.id) === 1 ? 'producto' : 'productos'}${p.activo === false ? ' (inactiva)' : ''}`

  async function unir() {
    if (!vista || !confirm(textoDeConfirmacionUnion(vista))) return
    setTrabajando(true)
    setError(null)
    setAvisoUnion(null)
    try {
      const r = await unirProveedores(vista.queda.id, vista.seAbsorbe.id, sesion.email)
      if (r === 'no-existe') {
        setError('Una de las dos fichas ya no está. Actualizá la pantalla.')
      } else if (r === 'es-la-misma') {
        setError('Son la misma ficha.')
      } else {
        const hecho = r as ResultadoUnion
        setHecho(
          `"${vista.seAbsorbe.nombre}" quedó dentro de "${vista.queda.nombre}": ` +
            `${hecho.productosTocados} productos y ${hecho.movimientosTocados} compras y pagos pasaron a su ficha. ` +
            'Está en el historial como «Unión de proveedores».',
        )
        setIdQueda('')
        setIdSeAbsorbe('')
        void confirmarConstancias([vista.seAbsorbe.id])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  async function unirLasRepetidas() {
    if (elegidos.length === 0) return
    if (!confirm(textoDeConfirmacionRepetidas(elegidos))) return
    setTrabajando(true)
    setError(null)
    setAvisoUnion(null)
    try {
      const r = await unirRepetidas(
        elegidos.map((g) => ({ idQueda: g.queda.proveedor.id, idsSeUnen: g.seUnen.map((f) => f.proveedor.id) })),
        sesion.email,
      )
      setHecho(
        `Se ${r.unidas === 1 ? 'unió 1 ficha' : `unieron ${r.unidas} fichas`} a la que queda de su proveedor: ` +
          `${r.productosTocados} productos y ${r.movimientosTocados} compras y pagos cambiaron de ficha.` +
          (r.salteadas.length > 0
            ? ` Se ${r.salteadas.length === 1 ? 'salteó 1, que cambió' : `saltearon ${r.salteadas.length}, que cambiaron`} desde que se armó la lista: ` +
              r.salteadas.map((x) => `${x.nombre} (${x.porque})`).join('; ') +
              '.'
            : '') +
          ` Está en el historial como «${MOTIVO_REPETIDAS}».`,
      )
      setDestildados(new Set())
      void confirmarConstancias(r.idsUnidas)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  async function unirLasVacias() {
    if (!repetidas || repetidas.vacias.length === 0) return
    if (!confirm(textoDeConfirmacionVacias(repetidas.vacias))) return
    setTrabajando(true)
    setError(null)
    setAvisoUnion(null)
    try {
      const r = await unirFichasVacias(
        repetidas.vacias.map((x) => ({ idVacia: x.vacia.id, idGemela: x.gemela.proveedor.id })),
        sesion.email,
      )
      setHecho(
        `Se ${r.unidas === 1 ? 'unió 1 ficha vacía' : `unieron ${r.unidas} fichas vacías`} a su gemela.` +
          (r.salteadas.length > 0
            ? ` Se ${r.salteadas.length === 1 ? 'salteó 1, que cambió' : `saltearon ${r.salteadas.length}, que cambiaron`} desde que se armó la lista: ` +
              r.salteadas.map((x) => `${x.nombre} (${x.porque})`).join('; ') +
              '.'
            : '') +
          ` Está en el historial como «${MOTIVO_FICHAS_VACIAS}».`,
      )
      void confirmarConstancias(r.idsUnidas)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando(false)
    }
  }

  const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
  const creada = (cuando: number | undefined) =>
    cuando ? new Date(cuando).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

  return (
    <>
      <h2>Unir proveedores</h2>

      {hecho ? (
        <div className="aviso aviso-ok">
          <strong>Listo.</strong> {hecho}
        </div>
      ) : (
        <div className="aviso aviso-ojo">
          Cuando el mismo proveedor quedó cargado dos veces. Se eligen las dos fichas, se mira
          qué pasa, y recién ahí se une. <strong>No se cambia nada</strong> hasta que confirmes.
        </div>
      )}

      {avisoUnion && <div className={`aviso aviso-${avisoUnion.tipo}`}>{avisoUnion.texto}</div>}

      {error && <div className="aviso aviso-error">{error}</div>}

      {nubeConfigurada && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Constancias en el servidor</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            Cada ficha que se une deja una constancia en el servidor. Es lo que impide que un aparato
            atrasado la vuelva a subir.
          </p>
          {resumen === 'mirando' || resumen === null ? (
            <p className="silencio" style={{ marginBottom: 0 }}>
              Preguntando al servidor…
            </p>
          ) : (
            <div className={`aviso aviso-${resumen.tipo}`} style={{ marginBottom: 0 }}>
              {resumen.texto}
            </div>
          )}
          <button
            className="boton-chico"
            style={{ marginTop: 10 }}
            onClick={() => void actualizarResumen()}
            disabled={resumen === 'mirando'}
          >
            Revisar de nuevo
          </button>
        </div>
      )}

      {repetidas && repetidas.vacias.length > 0 && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">Fichas repetidas vacías · {repetidas.vacias.length}</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            Tienen el mismo nombre exacto que otra ficha y no tienen ningún producto, ni compras, ni
            pagos. Se unen de una a su gemela, la que tiene los datos. Si todas las de un nombre
            están vacías, queda una (la que ya tiene el número interno de su nombre o, si no, la más
            completa) y las demás se le unen. Mirá la lista: no se toca nada hasta que confirmes.
          </p>
          <div className="tabla-envoltorio">
            <table className="tabla-turno">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Ficha vacía, creada el</th>
                  <th>Gemela, que queda</th>
                  <th>Pasa a la gemela</th>
                </tr>
              </thead>
              <tbody>
                {repetidas.vacias.map(({ vacia, gemela, todasVacias }) => {
                  const plan = armarUnion(gemela.proveedor, vacia, [], [])
                  const pasa = [...plan.datosQueSeRescatan, ...plan.aliasNuevos.map((a) => `otro nombre: ${a}`)]
                  return (
                    <tr key={vacia.id}>
                      <td>{vacia.nombre}</td>
                      <td>
                        {creada(vacia.creadoEn)}
                        {vacia.activo === false && <span className="silencio"> · inactiva</span>}
                      </td>
                      <td>
                        {todasVacias ? (
                          <span className="silencio">vacía también: todas las de este nombre lo están</span>
                        ) : (
                          <>
                            {cuantos(gemela.productos, 'producto', 'productos')}
                            {gemela.movimientos > 0 && ` · ${cuantos(gemela.movimientos, 'compra o pago', 'compras y pagos')}`}
                          </>
                        )}
                      </td>
                      <td>{pasa.length > 0 ? pasa.join(', ') : <span className="silencio">nada</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <button
            className="boton-principal"
            style={{ marginTop: 12 }}
            onClick={() => void unirLasVacias()}
            disabled={trabajando}
          >
            {trabajando
              ? 'Uniendo…'
              : `Unir ${repetidas.vacias.length === 1 ? 'la ficha vacía' : `las ${repetidas.vacias.length} fichas vacías`} a su gemela`}
          </button>
        </div>
      )}

      {grupos.length > 0 && (
        <div className="tarjeta" aria-label="Proveedores repetidos con datos">
          <p className="tarjeta-titulo">Proveedores repetidos, con datos en más de una ficha · {grupos.length}</p>
          <p className="silencio" style={{ marginTop: 0 }}>
            El mismo proveedor cargado en varias fichas (con el mismo nombre, o que solo cambia en mayúsculas,
            acentos o espacios), con productos, compras o pagos en más de una. Queda la de más productos y las demás
            se le unen: pasan sus productos y su cuenta corriente, y la que queda se completa con los datos que le
            faltaban. Destildá los que no estés segura. No se toca nada hasta que confirmes.
          </p>
          <div className="botonera" style={{ marginBottom: 8 }}>
            <button className="boton-chico" onClick={() => setDestildados(new Set())}>
              Todos
            </button>
            <button className="boton-chico" onClick={() => setDestildados(new Set(grupos.map((g) => g.clave)))}>
              Ninguno
            </button>
            <span className="silencio">
              Se unen {elegidos.length} de {grupos.length}
            </span>
          </div>
          <div className="tabla-envoltorio">
            <table className="tabla-turno">
              <thead>
                <tr>
                  <th aria-label="Unir" />
                  <th>Queda</th>
                  <th>Se le unen</th>
                  <th>Pasa</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.clave}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Unir ${g.queda.proveedor.nombre}`}
                        checked={!destildados.has(g.clave)}
                        onChange={(e) => {
                          const otros = new Set(destildados)
                          if (e.target.checked) otros.delete(g.clave)
                          else otros.add(g.clave)
                          setDestildados(otros)
                        }}
                      />
                    </td>
                    <td>
                      <strong>{g.queda.proveedor.nombre}</strong>
                      <div className="silencio">
                        {cuantos(g.queda.productos, 'producto', 'productos')}
                        {g.queda.movimientos > 0 && ` · ${cuantos(g.queda.movimientos, 'compra o pago', 'compras y pagos')}`}
                      </div>
                    </td>
                    <td>
                      {g.seUnen.map((f) => (
                        <div key={f.proveedor.id}>
                          {f.proveedor.nombre}
                          <span className="silencio">
                            {' '}
                            ·{' '}
                            {[
                              cuantos(f.productos, 'producto', 'productos'),
                              ...(f.compras > 0 ? [cuantos(f.compras, 'compra', 'compras')] : []),
                              ...(f.pagos > 0 ? [cuantos(f.pagos, 'pago', 'pagos')] : []),
                            ].join(', ')}
                          </span>
                          {f.saldo !== 0 && <span className="chip chip-alerta" style={{ marginLeft: 6 }}>saldo {plata(f.saldo)}</span>}
                        </div>
                      ))}
                    </td>
                    <td>
                      {(() => {
                        const pasa = g.seUnen.flatMap((f) => {
                          const plan = armarUnion(g.queda.proveedor, f.proveedor, [], [])
                          return [...plan.datosQueSeRescatan, ...plan.aliasNuevos.map((a) => `otro nombre: ${a}`)]
                        })
                        return pasa.length > 0 ? [...new Set(pasa)].join(', ') : <span className="silencio">solo productos y cuenta</span>
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {conSaldo > 0 && (
            <div className="aviso aviso-ojo" style={{ marginTop: 10 }}>
              {conSaldo === 1 ? 'Una ficha que se une tiene' : `${conSaldo} fichas que se unen tienen`} saldo distinto de
              cero: pasa a la cuenta corriente de la que queda. Miralo antes de unir.
            </div>
          )}
          <button
            className="boton-principal"
            style={{ marginTop: 12 }}
            onClick={() => void unirLasRepetidas()}
            disabled={trabajando || elegidos.length === 0}
          >
            {trabajando
              ? 'Uniendo…'
              : `Unir ${elegidos.length === 1 ? 'el proveedor repetido elegido' : `los ${elegidos.length} proveedores repetidos elegidos`}`}
          </button>
        </div>
      )}

      <div className="tarjeta">
        <p className="tarjeta-titulo">Fichas que parecen la misma</p>
        {sugeridosVisibles.length === 0 ? (
          <p className="vacio" style={{ margin: 0 }}>
            Ninguna. Igual podés elegir dos a mano acá abajo.
          </p>
        ) : (
          <>
            <p className="silencio" style={{ marginTop: 0 }}>
              Son sugerencias, no decisiones: mirá cada una antes de unir.
            </p>
            <ul className="lista">
              {sugeridosVisibles.map((par) => (
                <li className="item" key={`${par.a.id}|${par.b.id}`} style={{ display: 'block' }}>
                  <div className="item-titulo">
                    {par.a.nombre} + {par.b.nombre}
                  </div>
                  <div className="item-sub silencio">{par.porque}</div>
                  <div className="botonera">
                    <button
                      className="boton-chico"
                      onClick={() => {
                        setIdQueda(par.a.id)
                        setIdSeAbsorbe(par.b.id)
                        setHecho(null)
                      }}
                    >
                      Dejar «{conProductos(par.a)}
                    </button>
                    <button
                      className="boton-chico"
                      onClick={() => {
                        setIdQueda(par.b.id)
                        setIdSeAbsorbe(par.a.id)
                        setHecho(null)
                      }}
                    >
                      Dejar «{conProductos(par.b)}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="tarjeta">
        <p className="tarjeta-titulo">Las dos fichas</p>
        <div className="campo">
          <label htmlFor="queda">La ficha que queda</label>
          <select id="queda" value={idQueda} onChange={(e) => setIdQueda(e.target.value)}>
            <option value="">Elegí una…</option>
            {ordenadas.map((p) => (
              <option key={p.id} value={p.id}>
                {etiqueta(p)}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="absorbe">La que se absorbe, y se borra</label>
          <select id="absorbe" value={idSeAbsorbe} onChange={(e) => setIdSeAbsorbe(e.target.value)}>
            <option value="">Elegí una…</option>
            {ordenadas
              .filter((p) => p.id !== idQueda)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {etiqueta(p)}
                </option>
              ))}
          </select>
        </div>
      </div>

      {vista && (
        <>
          <div className="tarjeta">
            <p className="tarjeta-titulo">Qué va a pasar</p>
            <div className="fila destacada">
              <span className="fila-etiqueta">Queda</span>
              <span className="fila-valor">{vista.queda.nombre}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Se borra</span>
              <span className="fila-valor">{vista.seAbsorbe.nombre}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Productos que cambian de ficha</span>
              <span className="fila-valor">{vista.productos}</span>
            </div>
            <div className="fila">
              <span className="fila-etiqueta">Compras y pagos que se mudan</span>
              <span className="fila-valor">
                {vista.compras} y {vista.pagos}
              </span>
            </div>
            {vista.compras + vista.pagos > 0 && (
              <div className="fila">
                <span className="fila-etiqueta">Saldo que pasa a su cuenta corriente</span>
                <span className="fila-valor">{plata(vista.saldoQuePasa)}</span>
              </div>
            )}
            {vista.aliasNuevos.length > 0 && (
              <div className="fila">
                <span className="fila-etiqueta">Queda como otro nombre</span>
                <span className="fila-valor">{vista.aliasNuevos.join(', ')}</span>
              </div>
            )}
            {vista.datosQueSeRescatan.length > 0 && (
              <p className="silencio" style={{ marginBottom: 0 }}>
                Se completan con los de «{vista.seAbsorbe.nombre}», porque «{vista.queda.nombre}»
                los tiene vacíos: {vista.datosQueSeRescatan.join(', ')}.
              </p>
            )}
            {vista.productos === 0 && vista.compras + vista.pagos === 0 && (
              <p className="silencio" style={{ marginBottom: 0 }}>
                De «{vista.seAbsorbe.nombre}» no cuelga nada: solo se borra la ficha y su nombre
                queda cargado en «{vista.queda.nombre}».
              </p>
            )}
          </div>

          <div className="tarjeta">
            <button className="boton-principal" onClick={() => void unir()} disabled={trabajando}>
              {trabajando ? 'Uniendo…' : `Unir «${vista.seAbsorbe.nombre}» dentro de «${vista.queda.nombre}»`}
            </button>
          </div>
        </>
      )}
    </>
  )
}
