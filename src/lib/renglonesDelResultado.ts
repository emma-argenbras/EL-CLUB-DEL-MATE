import type { ResumenMes } from './calculos'

/**
 * Los renglones de «Cómo se arma», del costo de lo vendido al resultado
 * (18/12, COD-057). Los usan Por mes y Por año, así las dos pantallas
 * muestran lo mismo, y los que se ven suman el resultado: partiendo de las
 * ventas, cada «resta» baja y el total es el resultado.
 *
 * Un renglón que no resta nada no se muestra, salvo las comisiones cuando
 * hay cobros con tarjeta (para que se vea que van, aunque sean cero).
 */
export interface RenglonDelResultado {
  clave: string
  etiqueta: string
  monto: number
  tipo: 'resta' | 'subtotal' | 'total'
}

export function renglonesDelResultado(r: ResumenMes, periodo: 'mes' | 'año'): RenglonDelResultado[] {
  const renglones: RenglonDelResultado[] = [
    { clave: 'costo', etiqueta: '− Costo de la mercadería vendida', monto: r.costoMercaderia, tipo: 'resta' },
    { clave: 'variables', etiqueta: '− Gastos variables', monto: r.gastosVariables, tipo: 'resta' },
    { clave: 'margen', etiqueta: 'Margen de contribución', monto: r.margenContribucion, tipo: 'subtotal' },
  ]
  if (r.comisionesTarjeta > 0 || r.cobrosSinComision > 0 || r.cobrosEstimados > 0) {
    renglones.push({
      clave: 'comisiones',
      etiqueta: '− Comisiones de tarjeta (lo que se queda la procesadora)',
      monto: r.comisionesTarjeta,
      tipo: 'resta',
    })
  }
  if (r.comisionesEstimadas > 0) {
    renglones.push({
      clave: 'estimadas',
      etiqueta: '− Comisiones estimadas de cobros viejos (con el % de hoy)',
      monto: r.comisionesEstimadas,
      tipo: 'resta',
    })
  }
  if (r.impuestoDebitosCreditos > 0) {
    renglones.push({
      clave: 'impuesto',
      etiqueta: '− Impuesto a los débitos y créditos',
      monto: r.impuestoDebitosCreditos,
      tipo: 'resta',
    })
  }
  renglones.push(
    { clave: 'fijos', etiqueta: '− Gastos fijos', monto: r.gastosFijos, tipo: 'resta' },
    { clave: 'resultado', etiqueta: periodo === 'mes' ? 'Resultado del mes' : 'Resultado del año', monto: r.resultado, tipo: 'total' },
  )
  return renglones
}

/** Lo que resta después del margen, en palabras: «las comisiones de tarjeta, el impuesto y los gastos fijos». */
export function loQueCubreElMargen(r: ResumenMes): string {
  return [
    r.comisionesTarjeta + r.comisionesEstimadas > 0 ? 'las comisiones de tarjeta' : null,
    r.impuestoDebitosCreditos > 0 ? 'el impuesto' : null,
    'los gastos fijos',
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/, ([^,]*)$/, ' y $1')
}
