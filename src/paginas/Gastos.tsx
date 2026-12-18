import { useMemo, useState } from 'react'
import { useUnaVez } from '../lib/unaVez'
import { Link, useSearchParams } from 'react-router-dom'
import { useSesion } from '../sync/useSesion'
import { estaAlMando, puedeVerSueldos } from '../sync/permisos'
import {
  duenosParaRetiro,
  personasConocidas,
  personasParaSueldo,
  tipoQueSugiere,
  type PersonaConSueldo,
  type QueParece,
  type TipoDePagoSueldo,
} from '../lib/sueldos'
import SugerenciaDeCarga from '../componentes/SugerenciaDeCarga'
import CampoQueEsElPago from '../componentes/CampoQueEsElPago'
import PagosSinCuenta from '../componentes/PagosSinCuenta'
import { esVariablePorDefecto, permisoParaBorrarGasto } from '../lib/borrarGasto'
import { useCambiosSinGuardar } from '../lib/sinGuardar'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  CATEGORIAS_GASTO,
  conMotivo,
  db,
  nuevoId,
  tipoSegunCuenta,
  type CategoriaGasto,
  type CuentaDePago,
  type Movimiento,
  type TipoMovimiento,
} from '../db/db'
import { fechaLinda, hoyISO, leerNumero, mesActualISO, mesLindo, plata } from '../lib/formato'
import CampoPlata from '../componentes/CampoPlata'
import { CATEGORIA_BOLSAS, CATEGORIA_PROVEEDORES, CATEGORIA_RETIROS, porQueNoResta, restaEnElResultado } from '../lib/bolsa'
import { cuentasParaElegir } from '../lib/cuentas'
import { useCuentas } from '../lib/useCuentas'
import {
  corregirDeDonde,
  cuentaEquivocada,
  cuentasDeOrigen,
  deDondeVino,
  esIngresoACajaGrande,
  movimientoDeIngreso,
  type DeDonde,
} from '../lib/ingresosCajaGrande'

