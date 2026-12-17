import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { loQueEstaSinGuardar, preguntaAntesDeActualizar, useLoQueEstaSinGuardar } from '../lib/sinGuardar'
import { vigilarVersionNueva } from '../lib/buscarVersionNueva'
import { motivoParaActualizarSola } from '../lib/actualizarSola'
import { hoyISO } from '../lib/formato'
import { db } from '../db/db'

interface EstadoActualizacion {
  necesitaActualizar: boolean
  buscarActualizacion: () => Promise<void>
  aplicarActualizacion: () => void
}

const ContextoActualizacion = createContext<EstadoActualizacion | null>(null)

/**
 * Registra el service worker UNA sola vez (aca) y comparte el estado por
 * contexto: asi la barra que avisa sola y el boton de "buscar actualizacion"
 * del header usan el mismo registro, en vez de registrarlo dos veces.
 */
export function ProveedorActualizacion({ children }: { children: ReactNode }) {
  const registro = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const dejarDeVigilar = useRef<(() => void) | undefined>(undefined)

  const {
    needRefresh: [necesitaActualizar],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      registro.current = reg
      // Busca sola al abrir, al volver a la app y cada media hora: el
      // navegador solo mira al entrar desde cero (ver lib/buscarVersionNueva.ts).
      dejarDeVigilar.current?.()
      dejarDeVigilar.current = reg ? vigilarVersionNueva(() => reg.update()) : undefined
    },
    onRegisterError(error) {
      console.warn('No se pudo registrar el service worker:', error)
    },
  })

  // Que se aplique sola cuando no molesta (16/12, COD-041; la decisión en
  // lib/actualizarSola.ts). Se mira al aparecer la versión nueva, cada
  // minuto y al volver a la pestaña.
  const abiertaEn = useRef(Date.now())
  const diaDeApertura = useRef(hoyISO())
  const ultimaActividad = useRef(Date.now())
  const ocultaDesde = useRef<number | null>(null)
  useEffect(() => {
    const anotarActividad = () => {
      ultimaActividad.current = Date.now()
    }
    window.addEventListener('pointerdown', anotarActividad, { passive: true })
    window.addEventListener('keydown', anotarActividad)
    return () => {
      window.removeEventListener('pointerdown', anotarActividad)
      window.removeEventListener('keydown', anotarActividad)
    }
  }, [])
  useEffect(() => {
    if (!necesitaActualizar) return
    let hecho = false
    async function mirar(volvioDespuesDe = 0) {
      if (hecho) return
      const hoy = hoyISO()
      const abiertos = await db.jornadas
        .where('fecha')
        .equals(hoy)
        .filter((j) => j.estado === 'abierto')
        .count()
        .catch(() => 1)
      const motivo = motivoParaActualizarSola({
        hayVersionNueva: true,
        sinGuardar: loQueEstaSinGuardar(),
        ahora: Date.now(),
        abiertaEn: abiertaEn.current,
        diaDeApertura: diaDeApertura.current,
        hoy,
        oculta: document.visibilityState === 'hidden',
        volvioDespuesDe,
        hayTurnoAbiertoHoy: abiertos > 0,
        ultimaActividad: ultimaActividad.current,
      })
      if (!motivo || hecho) return
      hecho = true
      console.info(`Versión nueva aplicada sola (${motivo}).`)
      void updateServiceWorker(true)
    }
    function alCambiarLaVisibilidad() {
      if (document.visibilityState === 'hidden') {
        ocultaDesde.current = Date.now()
        void mirar()
        return
      }
      const estuvo = ocultaDesde.current ? Date.now() - ocultaDesde.current : 0
      ocultaDesde.current = null
      void mirar(estuvo)
    }
    void mirar()
    const reloj = setInterval(() => void mirar(), 60_000)
    document.addEventListener('visibilitychange', alCambiarLaVisibilidad)
    return () => {
      hecho = true
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', alCambiarLaVisibilidad)
    }
  }, [necesitaActualizar, updateServiceWorker])

  async function buscarActualizacion() {
    try {
      await registro.current?.update()
    } catch (error) {
      console.warn('No se pudo buscar actualizaciones:', error)
    }
  }

  return (
    <ContextoActualizacion.Provider
      value={{
        necesitaActualizar,
        buscarActualizacion,
        // Recargar se lleva lo que esta a medio cargar. Si hay algo, se
        // pregunta antes (ver lib/sinGuardar.ts).
        aplicarActualizacion: () => {
          const pregunta = preguntaAntesDeActualizar(loQueEstaSinGuardar())
          if (pregunta && !confirm(pregunta)) return
          void updateServiceWorker(true)
        },
      }}
    >
      {children}
    </ContextoActualizacion.Provider>
  )
}

export function useActualizacionApp(): EstadoActualizacion {
  const contexto = useContext(ContextoActualizacion)
  if (!contexto) throw new Error('useActualizacionApp debe usarse dentro de ProveedorActualizacion')
  return contexto
}

/**
 * Cuando se publica una version nueva (npm run build + deploy), la app la
 * encuentra sola (al abrir, al volver y cada media hora) y la baja en
 * segundo plano. Desde el 16/12 (COD-041) se aplica sola cuando no molesta
 * (ver ProveedorActualizacion y lib/actualizarSola.ts); mientras tanto, este
 * cartel deja hacerlo a mano. Nunca corta algo a medio cargar.
 */
export default function ActualizarApp() {
  const { necesitaActualizar, aplicarActualizacion } = useActualizacionApp()
  const sinGuardar = useLoQueEstaSinGuardar()

  if (!necesitaActualizar) return null

  return (
    <div className="barra-actualizar">
      <span>
        {sinGuardar.length === 0
          ? 'Hay una versión nueva de la app'
          : 'Hay una versión nueva. Guardá lo que estás cargando y después actualizá.'}
      </span>
      <button className="boton-chico" onClick={aplicarActualizacion}>
        {sinGuardar.length === 0 ? 'Actualizar' : 'Actualizar igual'}
      </button>
    </div>
  )
}

/**
 * Boton de acceso facil en la cabecera: siempre visible (para cualquier
 * rol), para no depender de que la deteccion automatica ya haya avisado.
 * Si ya hay una version esperando, tocarlo la aplica directo; si no,
 * fuerza una busqueda ahora mismo.
 */
export function BotonActualizarApp() {
  const { necesitaActualizar, buscarActualizacion, aplicarActualizacion } = useActualizacionApp()
  const [estado, setEstado] = useState<'quieto' | 'buscando' | 'al-dia'>('quieto')

  async function alTocar() {
    if (necesitaActualizar) {
      aplicarActualizacion()
      return
    }
    setEstado('buscando')
    await buscarActualizacion()
    // Le da un instante a la deteccion (needRefresh) de reaccionar antes
    // de decidir si mostrar "al dia": si encontro algo, el boton ya va a
    // haber cambiado solo a modo "hay una version nueva".
    setTimeout(() => {
      setEstado('al-dia')
      setTimeout(() => setEstado('quieto'), 2000)
    }, 800)
  }

  return (
    <button
      className="boton-ayuda"
      style={{ position: 'relative' }}
      onClick={alTocar}
      disabled={estado === 'buscando'}
      title={necesitaActualizar ? 'Hay una versión nueva: tocá para actualizar' : 'Buscar actualizaciones de la app'}
      aria-label="Actualizar app"
    >
      {estado === 'buscando' ? '⏳' : estado === 'al-dia' && !necesitaActualizar ? '✅' : '🔄'}
      {necesitaActualizar && <span className="campana-contador">!</span>}
    </button>
  )
}
