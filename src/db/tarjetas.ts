import { db } from './db'
import { fijarPlanes, ID_TARJETAS, problemaDeLosPlanes, type PlanTarjeta } from '../lib/tarjetas'

/** Lee la lista guardada y la deja vigente (antes de armar un cobro). */
export async function cargarPlanesDeTarjeta(): Promise<void> {
  fijarPlanes((await db.configuracion.get(ID_TARJETAS))?.planes)
}

/**
 * Guarda la lista de tarjetas y planes (30/11, COD-007). Lo hace quien
 * está al mando, desde Ajustes; queda en el historial. No toca ninguna
 * venta: cada cobro guardó cómo se cobró.
 */
export async function guardarPlanesDeTarjeta(lista: PlanTarjeta[]): Promise<void> {
  const problema = problemaDeLosPlanes(lista)
  if (problema) throw new Error(problema)
  const limpia = lista.map((p) => ({
    id: p.id,
    tarjeta: p.tarjeta.trim(),
    nombre: p.nombre.trim(),
    medio: p.medio,
    cuotas: p.cuotas,
    recargoPct: p.recargoPct,
    comisionPct: p.comisionPct ?? null,
    diasAcreditacion: p.diasAcreditacion ?? null,
    cuenta: p.cuenta || null,
    activo: p.activo !== false,
  }))
  await db.transaction('rw', db.configuracion, async () => {
    if (await db.configuracion.get(ID_TARJETAS)) await db.configuracion.update(ID_TARJETAS, { planes: limpia })
    else await db.configuracion.add({ id: ID_TARJETAS, planes: limpia })
  })
}
