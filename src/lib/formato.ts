/** Utilidades de formato para Argentina: pesos, fechas y texto. */

const pesos = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

const pesosConCentavos = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function plata(valor: number | null | undefined, centavos = false): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—'
  return centavos ? pesosConCentavos.format(valor) : pesos.format(valor)
}

/**
 * Lo que muestra un campo de plata cuando no se está escribiendo en él
 * (28/11, COD-010): «$ 1.234.567», y con decimales «$ 1.234,56». Lo
 * guardado sigue siendo lo que se escribió; esto es solo cómo se ve.
 * Vacío queda vacío, y lo que no se entiende como número se muestra tal
 * cual, para que se vea qué se escribió mal.
 */
export function plataDelCampo(texto: string | null | undefined): string {
  if (texto === null || texto === undefined || String(texto).trim() === '') return ''
  const valor = leerNumero(String(texto))
  if (valor === null) return String(texto)
  return Number.isInteger(valor) ? pesos.format(valor) : pesosConCentavos.format(valor)
}

export function porcentaje(valor: number | null | undefined, decimales = 1): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—'
  return `${valor.toFixed(decimales).replace('.', ',')} %`
}

export function numero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—'
  return new Intl.NumberFormat('es-AR').format(valor)
}

/**
 * Un instante (una fecha o los milisegundos de un `creadoEn`) como fecha
 * yyyy-mm-dd en la hora del aparato, no en UTC (16/12, COD-036).
 *
 * `toISOString().slice(0, 10)` da la fecha en UTC: en Argentina, desde las
 * 21:00 ya es el día siguiente. Por eso un cierre de la tarde a las 21:05
 * salía como «cierre tardío» y un cambio hecho a las 21:30 figuraba con la
 * fecha de mañana. Toda fecha de un instante sale de acá.
 */
export function fechaLocalISO(instante: Date | number): string {
  const d = typeof instante === 'number' ? new Date(instante) : instante
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/** Fecha de hoy en formato yyyy-mm-dd, en hora local (no UTC). */
export function hoyISO(): string {
  return fechaLocalISO(new Date())
}

/** Mes actual en formato yyyy-mm. */
export function mesActualISO(): string {
  return hoyISO().slice(0, 7)
}

/**
 * La hora de ahora, en 24 horas: «18:41» (1/12, COD-019). Hasta el 30/11
 * salía de toLocaleTimeString('es-AR'), que en Chrome y en Node da
 * «06:41 p. m.»: las horas guardadas hasta entonces están así, y para
 * compararlas u ordenarlas se leen con hora24.
 */
export function horaAhora(ahora: Date = new Date()): string {
  return `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`
}

/**
 * Una hora como la guardan los aparatos, en 24 horas y con cero: «18:41».
 * null si no es una hora.
 *
 * La app escribía la hora con toLocaleTimeString('es-AR'), que según el
 * aparato sale «18:41» o «06:41 p. m.» (con espacios que no son espacios).
 * En el servidor hay de las dos. Comparar «06:41 p. m.» como texto la ponía
 * a la mañana, y el orden del día quedaba al revés (1/12, COD-019).
 */
export function hora24(hora: unknown): string | null {
  if (typeof hora !== 'string') return null
  // \s ya incluye los espacios raros de toLocaleTimeString (U+00A0, U+202F).
  const limpia = hora.trim().toLowerCase()
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\.?\s*m\.?)?$/.exec(limpia)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  if (min > 59) return null
  if (m[3]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[3] === 'p' ? 12 : 0)
  } else if (h > 23) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** Para ordenar por fecha y hora, con las horas de cualquiera de los dos formatos. */
export function claveFechaHora(fecha: string, hora: string | null | undefined): string {
  return `${fecha} ${hora24(hora) ?? hora ?? ''}`
}

/** "2026-07-15" -> "15/07/2026" */
export function fechaLinda(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  if (!a || !m || !d) return iso
  return `${d}/${m}/${a}`
}

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** "2026-07" -> "julio 2026" */
export function mesLindo(iso: string): string {
  const [a, m] = iso.split('-')
  const indice = Number(m) - 1
  if (!a || indice < 0 || indice > 11) return iso
  return `${MESES[indice]} ${a}`
}

/** Minusculas y sin acentos, para comparar en el buscador. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Lee un numero escrito por una persona: "1.234,50", "1234.5", "$ 900". */
/**
 * Un punto solo, sin coma: "31.000" en Argentina son treinta y un mil,
 * no treinta y uno con cero. Pero "3.5" si es tres con medio, porque
 * nadie escribe un separador de miles de un solo digito.
 *
 * La regla que los separa es la forma: grupos de EXACTAMENTE tres
 * digitos despues de cada punto. 31.000 y 1.500.000 entran; 3.5, 3.50 y
 * 0.5 no.
 */
const MILES_CON_PUNTO = /^-?\d{1,3}(\.\d{3})+$/

/**
 * Lee un numero escrito a mano, como se escribe acá.
 *
 * Esto estaba mal y se encontro probando la pantalla de revision de
 * costos: escribir "31.000" guardaba 31. No era solo de esa pantalla,
 * era de todas --Caja, Productos, Proveedores-- porque Number("31.000")
 * da 31, y escribir el punto de los miles es lo mas natural del mundo.
 */
export function leerNumero(texto: string): number | null {
  if (typeof texto === 'number') return texto
  let limpio = String(texto).replace(/[^\d,.-]/g, '')
  if (!limpio) return null
  if (limpio.includes(',') && limpio.includes('.')) {
    // "31.000,50": los puntos son miles y la coma es el decimal.
    limpio = limpio.replace(/\./g, '').replace(',', '.')
  } else if (limpio.includes(',')) {
    limpio = limpio.replace(',', '.')
  } else if (MILES_CON_PUNTO.test(limpio)) {
    limpio = limpio.replace(/\./g, '')
  }
  const valor = Number(limpio)
  return Number.isFinite(valor) ? valor : null
}

/**
 * "hace 2 minutos", "hace 3 horas". Sirve para contestar de un vistazo
 * "¿lo que cargo la otra persona ya me llego?", que con una fecha y
 * hora exactas hay que ponerse a calcular.
 */
export function haceCuanto(cuando: number | null | undefined, ahora = Date.now()): string {
  if (!cuando) return 'todavía nada'
  const segundos = Math.round((ahora - cuando) / 1000)
  if (segundos < 0) return 'recién'
  if (segundos < 60) return 'recién'
  const minutos = Math.round(segundos / 60)
  if (minutos < 60) return `hace ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`
  const horas = Math.round(minutos / 60)
  if (horas < 24) return `hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`
  const dias = Math.round(horas / 24)
  return `hace ${dias} ${dias === 1 ? 'día' : 'días'}`
}
