import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useUnaVez } from '../lib/unaVez'
import { cobroConDescuento, nombreDelDescuento, SIN_ESCRIBIR, textoDelPct, type EscritoDelDescuento } from '../lib/descuentoEfectivo'
import CampoDescuento from '../componentes/CampoDescuento'
import { useDescuentoEfectivo } from '../lib/useDescuentoEfectivo'
import {
  duenosParaRetiro,
  nombreDelTipoDePago,
  personasConocidas,
  personasParaSueldo,
  tipoQueSugiere,
  type QueParece,
  type TipoDePagoSueldo,
} from '../lib/sueldos'
import CampoQueEsElPago from '../componentes/CampoQueEsElPago'
import { FIJOS_POR_DEFECTO } from '../lib/borrarGasto'
import SugerenciaDeCarga from '../componentes/SugerenciaDeCarga'
import { loQueEstaSinGuardar, useCambiosSinGuardar, useSinGuardar } from '../lib/sinGuardar'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import {
  cobrosDe,
  db,
  moverStock,
  nuevoId,
  CODIGO_RECARGO,
  CATEGORIAS_GASTO,
  MEDIOS_PAGO,
  type CategoriaGasto,
  type Arqueo,
  type Jornada,
  type MedioPago,
  type Producto,
  type Turno,
  type Venta,
} from '../db/db'
import { arqueoVacio, esCierreTardio, resumirJornada, sinStock, totalArqueo } from '../lib/calculos'
import { fechaLinda, haceCuanto, hoyISO, horaAhora, leerNumero, plata } from '../lib/formato'
import ArqueoCaja from '../componentes/ArqueoCaja'
import BuscadorProducto from '../componentes/BuscadorProducto'
import MasVendidos from '../componentes/MasVendidos'
import FormularioTicket, { type InicioTicket, type Registrado } from '../componentes/FormularioTicket'
import { useEsCompu } from '../lib/useEsCompu'
import {
  borrarTicket,
  moverTicket,
  MOTIVO_BORRAR_TICKET,
  MOTIVO_DESHACER_TICKET,
  registrarTicket,
} from '../db/ticket'
import { nombreDelPlan, planAlElegirMedio, planesDe, planPorId, recargoDe } from '../lib/tarjetas'
import { egresoIgual, preguntaEgresoRepetido } from '../lib/egresoRepetido'
import {
  comoSalio,
  cuentasParaTransferir,
  pagoPorTransferencia,
  preguntaTransferenciaRepetida,
  problemaDelPago,
  separarEgresos,
  transferenciaIgual,
} from '../lib/pagoPorTransferencia'
import FormularioCambio from '../componentes/FormularioCambio'
import {
  ETIQUETA_MOTIVO,
  MOTIVOS_DIFERENCIA,
  pideRecuento,
  pistasDeLaDiferencia,
  type MotivoDiferencia,
} from '../lib/diferenciaCaja'
import {
  descripcionesAnteriores,
  descripcionParaVender,
  pideDescripcionAlVender,
} from '../lib/ventaSinCodigo'
import {
  agruparCambios,
  borrarCambio,
  contarOperaciones,
  MOTIVO_BORRAR_CAMBIO,
  MOTIVO_DESHACER_CAMBIO,
  type RenglonDelTurno,
} from '../db/cambioProducto'
import CierresPendientes from '../componentes/CierresPendientes'
import CierresTardios from '../componentes/CierresTardios'
import { useSesion } from '../sync/useSesion'
import { useCuentas, type Cuentas } from '../lib/useCuentas'
import { cuentaDelCobro, cuentaParaGuardar, motivoDeLaCorreccion } from '../lib/cuentaDelCobro'
import { corregirCuentaDelCobro } from '../db/corregirCuenta'
import { ChipDelCobro, ElegirCuenta } from '../componentes/CuentaDelCobro'
import CambiarComoSePago from '../componentes/CambiarComoSePago'
import CorregirApertura from '../componentes/CorregirApertura'
import { puedeCorregirApertura } from '../lib/corregirApertura'
import { avisoDeTurnoQueNoEs, preguntaAntesDeVender, queHacerAlMirarElDia } from '../lib/turnoDeAhora'
import { moverVenta } from '../db/moverVenta'
import { textoDelCierreSinConteo } from '../lib/turnosViejos'
import {
  borrarVenta,
  MOTIVO_BORRAR_VENTA,
  MOTIVO_DESHACER_VENTA,
  quedaParaDeshacer,
} from '../db/borrarVenta'
import { ETIQUETA_ROL, estaAlMando } from '../sync/permisos'
import { horaDe, nombreTurno, preguntaAlAbrirTurno, turnoSegunHora } from '../lib/turnoSegunHora'
import { cambiarTurno, otroTurno as elOtroTurno } from '../db/cambiarTurno'
import CampoPlata from '../componentes/CampoPlata'
import { conBolsa } from '../lib/bolsa'
import { leerCostoDeBolsa } from '../db/configuracion'
import { detalleDelTicket } from '../lib/detalleDelTicket'
import { usePlanesDeTarjeta } from '../lib/usePlanesDeTarjeta'
import { marcaDeLiquidacion, precioDeLiquidacion, precioParaElCampo } from '../lib/liquidacion'
import PrecioConLiquidacion from '../componentes/PrecioConLiquidacion'

export default function Caja() {
  const [fecha, setFecha] = useState(hoyISO())
  const [turno, setTurno] = useState<Turno>(() => turnoSegunHora(new Date()))
  // Mientras nadie eligio otra fecha u otro turno a mano, la pantalla
  // sigue al dia de hoy. La PC del local deja la app abierta de un dia
  // para el otro: sin esto, a la mañana seguia en el turno de la tarde
  // anterior, y el 23/10 a las 9:13 se abrio el TARDE.
  //
  // Solo cambia cuando cambia el dia, no a las 14: a esa hora alguien
  // puede estar cerrando la mañana, y la pantalla no puede saltarle a
  // la tarde en el medio.
  //
  // Desde el 16/12 (COD-038), cuando cambia el día vuelve a hoy aunque
  // alguien haya elegido fecha o turno a mano, salvo que haya algo a medio
  // cargar: ahí espera (ver lib/turnoDeAhora.ts).
  const [automatico, setAutomatico] = useState(true)
  const fechaVista = useRef(fecha)
  fechaVista.current = fecha
  const diaVisto = useRef(hoyISO())
  useEffect(() => {
    function alDia() {
      const hoy = hoyISO()
      const hacer = queHacerAlMirarElDia({
        hoy,
        diaVisto: diaVisto.current,
        fechaEnPantalla: fechaVista.current,
        automatico,
        sinGuardar: loQueEstaSinGuardar(),
      })
      if (hacer !== 'irAHoy') return
      diaVisto.current = hoy
      setFecha(hoy)
      setTurno(turnoSegunHora(new Date()))
      setAutomatico(true)
    }
    const reloj = setInterval(alDia, 60_000)
    document.addEventListener('visibilitychange', alDia)
    return () => {
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', alDia)
    }
  }, [automatico])

  /** El botón «Ir al turno de ahora» del cartel de un turno viejo (COD-038). */
  function irAlTurnoDeAhora() {
    diaVisto.current = hoyISO()
    setFecha(hoyISO())
    setTurno(turnoSegunHora(new Date()))
    setAutomatico(true)
  }

  function elegirTurno(t: Turno) {
    setAutomatico(false)
    setTurno(t)
  }

  // useLiveQuery devuelve undefined mientras consulta, y .first() tambien
  // devuelve undefined cuando no hay turno. Convertimos "no hay" en null
  // para poder distinguir un caso del otro.
  const jornada = useLiveQuery(
    async () =>
      (await db.jornadas.where('[fecha+turno]').equals([fecha, turno]).first()) ?? null,
    [fecha, turno],
  )

  return (
    <>
      <h2>Caja</h2>

      <CierresTardios />
      <CierresPendientes />

      <div className="tarjeta caja-elegir">
        <div className="campo">
          <label htmlFor="fecha">Fecha</label>
          <input
            id="fecha"
            type="date"
            value={fecha}
            onChange={(e) => {
              setAutomatico(false)
              setFecha(e.target.value)
            }}
          />
        </div>
        <div>
          <label>Turno</label>
          <div className="botonera">
            <button
              className={turno === 'M' ? 'pestana activa' : 'pestana'}
              onClick={() => elegirTurno('M')}
            >
              Mañana
            </button>
            <button
              className={turno === 'T' ? 'pestana activa' : 'pestana'}
              onClick={() => elegirTurno('T')}
            >
              Tarde
            </button>
          </div>
        </div>
      </div>

      {jornada === undefined ? (
        <p className="vacio">Cargando…</p>
      ) : jornada === null ? (
        <AbrirTurno fecha={fecha} turno={turno} onIrATurno={elegirTurno} />
      ) : (
        <TurnoAbierto jornada={jornada} onTurnoCambiado={elegirTurno} onIrAlTurnoDeAhora={irAlTurnoDeAhora} />
      )}

      <AccesoPedidos />
    </>
  )
}

