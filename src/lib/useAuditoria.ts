import { useMemo, useSyncExternalStore } from 'react'
import Dexie from 'dexie'
import { db, SECCIONES_CONFIGURABLES, type Movimiento, type Venta } from '../db/db'
import { CLAVE_ULTIMA_SYNC } from '../sync/motor'
import { hoyISO, mesActualISO } from './formato'
import {
  auditar,
  diferenciasDeLosCierres,
  hallazgosVisibles,
  type DatosAuditoria,
  type Hallazgo,
} from './auditoria'
import { alCambiarElDia, crearAuditoriaCompartida, tocaLasTablas } from './auditoriaCompartida'
import { seguirLosResueltos, vistosBuenosDelMes, type AvisoResuelto } from './avisosResueltos'
import { seccionesVisibles } from '../sync/sesion'
import { obtenerEstadoNube, suscribirseAEstadoNube } from '../sync/estado'
import { useSesion } from '../sync/useSesion'
import { soloMira, veLosNumeros } from '../sync/permisos'
import { costoDeLaBolsa, ID_BOLSA } from './bolsa'

/** Prefijo de la clave con que se guarda un hallazgo pospuesto. */
const PREFIJO_POSPUESTO = 'pospuesto_'

/** El mes anterior a uno dado, en formato yyyy-mm. */
function mesAnteriorA(mes: string): string {
  const [anio, numero] = mes.split('-').map(Number)
  const fecha = new Date(anio, numero - 1, 1)
  fecha.setMonth(fecha.getMonth() - 1)
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`
}

function agrupar<T>(filas: T[], clave: (fila: T) => string | null): Map<string, T[]> {
  const mapa = new Map<string, T[]>()
  for (const fila of filas) {
    const id = clave(fila)
    if (!id) continue
    const actual = mapa.get(id)
    if (actual) actual.push(fila)
    else mapa.set(id, [fila])
  }
  return mapa
}

export interface ResultadoAuditoria {
  cargando: boolean
  /** Lo que esta persona puede ver y resolver, sin lo pospuesto. */
  hallazgos: Hallazgo[]
  /** Cuantos hay guardados para mas adelante. */
  pospuestos: number
  /** Lo resuelto que esta persona puede ver, lo más nuevo primero (COD-006). */
  resueltos: AvisoResuelto[]
  /**
   * Lo que se le paso al motor. La revision completa lo usa para saber
   * que controles no se pudieron correr, que es distinto de que hayan
   * dado bien.
   */
  datos?: DatosAuditoria
}

/** Las tablas que lee el control: un cambio en otra no lo despierta. */
const TABLAS_DE_LA_AUDITORIA = [
  'productos',
  'proveedores',
  'jornadas',
  'ventas',
  'movimientos',
  'movimientosProveedor',
  'ajustes',
  'vencimientos',
  'pedidos',
  'configuracion',
] as const

/** Lo leído de la base, con lo que ya se puede armar sin la nube. */
async function leerParaLaAuditoria() {
  const hoy = hoyISO()
  const mes = mesActualISO()
  const anterior = mesAnteriorA(mes)
  const [
    productos,
    proveedores,
    jornadas,
    ventasMes,
    movimientosMes,
    movimientosMesAnterior,
    cuentaCorriente,
    pospuestos,
    ultimaSync,
    vencimientos,
    pedidos,
    configBolsa,
  ] = await Promise.all([
    db.productos.toArray(),
    db.proveedores.toArray(),
    db.jornadas.toArray(),
    db.ventas.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
    db.movimientos.where('fecha').between(`${mes}-00`, `${mes}-32`).toArray(),
    db.movimientos.where('fecha').between(`${anterior}-00`, `${anterior}-32`).toArray(),
    db.movimientosProveedor.toArray(),
    db.ajustes.where('clave').startsWith(PREFIJO_POSPUESTO).toArray(),
    db.ajustes.get(CLAVE_ULTIMA_SYNC),
    db.vencimientos.toArray(),
    db.pedidos.where('estado').equals('pendiente').toArray(),
    db.configuracion.get(ID_BOLSA),
  ])

  // Para calcular la diferencia de caja hace falta lo de cada turno
  // cerrado del mes, no solo lo del mes en general.
  const idsDelMes = new Set(jornadas.filter((j) => j.fecha.startsWith(mes)).map((j) => j.id))
  const ventasDeTurnos: Venta[] = ventasMes.filter((v) => idsDelMes.has(v.jornadaId))
  const movimientosDeTurnos: Movimiento[] = movimientosMes.filter((m) => m.jornadaId && idsDelMes.has(m.jornadaId))

  return {
    hoy,
    mes,
    productos,
    proveedores,
    jornadas,
    ventasMes,
    movimientosMes,
    movimientosMesAnterior,
    cuentaCorriente,
    vencimientos,
    pedidos,
    bolsa: costoDeLaBolsa(configBolsa),
    ultimaSync: ultimaSync ? Number(ultimaSync.valor) : null,
    ventasPorJornada: agrupar(ventasDeTurnos, (v) => v.jornadaId),
    movimientosPorJornada: agrupar(movimientosDeTurnos, (m) => m.jornadaId),
    // Un hallazgo pospuesto vuelve a aparecer cuando llega la fecha.
    silenciados: new Set(
      pospuestos.filter((a) => a.valor > hoy).map((a) => a.clave.slice(PREFIJO_POSPUESTO.length)),
    ),
  }
}

type Leidos = Awaited<ReturnType<typeof leerParaLaAuditoria>>

interface Calculado {
  entrada: DatosAuditoria
  todos: Hallazgo[]
  silenciados: Set<string>
  /** Lo resuelto (COD-006): los vistos buenos del mes y lo que este aparato vio irse. */
  resueltos: AvisoResuelto[]
}

/** Del estado de la nube, solo lo que el control usa. */
function claveDeLaNube(): string {
  const n = obtenerEstadoNube()
  return `${n.estado}|${n.error ?? ''}|${n.retenidos.map((t) => t.id).join(',')}`
}

const auditoriaCompartida = crearAuditoriaCompartida<Leidos, Calculado>(
  {
    leer: leerParaLaAuditoria,
    calcular: (d) => {
      const nube = obtenerEstadoNube()
      const entrada: DatosAuditoria = {
        productos: d.productos,
        proveedores: d.proveedores,
        jornadas: d.jornadas,
        ventas: d.ventasMes,
        movimientos: d.movimientosMes,
        movimientosMesAnterior: d.movimientosMesAnterior,
        ventasPorJornada: d.ventasPorJornada,
        movimientosPorJornada: d.movimientosPorJornada,
        cuentaCorriente: d.cuentaCorriente,
        vencimientos: d.vencimientos,
        pedidos: d.pedidos,
        bolsa: d.bolsa,
        estadoNube: nube.estado,
        errorNube: nube.error,
        ultimaSync: d.ultimaSync,
        hoy: d.hoy,
        mes: d.mes,
        idsRetenidos: new Set(nube.retenidos.map((t) => t.id)),
      }
      const todos = auditar(entrada)
      const resueltos = [...vistosBuenosDelMes(diferenciasDeLosCierres(entrada)), ...seguirLosResueltos(todos, Date.now())].sort(
        (a, b) => b.cuando - a.cuando,
      )
      return { entrada, todos, silenciados: d.silenciados, resueltos }
    },
    escucharDatos: (alCambiar) => {
      const oyente = (partes: Record<string, unknown>) => {
        if (tocaLasTablas(partes, db.name, TABLAS_DE_LA_AUDITORIA)) alCambiar()
      }
      Dexie.on('storagemutated', oyente)
      // El día también es un dato: con la app abierta de un día para el
      // otro y sin nada nuevo, los avisos quedarían con la fecha de ayer.
      const dejarDeMirarElDia = alCambiarElDia(alCambiar, { hoy: hoyISO })
      return () => {
        Dexie.on('storagemutated').unsubscribe(oyente)
        dejarDeMirarElDia()
      }
    },
    escucharOtros: (alCambiar) => {
      let antes = claveDeLaNube()
      return suscribirseAEstadoNube(() => {
        const ahora = claveDeLaNube()
        if (ahora !== antes) {
          antes = ahora
          alCambiar()
        }
      })
    },
  },
  { espera: 800, maximo: 4000 },
)

/**
 * Corre la auditoria del negocio con los datos en vivo y devuelve solo
 * lo que esta persona puede ver y resolver. Lo usan el Panel, la campana
 * y los pendientes de Mi dia, para que los tres digan siempre lo mismo.
 *
 * El cálculo es uno solo para toda la app (28/11, ver
 * lib/auditoriaCompartida.ts); acá solo se filtra lo de cada persona.
 */
export function useAuditoria(): ResultadoAuditoria {
  const sesion = useSesion()
  // Un dueño que solo mira (20/11) ve todos los avisos, como quien está al
  // mando: es información. Los botones para resolverlos no le aparecen.
  const esOwner = veLosNumeros(sesion.perfil)
  const secciones = soloMira(sesion.perfil) ? [...SECCIONES_CONFIGURABLES] : seccionesVisibles(sesion.perfil)
  const calculado = useSyncExternalStore(auditoriaCompartida.suscribir, auditoriaCompartida.obtener)

  return useMemo(() => {
    if (!calculado) return { cargando: true, hallazgos: [], pospuestos: 0, resueltos: [], datos: undefined }
    const mios = hallazgosVisibles(calculado.todos, esOwner, secciones)
    return {
      cargando: false,
      hallazgos: mios.filter((h) => !calculado.silenciados.has(h.id)),
      pospuestos: mios.filter((h) => calculado.silenciados.has(h.id)).length,
      resueltos: hallazgosVisibles(calculado.resueltos, esOwner, secciones),
      // La revision completa lo necesita para saber que controles no
      // se pudieron correr (por ejemplo, la nube sin configurar).
      datos: calculado.entrada,
    }
    // secciones se recrea en cada render; se compara por contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calculado, esOwner, secciones.join(',')])
}

/** Guarda un hallazgo para que no moleste hasta la fecha indicada. */
export async function posponerHallazgo(id: string, hastaISO: string): Promise<void> {
  await db.ajustes.put({ clave: `${PREFIJO_POSPUESTO}${id}`, valor: hastaISO })
  auditoriaCompartida.refrescarYa()
}

/** Vuelve a mostrar todo lo que se habia pospuesto. */
export async function reactivarPospuestos(): Promise<void> {
  const claves = await db.ajustes.where('clave').startsWith(PREFIJO_POSPUESTO).primaryKeys()
  await db.ajustes.bulkDelete(claves as string[])
  auditoriaCompartida.refrescarYa()
}
