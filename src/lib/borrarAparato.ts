/**
 * «Zona peligrosa» de Ajustes (17/12, COD-049): lo que dice antes de
 * borrar.
 *
 * Decía «Esto borra TODO: ventas, turnos, gastos y catálogo… No se puede
 * deshacer», y no es así: borra la copia de la app en ESTE aparato, y al
 * recargar la app baja todo de nuevo del servidor. Lo único que se pierde
 * de verdad es lo que el aparato tenga sin subir, y eso es lo que tiene
 * que decir, con el número.
 */
export function preguntaDeBorrarElAparato(sinSubir: number | null, retenidos: number): string {
  const partes = [
    'Esto borra la copia de la app en ESTE aparato: ventas, turnos, gastos y catálogo. No borra nada del servidor: al recargar, la app baja todo de nuevo.',
  ]
  if (sinSubir === null) {
    partes.push('No se pudo saber si este aparato tiene algo sin subir (sin conexión o sin revisar todavía). Si tiene, eso se pierde.')
  } else if (sinSubir > 0) {
    partes.push(
      `OJO: este aparato tiene ${sinSubir === 1 ? '1 cambio' : `${sinSubir.toLocaleString('es-AR')} cambios`} sin subir. ${sinSubir === 1 ? 'Ese no está' : 'Esos no están'} en el servidor: se pierden.`,
    )
  } else {
    partes.push('Este aparato no tiene nada sin subir: no se pierde nada.')
  }
  if (retenidos > 0) {
    partes.push(
      `También tiene ${retenidos === 1 ? '1 turno retenido' : `${retenidos} turnos retenidos`} (Ajustes → «Cargas retenidas»): se pierde${retenidos === 1 ? '' : 'n'}.`,
    )
  }
  partes.push('¿Borrar la copia de este aparato?')
  return partes.join('\n\n')
}

/** Si hace falta la segunda confirmación: solo cuando algo se puede perder de verdad. */
export function pideSegundaConfirmacion(sinSubir: number | null, retenidos: number): boolean {
  return sinSubir !== 0 || retenidos > 0
}
