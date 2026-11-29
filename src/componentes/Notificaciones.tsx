import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuditoria } from '../lib/useAuditoria'
import { recordarUrgentes } from '../lib/recordatorios'
import { agruparPorPlazo, contarParaHoy, TITULO_PLAZO } from '../lib/agruparAvisos'
import { cuandoSeResolvio, DIAS_DE_RESUELTOS } from '../lib/avisosResueltos'

type Pestana = 'porResolver' | 'resueltas'

/**
 * El mate de arriba: la cara corta de la auditoria automatica.
 *
 * Sale del mismo motor que el Panel y que Mi dia (src/lib/auditoria.ts),
 * asi los tres dicen siempre lo mismo. Aca va solo el titulo de cada
 * hallazgo; el detalle y el "que hacer" estan en el Panel.
 *
 * Desde el 28/11 (COD-006) es un mate y no una campana, y tiene dos
 * pestañas: «Por resolver» y «Resueltas» (ver lib/avisosResueltos.ts). Lo
 * resuelto no cuenta en el número.
 */
export default function Notificaciones() {
  const [abierto, setAbierto] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('porResolver')
  const contenedor = useRef<HTMLDivElement>(null)
  const navegar = useNavigate()
  const { cargando, hallazgos, resueltos } = useAuditoria()

  useEffect(() => {
    function afuera(evento: MouseEvent) {
      if (contenedor.current && !contenedor.current.contains(evento.target as Node)) {
        setAbierto(false)
      }
    }
    document.addEventListener('mousedown', afuera)
    return () => document.removeEventListener('mousedown', afuera)
  }, [])

  // Recordatorio del navegador para lo urgente, una vez por dia.
  useEffect(() => {
    if (cargando) return
    recordarUrgentes(hallazgos)
  }, [cargando, hallazgos])

  // El mate cuenta solo lo de hoy (06/11): lo demas esta adentro. Lo
  // resuelto no cuenta nunca.
  const paraHoy = contarParaHoy(hallazgos)
  const ir = (ruta: string) => {
    navegar(ruta)
    setAbierto(false)
  }

  return (
    <div className="notificaciones" ref={contenedor}>
      <button
        className="campana"
        onClick={() => setAbierto((a) => !a)}
        aria-label={paraHoy > 0 ? `Avisos: ${paraHoy} para hoy` : 'Avisos'}
        title="Avisos"
      >
        🧉
        {paraHoy > 0 && <span className="campana-contador">{paraHoy}</span>}
      </button>

      {abierto && (
        <div className="panel-notificaciones">
          <div className="pestanas pestanas-avisos" role="tablist" aria-label="Avisos">
            <button
              role="tab"
              aria-selected={pestana === 'porResolver'}
              className={pestana === 'porResolver' ? 'pestana activa' : 'pestana'}
              onClick={() => setPestana('porResolver')}
            >
              Por resolver{hallazgos.length > 0 ? ` · ${hallazgos.length}` : ''}
            </button>
            <button
              role="tab"
              aria-selected={pestana === 'resueltas'}
              className={pestana === 'resueltas' ? 'pestana activa' : 'pestana'}
              onClick={() => setPestana('resueltas')}
            >
              Resueltas{resueltos.length > 0 ? ` · ${resueltos.length}` : ''}
            </button>
          </div>

          {pestana === 'porResolver' ? (
            hallazgos.length === 0 ? (
              <p className="silencio" style={{ padding: 12, margin: 0 }}>
                Sin novedades. Todo en orden.
              </p>
            ) : (
              <>
                {agruparPorPlazo(hallazgos).map(({ plazo, hallazgos: delPlazo }) =>
                  plazo === 'cuandoPuedas' ? (
                    <p className="silencio" key={plazo} style={{ padding: '8px 12px', margin: 0 }}>
                      {TITULO_PLAZO[plazo]}: {delPlazo.length}{' '}
                      {delPlazo.length === 1 ? 'aviso' : 'avisos'} de mantenimiento, en el Panel.
                    </p>
                  ) : (
                    <div key={plazo}>
                      <p className="tarjeta-titulo" style={{ padding: '10px 12px 0', margin: 0 }}>
                        {TITULO_PLAZO[plazo]} · {delPlazo.length}
                      </p>
                      <ul className="lista">
                        {delPlazo.slice(0, 6).map((h) => (
                          <li className="item notificacion" key={h.id} onClick={() => ir(h.ruta)}>
                            <div className="item-titulo">{h.titulo}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ),
                )}
                <button className="boton-chico" style={{ width: '100%', marginTop: 8 }} onClick={() => ir('/panel')}>
                  Ver todo en el Panel
                </button>
              </>
            )
          ) : resueltos.length === 0 ? (
            <p className="silencio" style={{ padding: 12, margin: 0 }}>
              En los últimos {DIAS_DE_RESUELTOS} días no se resolvió nada que este aparato haya visto.
            </p>
          ) : (
            <>
              <ul className="lista" aria-label="Avisos resueltos">
                {resueltos.map((r) => (
                  <li className="item notificacion resuelta" key={`${r.id}-${r.cuando}`} onClick={() => ir(r.ruta)}>
                    <div className="item-titulo">✓ {r.titulo}</div>
                    <div className="item-sub">
                      {r.como}
                      {r.quien ? ` de ${r.quien}` : ''} · {cuandoSeResolvio(r.cuando, Date.now())}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="silencio" style={{ padding: '6px 12px 10px', margin: 0, fontSize: 12 }}>
                Quién lo resolvió se ve cuando el dato lo dice (el visto bueno de una diferencia). Lo
                demás es lo que este aparato vio irse, con la hora en que lo vio.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
