import { Suspense, lazy, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { aplicarPreciosNuevos, sembrarCatalogo } from './db/sembrar'
import { SECCIONES_CONFIGURABLES, type SeccionId } from './db/db'
import { nubeConfigurada } from './sync/config'
import { seccionesVisibles } from './sync/sesion'
import { marcarArranqueDelHistorial } from './db/db'
import { estaAlMando, puedeVerSueldos, soloMira, tieneMiSueldo } from './sync/permisos'
import { leerModoConsulta } from './lib/modoConsulta'
import { useSesion } from './sync/useSesion'
import { useEstadoNube } from './sync/useEstadoNube'
import { descartarRechazos } from './sync/estado'
import { textoDeRetenidos } from './sync/retener'
import { textoDeTurnosSinSubir } from './sync/sinSubir'
import { consejoDeTablasSinRecibir, textoDeTablasSinRecibir } from './sync/escuchas'
import Panel from './paginas/Panel'
import Caja from './paginas/Caja'
import Productos from './paginas/Productos'
import Proveedores from './paginas/Proveedores'
import Gastos from './paginas/Gastos'
import MiActividad from './paginas/MiActividad'
import ConsultaPrecios from './paginas/ConsultaPrecios'
import Asistente from './paginas/Asistente'
import { ASISTENTE_PRENDIDO } from './lib/asistente'
import CajaGrande from './paginas/CajaGrande'
import CobrosPorCuenta from './paginas/CobrosPorCuenta'
import IngresoMercaderia from './paginas/IngresoMercaderia'
import Notificaciones from './componentes/Notificaciones'
import ActualizarApp, { BotonActualizarApp } from './componentes/ActualizarApp'
import PantallaLogin, { PantallaDesactivada, PantallaSinPerfil } from './componentes/PantallaLogin'
import Icono, { type NombreIcono } from './componentes/Icono'
import { AbriendoPantalla, PantallaQueNoCarga } from './componentes/PantallaQueNoCarga'

// Las pantallas que no se usan al vender se cargan aparte (16/12, COD-039):
// el archivo principal pesaba 1,7 MB y cada aparato lo leía entero al abrir.
// El service worker las guarda igual para andar sin conexión (ver
// PantallaQueNoCarga). Panel, Caja, Productos, Proveedores, Gastos, Caja
// grande, el ingreso de mercadería, «Mi día» y la consulta de precios
// siguen en el principal: son las del día a día.
const Reportes = lazy(() => import('./paginas/Reportes'))
const Uso = lazy(() => import('./paginas/Uso'))
const Ajustes = lazy(() => import('./paginas/Ajustes'))
const Historial = lazy(() => import('./paginas/Historial'))
const Ayuda = lazy(() => import('./paginas/Ayuda'))
const RecuperarProductos = lazy(() => import('./paginas/RecuperarProductos'))
const RevisionCostos = lazy(() => import('./paginas/RevisionCostos'))
const VentasSinCodigo = lazy(() => import('./paginas/VentasSinCodigo'))
const UnirProveedores = lazy(() => import('./paginas/UnirProveedores'))
const CuentasCorrientes = lazy(() => import('./paginas/CuentasCorrientes'))
const RevisionProveedores = lazy(() => import('./paginas/RevisionProveedores'))
const TurnosDelDia = lazy(() => import('./paginas/TurnosDelDia'))
const SinSubir = lazy(() => import('./paginas/SinSubir'))
const Vencimientos = lazy(() => import('./paginas/Vencimientos'))
const Pedidos = lazy(() => import('./paginas/Pedidos'))
const Sueldos = lazy(() => import('./paginas/Sueldos'))
const MiSueldo = lazy(() => import('./paginas/MiSueldo'))
const PreciosPorRentabilidad = lazy(() => import('./paginas/PreciosPorRentabilidad'))

// Cada seccion configurable (ver SECCIONES_CONFIGURABLES en db.ts) mas su
// ruta e icono de menu. Un owner las ve todas siempre; a un empleado un
// owner le puede prender o apagar cada una desde Ajustes.
// `dibujo` y `textoLargo` son para el menu de arriba de la compu (opcion B,
// 06/11); el celular sigue con el emoji y el texto corto abajo.
interface ItemMenu {
  ruta: string
  icono: string
  texto: string
  textoLargo: string
  dibujo: NombreIcono
}

/** Las pantallas que ya tienen su diseño de compu (opcion B). */
const PANTALLAS_ANCHAS = ['/panel', '/caja']

const NAV_POR_SECCION: Record<SeccionId, ItemMenu> = {
  panel: { ruta: '/panel', icono: '🧭', texto: 'Panel', textoLargo: 'Panel', dibujo: 'panel' },
  caja: { ruta: '/caja', icono: '🧉', texto: 'Caja', textoLargo: 'Caja', dibujo: 'caja' },
  productos: { ruta: '/productos', icono: '🏷️', texto: 'Productos', textoLargo: 'Productos', dibujo: 'productos' },
  proveedores: { ruta: '/proveedores', icono: '🚚', texto: 'Provee.', textoLargo: 'Proveedores', dibujo: 'proveedores' },
  gastos: { ruta: '/gastos', icono: '💸', texto: 'Gastos', textoLargo: 'Gastos', dibujo: 'gastos' },
  reportes: { ruta: '/reportes', icono: '📊', texto: 'Reportes', textoLargo: 'Reportes', dibujo: 'reportes' },
}

// El importador de los meses de la planilla vieja se saco el 06/11. Los
// archivos dejaron de publicarse el 15/10 (eran ventas: datos privados), y
// si alguna vez volvian, cada aparato iba a crear su propia copia de esos
// meses, con otros ids: asi aparecieron los 406 turnos retenidos en la Mac.
// Lo historico ya esta en el servidor.

// Actualizaciones de la lista de precios traidas de la BASE DE DATOS.
const LISTAS_DE_PRECIOS = ['2026-08']

// Lo que los avisos de arriba usan del estado de la nube, y nada más: la
// hora de la última tanda recibida cambia con cada una, y no se muestra acá.
const CAMPOS_DE_LOS_AVISOS = ['sinSubir', 'retenidos', 'turnosSinSubir', 'sinRecibir', 'rechazos'] as const

export default function App() {
  const [listo, setListo] = useState(false)
  const [paso, setPaso] = useState('')
  const [error, setError] = useState<string | null>(null)
  const sesion = useSesion()
  // undefined mientras no se leyo todavia. Importa la diferencia con
  // false: si se tomara "todavia no se" por "apagado", el celular del
  // salon abriria un instante en el Panel --con los avisos-- y recien
  // despues saltaria al buscador.
  const modoConsulta = useLiveQuery(() => leerModoConsulta(), [])
  const ruta = useLocation().pathname
  const enConsulta = ruta === '/consulta'
  // Las pantallas ya rehechas para la compu (opcion B, 06/11) usan todo el
  // ancho; las demas, uno mas angosto hasta que les toque, asi los
  // formularios no quedan estirados de punta a punta.
  // Exacta: /caja-grande no es /caja.
  const anchoCompleto = PANTALLAS_ANCHAS.includes(ruta)
  const estadoNube = useEstadoNube(CAMPOS_DE_LOS_AVISOS)

  useEffect(() => {
    if (nubeConfigurada) {
      import('./sync/motor').then((m) => m.iniciarMotor())
    }
    ;(async () => {
      setPaso('Cargando el catálogo de productos…')
      await sembrarCatalogo()
      // Deja la constancia de desde cuando el historial registra de
      // verdad: la tabla existio dos meses sin grabar nada, y el
      // silencio de ese tramo no puede leerse como "no se toco nada".
      await marcarArranqueDelHistorial()
      for (const mes of LISTAS_DE_PRECIOS) {
        setPaso('Actualizando la lista de precios…')
        await aplicarPreciosNuevos(mes)
      }
    })()
      .then(() => setListo(true))
      .catch((e) => {
        console.error(e)
        setError(String(e))
        setListo(true)
      })
  }, [])

  if (!listo || modoConsulta === undefined || (nubeConfigurada && sesion.cargando)) {
    return (
      <div className="pantalla-carga">
        <div className="logo-carga">🧉</div>
        <p>{!listo ? paso || 'Preparando El Club del Mate…' : 'Verificando tu sesión…'}</p>
      </div>
    )
  }

  if (nubeConfigurada && sesion.desactivada) {
    return <PantallaDesactivada />
  }

  if (nubeConfigurada && !sesion.uid) {
    return <PantallaLogin />
  }

  if (nubeConfigurada && sesion.sinPerfil) {
    return <PantallaSinPerfil email={sesion.email} />
  }

  const alMando = estaAlMando(sesion.perfil)
  // Un dueño que solo mira (20/11): Panel, Reportes y Ayuda. Ni «Mi día»
  // ni Ajustes, y cualquier otra dirección lo devuelve al Panel.
  const mira = soloMira(sesion.perfil)
  const visibles = seccionesVisibles(sesion.perfil)
  const puedeVer = (s: SeccionId) => visibles.includes(s)

  const secciones: ItemMenu[] = [
    ...SECCIONES_CONFIGURABLES.filter(puedeVer).map((s) => NAV_POR_SECCION[s]),
    // El asistente (COD-018): apagado hasta que estén sus reglas (lib/asistente.ts).
    ...(alMando && ASISTENTE_PRENDIDO
      ? [{ ruta: '/asistente', icono: '💬', texto: 'Asistente', textoLargo: 'Asistente', dibujo: 'asistente' as const }]
      : []),
    ...(alMando
      ? [{ ruta: '/ajustes', icono: '⚙️', texto: 'Ajustes', textoLargo: 'Ajustes', dibujo: 'ajustes' as const }]
      : mira
        ? []
        : [{ ruta: '/mi-actividad', icono: '⭐', texto: 'Mi día', textoLargo: 'Mi día', dibujo: 'midia' as const }]),
  ]

  return (
    <div className="app">
      <ActualizarApp />

      <header className="cabecera">
        <span className="marca">🧉 El Club del Mate</span>
        {/* En la compu (opcion B, 06/11): la marca y las secciones van en
            esta misma barra, arriba; el menu de abajo se esconde. En el
            celular no se ven: sigue todo como estaba. */}
        <span className="marca-escritorio">
          <span className="marca-circulo" aria-hidden="true">ECDM</span>
          El Club del Mate
        </span>
        {!modoConsulta && !enConsulta && (
          <nav className="menu-escritorio" aria-label="Secciones">
            {secciones.map((s) => (
              <NavLink
                key={s.ruta}
                to={s.ruta}
                className={({ isActive }) => (isActive ? 'pestana-menu activo' : 'pestana-menu')}
              >
                <Icono nombre={s.dibujo} />
                {s.textoLargo}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="acciones-cabecera">
          {nubeConfigurada && sesion.perfil && (
            <button
              className="boton-ayuda"
              style={{ width: 'auto', padding: '0 10px', fontSize: '0.7rem', fontWeight: 700 }}
              title={`Sesión: ${sesion.email ?? ''} · tocá para cerrar sesión`}
              onClick={() => {
                if (confirm(`¿Cerrar la sesión de ${sesion.perfil!.nombre}?`)) {
                  import('./sync/motor').then((m) => m.cerrarSesion())
                }
              }}
            >
              {sesion.perfil.nombre}
            </button>
          )}
          <BotonActualizarApp />
          <NavLink to="/ayuda" className="boton-ayuda" aria-label="Ayuda">
            ?
          </NavLink>
          {/* El mate de arriba (la campana hasta el 28/11) es el resumen de los pendientes del negocio. En
              el celular del salon no es informacion util: nadie va a
              resolver un costo vencido entre dos clientes, y el numerito
              rojo arriba de todo es exactamente el ruido que este modo
              viene a sacar. Se esconde en los dos casos: cuando el
              aparato esta configurado como el del salon, y cuando se
              esta mirando la pantalla de consulta --aunque sea de paso,
              desde "Probarlo"--. */}
          {!modoConsulta && !enConsulta && !mira && <Notificaciones />}
        </div>
      </header>

      {/* Los dos carteles del 20/10. Van arriba de todo y en todas las
          pantallas a proposito: el aviso de que este dispositivo estaba
          solo existia --en Ajustes, escrito como un paso de instalacion
          pendiente-- y nadie lo leyo nunca. Un empleado ni siquiera
          puede entrar a Ajustes. */}
      {!nubeConfigurada && !enConsulta && (
        <div className="aviso aviso-error">
          <strong>Este dispositivo no está conectado.</strong> Lo que cargues acá se guarda
          solo en este aparato: no lo ve nadie más y se pierde si el aparato se pierde.
          Avisá antes de seguir cargando.
        </div>
      )}
      {nubeConfigurada && !enConsulta && (estadoNube.sinSubir ?? 0) > 0 && (
        <div className="aviso aviso-ojo">
          <strong>
            {estadoNube.sinSubir === 1
              ? 'Hay 1 cosa sin subir al servidor.'
              : `Hay ${estadoNube.sinSubir} cosas sin subir al servidor.`}
          </strong>{' '}
          Están guardadas en este dispositivo pero no llegaron a los demás. Si no baja sola en
          un minuto, la app revisa qué es cada una.{' '}
          <Link to="/sin-subir">Ver qué es</Link>
        </div>
      )}
      {nubeConfigurada && !enConsulta && estadoNube.retenidos.length > 0 && (
        <div className="aviso aviso-error">
          <strong>Hay cargas de este aparato que no se subieron, a propósito.</strong>{' '}
          {textoDeRetenidos(estadoNube.retenidos)} Avisale a Emmanuel: se resuelve desde Ajustes
          → «Cargas retenidas».
        </div>
      )}
      {nubeConfigurada && !enConsulta && estadoNube.turnosSinSubir.length > 0 && (
        <div className="aviso aviso-error">
          <strong>{textoDeTurnosSinSubir(estadoNube.turnosSinSubir)}</strong>{' '}
          {estadoNube.turnosSinSubir.length === 1 ? 'Está guardado' : 'Están guardados'} solo en este
          aparato. No borres la app ni sus datos, no cierres la sesión, y avisale a Emmanuel.
        </div>
      )}
      {/* 13/11: la escucha de una tabla se cae y hasta ahora no volvia
          ni avisaba. Va para todos: quien esta en el mostrador es quien
          necesita saber que lo de los otros aparatos no le llega. */}
      {nubeConfigurada && !enConsulta && estadoNube.sinRecibir.length > 0 && (
        <div className="aviso aviso-error" role="alert">
          <strong>{textoDeTablasSinRecibir(estadoNube.sinRecibir)}</strong>{' '}
          {consejoDeTablasSinRecibir(estadoNube.sinRecibir)}
        </div>
      )}
      {nubeConfigurada && !enConsulta && estadoNube.rechazos.length > 0 && (
        <div className="aviso aviso-error">
          <strong>
            {estadoNube.rechazos.length === 1
              ? 'El servidor no aceptó un cambio.'
              : `El servidor no aceptó ${estadoNube.rechazos.length} cambios.`}
          </strong>{' '}
          Lo que se ve ahora en pantalla es lo que quedó en el servidor. Sacale una foto a este
          aviso y mandásela a Emmanuel.
          <ul style={{ margin: '6px 0', paddingLeft: 18 }}>
            {estadoNube.rechazos.slice(-3).map((r) => (
              <li key={r.id}>{r.texto}</li>
            ))}
          </ul>
          <button className="boton-chico" onClick={descartarRechazos}>
            Entendido
          </button>
        </div>
      )}

      {error && <div className="aviso aviso-error">No se pudo cargar el catálogo: {error}</div>}

      <main className={anchoCompleto ? 'contenido contenido-ancho' : 'contenido'}>
        <PantallaQueNoCarga key={ruta}>
        <Suspense fallback={<AbriendoPantalla />}>
        {mira ? (
          <Routes>
            <Route path="/panel" element={<Panel />} />
            <Route path="/reportes" element={<Reportes />} />
            <Route path="/ayuda" element={<Ayuda />} />
            <Route path="*" element={<Navigate to="/panel" replace />} />
          </Routes>
        ) : (
        <Routes>
          <Route
            path="/"
            element={
              <Navigate
                to={modoConsulta ? '/consulta' : puedeVer('panel') ? '/panel' : '/caja'}
                replace
              />
            }
          />
          <Route path="/consulta" element={<ConsultaPrecios />} />
          <Route
            path="/panel"
            element={puedeVer('panel') ? <Panel /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/caja"
            element={puedeVer('caja') ? <Caja /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/productos"
            element={puedeVer('productos') ? <Productos /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/proveedores"
            element={puedeVer('proveedores') ? <Proveedores /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route path="/pedidos" element={<Pedidos />} />
          <Route
            path="/vencimientos"
            element={alMando ? <Vencimientos /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/ingreso"
            element={puedeVer('proveedores') ? <IngresoMercaderia /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/caja-grande"
            element={alMando ? <CajaGrande /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/cobros-por-cuenta"
            element={alMando ? <CobrosPorCuenta /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/gastos"
            element={puedeVer('gastos') ? <Gastos /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/sueldos"
            element={
              puedeVerSueldos(sesion.perfil) ? (
                <Sueldos />
              ) : (
                <Navigate to={tieneMiSueldo(sesion.perfil) ? '/mi-sueldo' : '/gastos'} replace />
              )
            }
          />
          {/* Lo de cada uno: quien no es dueño ve su sueldo del mes. Un
              dueño no cobra sueldo: lo suyo son los retiros, en Sueldos. */}
          <Route
            path="/mi-sueldo"
            element={tieneMiSueldo(sesion.perfil) ? <MiSueldo /> : <Navigate to="/sueldos" replace />}
          />
          <Route
            path="/reportes"
            element={puedeVer('reportes') ? <Reportes /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route path="/mi-actividad" element={<MiActividad />} />
          <Route
            path="/ajustes"
            element={alMando ? <Ajustes /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/asistente"
            element={alMando && ASISTENTE_PRENDIDO ? <Asistente /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/turnos"
            element={alMando ? <TurnosDelDia /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/recuperar"
            element={alMando ? <RecuperarProductos /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/revision-costos"
            element={alMando ? <RevisionCostos /> : <Navigate to="/caja" replace />}
          />
          <Route path="/sin-subir" element={<SinSubir />} />
          <Route
            path="/ventas-sin-codigo"
            element={alMando ? <VentasSinCodigo /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/unir-proveedores"
            element={alMando ? <UnirProveedores /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/cuentas-corrientes"
            element={alMando && puedeVer('proveedores') ? <CuentasCorrientes /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/revision-proveedores"
            element={alMando ? <RevisionProveedores /> : <Navigate to="/caja" replace />}
          />
          <Route
            path="/precios-por-rentabilidad"
            element={alMando && puedeVer('productos') ? <PreciosPorRentabilidad /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route
            path="/historial"
            element={alMando ? <Historial /> : <Navigate to="/mi-actividad" replace />}
          />
          <Route path="/uso" element={alMando ? <Uso /> : <Navigate to="/mi-actividad" replace />} />
          <Route path="/ayuda" element={<Ayuda />} />
          <Route path="*" element={<Navigate to="/caja" replace />} />
        </Routes>
        )}
        </Suspense>
        </PantallaQueNoCarga>
      </main>

      <nav className="menu">
        {secciones.map((s) => (
          <NavLink
            key={s.ruta}
            to={s.ruta}
            className={({ isActive }) => (isActive ? 'menu-item activo' : 'menu-item')}
          >
            <span className="menu-icono">{s.icono}</span>
            <span className="menu-texto">{s.texto}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