export default function Gastos() {
  const cuentas = useCuentas()
  const perfil = useSesion().perfil
  const alMando = estaAlMando(perfil)
  // De quien es cada pago de sueldo (19/11): el nombre sale de las cuentas
  // del equipo, que estan en todos los aparatos. Los montos acordados no.
  const usuarios = useLiveQuery(() => db.usuarios.toArray(), [])
  const nombreDe = useMemo(() => new Map((usuarios ?? []).map((u) => [u.id, u.nombre])), [usuarios])
  // El aviso de pagos sin pasar a la cuenta corriente lleva al mes que
  // tiene (?mes=AAAA-MM, COD-029).
  const [parametros] = useSearchParams()
  const [mes, setMes] = useState(() => {
    const pedido = parametros.get('mes')
    return pedido && /^\d{4}-\d{2}$/.test(pedido) ? pedido : mesActualISO()
  })
  const [mostrarForm, setMostrarForm] = useState(false)

  const movimientos = useLiveQuery(
    () =>
      db.movimientos
        .where('fecha')
        .between(`${mes}-00`, `${mes}-32`)
        .toArray(),
    [mes],
  )

  // Los turnos del mes, para saber si un gasto salió de una caja que ya
  // está cerrada (ver permisoParaBorrarGasto).
  const turnos = useLiveQuery(
    () => db.jornadas.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
    [mes],
  )
  const turnoDe = useMemo(() => new Map((turnos ?? []).map((j) => [j.id, j])), [turnos])

  const { gastos, aCajaGrande, ingresos, desdeCuentas, listaIngresos, fijos, variables, bolsas, mercaderia, retiros } = useMemo(() => {
    const lista = movimientos ?? []
    const gastos = lista.filter(
      (m) => m.tipo === 'GASTO_CAJA_GRANDE' || m.tipo === 'EGRESO_CAJA',
    )
    return {
      gastos: gastos.sort((a, b) => b.fecha.localeCompare(a.fecha)),
      aCajaGrande: lista
        .filter((m) => m.tipo === 'A_CAJA_GRANDE')
        .reduce((s, m) => s + m.monto, 0),
      ingresos: lista
        .filter((m) => m.tipo === 'INGRESO_CAJA_GRANDE')
        .reduce((s, m) => s + m.monto, 0),
      // Lo que se pasó a la caja grande desde el banco o Mercado Pago
      // (una extracción del cajero, COD-024): no es plata de afuera.
      desdeCuentas: lista
        .filter((m) => m.tipo === 'PASE_ENTRE_CUENTAS' && esIngresoACajaGrande(m))
        .reduce((s, m) => s + m.monto, 0),
      // Uno por uno, para corregirlos o borrarlos (COD-024).
      listaIngresos: lista.filter(esIngresoACajaGrande).sort((a, b) => b.fecha.localeCompare(a.fecha)),
      // Las compras de bolsas de regalo van aparte: no restan en el
      // resultado, porque cada bolsa ya restó al venderse (COD-001).
      fijos: gastos.filter((m) => !m.esVariable && restaEnElResultado(m)).reduce((s, m) => s + m.monto, 0),
      variables: gastos.filter((m) => m.esVariable && restaEnElResultado(m)).reduce((s, m) => s + m.monto, 0),
      bolsas: gastos.filter((m) => porQueNoResta(m) === 'bolsas').reduce((s, m) => s + m.monto, 0),
      // Tampoco los pagos de mercadería ni los retiros de los dueños (COD-034).
      mercaderia: gastos.filter((m) => porQueNoResta(m) === 'mercaderia').reduce((s, m) => s + m.monto, 0),
      retiros: gastos.filter((m) => porQueNoResta(m) === 'retiro').reduce((s, m) => s + m.monto, 0),
    }
  }, [movimientos])

  return (
    <>
      <h2>Gastos</h2>

      {alMando && (
        <div className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <p className="tarjeta-titulo" style={{ margin: 0 }}>Caja grande</p>
            <div className="item-sub">Saldo, conteos, depósitos y la caja virtual.</div>
          </div>
          <Link className="boton-chico" to="/caja-grande">
            Ver caja grande
          </Link>
        </div>
      )}

      {alMando && (
        <div className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <p className="tarjeta-titulo" style={{ margin: 0 }}>📅 Vencimientos</p>
            <div className="item-sub">Alquiler, luz, contador, monotributo: avisa antes y carga el gasto.</div>
          </div>
          <Link className="boton-chico" to="/vencimientos">
            Ver agenda
          </Link>
        </div>
      )}

      {alMando && (
        <div className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <p className="tarjeta-titulo" style={{ margin: 0 }}>🧻 Pedidos de insumos</p>
            <div className="item-sub">Lo que anotaron que falta en el local.</div>
          </div>
          <Link className="boton-chico" to="/pedidos">
            Ver pedidos
          </Link>
        </div>
      )}

      {puedeVerSueldos(perfil) && (
        <div className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <p className="tarjeta-titulo" style={{ margin: 0 }}>Sueldos</p>
            <div className="item-sub">Lo acordado con cada persona, lo que lleva cobrado y lo que falta.</div>
          </div>
          <Link className="boton-chico" to="/sueldos">
            Ver sueldos
          </Link>
        </div>
      )}

      <div className="tarjeta">
        <label htmlFor="mes-gastos">Mes</label>
        <input
          id="mes-gastos"
          type="month"
          value={mes}
          onChange={(e) => setMes(e.target.value)}
        />
      </div>

      <div className="tarjeta">
        <p className="tarjeta-titulo">{mesLindo(mes)}</p>
        <div className="fila">
          <span className="fila-etiqueta">Gastos variables</span>
          <span className="fila-valor">{plata(variables)}</span>
        </div>
        <div className="fila">
          <span className="fila-etiqueta">Gastos fijos</span>
          <span className="fila-valor">{plata(fijos)}</span>
        </div>
        <div className="fila destacada">
          <span className="fila-etiqueta">Total de gastos</span>
          <span className="fila-valor">{plata(fijos + variables)}</span>
        </div>
        {bolsas > 0 && (
          <div className="fila">
            <span className="fila-etiqueta">
              Compras de bolsas de regalo
              <span className="silencio"> (no suman: cada bolsa ya cuenta como costo de su venta)</span>
            </span>
            <span className="fila-valor">{plata(bolsas)}</span>
          </div>
        )}
        {mercaderia > 0 && (
          <div className="fila" aria-label="Pagos a proveedores, aparte">
            <span className="fila-etiqueta">
              Pagos a proveedores (mercadería)
              <span className="silencio"> (no suman: la mercadería ya cuenta como costo de lo que se vende)</span>
            </span>
            <span className="fila-valor">{plata(mercaderia)}</span>
          </div>
        )}
        {retiros > 0 && (
          <div className="fila" aria-label="Retiros de los dueños, aparte">
            <span className="fila-etiqueta">
              Retiros de los dueños
              <span className="silencio"> (no son gasto del negocio: en Reportes van abajo del resultado)</span>
            </span>
            <span className="fila-valor">{plata(retiros)}</span>
          </div>
        )}
        <div className="fila">
          <span className="fila-etiqueta">Efectivo pasado a caja grande</span>
          <span className="fila-valor">{plata(aCajaGrande)}</span>
        </div>
        {ingresos > 0 && (
          <div className="fila">
            <span className="fila-etiqueta">Otros ingresos a caja grande</span>
            <span className="fila-valor">{plata(ingresos)}</span>
          </div>
        )}
        {desdeCuentas > 0 && (
          <div className="fila">
            <span className="fila-etiqueta">Pasado a caja grande desde otras cuentas</span>
            <span className="fila-valor">{plata(desdeCuentas)}</span>
          </div>
        )}
      </div>

      {mostrarForm ? (
        <FormularioGasto
          personas={(usuarios ?? []).map((u) => ({
            id: u.id,
            nombre: u.nombre,
            activo: u.activo,
            rol: u.rol,
            apodos: u.apodos,
            sinCuenta: u.sinCuenta,
          }))}
          onSalir={() => setMostrarForm(false)}
        />
      ) : (
        <button className="boton-principal" onClick={() => setMostrarForm(true)}>
          + Cargar gasto
        </button>
      )}

      {alMando && movimientos && <PagosSinCuenta gastos={gastos} />}

      {listaIngresos.length > 0 && (
        <div className="tarjeta" style={{ marginTop: 12 }} aria-label="Ingresos a caja grande">
          <p className="tarjeta-titulo">Ingresos a caja grande</p>
          <ul className="lista">
            {listaIngresos.map((m) => {
              const vino = deDondeVino(m)
              const equivocada = cuentaEquivocada(m)
              return (
                <li className="item" key={m.id}>
                  <div style={{ minWidth: 0 }}>
                    <div className="item-titulo">{m.concepto}</div>
                    <div className="item-sub">
                      {fechaLinda(m.fecha)} ·{' '}
                      {alMando ? (
                        <select
                          aria-label={`De dónde vino ${m.concepto}`}
                          value={vino ?? ''}
                          onChange={(e) => {
                            const nuevo = e.target.value as DeDonde
                            if (!nuevo) return
                            void conMotivo('De dónde vino un ingreso a caja grande, corregido desde Gastos', () =>
                              db.movimientos.update(m.id, corregirDeDonde(nuevo)),
                            )
                          }}
                          style={{ padding: '2px 6px', fontSize: '0.78rem', width: 'auto' }}
                        >
                          {vino === null && <option value="">¿De dónde vino?</option>}
                          <option value="afuera">De afuera (no es plata del negocio)</option>
                          {cuentasParaElegir(cuentasDeOrigen(cuentas.todas), vino === 'afuera' ? null : vino).map((c) => (
                            <option key={c.id} value={c.id}>
                              De {c.nombre}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{vino === 'afuera' ? 'De afuera' : vino ? `De ${cuentas.nombre(vino)}` : 'Sin saber de dónde vino'}</span>
                      )}
                    </div>
                    {equivocada && (
                      <div className="aviso aviso-ojo" style={{ margin: '6px 0 0', padding: '6px 8px', fontSize: '0.8rem' }}>
                        Quedó como ingreso a {cuentas.nombre(equivocada)}, así que la caja grande no lo suma. ¿Esta plata
                        entró a la caja grande? {alMando ? 'Elegí de dónde vino' : 'Que quien está al mando elija de dónde vino'} y
                        pasa a sumar. Si de verdad entró a {cuentas.nombre(equivocada)}, dejalo así.
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="item-monto positivo">{plata(m.monto)}</div>
                    {/* Hasta ahora no se podían ver ni borrar: lo hace quien está al mando. */}
                    {alMando && (
                      <button
                        className="boton-chico"
                        style={{ marginTop: 4 }}
                        onClick={() => {
                          if (confirm(`¿Borrar el ingreso "${m.concepto}" de ${plata(m.monto)}? La caja grande deja de sumarlo.`)) {
                            db.movimientos.delete(m.id)
                          }
                        }}
                      >
                        Borrar
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="tarjeta" style={{ marginTop: 12 }}>
        <p className="tarjeta-titulo">Detalle</p>
        {!movimientos ? (
          <p className="vacio">Cargando…</p>
        ) : gastos.length === 0 ? (
          <p className="vacio">Todavía no hay gastos cargados en {mesLindo(mes)}.</p>
        ) : (
          <ul className="lista">
            {gastos.map((m) => {
              const permiso = permisoParaBorrarGasto(m, m.jornadaId ? turnoDe.get(m.jornadaId) : undefined, alMando)
              return (
              <li className="item" key={m.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="item-titulo">{m.concepto}</div>
                  <div className="item-sub">
                    {fechaLinda(m.fecha)} · {m.categoria ?? 'OTROS'}
                    {m.persona && nombreDe.has(m.persona)
                      ? // Un sueldo o un retiro es «de» alguien; otro pago con
                        // persona (una cuota que se le devuelve a un dueño) es «a» alguien.
                        `${m.categoria === 'SUELDOS' || m.categoria === 'RETIRO SOCIOS' ? ' de ' : ' a '}${nombreDe.get(m.persona)}`
                      : ''}{' '}
                    <span className={m.esVariable ? 'chip' : 'chip chip-banco'}>
                      {m.esVariable ? 'VARIABLE' : 'FIJO'}
                    </span>
                  </div>
                  {/* La cuenta se puede completar desde acá, sin borrar
                      y volver a cargar. Los movimientos viejos no la
                      tienen --el campo no existía--, y son justamente
                      los que hay que poder clasificar. */}
                  <div className="item-sub">
                    <select
                      aria-label={`Cuenta de ${m.concepto}`}
                      value={m.cuenta ?? ''}
                      onChange={(e) =>
                        db.movimientos.update(m.id, {
                          cuenta: (e.target.value || null) as CuentaDePago | null,
                        })
                      }
                      style={{ padding: '2px 6px', fontSize: '0.78rem', width: 'auto' }}
                    >
                      <option value="">¿De qué cuenta salió?</option>
                      {cuentasParaElegir(cuentas.todas, m.cuenta).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                    {/* La categoría también se corrige desde acá (20/11): la
                        compu del local se venía cargando como OTROS. Toma el
                        fijo o variable de la categoría nueva, y queda en el
                        historial. Solo quien está al mando. */}
                    {alMando && (
                      <select
                        aria-label={`Categoría de ${m.concepto}`}
                        value={m.categoria ?? 'OTROS'}
                        onChange={(e) => {
                          const nueva = e.target.value as CategoriaGasto
                          void conMotivo('Categoría corregida desde Gastos', () =>
                            db.movimientos.update(m.id, { categoria: nueva, esVariable: esVariablePorDefecto(nueva) }),
                          )
                        }}
                        style={{ padding: '2px 6px', fontSize: '0.78rem', width: 'auto', marginLeft: 6 }}
                      >
                        {CATEGORIAS_GASTO.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="item-monto">{plata(m.monto)}</div>
                  {permiso.puede ? (
                    <button
                      className="boton-chico"
                      style={{ marginTop: 4 }}
                      onClick={() => {
                        const pregunta = permiso.aviso
                          ? `${permiso.aviso}\n\n¿Borrar igual el gasto "${m.concepto}" de ${plata(m.monto)}?`
                          : `¿Borrar el gasto "${m.concepto}" de ${plata(m.monto)}?`
                        if (confirm(pregunta)) {
                          db.movimientos.delete(m.id)
                        }
                      }}
                    >
                      Borrar
                    </button>
                  ) : (
                    <div className="item-sub silencio" style={{ marginTop: 4, maxWidth: 150 }}>
                      {permiso.porQue}
                    </div>
                  )}
                </div>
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

function FormularioGasto({
  personas,
  onSalir,
}: {
  /** El equipo y los dueños: a quien se le puede cargar un sueldo o un retiro. */
  personas: PersonaConSueldo[]
  onSalir: () => void
}) {
  // Un toque por vez (COD-046): ver lib/unaVez.ts.
  const unaVez = useUnaVez()
  const cuentas = useCuentas()
  const activas = personasParaSueldo(personas)
  const duenos = duenosParaRetiro(personas)
  // Para la pregunta al cargar: también los dueños sin cuenta.
  const conocidas = personasConocidas(personas)
  const [fecha, setFecha] = useState(hoyISO())
  const [persona, setPersona] = useState('')
  const [concepto, setConcepto] = useState('')
  const [monto, setMonto] = useState('')
  const [categoria, setCategoria] = useState<CategoriaGasto>('PROVEEDORES')
  // Qué es un pago de sueldo (COD-061): lo que se eligió, o lo que propone la descripción.
  const [queEsElegido, setQueEsElegido] = useState<TipoDePagoSueldo | null>(null)
  const queEsPropuesto = tipoQueSugiere(concepto)
  const queEs = queEsElegido ?? queEsPropuesto ?? 'sueldo'
  // Arranca como lo pide la categoría que viene elegida: la sugerencia
  // no puede depender de que alguien cambie de categoría.
  const [esVariable, setEsVariable] = useState(esVariablePorDefecto('PROVEEDORES'))
  const [tipo, setTipo] = useState<TipoMovimiento>('GASTO_CAJA_GRANDE')
  const [cuenta, setCuenta] = useState<CuentaDePago | ''>('')
  // En un ingreso a la caja grande (COD-024): de dónde vino la plata.
  const [deDonde, setDeDonde] = useState<DeDonde | ''>('')
  const [falta, setFalta] = useState('')
  const esIngreso = tipo === 'INGRESO_CAJA_GRANDE'
  useCambiosSinGuardar('el gasto', [fecha, concepto, monto, categoria, esVariable, tipo, cuenta, persona, deDonde])

  // De quien es: en un sueldo, cualquiera del equipo; en un retiro de
  // socios, un dueño (19/11).
  const paraElegir = categoria === 'SUELDOS' ? activas : categoria === 'RETIRO SOCIOS' ? duenos : []

  function elegirCategoria(nueva: CategoriaGasto, deQuien = '') {
    setCategoria(nueva)
    // Sugerimos fijo/variable segun la categoria, pero se puede cambiar.
    setEsVariable(esVariablePorDefecto(nueva))
    setPersona(deQuien)
  }

  function aplicarSugerencia(parece: QueParece, nueva: 'SUELDOS' | 'RETIRO SOCIOS') {
    elegirCategoria(nueva, parece.persona?.id ?? '')
  }

  async function guardar() {
    const valor = leerNumero(monto)
    if (esIngreso) {
      if (!valor || valor <= 0) return setFalta('Falta el monto.')
      if (!deDonde) return setFalta('Falta decir de dónde vino la plata.')
      await db.movimientos.add(movimientoDeIngreso({ id: nuevoId(), fecha, concepto, monto: valor, deDonde }, cuentas.nombre))
      onSalir()
      return
    }
    // Antes no decía nada (COD-046): «Guardar» no hacía nada y no se sabía por qué.
    if (!concepto.trim()) return setFalta('Falta el concepto.')
    if (!valor || valor <= 0) return setFalta('Falta el monto.')
    const registro: Movimiento = {
      id: nuevoId(),
      fecha,
      tipo,
      concepto: concepto.trim(),
      monto: valor,
      categoria,
      cuenta: cuenta || null,
      jornadaId: null,
      esVariable,
      // De quien es, solo en un pago de sueldo o en un retiro de socios.
      ...(tipo === 'GASTO_CAJA_GRANDE' && paraElegir.some((p) => p.id === persona) ? { persona } : {}),
      // Qué es, en un pago de sueldo: sin nada, sueldo (COD-061).
      ...(categoria === 'SUELDOS' && queEs !== 'sueldo' ? { tipoSueldo: queEs } : {}),
    }
    await db.movimientos.add(registro)
    onSalir()
  }

  return (
    <div className="tarjeta">
      <p className="tarjeta-titulo">Cargar movimiento</p>

      <div className="campo">
        <label htmlFor="g-tipo">Tipo</label>
        <select
          id="g-tipo"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value as TipoMovimiento)
            setFalta('')
          }}
        >
          <option value="GASTO_CAJA_GRANDE">Gasto pagado con caja grande</option>
          <option value="INGRESO_CAJA_GRANDE">Ingreso a caja grande</option>
        </select>
      </div>

      {esIngreso && (
        <div className="campo">
          <label htmlFor="g-de-donde">¿De dónde vino la plata?</label>
          <select
            id="g-de-donde"
            value={deDonde}
            onChange={(e) => {
              setDeDonde(e.target.value as DeDonde | '')
              setFalta('')
            }}
          >
            <option value="">Elegí…</option>
            {cuentasParaElegir(cuentasDeOrigen(cuentas.todas)).map((c) => (
              <option key={c.id} value={c.id}>
                De {c.nombre}
              </option>
            ))}
            <option value="afuera">De afuera (no es plata del negocio)</option>
          </select>
          <p className="silencio" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
            {deDonde && deDonde !== 'afuera'
              ? `Sale de ${cuentas.nombre(deDonde)} y entra en la caja grande, como «Depositar o pasar plata». Por ejemplo, una extracción del cajero.`
              : deDonde === 'afuera'
                ? 'Entra en la caja grande sin salir de ninguna cuenta del negocio. Por ejemplo, un aporte.'
                : 'Si sacaste plata del cajero del banco para la caja grande, elegí el banco.'}
          </p>
        </div>
      )}

      {!esIngreso && (
      <div className="campo">
        <label htmlFor="g-cuenta">¿De qué cuenta salió? (opcional)</label>
        <select
          id="g-cuenta"
          value={cuenta}
          onChange={(e) => {
            const nueva = e.target.value as CuentaDePago | ''
            setCuenta(nueva)
            // Si sale del cajón del turno, es un egreso de esa caja y
            // no un gasto de caja grande: el tipo lo decide la cuenta.
            if (nueva) setTipo(tipoSegunCuenta(nueva))
          }}
        >
          <option value="">Sin especificar</option>
          {cuentasParaElegir(cuentas.todas, cuenta)
            .filter((c) => c.id !== 'cajon')
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
        </select>
        <p className="silencio" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
          Sirve para conciliar después cada cuenta con su resumen. Los gastos del cajón del
          turno se cargan desde Caja, en "Egresos".
        </p>
      </div>
      )}

      <div className="grilla grilla-2">
        <div className="campo">
          <label htmlFor="g-fecha">Fecha</label>
          <input
            id="g-fecha"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="g-monto">Monto</label>
          <CampoPlata id="g-monto" value={monto} onChange={setMonto} placeholder="0" />
        </div>
      </div>

      <div className="campo">
        <label htmlFor="g-concepto">Concepto</label>
        <input
          id="g-concepto"
          value={concepto}
          onChange={(e) => setConcepto(e.target.value)}
          placeholder={esIngreso ? 'Ej: Extracción del cajero (opcional)' : 'Ej: ALQUILER, TURCO, LUZ E INTERNET'}
        />
      </div>

      {tipo === 'GASTO_CAJA_GRANDE' && (
        <>
          <SugerenciaDeCarga
            concepto={concepto}
            categoria={categoria}
            persona={persona || null}
            personas={conocidas}
            onAplicar={aplicarSugerencia}
          />
          <div className="campo">
            <label htmlFor="g-cat">Categoría</label>
            <select
              id="g-cat"
              value={categoria}
              onChange={(e) => elegirCategoria(e.target.value as CategoriaGasto)}
            >
              {CATEGORIAS_GASTO.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {paraElegir.length > 0 && (
            <div className="campo">
              <label htmlFor="g-persona">
                {categoria === 'SUELDOS' ? '¿De quién es el sueldo?' : '¿De quién es el retiro?'}
              </label>
              <select id="g-persona" value={persona} onChange={(e) => setPersona(e.target.value)}>
                <option value="">Elegí…</option>
                {paraElegir.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {categoria === 'SUELDOS' && (
            <CampoQueEsElPago
              id="g-que-es"
              valor={queEs}
              propuesto={queEsElegido === null && queEsPropuesto !== null}
              onCambiar={setQueEsElegido}
            />
          )}

          <div className="campo">
            <label>¿Cómo afecta al margen?</label>
            <div className="botonera">
              <button
                className={!esVariable ? 'pestana activa' : 'pestana'}
                onClick={() => setEsVariable(false)}
              >
                Fijo
              </button>
              <button
                className={esVariable ? 'pestana activa' : 'pestana'}
                onClick={() => setEsVariable(true)}
              >
                Variable
              </button>
            </div>
            <p className="silencio" style={{ marginTop: 6 }}>
              {categoria === CATEGORIA_BOLSAS
                ? 'Las compras de bolsas de regalo no se restan en el resultado: cada bolsa ya cuenta como costo de la venta que la llevó.'
                : categoria === CATEGORIA_PROVEEDORES
                  ? 'Los pagos de mercadería no se restan en el resultado: la mercadería ya cuenta como costo de lo que se vende. Si no es mercadería (un servicio, un flete aparte), elegí su categoría.'
                  : categoria === CATEGORIA_RETIROS
                    ? 'Los retiros de los dueños no son un gasto del negocio: en Reportes van abajo del resultado, aparte.'
                    : esVariable
                  ? 'Los gastos variables se restan del margen de contribución (suben si vendés más).'
                  : 'Los gastos fijos se pagan igual vendas o no, y se restan después del margen.'}
            </p>
          </div>
        </>
      )}

      {falta && <div className="aviso aviso-error">{falta}</div>}
      <div className="botonera">
        <button onClick={onSalir}>Cancelar</button>
        <button className="boton-principal" onClick={() => void unaVez.correr(guardar)} disabled={unaVez.guardando}>
          {unaVez.guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  )
}