/** Para anotar lo que falta en el local sin salir de la caja (06/11). */
function AccesoPedidos() {
  const faltan = useLiveQuery(() => db.pedidos.where('estado').equals('pendiente').count(), [])
  return (
    <div className="tarjeta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <div>
        <p className="tarjeta-titulo" style={{ margin: 0 }}>🧻 ¿Falta algo en el local?</p>
        <div className="item-sub">
          Bolsas, papel, rollos de ticket, limpieza{faltan ? ` · ${faltan} anotado${faltan === 1 ? '' : 's'}` : ''}.
        </div>
      </div>
      <Link className="boton-chico" to="/pedidos" style={{ flex: 'none' }}>
        Anotar
      </Link>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function AbrirTurno({
  fecha,
  turno,
  onIrATurno,
}: {
  fecha: string
  turno: Turno
  onIrATurno: (t: Turno) => void
}) {
  const [arqueo, setArqueo] = useState<Arqueo>(arqueoVacio())
  const [vendedor, setVendedor] = useState('')
  const [guardando, setGuardando] = useState(false)
  useCambiosSinGuardar('la apertura de caja', [arqueo, vendedor])

  const cajaInicial = totalArqueo(arqueo)

  // Lo que corresponde por la hora, para decirlo antes de que se abra
  // el otro (ver lib/turnoSegunHora.ts).
  const ahora = new Date()
  const sugerido = turnoSegunHora(ahora)
  const esHoy = fecha === hoyISO()

  async function abrir() {
    const pregunta = preguntaAlAbrirTurno(fecha, turno, new Date())
    if (pregunta && !confirm(pregunta)) return
    setGuardando(true)
    try {
      await db.jornadas.add({
        id: nuevoId(),
        fecha,
        turno,
        estado: 'abierto',
        vendedor: vendedor.trim() || null,
        cajaInicial,
        horaApertura: horaAhora(),
        horaCierre: null,
        arqueoApertura: arqueo,
        arqueoCierre: null,
        // Explicitos y en null desde el arranque. Son opcionales en el
        // tipo, pero un campo ausente y un campo en null no son lo mismo
        // para las reglas de Firestore, y esa diferencia ya costo que
        // cada turno que se abria fuera rechazado por el servidor.
        notaCierre: null,
        cierreAutorizado: null,
        solicitudCierre: null,
        notas: null,
      })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <div className="aviso aviso-ojo">
        No hay turno abierto para el {fechaLinda(fecha)} ({turno === 'M' ? 'mañana' : 'tarde'}).
        Contá la caja para arrancar.
      </div>

      {esHoy && turno !== sugerido && (
        <div className="aviso aviso-error">
          Son las {horaDe(ahora)}: por la hora corresponde el turno{' '}
          <strong>{nombreTurno(sugerido)}</strong>, y estás por abrir el {nombreTurno(turno)}.{' '}
          <button className="boton-chico" onClick={() => onIrATurno(sugerido)}>
            Ir al turno {sugerido === 'M' ? 'de la mañana' : 'de la tarde'}
          </button>
        </div>
      )}

      <div className="tarjeta">
        <div className="campo">
          <label htmlFor="vendedor">Vendedor / a cargo</label>
          <input
            id="vendedor"
            value={vendedor}
            onChange={(e) => setVendedor(e.target.value)}
            placeholder="Nombre de quien atiende"
          />
        </div>
      </div>

      <ArqueoCaja arqueo={arqueo} onCambiar={setArqueo} titulo="Arqueo de apertura" />

      <button className="boton-principal" onClick={abrir} disabled={guardando}>
        Abrir turno con {plata(cajaInicial)}
      </button>
    </>
  )
}

/* ------------------------------------------------------------------ */

/** Los turnos de otro día en los que ya se dijo «Sí, cargar en ese día», mientras la app está abierta (COD-038). */
const turnosConfirmados = new Set<string>()

function TurnoAbierto({
  jornada,
  onTurnoCambiado,
  onIrAlTurnoDeAhora,
}: {
  jornada: Jornada
  onTurnoCambiado: (t: Turno) => void
  onIrAlTurnoDeAhora: () => void
}) {
  const [pestana, setPestana] = useState<'ventas' | 'egresos' | 'cierre'>('ventas')
  // Un turno que no es el de ahora (COD-038): el cartel, y antes de la
  // primera venta en un turno de otro día, la pregunta (una vez por turno).
  const avisoTurnoViejo = avisoDeTurnoQueNoEs(jornada, new Date())
  const [, setConfirmados] = useState(0)
  const cargarIgual = turnosConfirmados.has(jornada.id)
  const preguntaVender = jornada.estado === 'abierto' && !cargarIgual ? preguntaAntesDeVender(jornada, new Date()) : null
  const perfilDeLaCaja = useSesion().perfil

  const ventas = useLiveQuery(
    () => db.ventas.where('jornadaId').equals(jornada.id).toArray(),
    [jornada.id],
  )
  const movimientos = useLiveQuery(
    () => db.movimientos.where('jornadaId').equals(jornada.id).toArray(),
    [jornada.id],
  )

  const resumen = useMemo(
    () => resumirJornada(jornada.cajaInicial, ventas ?? [], movimientos ?? []),
    [jornada.cajaInicial, ventas, movimientos],
  )

  const cerrado = jornada.estado === 'cerrado'

  // Corregir la apertura (12/12, COD-030): al mando con el turno abierto;
  // los demas, mientras no tenga ventas ni egresos.
  const sePuedeCorregirApertura =
    ventas !== undefined &&
    movimientos !== undefined &&
    puedeCorregirApertura(jornada, estaAlMando(perfilDeLaCaja), ventas.length > 0 || movimientos.length > 0)

  // Corregir el turno se puede mientras esta abierto y sin ventas (ver
  // db/cambiarTurno.ts). Si ademas la hora dice que es el otro, se avisa.
  const sePuedeCorregir = !cerrado && ventas !== undefined && ventas.length === 0
  const otro = elOtroTurno(jornada.turno)
  const pareceEquivocado =
    jornada.fecha === hoyISO() && turnoSegunHora(new Date()) !== jornada.turno

  async function corregirTurno() {
    if (
      !confirm(
        `¿Pasar este turno a la ${otro === 'M' ? 'MAÑANA' : 'TARDE'}?\n\n` +
          'Se lleva la caja inicial y los egresos que tenga. Queda en el historial.',
      )
    ) {
      return
    }
    const r = await cambiarTurno(jornada.id)
    if (r.estado === 'cambiado') onTurnoCambiado(r.turno)
    else if (r.estado === 'ocupado') {
      alert(
        `Ya hay un turno ${otro === 'M' ? 'de la mañana' : 'de la tarde'} abierto ese día. ` +
          'Si este sobra, se borra desde Ajustes → "Turnos del día".',
      )
    } else if (r.estado === 'tiene-ventas') {
      alert('Este turno ya tiene ventas. Para pasar una venta al otro turno, usá "Pasar a…" en esa venta.')
    } else if (r.estado === 'cerrado') alert('El turno ya está cerrado.')
    else alert('Ese turno ya no está. Actualizá la pantalla.')
  }

  return (
    <>
      {avisoTurnoViejo && (
        <div className="aviso aviso-error" role="alert">
          {avisoTurnoViejo}
          <div className="botonera" style={{ marginTop: 8 }}>
            <button className="boton-chico" onClick={onIrAlTurnoDeAhora}>
              Ir al turno de ahora
            </button>
            <button className="boton-chico" onClick={() => setPestana('cierre')}>
              Cerrar este turno
            </button>
          </div>
        </div>
      )}
      {sePuedeCorregir && pareceEquivocado && (
        <div className="aviso aviso-error">
          Este turno es el de la <strong>{nombreTurno(jornada.turno)}</strong> y son las{' '}
          {horaDe(new Date())}. ¿Lo abriste en el turno equivocado?{' '}
          <button className="boton-chico" onClick={() => void corregirTurno()}>
            Pasarlo a la {otro === 'M' ? 'mañana' : 'tarde'}
          </button>
        </div>
      )}
      <div className="tarjeta resumen-turno">
        <div className="grilla grilla-3">
          <div className="cifra">
            <div className="cifra-valor">{plata(resumen.totalVentas)}</div>
            <div className="cifra-etiqueta">Vendido</div>
          </div>
          <div className="cifra">
            <div className="cifra-valor">{plata(resumen.efectivo)}</div>
            <div className="cifra-etiqueta">Efectivo</div>
          </div>
          <div className="cifra">
            <div className="cifra-valor">{plata(resumen.banco)}</div>
            <div className="cifra-etiqueta">Banco</div>
          </div>
        </div>
        <div className="fila" style={{ marginTop: 8 }}>
          <span className="fila-etiqueta">
            Caja inicial · {jornada.horaApertura ?? '—'}
            {jornada.vendedor ? ` · ${jornada.vendedor}` : ''}
          </span>
          <span className="fila-valor">{plata(jornada.cajaInicial)}</span>
        </div>
        <div className="fila">
          <span className="fila-etiqueta">Efectivo esperado en caja</span>
          {/* Conteo ciego: mientras se cuenta en «Cierre», lo esperado no se
              ve tampoco aca arriba. Aparece abajo, con «Ya conté». */}
          {pestana === 'cierre' && !cerrado ? (
            <span className="fila-valor silencio" data-esperado-oculto>
              se ve después de contar
            </span>
          ) : (
            <span className="fila-valor">{plata(resumen.cierreEsperado)}</span>
          )}
        </div>
        {cerrado && (
          <div className="aviso aviso-ok" style={{ marginTop: 10, marginBottom: 0 }}>
            {jornada.cerradoSinConteo
              ? textoDelCierreSinConteo(jornada.cerradoSinConteo)
              : `Turno cerrado${jornada.horaCierre ? ` a las ${jornada.horaCierre}` : ''}.`}
          </div>
        )}
        {sePuedeCorregir && !pareceEquivocado && (
          <button
            className="boton-chico"
            style={{ marginTop: 8 }}
            onClick={() => void corregirTurno()}
          >
            Lo abrí en el turno equivocado: pasarlo a la {otro === 'M' ? 'mañana' : 'tarde'}
          </button>
        )}
        {sePuedeCorregirApertura && <CorregirApertura key={jornada.id} jornada={jornada} />}
      </div>

      <div className="pestanas">
        <button
          className={pestana === 'ventas' ? 'pestana activa' : 'pestana'}
          onClick={() => setPestana('ventas')}
        >
          Ventas ({ventas ? contarOperaciones(ventas) : 0})
        </button>
        <button
          className={pestana === 'egresos' ? 'pestana activa' : 'pestana'}
          onClick={() => setPestana('egresos')}
        >
          Egresos ({movimientos?.length ?? 0})
        </button>
        <button
          className={pestana === 'cierre' ? 'pestana activa' : 'pestana'}
          onClick={() => setPestana('cierre')}
        >
          Cierre
        </button>
      </div>

      {pestana === 'ventas' && preguntaVender && (
        <div className="tarjeta" aria-label="Antes de cargar ventas">
          <p style={{ marginTop: 0 }}>{preguntaVender}</p>
          <div className="botonera">
            <button
              className="boton-principal"
              onClick={() => {
                turnosConfirmados.add(jornada.id)
                setConfirmados((n) => n + 1)
              }}
            >
              Sí, cargar en ese día
            </button>
            <button onClick={onIrAlTurnoDeAhora}>Ir al turno de ahora</button>
          </div>
        </div>
      )}
      {pestana === 'ventas' && !preguntaVender && (
        <PanelVentas
          jornada={jornada}
          ventas={ventas ?? []}
          bloqueado={cerrado}
          onIrAlCierre={() => setPestana('cierre')}
          diferenciaDelCierre={
            cerrado && jornada.arqueoCierre ? totalArqueo(jornada.arqueoCierre) - resumen.cierreEsperado : null
          }
        />
      )}
      {pestana === 'egresos' && (
        <PanelEgresos
          jornada={jornada}
          movimientos={movimientos ?? []}
          bloqueado={cerrado}
          onIrAlCierre={() => setPestana('cierre')}
        />
      )}
      {pestana === 'cierre' && <PanelCierre jornada={jornada} esperado={resumen.cierreEsperado} />}
    </>
  )
}

/* ------------------------------------------------------------------ */

/**
 * Lo que se ve en Ventas y en Egresos cuando el turno ya esta cerrado.
 *
 * Antes no habia nada: la tarjeta para cargar simplemente desaparecia.
 * Quien entraba veia la lista de lo cargado y ninguna forma de sumar
 * algo mas, sin una linea que explicara por que, y el boton para
 * reabrir estaba en otra pestaña --que no hay motivo para abrir si lo
 * que se quiere es cargar una venta--. La salida existia pero no habia
 * como encontrarla.
 */
function TurnoCerradoAviso({ onIrAlCierre }: { onIrAlCierre: () => void }) {
  return (
    <div className="aviso aviso-ojo">
      <strong>El turno está cerrado.</strong> Por eso no aparece nada para cargar.
      <br />
      Si te falta anotar algo, reabrilo, cargalo y volvé a cerrarlo.
      <button className="boton-chico" style={{ marginTop: 10 }} onClick={onIrAlCierre}>
        Ir a reabrir el turno
      </button>
    </div>
  )
}

function PanelVentas({
  jornada,
  ventas,
  bloqueado,
  onIrAlCierre,
  diferenciaDelCierre,
}: {
  jornada: Jornada
  ventas: import('../db/db').Venta[]
  bloqueado: boolean
  onIrAlCierre: () => void
  /** Con el turno cerrado y contado: contado menos esperado (COD-028). */
  diferenciaDelCierre: number | null
}) {
  // Un toque por vez (COD-046): ver lib/unaVez.ts.
  const unaVez = useUnaVez()
  const [elegido, setElegido] = useState<Producto | null>(null)
  const [cantidad, setCantidad] = useState('1')
  const [precio, setPrecio] = useState('')
  const [medioPago, setMedioPago] = useState<MedioPago>('EFECTIVO')
  // Con tarjeta: cual y en que plan (Consumax en 3 pagos lleva recargo).
  const [planId, setPlanId] = useState<string | null>(null)
  // Con QR o transferencia: a que cuenta entra; null es la de Ajustes (COD-025).
  const [cuentaElegida, setCuentaElegida] = useState<string | null>(null)
  const cuentas = useCuentas()
  // Lo que salio, cuando el producto es generico («SALDOS – DE TODO»).
  const [queSalio, setQueSalio] = useState('')
  // Una venta a medio cargar: el producto elegido y todavia sin registrar.
  useSinGuardar('una venta', elegido !== null)
  const sesion = useSesion()

  // La ultima venta registrada, mientras se puede deshacer. Un producto
  // equivocado o un cero de mas se ven justo despues de tocar
  // "Agregar": ahi es cuando conviene poder volver atras de un toque.
  const [ultima, setUltima] = useState<{
    /** La venta, el cambio o el ticket (sus renglones se deshacen juntos). */
    ventaId?: string
    cambioId?: string
    ticketId?: string
    texto: string
    cuando: number
  } | null>(null)
  const [modo, setModo] = useState<'venta' | 'ticket' | 'cambio'>('venta')
  // Lo que ya estaba elegido cuando el cliente pidio sumar otro producto.
  const [inicioTicket, setInicioTicket] = useState<InicioTicket | null>(null)
  // En la compu se cobra siempre desde el ticket (opcion B, 06/11). Al
  // registrar o vaciar, el formulario arranca de nuevo.
  const esCompu = useEsCompu()
  const [ticketNuevo, setTicketNuevo] = useState(0)
  // Lo más vendido, abajo de las ventas del turno (17/12, COD-044): tocar
  // uno lo suma al ticket de arriba y lleva la vista al ticket.
  const [deAfuera, setDeAfuera] = useState<{ producto: Producto; vez: number } | null>(null)
  function sumarDeAbajo(p: Producto) {
    setDeAfuera((d) => ({ producto: p, vez: (d?.vez ?? 0) + 1 }))
    document.querySelector('[aria-label="Ticket"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => {
    if (!ultima) return
    const reloj = setInterval(() => {
      const t = Date.now()
      setAhora(t)
      if (quedaParaDeshacer(ultima.cuando, t) === 0) setUltima(null)
    }, 1000)
    return () => clearInterval(reloj)
  }, [ultima])

  // El otro turno del mismo dia. Es a donde se puede pasar una venta
  // que se cargo en el turno equivocado.
  const otroTurno = useLiveQuery(
    async () =>
      (await db.jornadas.where('fecha').equals(jornada.fecha).toArray()).find(
        (j) => j.id !== jornada.id,
      ) ?? null,
    [jornada.fecha, jornada.id],
  )

  async function mover(venta: import('../db/db').Venta) {
    if (!otroTurno) return
    const aDonde = otroTurno.turno === 'M' ? 'la mañana' : 'la tarde'
    if (!confirm(`¿Pasar la venta de ${venta.descripcion} al turno de ${aDonde}?\n\nLa plata deja de contar en esta caja y pasa a contar en la otra. Queda registrado en el historial.`)) return
    try {
      await moverVenta(venta.id, otroTurno.id)
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
    }
  }

  async function moverElTicket(ticketId: string, cuantos: number) {
    if (!otroTurno) return
    const aDonde = otroTurno.turno === 'M' ? 'la mañana' : 'la tarde'
    if (!confirm(`¿Pasar el ticket entero (${cuantos} renglones) al turno de ${aDonde}?\n\nLa plata deja de contar en esta caja y pasa a contar en la otra. Queda registrado en el historial.`)) return
    try {
      await moverTicket({ jornadaId: jornada.id, ticketId }, otroTurno.id)
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
    }
  }

  // Quien esta al mando corrige a que cuenta entro un QR o una
  // transferencia ya cargados (9/12, COD-025).
  const puedeCorregirCuenta = estaAlMando(sesion.perfil)
  async function corregirCuenta(filas: Venta[], medio: MedioPago, cuentaVieja: string | null, nueva: string) {
    const de = cuentas.nombre(cuentaDelCobro({ medio, cuenta: cuentaVieja }, cuentas.acreditaEn))
    await corregirCuentaDelCobro(filas, medio, cuentaVieja, nueva, motivoDeLaCorreccion(medio, de, cuentas.nombre(nueva)))
  }
  // Y cambia como se pago una venta o un ticket ya cargados (11/12, COD-028).
  const [editandoPago, setEditandoPago] = useState<string | null>(null)
  const [avisoPago, setAvisoPago] = useState<string | null>(null)
  const correccion: CorreccionDeCuenta = {
    cuentas,
    puedeCorregir: puedeCorregirCuenta,
    onCorregir: (...a) => void corregirCuenta(...a),
    editandoPago,
    abrirPago: (clave) => {
      setAvisoPago(null)
      setEditandoPago(clave)
    },
    editorDePago: (filas) => (
      <CambiarComoSePago
        filas={filas}
        cuentas={cuentas}
        diferenciaDelCierre={diferenciaDelCierre}
        onCancelar={() => setEditandoPago(null)}
        onListo={(texto) => {
          setEditandoPago(null)
          setAvisoPago(texto)
        }}
      />
    ),
  }
  const avisoDelPago = avisoPago && (
    <div className="aviso aviso-ok" role="status">
      {avisoPago}
    </div>
  )

  async function borrarElTicket(ticketId: string, cuantos: number) {
    // Un ticket se borra entero: un pedazo seria una venta que nadie hizo.
    if (
      !confirm(
        `¿Borrar el ticket entero?\n\nSe borran sus ${cuantos} renglones y el stock vuelve a como estaba.`,
      )
    ) {
      return
    }
    await borrarTicket({ jornadaId: jornada.id, ticketId }, MOTIVO_BORRAR_TICKET, sesion.email)
  }

  function seleccionar(producto: Producto) {
    setQueSalio('')
    setElegido(producto)
    // En liquidacion (COD-012), el precio de liquidacion.
    setPrecio(precioParaElCampo(producto, jornada.fecha))
    setCantidad('1')
  }

  const cant = leerNumero(cantidad) ?? 0
  const pre = leerNumero(precio) ?? 0
  // El descuento por medio de pago (COD-050, COD-062): el del medio, salvo que se saque en este cobro.
  const descuento = useDescuentoEfectivo()
  // El % de este cobro (COD-051) o el total para redondear (COD-062): sin tocar, el del medio, que es también el tope.
  const [escritoDescuento, setEscritoDescuento] = useState<EscritoDelDescuento>(SIN_ESCRIBIR)
  const delCobro = cobroConDescuento(
    descuento,
    [medioPago],
    [{ precioUnitario: pre, cantidad: cant }],
    undefined,
    escritoDescuento,
    estaAlMando(sesion.perfil),
  )
  const preCobrado = delCobro.renglones[0].precioUnitario
  const conElDescuento = delCobro.pct > 0 ? { precioSinDescuento: pre, descuentoPct: delCobro.pct } : {}
  const totalDeLista = Math.round(cant * pre * 100) / 100
  const total = Math.round(cant * preCobrado * 100) / 100
  // La lista de Ajustes, al día (COD-007): redibuja si alguien la cambia.
  usePlanesDeTarjeta()
  const planes = planesDe(medioPago)
  const plan = planPorId(planId)
  const faltaPlan = planes.length > 0 && !plan
  const recargo = recargoDe(total, plan)
  const pideQueSalio = elegido !== null && pideDescripcionAlVender(elegido)
  const descripcion = elegido ? descripcionParaVender(elegido, queSalio) : null
  const anteriores = useLiveQuery(
    async () =>
      elegido && pideDescripcionAlVender(elegido)
        ? descripcionesAnteriores(elegido.codigo, await db.ventas.where('codigo').equals(elegido.codigo).toArray())
        : [],
    [elegido?.codigo, elegido ? pideDescripcionAlVender(elegido) : false],
  )

  async function registrar() {
    if (!elegido || cant <= 0 || pre <= 0) return
    if (!descripcion || 'problema' in descripcion) return
    if (faltaPlan) return
    // Con recargo son dos renglones (el producto y el recargo): van juntos
    // como un ticket, asi se borran o se pasan de turno juntos.
    if (plan && recargo > 0) {
      const r = await registrarTicket(
        jornada,
        [{ producto: elegido, descripcion: descripcion.descripcion, cantidad: cant, precioUnitario: preCobrado, ...conElDescuento }],
        [{ medio: medioPago, monto: total, planId: plan.id }],
        horaAhora(),
      )
      const cuando = Date.now()
      setUltima({
        ticketId: r.ticketId,
        texto: `${descripcion.descripcion} · ${nombreDelPlan(plan)} · ${plata(total + recargo)} con recargo`,
        cuando,
      })
      setAhora(cuando)
      setQueSalio('')
      setElegido(null)
      setPrecio('')
      setCantidad('1')
      setPlanId(planAlElegirMedio(medioPago))
      setCuentaElegida(null)
      setEscritoDescuento(SIN_ESCRIBIR)
      return
    }
    const id = nuevoId()
    const bolsa = await leerCostoDeBolsa()
    const cuentaDelCobroNuevo = cuentaParaGuardar(medioPago, cuentaElegida, cuentas.acreditaEn)
    await db.transaction('rw', db.ventas, db.productos, async () => {
      await db.ventas.add({
        id,
        jornadaId: jornada.id,
        fecha: jornada.fecha,
        hora: horaAhora(),
        codigo: elegido.codigo,
        descripcion: descripcion.descripcion,
        cantidad: cant,
        precioUnitario: preCobrado,
        ...conElDescuento,
        // Congelamos el costo del momento: asi el margen historico no
        // se mueve cuando mas adelante se actualice el precio de compra.
        costoUnitario: elegido.precioCompra ?? null,
        // Y lo que cuesta su bolsa de regalo hoy (ver lib/bolsa.ts).
        ...conBolsa(elegido.codigo, bolsa),
        // Si estaba en liquidacion, la venta queda marcada (COD-012).
        ...marcaDeLiquidacion(elegido, jornada.fecha),
        medioPago,
        total,
        // Con QR o transferencia, el cobro guarda a que cuenta entro (COD-025).
        ...(cuentaDelCobroNuevo ? { pagos: [{ medio: medioPago, monto: total, cuenta: cuentaDelCobroNuevo }] } : {}),
        vendedor: jornada.vendedor,
      })
      // Descontamos stock solo si el producto lo lleva: el de la base en
      // este momento, no el que tenía al elegirlo, y como diferencia (COD-054).
      await moverStock(elegido.codigo, -cant)
    })
    const cuando = Date.now()
    setUltima({ ventaId: id, texto: `${descripcion.descripcion} · ${cant} × ${plata(preCobrado)}`, cuando })
    setAhora(cuando)
    setQueSalio('')
    setElegido(null)
    setPrecio('')
    setCantidad('1')
    // La tarjeta se vuelve a elegir en cada venta: que la de recien no
    // quede puesta para el proximo cliente. La cuenta del QR, igual: vuelve
    // a la de Ajustes.
    setEscritoDescuento(SIN_ESCRIBIR)
    setPlanId(planAlElegirMedio(medioPago))
    setCuentaElegida(null)
  }

  /** Lo que registro el formulario del ticket, para poder deshacerlo. */
  function anotarUltima(r: Registrado) {
    const cuando = Date.now()
    setUltima({ ticketId: r.ticketId ?? undefined, ventaId: r.ventaId ?? undefined, texto: r.texto, cuando })
    setAhora(cuando)
  }

  async function deshacer() {
    if (!ultima) return
    const { ventaId, cambioId, ticketId } = ultima
    setUltima(null)
    if (ticketId) {
      await borrarTicket({ jornadaId: jornada.id, ticketId }, MOTIVO_DESHACER_TICKET, sesion.email)
    } else if (cambioId) {
      await borrarCambio({ jornadaId: jornada.id, cambioId }, MOTIVO_DESHACER_CAMBIO, sesion.email)
    } else if (ventaId) {
      await borrarVenta(ventaId, MOTIVO_DESHACER_VENTA, sesion.email)
    }
  }

  async function borrar(venta: import('../db/db').Venta) {
    // Un cambio se borra entero: la mitad seria una venta o una
    // devolucion que nadie hizo.
    if (venta.cambioId) {
      if (
        !confirm(
          '¿Borrar el cambio entero?\n\nSe borran los dos renglones (lo que volvió y lo que se llevó) y el stock vuelve a como estaba.',
        )
      ) {
        return
      }
      await borrarCambio(
        { jornadaId: venta.jornadaId, cambioId: venta.cambioId },
        MOTIVO_BORRAR_CAMBIO,
        sesion.email,
      )
      return
    }
    if (!confirm(`¿Borrar la venta de ${venta.descripcion}?`)) return
    await borrarVenta(venta.id, MOTIVO_BORRAR_VENTA, sesion.email)
  }

  const avisoUltima = ultima && (
    <div
      className="aviso aviso-ojo"
      style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}
    >
      <span style={{ minWidth: 0 }}>
        {ultima.cambioId || ultima.ticketId ? ultima.texto : `Cargada: ${ultima.texto}`}
      </span>
      <button className="boton-chico" style={{ flex: 'none' }} onClick={() => void deshacer()}>
        Deshacer ({quedaParaDeshacer(ultima.cuando, ahora)})
      </button>
    </div>
  )

  function cambioListo({ cambioId, texto }: { cambioId: string; texto: string }) {
    const cuando = Date.now()
    setUltima({ cambioId, texto, cuando })
    setAhora(cuando)
    setModo('venta')
  }

  // La compu (opcion B, 06/11): buscar, ticket y cobro en tres columnas, y
  // las ventas del turno en una tabla. Una venta de un solo producto se
  // guarda igual que en el celular (ver comoVentaSola en db/ticket.ts).
  if (esCompu) {
    return (
      <>
        {bloqueado && <TurnoCerradoAviso onIrAlCierre={onIrAlCierre} />}
        {!bloqueado && avisoUltima}
        {!bloqueado &&
          (modo === 'cambio' ? (
            <div className="tarjeta">
              <p className="tarjeta-titulo">Cambio de producto</p>
              <FormularioCambio jornada={jornada} onCancelar={() => setModo('venta')} onListo={cambioListo} />
            </div>
          ) : (
            <FormularioTicket
              key={ticketNuevo}
              jornada={jornada}
              enColumnas
              deAfuera={deAfuera}
              onCambio={() => setModo('cambio')}
              onCancelar={() => setTicketNuevo((n) => n + 1)}
              onListo={(r) => {
                anotarUltima(r)
                setTicketNuevo((n) => n + 1)
              }}
            />
          ))}
        {avisoDelPago}
        <TablaDelTurno
          ventas={ventas}
          bloqueado={bloqueado}
          otroTurno={otroTurno ?? null}
          onMover={(v) => void mover(v)}
          onBorrar={(v) => void borrar(v)}
          onMoverTicket={(id, n) => void moverElTicket(id, n)}
          onBorrarTicket={(id, n) => void borrarElTicket(id, n)}
          correccion={correccion}
        />
        {/* Abajo de lo que se va vendiendo (17/12, COD-044): arriba queda lo
            directo de la caja. Con un cambio en curso no hay ticket al que sumar. */}
        {!bloqueado && modo !== 'cambio' && <MasVendidos onElegir={sumarDeAbajo} />}
      </>
    )
  }

  return (
    <>
      {bloqueado && <TurnoCerradoAviso onIrAlCierre={onIrAlCierre} />}
      {!bloqueado && (
        <div className="tarjeta">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <p className="tarjeta-titulo" style={{ margin: 0 }}>
              {modo === 'venta' ? 'Cargar venta' : modo === 'ticket' ? 'Ticket con varios productos' : 'Cambio de producto'}
            </p>
            {modo === 'venta' && !elegido && (
              <div className="botonera" style={{ marginTop: 0 }}>
                <button className="boton-chico" onClick={() => setModo('ticket')}>
                  🧾 Varios productos
                </button>
                <button className="boton-chico" onClick={() => setModo('cambio')}>
                  ↔ Cambio
                </button>
              </div>
            )}
          </div>

          {avisoUltima}

          {modo === 'ticket' ? (
            <FormularioTicket
              jornada={jornada}
              inicial={inicioTicket}
              onCancelar={() => {
                setInicioTicket(null)
                setModo('venta')
              }}
              onListo={(r) => {
                setInicioTicket(null)
                anotarUltima(r)
                setModo('venta')
              }}
            />
          ) : modo === 'cambio' ? (
            <FormularioCambio jornada={jornada} onCancelar={() => setModo('venta')} onListo={cambioListo} />
          ) : !elegido ? (
            <BuscadorProducto onElegir={seleccionar} autoFoco />
          ) : (
            <>
              <div className="item" style={{ borderBottom: 'none', paddingTop: 0 }}>
                <div>
                  <div className="item-titulo">{elegido.descripcion}</div>
                  <div className="item-sub">{elegido.codigo}</div>
                  {precioDeLiquidacion(elegido, jornada.fecha) !== null && (
                    <div className="item-sub" aria-label="En liquidación">
                      <PrecioConLiquidacion producto={elegido} />
                    </div>
                  )}
                </div>
                <button className="boton-chico" onClick={() => setElegido(null)}>
                  Cambiar
                </button>
              </div>

              {pideQueSalio && (
                <div className="campo">
                  <label htmlFor="que-salio">¿Qué salió?</label>
                  <input
                    id="que-salio"
                    list="que-salio-antes"
                    value={queSalio}
                    onChange={(e) => setQueSalio(e.target.value)}
                    placeholder="Por ejemplo: bombilla de alpaca"
                    autoFocus
                  />
                  <datalist id="que-salio-antes">
                    {(anteriores ?? []).map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                  {descripcion && 'problema' in descripcion && queSalio.trim() !== '' && (
                    <div className="item-sub negativo">{descripcion.problema}</div>
                  )}
                  <div className="item-sub">
                    Es un producto genérico: la venta queda con lo que escribas acá, así se sabe qué
                    se vendió.
                  </div>
                </div>
              )}

              <div className="grilla grilla-2">
                <div className="campo">
                  <label htmlFor="cant">Cantidad</label>
                  <input
                    id="cant"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                  />
                </div>
                <div className="campo">
                  <label htmlFor="precio">Precio unitario</label>
                  <CampoPlata id="precio" value={precio} onChange={setPrecio} placeholder="0" />
                </div>
              </div>

              <div className="campo">
                <label htmlFor="medio">Medio de pago</label>
                <select
                  id="medio"
                  value={medioPago}
                  onChange={(e) => {
                    const medio = e.target.value as MedioPago
                    setMedioPago(medio)
                    setPlanId(planAlElegirMedio(medio))
                    setCuentaElegida(null)
                  }}
                >
                  {MEDIOS_PAGO.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <ElegirCuenta
                id="cuenta-cobro"
                medio={medioPago}
                elegida={cuentaElegida}
                cuentas={cuentas}
                onElegir={setCuentaElegida}
              />

              {(delCobro.pct > 0 || delCobro.porque === 'sacado' || delCobro.problema) && totalDeLista > 0 && (
                <div className="aviso aviso-ok" aria-label="Descuento de la venta" style={{ margin: "8px 0" }}>
                  {delCobro.pct > 0 && (
                    <div className="item-sub">
                      <span style={{ whiteSpace: 'nowrap' }}>Precio de lista {plata(totalDeLista)}</span> ·{' '}
                      <span style={{ whiteSpace: 'nowrap' }}>
                        {nombreDelDescuento([medioPago])} {textoDelPct(delCobro.pct)} % −{plata(Math.round((totalDeLista - total) * 100) / 100)}
                      </span>{' '}
                      · <span style={{ whiteSpace: 'nowrap' }}>Total a cobrar <strong>{plata(total)}</strong></span>
                    </div>
                  )}
                  {delCobro.tope > 0 && (
                    <CampoDescuento
                      id="descuento-venta"
                      nombre={nombreDelDescuento([medioPago])}
                      cobro={delCobro}
                      escrito={escritoDescuento}
                      onCambiar={setEscritoDescuento}
                      alMando={estaAlMando(sesion.perfil)}
                    />
                  )}
                </div>
              )}

              {planes.length > 1 && (
                <div className="campo">
                  <label htmlFor="plan">Tarjeta y plan</label>
                  <select id="plan" value={planId ?? ''} onChange={(e) => setPlanId(e.target.value || null)}>
                    <option value="">Elegí la tarjeta…</option>
                    {planes.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {nombreDelPlan(pl)}
                        {pl.recargoPct > 0 ? ` · recargo ${pl.recargoPct} %` : ' · sin recargo'}
                      </option>
                    ))}
                  </select>
                  {plan && recargo > 0 && (
                    <div className="item-sub">
                      Recargo {plan.recargoPct} %: {plata(recargo)}. En el posnet cobrá{' '}
                      <strong>{plata(total + recargo)}</strong>.
                    </div>
                  )}
                </div>
              )}

              {sinStock(elegido) && (
                <div className="aviso aviso-ojo">
                  Según la app este producto está sin stock (queda {elegido.stock}). Si igual lo
                  tenés en el mostrador, vendelo tranquila: el stock queda en negativo y se
                  acomoda cuando registres la próxima compra al proveedor.
                </div>
              )}

              {!elegido.precioCompra && (
                <div className="aviso aviso-ojo">
                  Este producto no tiene precio de compra cargado, así que esta venta no va a
                  sumar al margen de contribución.
                </div>
              )}

              <button
                className="boton-chico"
                style={{ marginBottom: 8 }}
                onClick={() => {
                  // El cliente se lleva algo mas: pasa a ticket con lo que ya
                  // estaba elegido como primer producto.
                  setInicioTicket({
                    producto: elegido,
                    queSalio,
                    cantidad,
                    precio,
                    medio: medioPago,
                    planId,
                    cuenta: cuentaElegida,
                  })
                  setElegido(null)
                  setQueSalio('')
                  setPrecio('')
                  setCantidad('1')
                  setModo('ticket')
                }}
              >
                + Se lleva otro producto
              </button>

              <button
                className="boton-principal"
                onClick={() => void unaVez.correr(registrar)}
                disabled={unaVez.guardando || total <= 0 || !descripcion || 'problema' in descripcion || faltaPlan || delCobro.problema !== null}
              >
                {unaVez.guardando
                  ? 'Guardando…'
                  : faltaPlan
                  ? 'Elegí la tarjeta'
                  : recargo > 0
                    ? `Agregar ${plata(total + recargo)} (con recargo)`
                    : `Agregar ${plata(total)}`}
              </button>
            </>
          )}
        </div>
      )}

      <div className="tarjeta">
        <p className="tarjeta-titulo">Ventas del turno</p>
        {avisoDelPago}
        {ventas.length === 0 ? (
          <p className="vacio">Todavía no hay ventas cargadas.</p>
        ) : (
          <ul className="lista">
            {agruparCambios(ventas)
              .reverse()
              .map((r) =>
                r.tipo === 'cambio' ? (
                  <li className="item" key={r.cambioId}>
                    <div style={{ minWidth: 0 }}>
                      <div className="item-titulo">
                        <span className="chip chip-alerta" style={{ marginRight: 6 }}>
                          CAMBIO
                        </span>
                        Volvió {r.vuelve.map((v) => v.descripcion).join(', ')} · se llevó{' '}
                        {r.lleva.map((v) => v.descripcion).join(', ')}
                      </div>
                      <div className="item-sub">
                        {r.hora} ·{' '}
                        {r.diferencia > 0
                          ? `el cliente pagó ${plata(r.diferencia)}`
                          : r.diferencia < 0
                            ? `se le devolvió ${plata(-r.diferencia)}`
                            : 'sin diferencia'}{' '}
                        {r.diferencia !== 0 && (
                          <span className={r.medioPago === 'EFECTIVO' ? 'chip' : 'chip chip-banco'}>
                            {r.medioPago}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="item-monto">{plata(r.diferencia)}</div>
                      {!bloqueado && (
                        <div className="botonera" style={{ marginTop: 4, justifyContent: 'flex-end' }}>
                          <button className="boton-chico" onClick={() => borrar((r.lleva[0] ?? r.vuelve[0])!)}>
                            Borrar
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ) : r.tipo === 'ticket' ? (
                  <RenglonTicketDelTurno
                    key={r.ticketId}
                    ticket={r}
                    bloqueado={bloqueado}
                    otroTurno={otroTurno ?? null}
                    onMover={() => void moverElTicket(r.ticketId, r.filas.length)}
                    onBorrar={() => void borrarElTicket(r.ticketId, r.filas.length)}
                    correccion={correccion}
                  />
                ) : (
                  <li className="item" key={r.venta.id}>
                    <div style={{ minWidth: 0 }}>
                      <div className="item-titulo">{r.venta.descripcion}</div>
                      <div className="item-sub">
                        {r.venta.hora} · {r.venta.codigo || 'sin código'} · {Math.abs(r.venta.cantidad)} ×{' '}
                        {plata(r.venta.precioUnitario)}{' '}
                        {r.venta.liquidacion && (
                          <span className="chip chip-alerta" style={{ marginRight: 4 }} title={`Precio de lista: ${plata(r.venta.precioLista)}`}>
                            LIQUIDACIÓN
                          </span>
                        )}
                        <ChipsDeLaVenta venta={r.venta} correccion={correccion} />
                      </div>
                      {correccion.editandoPago === r.venta.id && correccion.editorDePago([r.venta])}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="item-monto">{plata(r.venta.total)}</div>
                      {(!bloqueado || correccion.puedeCorregir) && (
                        <div className="botonera" style={{ marginTop: 4, justifyContent: 'flex-end' }}>
                          <BotonCambiarPago clave={r.venta.id} correccion={correccion} />
                          {!bloqueado && otroTurno && (
                            <button className="boton-chico" onClick={() => mover(r.venta)}>
                              Pasar a {otroTurno.turno === 'M' ? 'mañana' : 'tarde'}
                            </button>
                          )}
                          {!bloqueado && (
                            <button className="boton-chico" onClick={() => borrar(r.venta)}>
                              Borrar
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ),
              )}
          </ul>
        )}
      </div>
    </>
  )
}

/** Un ticket en la lista del turno: todos sus productos y cómo se pagó. */
/**
 * Un renglón por producto del ticket, con a cuánto se vendió, y el recargo
 * aparte (30/11, COD-017). Va igual en la compu y en el celular.
 */
function DetalleDelTicket({ filas }: { filas: import('../db/db').Venta[] }) {
  const { productos, recargos } = detalleDelTicket(filas)
  return (
    <ul className="detalle-ticket" aria-label="Productos del ticket">
      {productos.map((p) => (
        <li key={p.id}>
          <span>
            {p.descripcion} <span className="silencio">· {p.codigo || 'sin código'}</span>
            {p.liquidacion && (
              <span className="chip chip-alerta" style={{ marginLeft: 6 }} title={`Precio de lista: ${plata(p.precioLista)}`}>
                LIQUIDACIÓN
              </span>
            )}
          </span>
          <span className="numero">
            {p.cantidad} × {plata(p.precioUnitario)} = <strong>{plata(p.subtotal)}</strong>
          </span>
        </li>
      ))}
      {recargos.map((r) => (
        <li key={r.id} className="silencio">
          <span>{r.descripcion}</span>
          <span className="numero">{plata(r.total)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Lo que hace falta para mostrar y corregir la cuenta de cada cobro (COD-025). */
interface CorreccionDeCuenta {
  cuentas: Cuentas
  puedeCorregir: boolean
  onCorregir: (filas: Venta[], medio: MedioPago, cuentaVieja: string | null, nueva: string) => void
  /** COD-028: la venta o el ticket (su id) al que se le esta cambiando como se pago. */
  editandoPago: string | null
  abrirPago: (clave: string | null) => void
  editorDePago: (filas: Venta[]) => ReactNode
}

/** El lapiz para cambiar como se pago: solo quien esta al mando, tambien con el turno cerrado. */
function BotonCambiarPago({ clave, correccion }: { clave: string; correccion: CorreccionDeCuenta }) {
  if (!correccion.puedeCorregir) return null
  const abierto = correccion.editandoPago === clave
  return (
    <button
      className="boton-chico"
      aria-expanded={abierto}
      onClick={() => correccion.abrirPago(abierto ? null : clave)}
      title="Cambiar el medio de pago, los montos o la cuenta"
    >
      ✎ Cómo se pagó
    </button>
  )
}

/** Cómo se pagó una venta sola: su medio y, con QR o transferencia, la cuenta. */
function ChipsDeLaVenta({ venta, correccion }: { venta: Venta; correccion: CorreccionDeCuenta }) {
  return (
    <>
      {cobrosDe(venta).map((c, i) => (
        <ChipDelCobro
          key={i}
          medio={c.medio}
          texto={c.medio}
          cuenta={c.cuenta}
          cuentas={correccion.cuentas}
          puedeCorregir={correccion.puedeCorregir}
          onCorregir={(nueva) => correccion.onCorregir([venta], c.medio, c.cuenta ?? null, nueva)}
        />
      ))}
    </>
  )
}

/** Cómo se pagó un ticket: cada medio con su monto y, con QR o transferencia, la cuenta. */
function ChipsDelTicket({
  ticket,
  correccion,
}: {
  ticket: Extract<RenglonDelTurno, { tipo: 'ticket' }>
  correccion: CorreccionDeCuenta
}) {
  return (
    <>
      {ticket.pagos.map((p, i) => (
        <ChipDelCobro
          key={i}
          medio={p.medio}
          texto={`${p.detalle ?? p.medio}${ticket.pagos.length > 1 ? ` ${plata(p.monto)}` : ''}`}
          cuenta={p.cuenta}
          cuentas={correccion.cuentas}
          puedeCorregir={correccion.puedeCorregir}
          onCorregir={(nueva) => correccion.onCorregir(ticket.filas, p.medio, p.cuenta, nueva)}
        />
      ))}
    </>
  )
}

function RenglonTicketDelTurno({
  ticket,
  bloqueado,
  otroTurno,
  onMover,
  onBorrar,
  correccion,
}: {
  ticket: Extract<RenglonDelTurno, { tipo: 'ticket' }>
  bloqueado: boolean
  otroTurno: Jornada | null
  onMover: () => void
  onBorrar: () => void
  correccion: CorreccionDeCuenta
}) {
  const productos = ticket.filas.filter((f) => f.codigo !== CODIGO_RECARGO)
  return (
    <li className="item">
      <div style={{ minWidth: 0 }}>
        <div className="item-titulo">
          <span className="chip chip-ticket" style={{ marginRight: 6 }}>
            TICKET
          </span>
          {productos.length} {productos.length === 1 ? 'producto' : 'productos'}
        </div>
        <DetalleDelTicket filas={ticket.filas} />
        <div className="item-sub">
          {ticket.hora} · <ChipsDelTicket ticket={ticket} correccion={correccion} />
        </div>
        {correccion.editandoPago === ticket.ticketId && correccion.editorDePago(ticket.filas)}
      </div>
      <div style={{ textAlign: 'right' }}>
        <div className="item-monto">{plata(ticket.total)}</div>
        {(!bloqueado || correccion.puedeCorregir) && (
          <div className="botonera" style={{ marginTop: 4, justifyContent: 'flex-end' }}>
            <BotonCambiarPago clave={ticket.ticketId} correccion={correccion} />
            {!bloqueado && otroTurno && (
              <button className="boton-chico" onClick={onMover}>
                Pasar a {otroTurno.turno === 'M' ? 'mañana' : 'tarde'}
              </button>
            )}
            {!bloqueado && (
              <button className="boton-chico" onClick={onBorrar}>
                Borrar
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

/**
 * Las ventas del turno en la compu: una tabla con la hora, qué fue, cómo se
 * pagó y el total. Lo mismo que la lista del celular, en menos lugar.
 */
function TablaDelTurno({
  ventas,
  bloqueado,
  otroTurno,
  onMover,
  onBorrar,
  onMoverTicket,
  onBorrarTicket,
  correccion,
}: {
  ventas: import('../db/db').Venta[]
  bloqueado: boolean
  otroTurno: Jornada | null
  onMover: (v: import('../db/db').Venta) => void
  onBorrar: (v: import('../db/db').Venta) => void
  onMoverTicket: (ticketId: string, cuantos: number) => void
  onBorrarTicket: (ticketId: string, cuantos: number) => void
  correccion: CorreccionDeCuenta
}) {
  const renglones = agruparCambios(ventas).reverse()
  // Con el turno cerrado, quien esta al mando igual cambia como se pago (COD-028).
  const conAcciones = !bloqueado || correccion.puedeCorregir
  const columnas = conAcciones ? 5 : 4
  const editor = (clave: string, filas: import('../db/db').Venta[]) =>
    correccion.editandoPago === clave && (
      <tr className="fila-editor">
        <td colSpan={columnas}>{correccion.editorDePago(filas)}</td>
      </tr>
    )
  const pasarA = otroTurno ? `Pasar a ${otroTurno.turno === 'M' ? 'mañana' : 'tarde'}` : null
  const chipMedio = (medio: string, texto: string = medio, clave?: number) => (
    <span key={clave} className={medio === 'EFECTIVO' ? 'chip' : 'chip chip-banco'} style={{ marginRight: 4 }}>
      {texto}
    </span>
  )
  return (
    <div className="tarjeta">
      <p className="tarjeta-titulo">Ventas del turno ({renglones.length})</p>
      {renglones.length === 0 ? (
        <p className="vacio">Todavía no hay ventas cargadas.</p>
      ) : (
        <div className="tabla-envoltorio">
          <table className="tabla-turno">
            <thead>
              <tr>
                <th>Hora</th>
                <th>Qué</th>
                <th>Cómo pagó</th>
                <th className="numero">Total</th>
                {conAcciones && <th aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {renglones.map((r) => {
                if (r.tipo === 'cambio') {
                  return (
                    <tr key={r.cambioId}>
                      <td>{r.hora}</td>
                      <td>
                        <span className="chip chip-alerta" style={{ marginRight: 6 }}>
                          CAMBIO
                        </span>
                        Volvió {r.vuelve.map((v) => v.descripcion).join(', ')} · se llevó{' '}
                        {r.lleva.map((v) => v.descripcion).join(', ')}
                      </td>
                      <td>
                        {r.diferencia === 0
                          ? 'Sin diferencia'
                          : chipMedio(r.medioPago, `${r.diferencia > 0 ? 'Pagó' : 'Se le devolvió'} · ${r.medioPago}`)}
                      </td>
                      <td className="numero">{plata(r.diferencia)}</td>
                      {conAcciones && (
                        <td className="acciones">
                          {!bloqueado && (
                            <button className="boton-chico" onClick={() => onBorrar((r.lleva[0] ?? r.vuelve[0])!)}>
                              Borrar
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                }
                if (r.tipo === 'ticket') {
                  const productos = r.filas.filter((f) => f.codigo !== CODIGO_RECARGO)
                  return (
                    <Fragment key={r.ticketId}>
                    <tr>
                      <td>{r.hora}</td>
                      <td>
                        <span className="chip chip-ticket" style={{ marginRight: 6 }}>
                          TICKET
                        </span>
                        {productos.length} {productos.length === 1 ? 'producto' : 'productos'}
                        <DetalleDelTicket filas={r.filas} />
                      </td>
                      <td>
                        <ChipsDelTicket ticket={r} correccion={correccion} />
                      </td>
                      <td className="numero">{plata(r.total)}</td>
                      {conAcciones && (
                        <td className="acciones">
                          <BotonCambiarPago clave={r.ticketId} correccion={correccion} />
                          {!bloqueado && pasarA && (
                            <button className="boton-chico" onClick={() => onMoverTicket(r.ticketId, r.filas.length)}>
                              {pasarA}
                            </button>
                          )}
                          {!bloqueado && (
                            <button className="boton-chico" onClick={() => onBorrarTicket(r.ticketId, r.filas.length)}>
                              Borrar
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    {editor(r.ticketId, r.filas)}
                    </Fragment>
                  )
                }
                const v = r.venta
                return (
                  <Fragment key={v.id}>
                  <tr>
                    <td>{v.hora}</td>
                    <td>
                      {v.descripcion}
                      <span className="silencio">
                        {' '}
                        · {v.codigo || 'sin código'} · {Math.abs(v.cantidad)} × {plata(v.precioUnitario)}
                      </span>
                      {v.liquidacion && (
                        <span className="chip chip-alerta" style={{ marginLeft: 6 }} title={`Precio de lista: ${plata(v.precioLista)}`}>
                          LIQUIDACIÓN
                        </span>
                      )}
                    </td>
                    <td>
                      <ChipsDeLaVenta venta={v} correccion={correccion} />
                    </td>
                    <td className="numero">{plata(v.total)}</td>
                    {conAcciones && (
                      <td className="acciones">
                        <BotonCambiarPago clave={v.id} correccion={correccion} />
                        {!bloqueado && pasarA && (
                          <button className="boton-chico" onClick={() => onMover(v)}>
                            {pasarA}
                          </button>
                        )}
                        {!bloqueado && (
                          <button className="boton-chico" onClick={() => onBorrar(v)}>
                            Borrar
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                  {editor(v.id, [v])}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

/** Categorias que se pagan igual se venda mucho o poco: la misma lista de toda la app. */
const CATEGORIAS_FIJAS: CategoriaGasto[] = FIJOS_POR_DEFECTO

function PanelEgresos({
  jornada,
  movimientos,
  bloqueado,
  onIrAlCierre,
}: {
  jornada: Jornada
  movimientos: import('../db/db').Movimiento[]
  bloqueado: boolean
  onIrAlCierre: () => void
}) {
  // Un toque por vez (COD-046): ver lib/unaVez.ts.
  const unaVez = useUnaVez()
  const [concepto, setConcepto] = useState('')
  const [monto, setMonto] = useState('')
  // TRANSFERENCIA (15/12, COD-031): lo que se pagó desde una cuenta y no
  // con plata del cajón. Se guarda como gasto de esa cuenta, colgado del
  // turno, y el cierre no lo descuenta (ver lib/pagoPorTransferencia.ts).
  const [tipo, setTipo] = useState<'EGRESO_CAJA' | 'A_CAJA_GRANDE' | 'TRANSFERENCIA'>('EGRESO_CAJA')
  const esGasto = tipo === 'EGRESO_CAJA' || tipo === 'TRANSFERENCIA'
  const cuentas = useCuentas()
  const { delCajon, fueraDelCajon } = separarEgresos(movimientos)
  const [cuenta, setCuenta] = useState('')
  const [falta, setFalta] = useState('')
  const [categoria, setCategoria] = useState<CategoriaGasto>('OTROS')
  // De quien es, cuando lo que sale del cajon es un sueldo o el retiro de
  // un dueño (19/11). Una empleada que retira el suyo lo encuentra ya
  // elegido, y un dueño que retira lo suyo tambien; lo pueden cambiar.
  const sesion = useSesion()
  const usuarios = useLiveQuery(() => db.usuarios.toArray(), [])
  const personas = personasParaSueldo(usuarios ?? [])
  const duenos = duenosParaRetiro(usuarios ?? [])
  // Para la pregunta al cargar: también los dueños sin cuenta.
  const conocidas = personasConocidas(usuarios ?? [])
  const [persona, setPersona] = useState('')
  // Qué es un pago de sueldo (COD-061): lo que se eligió, o lo que propone la descripción.
  const [queEsElegido, setQueEsElegido] = useState<TipoDePagoSueldo | null>(null)
  const queEsPropuesto = tipoQueSugiere(concepto)
  const queEs = queEsElegido ?? queEsPropuesto ?? 'sueldo'
  // El concepto que se pone solo si no se escribe ninguno.
  const sueldoDe = (nombre: string) => `${queEs === 'sueldo' ? 'Sueldo' : nombreDelTipoDePago(queEs)} de ${nombre}`
  useSinGuardar('un egreso de caja', concepto.trim() !== '' || monto.trim() !== '')
  const paraElegir = categoria === 'SUELDOS' ? personas : categoria === 'RETIRO SOCIOS' ? duenos : []

  function elegirCategoria(nueva: CategoriaGasto, deQuien?: string) {
    setCategoria(nueva)
    const lista = nueva === 'SUELDOS' ? personas : nueva === 'RETIRO SOCIOS' ? duenos : []
    const yo = sesion.uid ?? ''
    const meToca =
      (nueva === 'SUELDOS' && sesion.perfil?.rol === 'empleado') ||
      (nueva === 'RETIRO SOCIOS' && sesion.perfil?.rol === 'owner')
    if (deQuien && lista.some((p) => p.id === deQuien)) setPersona(deQuien)
    else if (meToca && lista.some((p) => p.id === yo)) setPersona(yo)
    else setPersona('')
  }

  function aplicarSugerencia(parece: QueParece, nueva: 'SUELDOS' | 'RETIRO SOCIOS') {
    elegirCategoria(nueva, parece.persona?.id)
  }

  async function agregar() {
    const valor = leerNumero(monto)
    if (tipo === 'TRANSFERENCIA') {
      const problema = problemaDelPago({ cuenta, monto: valor }, cuentas.todas)
      if (problema) return setFalta(problema)
      const delDia = await db.movimientos.where('fecha').equals(jornada.fecha).toArray()
      const igual = transferenciaIgual(valor!, jornada.fecha, cuenta, delDia)
      if (igual && !confirm(preguntaTransferenciaRepetida(igual, cuentas.nombre(cuenta)))) return
      const deQuien = paraElegir.find((p) => p.id === persona)
      await db.movimientos.add(
        pagoPorTransferencia({
          id: nuevoId(),
          jornada,
          cuenta,
          concepto:
            concepto.trim() ||
            (!deQuien ? '' : categoria === 'SUELDOS' ? sueldoDe(deQuien.nombre) : `Retiro de ${deQuien.nombre}`),
          monto: valor!,
          categoria,
          persona: deQuien?.id ?? null,
          tipoSueldo: queEs,
        }),
      )
      setConcepto('')
      setMonto('')
      setCategoria('OTROS')
      setPersona('')
      setQueEsElegido(null)
      setFalta('')
      return
    }
    if (!valor || valor <= 0) return
    // El mismo egreso dos veces: pasa cuando un pago a proveedor ya salio
    // del cajon desde Proveedores y despues se carga tambien aca (ver
    // lib/egresoRepetido.ts). Se pregunta, no se frena.
    if (tipo === 'EGRESO_CAJA') {
      const delDia = await db.movimientos.where('fecha').equals(jornada.fecha).toArray()
      const igual = egresoIgual(valor, jornada.fecha, delDia)
      if (igual && !confirm(preguntaEgresoRepetido(igual))) return
    }
    const deQuien = tipo === 'EGRESO_CAJA' ? paraElegir.find((p) => p.id === persona) : undefined
    const porDefecto = !deQuien
      ? 'Egreso'
      : categoria === 'SUELDOS'
        ? sueldoDe(deQuien.nombre)
        : `Retiro de ${deQuien.nombre}`
    await db.movimientos.add({
      id: nuevoId(),
      fecha: jornada.fecha,
      tipo,
      concepto: concepto.trim() || (tipo === 'A_CAJA_GRANDE' ? 'Pase a caja grande' : porDefecto),
      monto: valor,
      categoria: tipo === 'EGRESO_CAJA' ? categoria : null,
      jornadaId: jornada.id,
      // Un pase a caja grande no es un gasto: es plata que cambia de lugar.
      // Y que un gasto sea fijo o variable depende de QUE se pago, no de
      // con que caja: un sueldo pagado de la caja del turno es fijo igual.
      esVariable: tipo === 'EGRESO_CAJA' && !CATEGORIAS_FIJAS.includes(categoria),
      ...(deQuien ? { persona: deQuien.id } : {}),
      // Qué es, en un pago de sueldo: sin nada, sueldo (COD-061).
      ...(tipo === 'EGRESO_CAJA' && categoria === 'SUELDOS' && queEs !== 'sueldo' ? { tipoSueldo: queEs } : {}),
    })
    setConcepto('')
    setMonto('')
    setCategoria('OTROS')
    setPersona('')
    setQueEsElegido(null)
  }

  return (
    <>
      {bloqueado && <TurnoCerradoAviso onIrAlCierre={onIrAlCierre} />}
      {!bloqueado && (
        <div className="tarjeta">
          <p className="tarjeta-titulo">
            {tipo === 'TRANSFERENCIA' ? 'Pago por transferencia' : 'Sacar plata de la caja'}
          </p>

          <div className="campo">
            <label htmlFor="tipo-egreso">Motivo</label>
            <select
              id="tipo-egreso"
              value={tipo}
              onChange={(e) => {
                setTipo(e.target.value as typeof tipo)
                setFalta('')
              }}
            >
              <option value="EGRESO_CAJA">Gasto pagado con la caja</option>
              <option value="A_CAJA_GRANDE">Pase a caja grande</option>
              <option value="TRANSFERENCIA">Pago por transferencia</option>
            </select>
          </div>

          {tipo === 'TRANSFERENCIA' && (
            <div className="campo">
              <label htmlFor="cuenta-egreso">¿De qué cuenta salió?</label>
              <select
                id="cuenta-egreso"
                value={cuenta}
                onChange={(e) => {
                  setCuenta(e.target.value)
                  setFalta('')
                }}
              >
                <option value="">Elegí…</option>
                {cuentasParaTransferir(cuentas.todas).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              <p className="silencio" style={{ marginTop: 4 }}>
                No sale del cajón: el cierre no lo descuenta. Queda como gasto de esa cuenta, igual que
                cargarlo en Gastos.
              </p>
            </div>
          )}

          <div className="campo">
            <label htmlFor="concepto">Concepto</label>
            <input
              id="concepto"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder={
                tipo === 'A_CAJA_GRANDE'
                  ? 'Pase a caja grande'
                  : tipo === 'TRANSFERENCIA'
                    ? 'Ej: semana de Gabriela'
                    : 'Ej: flete, café'
              }
            />
          </div>

          <div className="campo">
            <label htmlFor="monto-egreso">Monto</label>
            <CampoPlata id="monto-egreso" value={monto} onChange={setMonto} placeholder="0" />
          </div>

          {esGasto && (
            <SugerenciaDeCarga
              concepto={concepto}
              categoria={categoria}
              persona={persona || null}
              personas={conocidas}
              onAplicar={aplicarSugerencia}
            />
          )}

          {esGasto && (
            <div className="campo">
              <label htmlFor="cat-egreso">Categoría</label>
              <select
                id="cat-egreso"
                value={categoria}
                onChange={(e) => elegirCategoria(e.target.value as CategoriaGasto)}
              >
                {CATEGORIAS_GASTO.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <p className="silencio" style={{ marginTop: 4 }}>
                {CATEGORIAS_FIJAS.includes(categoria)
                  ? 'Se cuenta como gasto fijo: se paga igual se venda mucho o poco.'
                  : 'Se cuenta como gasto variable: sube cuando se vende más.'}
              </p>
            </div>
          )}

          {esGasto && paraElegir.length > 0 && (
            <div className="campo">
              <label htmlFor="persona-egreso">
                {categoria === 'SUELDOS' ? '¿De quién es el sueldo?' : '¿De quién es el retiro?'}
              </label>
              <select id="persona-egreso" value={persona} onChange={(e) => setPersona(e.target.value)}>
                <option value="">Elegí…</option>
                {paraElegir.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {esGasto && categoria === 'SUELDOS' && (
            <CampoQueEsElPago
              id="que-es-egreso"
              valor={queEs}
              propuesto={queEsElegido === null && queEsPropuesto !== null}
              onCambiar={setQueEsElegido}
            />
          )}

          {falta && <div className="aviso aviso-error">{falta}</div>}

          <button className="boton-principal" onClick={() => void unaVez.correr(agregar)} disabled={unaVez.guardando}>
            {unaVez.guardando
              ? 'Guardando…'
              : tipo === 'TRANSFERENCIA'
                ? 'Registrar pago por transferencia'
                : 'Registrar egreso'}
          </button>
        </div>
      )}

      <div className="tarjeta">
        <p className="tarjeta-titulo">Egresos del turno</p>
        {movimientos.length === 0 ? (
          <p className="vacio">Sin egresos en este turno.</p>
        ) : (
          <>
          {/* Lo del cajón arriba, como siempre; lo pagado por transferencia
              aparte, porque el cierre no lo descuenta (COD-031). */}
          {fueraDelCajon.length > 0 && delCajon.length > 0 && (
            <p className="silencio" style={{ margin: '0 0 4px' }}>
              Del cajón · {plata(delCajon.reduce((s, m) => s + m.monto, 0))}
            </p>
          )}
          {[delCajon, fueraDelCajon].map((lista, i) =>
            lista.length === 0 ? null : (
          <Fragment key={i}>
          {i === 1 && (
            <p className="silencio" style={{ margin: delCajon.length > 0 ? '12px 0 4px' : '0 0 4px' }} data-fuera-del-cajon>
              Pagado por transferencia · no sale del cajón ni lo descuenta el cierre ·{' '}
              {plata(lista.reduce((s, m) => s + m.monto, 0))}
            </p>
          )}
          <ul className="lista">
            {lista.map((m) => (
              <li className="item" key={m.id}>
                <div>
                  <div className="item-titulo">{m.concepto}</div>
                  <div className="item-sub">
                    {comoSalio(m, cuentas.nombre)}
                    {i === 1 && m.categoria ? ` · ${m.categoria}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="item-monto">{plata(m.monto)}</div>
                  {!bloqueado && (
                    <button
                      className="boton-chico"
                      style={{ marginTop: 4 }}
                      onClick={() => {
                        if (confirm(`¿Borrar "${m.concepto}" de ${plata(m.monto)}?`)) {
                          db.movimientos.delete(m.id)
                        }
                      }}
                    >
                      Borrar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          </Fragment>
            ),
          )}
          </>
        )}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */

function PanelCierre({ jornada, esperado }: { jornada: Jornada; esperado: number }) {
  const sesion = useSesion()
  const [arqueo, setArqueo] = useState<Arqueo>(
    jornada.arqueoCierre ?? jornada.solicitudCierre?.arqueo ?? arqueoVacio(),
  )
  const contado = totalArqueo(arqueo)
  const diferencia = contado - esperado
  const cerrado = jornada.estado === 'cerrado'
  useCambiosSinGuardar('el conteo del cierre de caja', arqueo, !cerrado)

  // Conteo ciego (06/11): primero se cuenta, y recien con «Ya conte» se
  // ve cuanto deberia haber. Asi el conteo no se acomoda a lo esperado.
  // Lo contado en ese momento queda guardado, aunque despues se reconte.
  const yaPedido = jornada.solicitudCierre?.estado === 'pendiente'
  const [conteoListo, setConteoListo] = useState(
    cerrado || yaPedido || jornada.primerConteo != null,
  )
  const [primerConteo, setPrimerConteo] = useState<number | null>(jornada.primerConteo ?? null)
  const [motivo, setMotivo] = useState<MotivoDiferencia | ''>(jornada.motivoDiferencia ?? '')
  const [nota, setNota] = useState(jornada.notaCierre ?? '')
  const ventasDelTurno = useLiveQuery(
    () => db.ventas.where('jornadaId').equals(jornada.id).toArray(),
    [jornada.id],
  )
  const movimientosDelTurno = useLiveQuery(
    () => db.movimientos.where('jornadaId').equals(jornada.id).toArray(),
    [jornada.id],
  )
  const pistas =
    conteoListo && !cerrado
      ? pistasDeLaDiferencia(diferencia, ventasDelTurno ?? [], movimientosDelTurno ?? [])
      : []

  function verCuantoDa() {
    setPrimerConteo(contado)
    setConteoListo(true)
  }

  // Los turnos que ya existen ese mismo dia: si la tarde ya arranco,
  // cerrar la mañana es una correccion sobre algo que ya paso.
  const turnosDelDia = useLiveQuery(
    () => db.jornadas.where('fecha').equals(jornada.fecha).toArray(),
    [jornada.fecha],
  )

  // Un dueño no se pide permiso a si mismo. Sin nube tampoco hay perfil
  // ni empleados: la app corre en el dispositivo del dueño.
  const necesitaPermiso =
    sesion.perfil?.rol === 'empleado' &&
    !!turnosDelDia &&
    esCierreTardio(jornada, turnosDelDia)

  const pedido = jornada.solicitudCierre ?? null
  const esperandoPermiso = pedido?.estado === 'pendiente'

  /**
   * Deja pedido el cierre en vez de cerrar. El conteo queda congelado
   * tal cual se hizo: cuando el dueño autoriza, el turno cierra con
   * estos billetes y no con los de ese momento.
   */
  async function pedirCierre() {
    const motivo = prompt(
      `Este turno es del ${fechaLinda(jornada.fecha)} y se está cerrando después. Contale al dueño qué pasó para que pueda autorizarlo.`,
      pedido?.motivo ?? '',
    )
    if (motivo === null) return
    if (!motivo.trim()) {
      alert('Hace falta escribir el motivo: es lo que el dueño lee para autorizar.')
      return
    }
    await db.jornadas.update(jornada.id, {
      solicitudCierre: {
        arqueo,
        motivo: motivo.trim(),
        por: sesion.email ?? 'local',
        porNombre: sesion.perfil?.nombre ?? 'Vendedor',
        cuando: Date.now(),
        estado: 'pendiente',
      },
    })
  }

  async function cancelarPedido() {
    if (!confirm('¿Dar de baja el pedido? Vas a poder volver a pedirlo con otro conteo.')) return
    await db.jornadas.update(jornada.id, { solicitudCierre: null })
  }

  async function cerrar() {
    // Cuando la caja no da justa se pide a que se debe, pero NO se frena
    // el cierre: «No sé» es una respuesta valida, y la persona tiene que
    // poder terminar su turno e irse. Lo que queda pendiente es el visto
    // bueno del dueño.
    if (diferencia !== 0 && motivo === '') {
      alert('Elegí a qué se debe la diferencia. Si no sabés, elegí «No sé».')
      return
    }
    if (
      !confirm(
        diferencia === 0
          ? '¿Cerrar el turno? La caja cierra justa.'
          : `La caja da una diferencia de ${plata(diferencia)}. ¿Cerrar igual?`,
      )
    )
      return

    await db.jornadas.update(jornada.id, {
      estado: 'cerrado',
      arqueoCierre: arqueo,
      horaCierre: horaAhora(),
      notaCierre: diferencia !== 0 ? nota.trim() || null : null,
      motivoDiferencia: diferencia !== 0 && motivo !== '' ? motivo : null,
      primerConteo: primerConteo ?? contado,
      // Una diferencia nueva vuelve a necesitar visto bueno: si se
      // reabre el turno y se cierra distinto, el de antes ya no vale.
      cierreAutorizado: null,
      // Si habia un pedido rechazado dando vueltas, ya no aplica.
      solicitudCierre: null,
    })
  }

  async function reabrir() {
    if (!confirm('¿Reabrir el turno para seguir cargando?')) return
    await db.jornadas.update(jornada.id, { estado: 'abierto', horaCierre: null })
  }

  return (
    <>
      <ArqueoCaja arqueo={arqueo} onCambiar={setArqueo} titulo="Arqueo de cierre" />

      {!conteoListo ? (
        <div className="tarjeta">
          <div className="fila destacada">
            <span className="fila-etiqueta">Contado</span>
            <span className="fila-valor">{plata(contado)}</span>
          </div>
          <p className="silencio" style={{ marginTop: 8 }}>
            Contá la plata del cajón sin apuro. Cuando termines, tocá «Ya conté» y la app te dice
            si da justo.
          </p>
          <button className="boton-principal" onClick={verCuantoDa}>
            Ya conté: ver cómo da
          </button>
        </div>
      ) : (
      <div className="tarjeta">
        <div className="fila">
          <span className="fila-etiqueta">Debería haber</span>
          <span className="fila-valor">{plata(esperado)}</span>
        </div>
        <div className="fila">
          <span className="fila-etiqueta">Contado</span>
          <span className="fila-valor">{plata(contado)}</span>
        </div>
        <div className="fila destacada">
          <span className="fila-etiqueta">Diferencia de caja</span>
          <span
            className={
              diferencia === 0
                ? 'fila-valor'
                : diferencia > 0
                  ? 'fila-valor positivo'
                  : 'fila-valor negativo'
            }
          >
            {diferencia > 0 ? '+' : ''}
            {plata(diferencia)}
          </span>
        </div>
        {diferencia !== 0 && (
          <p className="silencio" style={{ marginTop: 8 }}>
            {diferencia > 0
              ? 'Sobra plata en la caja: puede haber una venta sin cargar.'
              : 'Falta plata en la caja: puede haber un egreso sin registrar.'}
          </p>
        )}
        {primerConteo !== null && primerConteo !== contado && (
          <p className="silencio" style={{ marginTop: 4 }}>
            Primer conteo, antes de ver lo esperado: {plata(primerConteo)}.
          </p>
        )}
        {!cerrado && pideRecuento(diferencia) && (
          <div className="aviso aviso-ojo" style={{ marginTop: 8 }}>
            La diferencia es de {plata(Math.abs(diferencia))}. Antes de cerrar, recontá los billetes
            grandes: es donde suele estar el error.
          </div>
        )}
        {pistas.length > 0 && (
          <div className="aviso" style={{ marginTop: 8 }}>
            <strong>Puede ser que:</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {pistas.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        {!cerrado && diferencia !== 0 && (
          <>
            <div className="campo" style={{ marginTop: 8 }}>
              <label htmlFor="motivo-dif">¿A qué se debe la diferencia?</label>
              <select
                id="motivo-dif"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value as MotivoDiferencia | '')}
              >
                <option value="">Elegí una opción</option>
                {MOTIVOS_DIFERENCIA.map((m) => (
                  <option key={m} value={m}>
                    {ETIQUETA_MOTIVO[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="nota-dif">Lo que te acordás (opcional)</label>
              <input
                id="nota-dif"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Por ejemplo: le di mal el vuelto a un cliente"
              />
            </div>
          </>
        )}
        {cerrado && jornada.motivoDiferencia && (
          <p className="silencio" style={{ marginTop: 4 }}>
            Motivo elegido al cerrar: {ETIQUETA_MOTIVO[jornada.motivoDiferencia]}.
          </p>
        )}
        {/* Que pasa con la diferencia despues de cerrar. Sin esto, quien
            cierra deja la caja descuadrada y no se entera nunca de si
            alguien la miro: el visto bueno se veia solo del lado del
            dueño. */}
        {cerrado && diferencia !== 0 && (
          <div className="fila" style={{ borderBottom: 'none', paddingBottom: 0 }}>
            <span className="fila-etiqueta">
              {jornada.cierreAutorizado ? (
                <>
                  Visto bueno de {jornada.cierreAutorizado.porNombre}
                  {jornada.cierreAutorizado.porRol
                    ? ` (${ETIQUETA_ROL[jornada.cierreAutorizado.porRol]})`
                    : ''}{' '}
                  · {haceCuanto(jornada.cierreAutorizado.cuando)}
                  {jornada.cierreAutorizado.comentario
                    ? ` · «${jornada.cierreAutorizado.comentario}»`
                    : ''}
                </>
              ) : (
                'Queda esperando el visto bueno del dueño. El turno igual está cerrado.'
              )}
            </span>
          </div>
        )}
        {cerrado && jornada.notaCierre && (
          <p className="silencio" style={{ marginTop: 4 }}>
            Lo que se anotó al cerrar: «{jornada.notaCierre}»
          </p>
        )}
      </div>
      )}

      {esperandoPermiso && pedido && (
        <div className="aviso aviso-ojo">
          <strong>Esperando que el dueño autorice el cierre.</strong>
          <br />
          Pediste cerrar con {plata(totalArqueo(pedido.arqueo))} {haceCuanto(pedido.cuando)}: «
          {pedido.motivo}». Cuando lo autorice, el turno se cierra solo con ese conteo. Mientras
          tanto podés seguir trabajando normalmente.
        </div>
      )}

      {pedido?.estado === 'rechazada' && (
        <div className="aviso aviso-error">
          <strong>El dueño no autorizó este cierre.</strong>
          {pedido.respuestaComentario ? <> «{pedido.respuestaComentario}»</> : null}
          <br />
          Revisá el conteo y volvé a pedirlo.
        </div>
      )}

      {cerrado ? (
        <button onClick={reabrir} style={{ width: '100%' }}>
          Reabrir turno
        </button>
      ) : esperandoPermiso ? (
        <button onClick={cancelarPedido} style={{ width: '100%' }}>
          Dar de baja el pedido
        </button>
      ) : !conteoListo ? null : necesitaPermiso ? (
        <button className="boton-principal" onClick={pedirCierre}>
          Pedir autorización para cerrar
        </button>
      ) : (
        <button className="boton-principal" onClick={cerrar}>
          Cerrar turno
        </button>
      )}
    </>
  )
}
