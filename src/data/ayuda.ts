import type { SeccionId } from '../db/db'
import { normalizar } from '../lib/formato'

export interface EntradaAyuda {
  id: string
  categoria: string
  pregunta: string
  /** Puede tener varios parrafos separados por '\n\n'. */
  respuesta: string
  /** Palabras extra que la gente podria escribir y no estan en la pregunta. */
  palabrasClave?: string[]
  /**
   * Solo la ve un dueño: son cosas que un empleado no puede hacer (crear
   * usuarios, respaldos, borrar datos). Mostrarselas solo genera ruido y
   * la sensacion de que le falta un boton que en realidad nunca va a tener.
   */
  soloOwner?: boolean
  /**
   * Solo la ve el dueño, ni siquiera la encargada: definir o cambiar lo
   * acordado con alguien (19/11). `soloOwner` quedo con ese nombre de
   * cuando habia dos roles y hoy quiere decir «al mando»; esta es la que
   * distingue al dueño.
   */
  soloDueno?: boolean
  /**
   * Solo tiene sentido si la persona tiene esa seccion habilitada. Un
   * empleado al que le apagaron Proveedores no necesita leer como se
   * registra una compra.
   */
  requiereSeccion?: SeccionId
}

export const CATEGORIAS_AYUDA = [
  'Primeros pasos',
  'Panel y pendientes',
  'Usuarios y roles',
  'Historial de cambios',
  'Caja',
  'Productos',
  'Proveedores',
  'Gastos',
  'Reportes',
  'Sincronización y respaldo',
] as const

export const AYUDA: EntradaAyuda[] = [
  // ---------- Primeros pasos ----------
  {
    id: 'que-es',
    categoria: 'Primeros pasos',
    pregunta: '¿Para qué sirve esta app?',
    respuesta:
      'Reemplaza la planilla de Google Sheets del local. Sirve para cargar la caja de cada turno, mantener el catálogo de productos y proveedores, anotar los gastos, y ver mes a mes si el negocio dio a favor o en contra. Funciona sin internet: todo lo que cargás queda guardado en el dispositivo, y si el negocio tiene activado el respaldo automático, se comparte con los demás celulares del equipo, cada persona con su propio usuario.',
  },
  {
    id: 'instalar',
    categoria: 'Primeros pasos',
    pregunta: '¿Cómo instalo la app en el celular?',
    respuesta:
      'Android (Chrome): abrí el link de la app → tocá los tres puntitos (⋮) arriba a la derecha → "Agregar a pantalla de inicio" o "Instalar app".\n\niPhone (Safari): abrí el link → tocá el ícono de compartir (el cuadradito con la flecha hacia arriba) → "Agregar a pantalla de inicio".\n\nDespués de eso queda como una app más, con su ícono, y se abre sin pasar por el navegador.',
    palabrasClave: ['descargar', 'pantalla de inicio', 'icono', 'app'],
  },
  {
    id: 'menu',
    categoria: 'Primeros pasos',
    pregunta: '¿Qué es cada sección del menú?',
    respuesta:
      'En el celular el menú está abajo; en la compu, arriba, con el nombre completo de cada sección. Son las mismas en los dos.\n\n🧭 Panel: la revisión automática. Lo primero que conviene mirar al abrir la app: te dice qué hay para hacer hoy.\n\n🧉 Caja: abrir el turno, cargar ventas y cerrar la caja. Es lo que se usa todos los días.\n\n🏷️ Productos: el catálogo completo, buscar y editar precios y costos.\n\n🚚 Proveedores: quién provee cada producto, para actualizar costos en bloque.\n\n💸 Gastos: alquiler, sueldos, proveedores pagados con la caja grande.\n\n📊 Reportes (dueños): el margen de contribución del mes, si dio a favor o en contra.\n\n⭐ Mi día (empleados): tus pendientes del día, tu resumen del mes y lo más vendido.\n\n⚙️ Ajustes (dueños): respaldo de los datos y usuarios del equipo.',
  },
  {
    id: 'compu-distinta',
    categoria: 'Primeros pasos',
    pregunta: '¿Por qué en la compu la app se ve distinta que en el celular?',
    respuesta:
      'Porque la pantalla es más ancha y se aprovecha: el menú pasa arriba, con todas las secciones a la vista, y el contenido usa más lugar. En el Panel, por ejemplo, arriba aparece lo de hoy en cuatro recuadros, los avisos en tres columnas y las ventas de la semana en barras. En la Caja, la búsqueda, el ticket y el cobro quedan uno al lado del otro. Y en Productos, tocar uno abre su ficha.\n\nEs la misma app, con los mismos datos y los mismos botones: solo cambia cómo se acomoda. En el celular sigue todo igual que siempre.\n\nSi en la compu ves el menú abajo, como en el celular, es que la ventana quedó angosta o el zoom está muy grande. Agrandá la ventana, o volvé el zoom a su tamaño normal: en la Mac, ⌘ y 0 (cero); en Windows, Ctrl y 0.',
    palabrasClave: ['computadora', 'notebook', 'pantalla grande', 'menu arriba', 'diseño', 'se ve distinto', 'zoom'],
  },
  {
    id: 'sin-internet',
    categoria: 'Primeros pasos',
    pregunta: '¿Qué pasa si se corta el internet o no hay señal?',
    respuesta:
      'Nada: la app sigue funcionando exactamente igual, porque todo se guarda primero en el celular. Podés seguir cargando ventas, cerrando cajas y editando productos sin conexión. Si tenés la sincronización con la nube activada, esos cambios se suben solos apenas vuelve la señal — no hay que hacer nada especial.',
    palabrasClave: ['offline', 'conexion', 'sin señal', 'wifi'],
  },
  {
    id: 'boton-actualizar',
    categoria: 'Primeros pasos',
    pregunta: 'Apareció un cartel naranja que dice "Actualizar", ¿qué hago?',
    respuesta:
      'Significa que se publicó una versión nueva de la app. La app la busca sola: al abrirla, cuando volvés a ella (desde otra pestaña u otra app) y cada media hora mientras está abierta; buscar no cambia nada, solo trae el cartel.\n\nMuchas veces ni lo vas a ver: la app se actualiza sola cuando no molesta, siempre que no haya nada a medio cargar. Pasa si la acabás de abrir, si cambió el día, si la app no está a la vista, si volvés a ella después de un rato, o si no hay ningún turno abierto hoy y nadie la está usando.\n\nSi el cartel queda, tocá "Actualizar" cuando no estés a mitad de cargar una venta o un cierre de caja — la app se recarga sola y toma los cambios nuevos. No se pierde nada de lo que ya guardaste: eso queda en el dispositivo.\n\nSi tenés algo cargado y sin guardar —una compra a medias, el conteo del cierre, un producto nuevo—, el cartel te lo dice y el botón pasa a decir "Actualizar igual". Si lo tocás igual, la app te pregunta antes de recargar, porque lo que no guardaste se pierde. Lo mejor es guardar primero y actualizar después.',
    palabrasClave: ['version nueva', 'cartel', 'aviso', 'actualizacion'],
  },
  {
    id: 'pantalla-no-abre',
    categoria: 'Primeros pasos',
    pregunta: 'Me apareció «No se pudo abrir esta pantalla». ¿Qué hago?',
    respuesta:
      'Tocá «Recargar». Lo que ya estaba guardado no se pierde.\n\nDesde el 16/12 las pantallas que no se usan al vender (Reportes, Ajustes, el Historial, los Sueldos, la Ayuda, las revisiones y otras) se cargan aparte, la primera vez que se abren: así la app abre más rápido. Mientras llega se ve «Abriendo…» un momento. Quedan guardadas en el aparato para andar sin conexión.\n\nEl cartel aparece si esa pantalla no pudo llegar. Pasa sobre todo si se publicó una versión nueva mientras la app estaba abierta. También si algo de la pantalla falló. Las demás pantallas siguen andando, y «Ir al Panel» te saca de ahí. Si después de recargar vuelve a pasar, avisale a Emmanuel.',
    palabrasClave: ['no se pudo abrir', 'pantalla en blanco', 'abriendo', 'recargar', 'no carga'],
  },
  {
    id: 'buscar-actualizacion',
    categoria: 'Primeros pasos',
    pregunta: '¿Cómo busco si hay una versión nueva, sin esperar a que avise sola?',
    respuesta:
      'Arriba de todo, al lado del signo de pregunta, hay un botón 🔄. Tocalo en cualquier momento: si hay una versión nueva esperando, se aplica directo; si no hay ninguna, el botón se pone ✅ un instante y listo, ya estás al día. Es el mismo mecanismo que el cartel naranja automático, solo que lo podés disparar vos cuando quieras en vez de esperarlo. Desde el 1/12 la app busca sola al abrirla, al volver a ella y cada media hora, así que casi nunca hace falta; sirve si sabés que se acaba de publicar algo y no querés esperar.\n\nPara saber qué versión tenés: en Ajustes, en la tarjeta de sincronización, dice «Versión de la app» con la fecha y la hora en que se publicó. También aparece abajo en la pantalla de entrada. Si te preguntan qué versión tenés, es ese dato.',
    palabrasClave: ['boton actualizar', 'chequear version', 'buscar version', 'refrescar'],
  },
  {
    id: 'montos-con-signo',
    categoria: 'Primeros pasos',
    pregunta: '¿Por qué los montos se ven con $ y puntos cuando salgo del campo?',
    respuesta:
      'Desde el 28/11, los campos donde se escribe plata se leen como plata: escribís 45000 y, al pasar al campo siguiente, se ve «$ 45.000». Con centavos, «$ 1.234,50». Cuando volvés a tocar el campo aparece el número tal cual, para corregirlo cómodo.\n\nEs solo cómo se ve: lo que se guarda es el mismo número que escribiste. Podés escribirlo como te salga: 45000, 45.000 o $ 45.000 dan lo mismo, y para los centavos va la coma (1234,50).\n\nEstá en todos los campos de plata: Productos, Gastos, Vencimientos, Sueldos, Proveedores (el pago y la tabla de costos), la caja grande, la revisión de costos, el ingreso de mercadería y la Caja (los egresos, el precio de cada producto del ticket, el monto de cada medio de pago, el «paga con» y el cambio de producto). Al tocar el campo, el número queda seleccionado: lo que escribas lo reemplaza. Las monedas del arqueo quedan como están: su subtotal en pesos ya se ve al lado.\n\nEn la tabla de costos de un proveedor, el costo se guarda solo si escribiste algo: pasar por el campo sin tocarlo ya no renueva la fecha de compra. Escribir el mismo número sí la renueva: es confirmarlo.',
    palabrasClave: ['signo pesos', 'puntos', 'miles', 'formato', 'centavos', 'coma', 'monto', 'como escribo un monto'],
  },
  {
    id: 'notificaciones',
    categoria: 'Primeros pasos',
    pregunta: '¿Para qué sirve el mate 🧉 de arriba?',
    respuesta:
      'Es la versión corta de la revisión automática que hace la app (hasta el 28/11 era una campana 🔔). Adentro tiene dos pestañas.\n\n«Por resolver» muestra lo mismo que el Panel, separado en «Para hoy», «Esta semana» y «Cuando puedas». Tocando cada aviso te lleva directo a la pantalla donde se soluciona, ya filtrada.\n\n«Resueltas» muestra lo que se resolvió en las últimas dos semanas. Cuando el dato dice quién y cuándo (el visto bueno de una diferencia de caja), aparece; lo demás es lo que este aparato vio irse, con la hora en que lo vio. Lo resuelto no cuenta en el número.\n\nEl número rojo cuenta solo lo de hoy: lo urgente. Lo de la semana está adentro, y lo de mantenimiento (costos vencidos, precios sin remarcar) aparece resumido en una línea, porque es trabajo de a poco y no de hoy. Si querés ver el detalle completo, con el «qué hacer» de cada uno, entrá al Panel desde el botón de abajo de todo.',
    palabrasClave: ['mate', 'campana', 'avisos', 'alertas', 'numero rojo', 'resueltas', 'por resolver'],
  },

  // ---------- Panel y pendientes ----------
  {
    id: 'que-es-el-panel',
    categoria: 'Panel y pendientes',
    pregunta: '¿Qué es el Panel?',
    respuesta:
      'Es la revisión automática del negocio. Cada vez que abrís la app, revisa sola la caja, el catálogo, los proveedores, los gastos y la sincronización, y te dice qué hay para hacer — ordenado de lo más urgente a lo menos.\n\nCada cosa que encuentra viene con tres datos: qué pasa, por qué importa, y qué hacer para resolverlo. El botón "Ir a resolverlo" te lleva derecho a la pantalla donde se arregla, ya filtrada.\n\nNo hay que pedirle nada ni apretar "actualizar": se recalcula sola con lo que va pasando.',
    palabrasClave: ['panel', 'auditoria', 'revision', 'dashboard', 'tablero'],
    requiereSeccion: 'panel',
  },
  {
    id: 'tablero-compu',
    categoria: 'Panel y pendientes',
    pregunta: '¿Qué son los recuadros de arriba del Panel en la compu?',
    respuesta:
      'Son lo de hoy de un vistazo, y se actualizan solos con cada venta.\n\nVendido hoy: lo vendido entre todos los turnos del día, y cuántas operaciones fueron. Un ticket con varios productos, o un cambio, cuenta como una sola.\n\nEfectivo en el cajón: lo que debería haber en el cajón del turno abierto, el mismo número que la Caja muestra como «Efectivo esperado en caja». Si no hay ningún turno abierto, dice «No hay turno abierto».\n\nTarjetas y transferencias: lo cobrado hoy con tarjeta, transferencia o QR. Eso no está en el cajón: va al banco.\n\nEl cuarto recuadro depende de quién sea. El dueño y la encargada ven el saldo de la caja grande (si nunca se contó, dice «Sin contar»; tocándolo se abre la caja grande). El resto ve cuántos avisos hay para hoy.\n\nMás abajo están los avisos en tres columnas (Para hoy, Esta semana y Cuando puedas), las ventas de la semana en barras, de lunes a sábado y con hoy resaltado, y los turnos del día con quién los abrió y si ya se cerraron. En el celular el Panel sigue como siempre, sin los recuadros.',
    palabrasClave: ['recuadros', 'tablero', 'vendido hoy', 'efectivo en el cajon', 'ventas de la semana', 'barras', 'turnos de hoy', 'compu'],
    requiereSeccion: 'panel',
  },
  {
    id: 'semaforo-panel',
    categoria: 'Panel y pendientes',
    pregunta: '¿Qué significa el puntaje y el color del Panel?',
    respuesta:
      'Es un resumen rápido de cómo viene el negocio en cuanto a cosas pendientes, del 0 al 100. Arranca en 100 y baja según lo que encuentra: mucho por cada tema urgente, poco por cada aviso menor.\n\n🟢 90 o más: todo en orden.\n🟡 70 a 89: hay cosas para revisar, nada grave.\n🟠 40 a 69: varias cosas necesitan atención.\n🔴 menos de 40: hay temas urgentes sin resolver.\n\nNo es una nota del negocio ni de nadie: es cuánto hay pendiente de cargar o corregir en la app.',
    palabrasClave: ['puntaje', 'semaforo', 'colores', 'nota', 'salud'],
    requiereSeccion: 'panel',
  },
  {
    id: 'que-revisa-la-app',
    categoria: 'Panel y pendientes',
    pregunta: '¿Qué cosas revisa la app sola?',
    respuesta:
      'Los avisos se agrupan por cuándo hay que ocuparse: «Para hoy» (lo urgente), «Esta semana» (lo importante) y «Cuando puedas» (el mantenimiento, que aparece plegado y como un avance: «60 % al día»). De cada aviso se ve el título; el porqué y el qué hacer se abren tocando «Por qué y qué hacer».\n\nCaja: turnos que quedaron abiertos sin cerrar, cierres con diferencia de caja, y días del mes que no tienen caja cargada (los domingos no se reclaman: el local está cerrado).\n\nProductos: los que se venden al costo o por debajo, los que se quedaron sin stock, los que tienen el costo vencido, los que no tienen proveedor asignado, y los pedidos de archivado esperando autorización.\n\nProveedores: a quiénes se les debe plata y cuánto.\n\nGastos: si falta cargar un gasto habitual que el mes pasado sí se pagó (alquiler, luz, sueldos, contador).\n\nSistema: si el dispositivo dejó de sincronizar con la nube.',
    palabrasClave: ['que revisa', 'controles', 'chequeos', 'auditoria'],
    requiereSeccion: 'panel',
  },
  {
    id: 'posponer-aviso',
    categoria: 'Panel y pendientes',
    pregunta: 'Un aviso no lo puedo resolver ahora, ¿lo puedo posponer?',
    respuesta:
      'Sí. Cada aviso que no sea urgente tiene un botón para posponerlo: "Recordar mañana" o "Recordar en una semana", según qué tan importante sea. Mientras tanto deja de aparecer en el Panel, en Mi día y en el mate de arriba.\n\nPosponer vale para el aparato donde lo tocaste: en otro celular o en la compu el aviso sigue apareciendo hasta que se resuelva o lo pospongan ahí también.\n\nCuando llega la fecha vuelve solo, si el problema sigue estando. Si lo resolviste antes, no vuelve a aparecer nunca.\n\nLos avisos urgentes (los rojos) no se pueden posponer a propósito: son los que hacen perder plata todos los días.\n\nArriba de todo del Panel, si hay algo pospuesto, aparece un botón "Ver de nuevo" para traerlos todos de vuelta.',
    palabrasClave: ['posponer', 'recordar', 'mas tarde', 'silenciar', 'ocultar aviso'],
  },
  {
    id: 'aviso-que-sigue',
    categoria: 'Panel y pendientes',
    pregunta: 'Resolví algo y el aviso sigue apareciendo. ¿Por qué?',
    respuesta:
      'Un aviso no se marca como resuelto: se va solo cuando el dato que lo causa se arregla. Si sigue, casi siempre es una de estas:\n\n· Lo pospusiste en otro aparato. Posponer vale solo para el aparato donde se tocó.\n· Este aparato no está recibiendo los cambios de los demás (aparece un cartel rojo arriba). Mientras tanto calcula con lo que tiene.\n· «N ventas del mes no tienen costo»: cargar el costo del producto corrige las ventas que vienen, no las que ya se hicieron, que guardan el costo que había al venderse. Ese aviso sigue hasta fin de mes. Completarles el costo está pendiente de que lo decida Emmanuel.\n\nHasta el 28/11 había dos más, que se arreglaron ese día: las diferencias de caja con el visto bueno de un dueño se seguían reclamando al equipo todo el mes (ahora van a «Resueltas», con quién y cuándo), y un gasto habitual pagado del cajón del turno (un sueldo, por ejemplo) se seguía pidiendo como si faltara.\n\nLo que se resolvió lo ves en el mate de arriba, en la pestaña «Resueltas».',
    palabrasClave: ['sigue apareciendo', 'ya lo resolvi', 'no se va', 'aviso viejo', 'resuelto', 'resueltas', 'visto bueno', 'gasto habitual', 'sin costo'],
  },
  {
    id: 'mis-pendientes',
    categoria: 'Panel y pendientes',
    pregunta: '¿Dónde veo lo que me queda pendiente a mí?',
    respuesta:
      'En "Mi día", en el menú de abajo. Es la misma revisión automática del Panel, pero filtrada a lo que vos podés resolver: no te muestra números de ganancia del negocio ni cosas de secciones que no tengas habilitadas.\n\nAbajo también está tu resumen del mes (cuántos productos creaste y actualizaste) y lo más vendido, para tenerlo a mano.',
    palabrasClave: ['pendientes', 'mi dia', 'tareas', 'que tengo que hacer'],
  },
  {
    id: 'recordatorios',
    categoria: 'Panel y pendientes',
    pregunta: '¿Me puede avisar la app con una notificación?',
    respuesta:
      'Sí, para las cosas urgentes. En "Mi día" hay un botón "Activar recordatorios": la primera vez el navegador te va a preguntar si permitís las notificaciones.\n\nDos cosas importantes para que no te sorprenda: avisa como mucho una vez por día por cada cosa (para no volverse molesto), y solo mientras la app está abierta — aunque sea minimizada o en otra pestaña. Con la app cerrada del todo no llega nada, porque la app funciona sola, sin un servidor que mande avisos.\n\nSi no las activás no perdés nada: los mismos avisos están siempre en el Panel, en Mi día y en el mate 🧉 de arriba.',
    palabrasClave: ['notificacion', 'recordatorio', 'aviso', 'alerta', 'permiso'],
  },

  // ---------- Usuarios y roles ----------
  {
    id: 'por-que-loguearse',
    categoria: 'Usuarios y roles',
    pregunta: '¿Por qué tengo que iniciar sesión para usar la app?',
    respuesta:
      'Solo pasa si el negocio ya activó el respaldo automático (ver la categoría "Sincronización y respaldo"). En ese caso, cada persona entra con su propio mail y contraseña, para que la app sepa quién es quién: eso es lo que permite que un dueño vea todo y un empleado vea solo lo que le corresponde, y que quede anotado quién cargó o cambió cada cosa. Si el negocio todavía no activó el respaldo, no hace falta loguearse: la app anda igual que siempre.',
    palabrasClave: ['iniciar sesion', 'login', 'obligatorio'],
  },
  {
    id: 'diferencia-dueno-empleado',
    categoria: 'Usuarios y roles',
    pregunta: '¿Qué puede hacer cada rol?',
    respuesta:
      'Hay cuatro.\n\n**Dueño/a** ve y maneja todo, sin límites: Caja, Productos, Proveedores, Gastos, Reportes con el margen de ganancia, y Ajustes.\n\n**Dueño/a, solo mira** (20/11) ve el Panel y los Reportes y nada más: no carga, no cambia ni borra nada, y el servidor tampoco se lo deja. Es para los dueños que quieren ver cómo va el negocio sin manejarlo. Lo da un dueño desde Ajustes.\n\n**Encargado/a** maneja la operación completa igual que un dueño: ve las ganancias, autoriza los cierres tardíos, da el visto bueno a las diferencias de caja, edita precios, productos, proveedores y gastos, y da de alta y maneja al equipo. Hay tres cosas que no puede, y son las que pueden destruir el negocio o repartirlo: borrar todos los datos, importar un respaldo (que pisa todo, así que es lo mismo que borrar pero más despacio), y crear, editar o desactivar a un dueño. Tampoco puede ascenderse a sí mismo.\n\n**Empleado/a**, por defecto, usa Caja, Productos, Proveedores y Gastos, y mantiene los costos de compra actualizados — pero no ve el margen de ganancia (en vez de Reportes tiene "Mi día", con su propio resumen de trabajo), no puede cambiar el precio de venta de un producto, y para archivar uno tiene que pedir autorización. Un dueño o un encargado puede ajustar cuáles de esas secciones ve cada empleado en particular.\n\nCuando un encargado autoriza algo, queda registrado con su nombre **y su rol**: la constancia dice que lo miró un encargado, no que lo miró un dueño.',
    palabrasClave: ['rol', 'permisos', 'empleada', 'gabriela', 'encargado', 'encargada', 'sandra', 'solo mira', 'socio'],
  },
  {
    id: 'crear-usuario',
    categoria: 'Usuarios y roles',
    pregunta: '¿Cómo doy de alta a alguien nuevo del equipo?',
    respuesta:
      'Solo un dueño puede hacerlo. En Ajustes → "Usuarios del equipo" → "+ Usuario nuevo", cargá su nombre, su mail y una contraseña inicial, y elegí el rol (Dueño/a o Empleado/a). Con eso ya puede entrar a la app desde cualquier dispositivo. Después esa persona puede cambiar su contraseña con "Olvidé mi contraseña" en la pantalla de inicio de sesión.',
    palabrasClave: ['alta', 'nuevo empleado', 'agregar usuario', 'sumar'],
    soloOwner: true,
  },
  {
    id: 'empleado-borrar-producto',
    categoria: 'Usuarios y roles',
    pregunta: 'Soy empleado/a, ¿por qué no puedo borrar un producto directamente?',
    respuesta:
      'Porque en vez de borrarse, un producto se "archiva" (deja de verse en el catálogo y en Caja, pero su historial de ventas y ediciones queda guardado para siempre). Un empleado puede pedir que se archive tocando "Solicitar archivado": eso le manda un aviso a los dueños en el mate 🧉 de arriba, y cuando lo autorizan recién ahí se archiva. Es a propósito, para que nada se pierda por error.',
    palabrasClave: ['no puedo borrar', 'solicitar', 'autorizacion'],
  },
  {
    id: 'olvide-contrasena',
    categoria: 'Usuarios y roles',
    pregunta: 'Me olvidé mi contraseña, ¿qué hago?',
    respuesta:
      'En la pantalla de inicio de sesión, escribí tu mail y tocá "Olvidé mi contraseña". Te va a llegar un mail para elegir una nueva. Si ese mail no lo revisás seguido, pedile a un dueño que te ayude.',
    palabrasClave: ['recuperar', 'reset', 'no puedo entrar'],
  },
  {
    id: 'desactivar-usuario',
    categoria: 'Usuarios y roles',
    pregunta: '¿Cómo le saco el acceso a alguien del equipo?',
    respuesta:
      'Un dueño puede hacerlo desde Ajustes → "Usuarios del equipo", tocando "Desactivar" al lado de esa persona. Si estaba usando la app en ese momento, se le cierra la sesión sola y no puede volver a entrar hasta que un dueño la reactive con el mismo botón. No borra nada de lo que esa persona cargó: solo le corta el acceso.\n\nMientras está desactivada, la app no le muestra ni le baja nada del negocio: entra directo a la pantalla «Acceso desactivado». Lo mismo una cuenta que nadie dio de alta en el equipo: ve «Cuenta sin perfil asignado» y nada más.',
    palabrasClave: ['desactivar', 'sacar acceso', 'echar', 'baja', 'bloquear', 'sin perfil', 'seguridad'],
    soloOwner: true,
  },
  {
    id: 'personalizar-secciones-empleado',
    categoria: 'Usuarios y roles',
    pregunta: '¿Puedo elegir qué secciones ve cada empleado?',
    respuesta:
      'Sí. En Ajustes → "Usuarios del equipo", al lado de cada empleado/a hay un botón "Qué ve": ahí podés tildar o destildar Caja, Productos, Proveedores, Gastos y Reportes, sección por sección y persona por persona. Por ejemplo, podés dejarle ver Reportes puntualmente a alguien de mucha confianza sin cambiarle el rol. Si no tocás nada, un empleado nuevo arranca viendo Caja, Productos, Proveedores y Gastos (lo de siempre), y sin Reportes.',
    palabrasClave: ['permisos', 'que ve', 'personalizar', 'secciones', 'ocultar', 'mostrar'],
    soloOwner: true,
  },

  // ---------- Historial de cambios ----------
  {
    id: 'historial-que-es',
    categoria: 'Historial de cambios',
    pregunta: '¿Queda registrado quién cambió cada cosa?',
    respuesta:
      'Sí, todo. Cada vez que alguien crea, edita, archiva o borra algo, la app guarda un renglón con quién lo hizo, su rol, cuándo, qué campo cambió, y el valor de antes y el de después.\n\nCubre productos, proveedores, turnos de caja (apertura, cierre y autorizaciones), ventas, gastos, compras y pagos a proveedores, y los usuarios del equipo.\n\nNo hay que activarlo ni acordarse de nada: se graba solo, siempre.',
    palabrasClave: ['historial', 'auditoria', 'quien cambio', 'registro', 'log', 'trazabilidad'],
    soloOwner: true,
  },
  {
    id: 'historial-ver',
    categoria: 'Historial de cambios',
    pregunta: '¿Dónde veo el historial y cómo busco un cambio?',
    respuesta:
      'Ajustes → "Historial de modificaciones".\n\nArriba hay un resumen: cuántos cambios hay, desde cuándo, cuántos hizo cada persona, y el detalle por campo (cuántos precios de venta, cuántos costos, etc.). Abajo está la lista, del más nuevo al más viejo.\n\nSe puede filtrar por persona, por tipo de dato (Productos, Turnos, Ventas…), por campo y por fechas. Por ejemplo: "qué tocó Sandra en los precios de venta la semana pasada" son tres filtros.',
    palabrasClave: ['historial', 'filtrar', 'buscar cambio', 'ajustes', 'quien edito'],
    soloOwner: true,
  },
  {
    id: 'historial-borrar',
    categoria: 'Historial de cambios',
    pregunta: '¿Se puede borrar o corregir el historial?',
    respuesta:
      'No, y es a propósito. Nadie puede editarlo ni borrarlo: ni un empleado, ni un encargado, ni vos. El servidor rechaza cualquier intento de modificar o borrar un renglón, venga de donde venga.\n\nUn historial que el jefe puede editar no sirve como constancia de nada. Si hay un renglón equivocado, lo que corresponde es agregar el cambio que corrige, no tapar el anterior: así queda la historia completa de lo que pasó.',
    palabrasClave: ['borrar historial', 'editar historial', 'inmutable', 'constancia'],
    soloOwner: true,
  },
  {
    id: 'historial-arranque',
    categoria: 'Historial de cambios',
    pregunta: '¿Por qué el historial no tiene nada anterior a octubre de 2026?',
    respuesta:
      'Porque antes de esa fecha no se estaba grabando. El historial existía en la app pero tenía un error y nunca guardó un solo renglón; se arregló el 11/10/2026.\n\nPara que eso quede claro y no parezca que alguien borró algo, el renglón más viejo de la lista dice "Acá arranca el historial" con esa fecha. De ahí en adelante está todo.',
    palabrasClave: ['historial vacio', 'desde cuando', 'arranque', 'antes'],
    soloOwner: true,
  },
  {
    id: 'historial-muchos-juntos',
    categoria: 'Historial de cambios',
    pregunta: 'Aparecen cientos de cambios de la misma persona en el mismo minuto, ¿qué pasó?',
    respuesta:
      'Casi siempre es una operación en bloque, no alguien editando a mano a toda velocidad. Dos pistas para distinguirlo: si el renglón tiene un motivo entre comillas («Aumento +8% a Fulano», «Limpieza de proveedores»), vino de ahí; y si dos campos distintos tienen exactamente la misma cantidad de cambios, es señal de que los cambió la misma operación.\n\nHay un caso particular que conviene conocer, porque pasó: el 14/10/2026 quedaron 1.506 cambios de productos a nombre de ventas@elclubdelmate.com, el día del primer ingreso de ese celular. No los hizo nadie. Era la primera sincronización del dispositivo bajando del servidor los costos y proveedores que ya existían, y un error de la app los anotó como si fueran ediciones a mano. Los datos de los productos nunca estuvieron mal; lo único equivocado era el historial. El error se arregló el 15/10 y no puede volver a pasar.\n\nEsos 1.506 renglones siguen ahí porque el historial no se borra (ni para arreglarlo). Al filtrar por fechas conviene saltear ese día.',
    palabrasClave: ['muchos cambios', 'bloque', '1506', 'sandra', 'sincronizacion', '14/10'],
    soloOwner: true,
  },
  // ---------- Caja ----------
  {
    id: 'abrir-turno',
    categoria: 'Caja',
    pregunta: '¿Cómo abro un turno?',
    respuesta:
      'Entrá a Caja, elegí la fecha (por defecto es hoy) y el turno (mañana o tarde). Si todavía no está abierto, la app te pide contar la caja: cargá cuántos billetes hay de cada denominación y listo, se calcula solo el total. Tocá "Abrir turno" y ya podés empezar a cargar ventas.\n\nEl turno ya viene elegido según la hora: antes de las 14 la mañana, después la tarde. Si la app quedó abierta de un día para el otro, a la mañana pasa sola al día de hoy. Si elegís el otro turno, te avisa en rojo y te pregunta antes de abrirlo.',
    palabrasClave: ['arqueo', 'apertura', 'empezar'],
    requiereSeccion: 'caja',
  },
  {
    id: 'turno-equivocado',
    categoria: 'Caja',
    pregunta: 'Abrí el turno de la tarde y era el de la mañana (o al revés), ¿cómo lo corrijo?',
    respuesta:
      'Si todavía no tiene ventas, no hace falta borrarlo: en Caja, con ese turno a la vista, tocá "Pasarlo a la mañana" (o "a la tarde"). Si la hora no coincide con el turno, la app ya te lo ofrece en un cartel rojo; si no, el botón está debajo de la caja inicial. Se lleva la caja inicial y los egresos que tenga, y queda en el historial.\n\nSi ya tiene ventas, ese botón no aparece: esas ventas son plata de un turno, y moverlas es otra decisión. Una venta suelta se pasa con "Pasar a…" en el renglón de la venta. Si hay que mover el turno entero con ventas, avisale a Emmanuel.\n\nSi en el otro horario ya hay un turno abierto ese día, tampoco se puede: serían dos turnos en el mismo lugar. Si uno sobra, se borra desde Ajustes → "Turnos del día".',
    palabrasClave: ['turno equivocado', 'tarde en vez de mañana', 'mañana en vez de tarde', 'cambiar turno', 'corregir turno'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cargar-venta',
    categoria: 'Caja',
    pregunta: '¿Cómo cargo una venta?',
    respuesta:
      'Con el turno abierto, en la pestaña "Ventas" escribí el código o el nombre del producto en el buscador. Elegí el que corresponda de la lista, revisá la cantidad y el precio (se completa solo con el precio de venta cargado), elegí el medio de pago, y tocá "Agregar". La venta queda en la lista de abajo, y los totales de arriba se actualizan solos.\n\nEl buscador muestra primero el código exacto, después los códigos que empiezan con lo que escribiste y después los nombres que empiezan igual. Con el código exacto escrito, Enter lo elige sin tocar la lista. Responde al instante aunque el catálogo tenga más de mil productos.\n\nEn la compu se cobra distinto: todo desde el ticket, en tres columnas. Ver «¿Cómo se cobra en la compu?».',
    palabrasClave: ['vender', 'buscar producto', 'cobrar', 'buscador lento', 'tarda en buscar'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cambio-de-producto',
    categoria: 'Caja',
    pregunta: 'Un cliente quiere cambiar un producto por otro, ¿cómo lo cargo?',
    respuesta:
      'En Caja, pestaña "Ventas", tocá "↔ Cambio". Arriba elegí lo que trae el cliente (el precio viene completo con el de venta: si se lo vendieron a otro precio, corregilo) y abajo lo que se lleva. La app calcula la diferencia: "El cliente paga $…" o "Le devolvés $…". Elegí cómo paga o cómo se la devolvés y tocá "Registrar cambio".\n\nQué pasa al registrarlo:\n• El stock de lo que vuelve sube y el de lo que se lleva baja.\n• En la caja del turno solo se mueve la diferencia. Si le devolvés plata en efectivo, sale del cajón y el efectivo esperado al cierre baja solo: no hace falta cargar un egreso.\n• En la lista del turno se ve en una sola línea, marcada «CAMBIO»: qué volvió, qué se llevó, y cuánto pagó el cliente o cuánto se le devolvió, con el medio de pago. En la cantidad de ventas del turno y en Reportes cuenta como una operación, no como dos.\n\nDurante 30 segundos podés deshacerlo. Después, «Borrar» en esa línea borra el cambio entero.\n\nNo hace falta usar productos comodín como «DIF – Diferencia por cambio»: con esto se sabe qué salió, qué volvió y cuánto se ganó.',
    palabrasClave: ['cambio', 'cambiar producto', 'devolucion', 'diferencia', 'devuelve', 'DIF'],
    requiereSeccion: 'caja',
  },
  {
    id: 'ticket-varios-productos',
    categoria: 'Caja',
    pregunta: 'Un cliente se lleva varios productos, o paga una parte en efectivo y otra con tarjeta, ¿cómo lo cargo?',
    respuesta:
      'En Caja, pestaña "Ventas", tocá "🧾 Varios productos". Buscá cada producto: cada uno que elijas se suma al ticket (si elegís el mismo dos veces, suma uno a la cantidad). En cada renglón podés corregir la cantidad y el precio, o tocar «Sacar». Si ya habías elegido un producto en la venta común, «+ Se lleva otro producto» lo pasa al ticket.\n\nAbajo, en «Cómo paga», el monto se completa solo con el total. Si paga con dos medios: escribí lo del primero (por ejemplo, $ 30.000 en efectivo), tocá «+ Otro medio de pago» y el segundo se completa con lo que falta (con el descuento de su medio: ver la pregunta del descuento por medio de pago). Con tarjeta de crédito elegí la tarjeta y el plan (ver la pregunta de Consumax y Club del Este). Si paga en efectivo, en «Paga con» ponés con cuánto paga y te dice el vuelto.\n\nTocá «Registrar ticket». En «Ventas del turno» se ve marcado «TICKET», con un renglón por producto (el código, cuántos, a cuánto y el subtotal), el recargo de la tarjeta aparte y cómo se pagó. Si al final era un solo producto pagado con un solo medio y sin recargo, queda como una venta común, sin la marca. Cuenta como una operación. El stock baja de cada producto, y el efectivo y el banco del turno suman cada parte por su medio.\n\nDurante 30 segundos se puede deshacer. Después, «Borrar» o «Pasar a mañana/tarde» en esa línea hacen todo el ticket junto: no se puede borrar o mover un solo producto de un ticket.',
    palabrasClave: ['ticket', 'varios productos', 'carrito', 'cliente', 'pago mixto', 'dos medios', 'parte efectivo', 'parte tarjeta', 'vuelto'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cobrar-en-la-compu',
    categoria: 'Caja',
    pregunta: '¿Cómo se cobra en la compu?',
    respuesta:
      'En la compu, la Caja se arma en tres columnas y todo se cobra desde el ticket.\n\nA la izquierda, «Buscar producto»: escribí el código o el nombre. Cada producto que elegís se suma al ticket.\n\nEn el medio, el ticket: con − y + cambiás la cantidad, y el precio se puede corregir ahí mismo. «Sacar» lo quita.\n\nA la derecha, el cobro: el medio de pago, con la tarjeta y el plan si es crédito, «+ Otro medio de pago» si paga con dos, y «Paga con» para el vuelto. Abajo está el total, con el recargo si lo hay. «Registrar» lo guarda y deja el ticket vacío para el próximo cliente; «Vaciar el ticket» lo descarta sin guardar.\n\nSi es un solo producto pagado con un solo medio y sin recargo, queda como una venta común, igual que en el celular. Si son varios productos, o dos medios, o una tarjeta con recargo, queda como ticket.\n\nPara un cambio de producto, el botón «Cambio de producto» está arriba de la búsqueda. Abajo, las ventas del turno se ven en una tabla, con «Pasar a mañana/tarde» y «Borrar». Lo último que registraste se puede deshacer durante 30 segundos.\n\nMás abajo está «Lo más vendido de la semana»: los seis que más salieron en los últimos siete días. Tocar uno lo suma al ticket de arriba, igual que elegirlo en el buscador, y la pantalla vuelve al ticket. Desde el 17/12 está ahí, y no en la columna de búsqueda, para que arriba quede lo de la caja y lo que se va vendiendo.',
    palabrasClave: ['compu', 'computadora', 'tres columnas', 'lo mas vendido', 'cobro', 'registrar', 'vaciar ticket', 'tabla de ventas'],
    requiereSeccion: 'caja',
  },
  {
    id: 'horas-am-pm',
    categoria: 'Caja',
    pregunta: '¿Por qué algunas ventas dicen «06:41 p. m.» y otras «18:41»?',
    respuesta:
      'Hasta el 30/11 la app guardaba la hora como la mostraba el aparato, y muchos la mostraban con «a. m.» y «p. m.». Desde el 1/12 se guarda siempre en 24 horas («18:41»). Las ventas de antes quedan como se guardaron, y la app las ordena bien igual.',
    palabrasClave: ['hora', 'p. m.', 'a. m.', '24 horas', 'pm', 'am'],
    requiereSeccion: 'caja',
  },
  {
    id: 'tarjeta-con-recargo',
    categoria: 'Caja',
    pregunta: 'Me pagan con Consumax o Club del Este, ¿cómo cobro el recargo?',
    respuesta:
      'Al elegir CREDITO como medio de pago, la app pide «Tarjeta y plan»: la lista que se cargó en Ajustes → «Tarjetas y planes», cada uno con su recargo (por ejemplo, Consumax o Club del Este en 1 o en 3 pagos). Hay que elegirla en cada venta con crédito, así no se olvida un recargo ni queda puesto el del cliente anterior. Con débito no hay que elegir nada.\n\nCon recargo, la app te dice cuánto es y cuánto cobrar en el posnet: por ejemplo, con un plan de 15 % de recargo, un mate de $ 40.000 es «Recargo 15 %: $ 6.000. En el posnet cobrá $ 46.000». El botón dice el total con recargo.\n\nEl recargo queda como un renglón más del ticket («Recargo Consumax 3 pagos»), así lo vendido suma lo que se cobró y el banco del turno da con lo que pasó por el posnet. No aparece en los productos más vendidos.',
    palabrasClave: ['consumax', 'club del este', 'recargo', 'cuotas', '3 pagos', 'tarjeta local', 'posnet', 'credito', 'plan'],
    requiereSeccion: 'caja',
  },
  {
    id: 'liquidacion-poner',
    categoria: 'Productos',
    pregunta: '¿Cómo pongo un producto en liquidación?',
    respuesta:
      'En Productos, abrí el producto y tocá «Editar». Abajo del precio está la tarjeta «Liquidación»: escribí el precio de liquidación y, si querés, hasta qué día vale. Guardá.\n\nMientras vale:\n• La Caja cobra ese precio y lo muestra con el cartel «LIQUIDACIÓN» y el precio de lista tachado, en el buscador, en lo más vendido y en la consulta de precios.\n• Cada venta queda marcada como liquidación, con el precio de lista de ese día. En Reportes, abajo de las ventas totales, dice cuánto se vendió en liquidación y cuánto más hubiera sido al precio de lista, para que el margen se entienda.\n• El producto no aparece como «precio atrasado».\n• En Productos, el botón «🏷️ En liquidación» muestra solo esos.\n\nEl precio de liquidación tiene que ser menor que el de lista. Al pasar la fecha de fin vuelve solo al precio de lista: no hace falta acordarse de sacarlo. Para terminarla antes, «Sacar la liquidación» y guardar.\n\nLa pone, la cambia y la saca solo quien está al mando, igual que el precio de venta: lo controla también el servidor. Las empleadas ven el cartel y venden a ese precio, pero no pueden tocarla.',
    palabrasClave: ['liquidacion', 'oferta', 'rebaja', 'descuento', 'precio especial', 'saldo', 'promocion', 'tachado'],
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'liquidacion-caja',
    categoria: 'Caja',
    pregunta: '¿Qué quiere decir «LIQUIDACIÓN» al lado de un precio?',
    respuesta:
      'Que ese producto está en liquidación: se vende a un precio más bajo que el de lista por un tiempo. El primer precio es el que se cobra; el tachado es el de lista.\n\nAl elegirlo en la Caja, el precio ya viene puesto con el de liquidación, y la venta queda marcada con el cartel «LIQUIDACIÓN» en «Ventas del turno». No hay que hacer nada más.\n\nLa liquidación la pone y la saca quien está al mando. Cuando termina, el producto vuelve solo a su precio de lista.',
    palabrasClave: ['liquidacion', 'oferta', 'tachado', 'precio rebajado', 'descuento'],
    requiereSeccion: 'caja',
  },
  {
    id: 'recargos-tarjeta-config',
    categoria: 'Caja',
    pregunta: '¿De dónde salen los recargos de las tarjetas y cómo se cambian?',
    respuesta:
      'Los carga quien está al mando en Ajustes → «Tarjetas y planes». Cada renglón es un plan: la tarjeta, el plan (por ejemplo «3 pagos»), si es débito o crédito, las cuotas y el recargo que paga el cliente. Con «+ Plan» se agrega uno; destildando «Activo» deja de ofrecerse en la Caja. Hasta que se guarde una lista, valen los que pasó Emmanuel el 06/11.\n\nAdemás se puede cargar lo que se queda la procesadora (en porcentaje), en cuántos días acredita y en qué cuenta. Con eso, Caja grande → «Tarjetas a cobrar» muestra cuánto entra y qué día, por cuenta, ya descontado lo de la procesadora. Los cobros de planes sin esos datos no entran ahí. Con lo de la procesadora cargado, la columna «Mínimo %» dice el recargo que hace falta para no perder (ver «¿Por qué con el recargo de un plan el local cobra menos que el precio de lista?»).\n\nAl tocar «Guardar los planes», la Caja cobra con la lista nueva en todos los aparatos. Lo que ya se cobró no cambia: cada venta guardó cómo se cobró.\n\nOjo legal: la ley de tarjetas de crédito (25.065) pide no cobrar distinto con tarjeta de crédito que en efectivo. Cómo se presenta el recargo (como recargo, o como precio de lista con descuento en efectivo) conviene definirlo con el contador. La app solo registra lo que se cobró.',
    palabrasClave: ['recargo', 'porcentaje', 'consumax', 'club del este', 'ley', '25065', 'contador', 'tarjeta', 'plan', 'procesadora', 'comision', 'acreditacion', 'tarjetas a cobrar', 'agregar plan'],
    soloOwner: true,
  },
  {
    id: 'recargo-minimo-tarjeta',
    categoria: 'Caja',
    pregunta: '¿Por qué con el recargo de un plan el local cobra menos que el precio de lista?',
    respuesta:
      'Porque el recargo se calcula sobre el precio, pero la procesadora se queda su parte del total, recargo incluido. Por ejemplo, con 10 % de recargo y una procesadora que se queda el 10 %: el cliente paga $ 110, la procesadora se queda $ 11 y al local le entran $ 99, menos que los $ 100 del precio.\n\nPor eso, en Ajustes → «Tarjetas y planes», cuando un plan tiene cargado lo que se queda la procesadora, la columna «Mínimo %» dice el recargo que lo cubre: lo de la procesadora dividido lo que queda (en el ejemplo, 10 ÷ 90 = 11,2 %, redondeado para arriba). Si el recargo cargado es menor, el mínimo sale en rojo y abajo de la tabla un aviso dice cuánto le entra al local de cada $ 100 y cuál tendría que ser el recargo.\n\nSolo avisa: no cambia el recargo ni lo que ya se cobró. Si conviene subirlo, lo cambia quien está al mando ahí mismo y toca «Guardar los planes».\n\nLos planes sin recargo (el débito, las bancarias) no son un error: abajo de la tabla dice que lo de la procesadora lo pone el local.\n\nEl plazo también cuesta: el mínimo cubre solo lo que se queda la procesadora. La plata que acredita semanas después vale menos que la de hoy, por la inflación y porque mientras tanto hay que pagar con otra plata. Si un plan tarda mucho en acreditar, conviene que el recargo quede un poco arriba del mínimo.',
    palabrasClave: ['recargo minimo', 'perdemos', 'perder', 'procesadora', 'comision', 'acreditacion', 'tarjeta', 'cuotas', 'plazo'],
    soloOwner: true,
  },
  {
    id: 'corregir-apertura',
    categoria: 'Caja',
    pregunta: 'Abrí la caja con un monto equivocado, ¿cómo lo corrijo?',
    respuesta:
      'Mientras el turno está abierto, en la Caja, abajo de «Caja inicial», tocá «✎ Corregir la apertura». Aparece el conteo con el que se abrió: corregí los billetes, escribí por qué (es obligatorio) y tocá «Guardar la apertura con…». El efectivo que tiene que haber en el cajón se acomoda solo y queda en el historial, con el monto de antes, el de ahora y el motivo.\n\nPara ayudarte a ver el error, arriba dice con cuánto cerró el turno anterior y cuánto de más o de menos tiene la apertura comparada con eso.\n\nQuien atiende la puede corregir mientras el turno no tenga ventas ni egresos; después, la corrige quien está al mando. Con el turno ya cerrado no se corrige desde acá: va por el pedido de cierre.',
    palabrasClave: ['caja inicial', 'apertura', 'abri mal', 'conteo', 'me equivoque al abrir', 'corregir apertura', 'monto equivocado'],
    requiereSeccion: 'caja',
  },
  {
    id: 'orden-ventas-del-turno',
    categoria: 'Caja',
    pregunta: '¿En qué orden aparecen las ventas en «Ventas del turno»?',
    respuesta:
      'Por hora, la más nueva arriba, en el celular y en la compu, para todos igual. Un ticket o un cambio va con la hora de su primer producto. Si dos ventas tienen la misma hora, arriba va la que se cargó después.\n\nPara controlar contra el cuaderno, leé la lista de abajo para arriba: así queda de la primera venta del turno a la última.',
    palabrasClave: ['orden', 'desordenado', 'hora', 'ventas del turno', 'cuaderno', 'mezcladas'],
    requiereSeccion: 'caja',
  },
  {
    id: 'deshacer-venta',
    categoria: 'Caja',
    pregunta: 'Cargué mal una venta, ¿cómo la saco?',
    respuesta:
      'Si te diste cuenta enseguida: después de tocar "Agregar" aparece arriba "Cargada: …" con un botón "Deshacer" que cuenta 30 segundos. Tocándolo, la venta se borra y el stock vuelve, sin preguntar nada más. Después la cargás bien.\n\nSi ya pasó ese tiempo: en "Ventas del turno", tocá "Borrar" en el renglón de esa venta. Te pide confirmar.\n\nEn los dos casos queda anotado en el historial con tu nombre, y la venta borrada no vuelve a aparecer aunque otro celular la tuviera guardada.\n\nUn ticket con varios productos, o una venta con recargo de tarjeta, se deshace o se borra entero.\n\nSi lo único mal es cómo se pagó (el medio, el monto de cada medio o la cuenta), no hace falta borrarla: quien está al mando lo cambia con «✎ Cómo se pagó».',
    palabrasClave: ['deshacer', 'venta equivocada', 'borrar venta', 'me equivoque', 'sacar venta'],
    requiereSeccion: 'caja',
  },
  {
    id: 'ventas-sin-codigo-resolver',
    categoria: 'Productos',
    pregunta: 'Se vendió algo sin código, ¿cómo lo arreglo después?',
    respuesta:
      'En Productos, cuando hay ventas sin código aparece arriba un aviso con «Ver y resolver». También está en Ajustes → «Ventas sin código».\n\nAhí está cada venta que se cargó con «Vender igual, sin código» desde septiembre. Tocá «Asignar a un producto», buscá cuál era y confirmá. La venta pasa a tener el código, el nombre y el costo de ese producto, y si el producto lleva stock, se descuenta. Lo cobrado no cambia, y queda en el historial lo que decía antes.\n\nSi el producto no existe, dalo de alta primero en Productos y después asignalo.\n\nAbajo se ven los productos comodín que tienen ventas (sin proveedor, costo ni precio, como «SALDOS – DE TODO»). Esas ventas no se tocan desde ahí: qué hacer con ellas lo decide Emmanuel.',
    palabrasClave: ['sin codigo', 'asignar venta', 'venta suelta', 'comodin', 'saldos', 'resolver'],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'vender-sin-catalogo',
    categoria: 'Caja',
    pregunta: 'El producto no aparece en el buscador, ¿puedo venderlo igual?',
    respuesta:
      'Sí. Escribí el nombre en el buscador y, cuando diga "Sin resultados", tocá "Vender igual, sin código": queda registrado con ese nombre y el precio que le pongas a mano, y la venta suma normal a la caja del turno.\n\nSirve para no frenar la atención al cliente. Como no tiene código, esa venta no descuenta stock ni tiene costo cargado, así que va a figurar entre las "ventas sin costo" del mes. Cuando puedas, cargá el producto en Productos para que la próxima vez aparezca completo.\n\nEl nombre tiene que decir qué es: «bombilla de madera», «termo 1 litro». Con «saldos», «varios», «de todo» o «dif» la app no deja, porque después nadie puede saber qué salió. Tampoco uses productos comodín como «SALDOS – DE TODO»: en el buscador aparecen marcados en rojo.\n\nPara un cambio de producto no uses esto: está «↔ Cambio».',
    palabrasClave: ['no aparece', 'sin codigo', 'no esta en el catalogo', 'venta suelta', 'vender igual'],
    requiereSeccion: 'caja',
  },
  {
    id: 'producto-sin-codigo',
    categoria: 'Caja',
    pregunta: '¿Qué hago si no encuentro el código de un producto?',
    respuesta:
      'Buscalo por nombre en vez de por código: el buscador encuentra igual escribiendo parte de la descripción. Si el producto todavía no está cargado en el catálogo, lo mejor es agregarlo primero desde Productos → "+ Producto nuevo", y recién ahí volver a Caja para venderlo. Así queda con su código, su costo y se puede calcular bien el margen.',
    palabrasClave: ['no aparece', 'no encuentro', 'nuevo producto'],
    requiereSeccion: 'caja',
  },
  {
    id: 'egreso-caja',
    categoria: 'Caja',
    pregunta: '¿Cómo registro un gasto chico durante el turno?',
    respuesta:
      'En Caja, pestaña "Egresos" → elegí "Gasto pagado con la caja" → escribí el concepto (ej: flete, café), el monto y la categoría → "Registrar egreso". Se descuenta solo del efectivo esperado en la caja al momento de cerrar.\n\nLa categoría importa: según cuál elijas, la app lo cuenta como gasto fijo o variable, y eso cambia dónde entra en el reporte del mes. Abajo del selector te dice cuál de los dos va a ser. Un sueldo pagado de la caja del turno es un gasto fijo igual, aunque no salga de la caja grande.',
    palabrasClave: ['flete', 'gasto chico', 'plata que sale'],
    requiereSeccion: 'caja',
  },
  {
    id: 'retiro-de-sueldo',
    categoria: 'Caja',
    pregunta: '¿Cómo anoto un sueldo, un adelanto o un retiro que sale de la caja?',
    respuesta:
      'En Caja, pestaña "Egresos" → "Gasto pagado con la caja" → escribí el concepto y el monto.\n\nSi el concepto nombra a alguien del equipo —por su nombre o por como le dicen— o dice «sueldo», «adelanto» o «semana», la app pregunta «¿Es el sueldo de …?». Con «Sí, cargarlo así» deja puestas la categoría SUELDOS y la persona. Si no era, tocá «No».\n\nTambién se puede a mano: en Categoría elegí SUELDOS y en «¿De quién es el sueldo?», la persona. Si el retiro es tuyo y entraste con tu usuario, tu nombre ya viene elegido. Si no escribís un concepto, queda como «Sueldo de …».\n\nSi el que retira es un dueño es igual, con la categoría RETIRO SOCIOS: aparece «¿De quién es el retiro?».\n\nSe descuenta del efectivo esperado al cerrar, como cualquier egreso. Decir de quién es lo que permite saber cuánto lleva cobrado cada uno en el mes y cuánto le falta, cobre por semana o por mes.\n\nSi no salió del cajón porque se le transfirió, mirá «Pagué algo por transferencia (Mercado Pago, el banco), ¿dónde lo cargo?».',
    palabrasClave: ['sueldo', 'adelanto', 'retiro', 'retirar', 'cobrar', 'de quien es', 'semanal', 'semana', 'retiro socios', 'dueño'],
    requiereSeccion: 'caja',
  },
  {
    id: 'pago-por-transferencia',
    categoria: 'Caja',
    pregunta: 'Pagué algo por transferencia (Mercado Pago, el banco), ¿dónde lo cargo?',
    respuesta:
      'En Caja, pestaña "Egresos" → en Motivo elegí "Pago por transferencia" → en «¿De qué cuenta salió?» elegí la cuenta → concepto, monto y categoría → "Registrar pago por transferencia".\n\nNo sale del cajón, así que el cierre no lo descuenta: el efectivo esperado queda igual. En la lista de egresos del turno aparece aparte, abajo de lo del cajón, como «Por transferencia · Mercado Pago».\n\nSi es un sueldo, elegí la categoría SUELDOS y de quién es, igual que con un retiro del cajón: cuenta en lo que lleva cobrado esa persona. Por ejemplo, la semana de alguien del equipo que se le transfirió porque en el cajón no había plata.\n\nQueda como gasto de esa cuenta, lo mismo que cargarlo en Gastos eligiendo la cuenta: no lo cargues en los dos lados. Si ese día ya hay un pago igual desde esa cuenta, la app pregunta antes de guardar.\n\nSe ofrecen las cuentas activas que no son efectivo. Si falta una, la agrega quien está al mando en Ajustes → «Cuentas del negocio».',
    palabrasClave: ['transferencia', 'transferí', 'mercado pago', 'santander', 'macro', 'banco', 'no sale del cajon', 'egreso', 'sueldo transferido', 'cuenta'],
    requiereSeccion: 'caja',
  },
  {
    id: 'caja-grande',
    categoria: 'Caja',
    pregunta: '¿Qué es "pasar a caja grande"?',
    respuesta:
      'Es cuando se saca efectivo de la caja del turno para guardarlo en la caja fuerte o caja grande del local (no es un gasto, es plata que cambia de lugar). Se carga igual que un egreso, pero eligiendo "Pase a caja grande" en vez de "Gasto pagado con la caja".',
    palabrasClave: ['caja fuerte', 'guardar plata'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cerrar-turno',
    categoria: 'Caja',
    pregunta: '¿Cómo cierro la caja?',
    respuesta:
      'En la pestaña "Cierre", contá los billetes que quedan en la caja (igual que en la apertura). La app compara ese total contra lo que "debería haber" (caja inicial + efectivo vendido − egresos − pases a caja grande) y te muestra la diferencia. Tocá "Cerrar turno" para confirmar.',
    palabrasClave: ['arqueo de cierre', 'terminar turno'],
    requiereSeccion: 'caja',
  },
  {
    id: 'diferencia-caja',
    categoria: 'Caja',
    pregunta: '¿Qué es la "diferencia de caja"?',
    respuesta:
      'Es la resta entre lo que se contó al cerrar y lo que la app calcula que debería haber, según la plata con la que se abrió más lo vendido en efectivo, menos lo que salió. Si da positiva, sobra plata (puede haber una venta sin cargar). Si da negativa, falta plata (puede haber un egreso sin registrar).',
    palabrasClave: ['falta plata', 'sobra plata', 'no cierra'],
    requiereSeccion: 'caja',
  },
  {
    id: 'reabrir-turno',
    categoria: 'Caja',
    pregunta: 'Cerré el turno por error, ¿puedo volver a abrirlo?',
    respuesta:
      'Sí. En la pestaña "Cierre" de ese turno va a aparecer un botón "Reabrir turno". Al reabrirlo podés seguir cargando ventas o egresos normalmente, y cerrarlo de nuevo cuando termines.',
    palabrasClave: ['error', 'deshacer', 'volver a abrir'],
    requiereSeccion: 'caja',
  },
  {
    id: 'medios-pago',
    categoria: 'Caja',
    pregunta: '¿Por qué hay que elegir el medio de pago en cada venta?',
    respuesta:
      'Porque el efectivo es lo único que hay que contar físicamente al cerrar la caja: las ventas con tarjeta, transferencia o QR no pasan por la caja, van directo al banco. Separarlos hace que el arqueo cierre bien y que el reporte muestre cuánto entró por cada medio.',
    palabrasClave: ['tarjeta', 'transferencia', 'qr', 'debito', 'credito'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cuenta-del-qr',
    categoria: 'Caja',
    pregunta: 'Cobro con QR o transferencia, ¿qué cuenta elijo?',
    respuesta:
      'La cuenta donde entra la plata. Al elegir QR o transferencia aparece «¿A qué cuenta entra?», con la de siempre ya elegida. Si el cliente pagó con otro QR o transfirió a otra cuenta (por ejemplo, el posnet del Banco Macro), elegí esa antes de registrar.\n\nEn un ticket pagado con más de un medio, cada QR o transferencia tiene su propia cuenta.\n\nDespués de cada venta vuelve a quedar elegida la de siempre, para que no quede puesta la del cliente anterior.\n\nEn «Ventas del turno» cada cobro muestra su cuenta, por ejemplo «QR · Mercado Pago». Si quedó una equivocada, avisale a quien está al mando: la corrige desde ahí.',
    palabrasClave: ['qr', 'transferencia', 'cuenta', 'macro', 'mercado pago', 'santander', 'posnet', 'banco', 'a que cuenta'],
    requiereSeccion: 'caja',
  },
  {
    id: 'corregir-cuenta-cobro',
    categoria: 'Caja',
    pregunta: 'Un QR o una transferencia quedó en la cuenta equivocada, ¿cómo lo corrijo?',
    respuesta:
      'En la Caja, en «Ventas del turno», tocá el cobro (por ejemplo «QR · Mercado Pago ✎») y elegí la cuenta correcta. Se guarda en el momento.\n\nEn un ticket se corrige ese cobro en todos sus productos; el efectivo, las tarjetas y los montos no se tocan. Sirve también con el turno cerrado: el arqueo no cambia, porque no es efectivo.\n\nQueda en el historial, con las dos cuentas, y Caja grande → «Caja virtual» lo pasa a la fila de la cuenta nueva.\n\nLo corrige quien está al mando; quien atiende ve la cuenta pero no la puede cambiar.',
    palabrasClave: ['corregir cuenta', 'cuenta equivocada', 'qr', 'transferencia', 'macro', 'mercado pago', 'cambiar cuenta'],
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'cambiar-como-se-pago',
    categoria: 'Caja',
    pregunta: 'Una venta quedó con el medio de pago equivocado, ¿cómo lo cambio sin borrarla?',
    respuesta:
      'En la Caja, en «Ventas del turno», tocá «✎ Cómo se pagó» en esa venta o ese ticket. Aparecen los medios con sus montos, como al cobrar: cambiá el medio (por ejemplo de EFECTIVO a TRANSFERENCIA), la cuenta de un QR o una transferencia, o el plan de una tarjeta; con «+ Otro medio» lo partís en dos. Los medios tienen que sumar lo mismo que la venta: el total y los productos no cambian. Tocá «Guardar cómo se pagó».\n\nEn un ticket se cambia en todos sus productos juntos. Queda en el historial con cómo estaba y cómo quedó.\n\nLa caja se acomoda sola: el efectivo que tiene que haber en el cajón y la caja virtual salen de lo que dice cada cobro.\n\nCon el turno ya cerrado también se puede. Si el cambio mueve efectivo, antes de guardar avisa cuánto cambia lo que tenía que haber en el cajón y cómo queda la diferencia del cierre.\n\nLo que tiene recargo de tarjeta no se cambia así, porque el recargo es otro renglón y cambia el total: se borra y se carga de nuevo. Lo hace quien está al mando; si atendés vos, avisale.',
    palabrasClave: ['medio de pago equivocado', 'cambiar medio', 'editar venta', 'lapiz', 'efectivo', 'transferencia', 'corregir venta', 'forma de pago'],
    soloOwner: true,
    requiereSeccion: 'caja',
  },

  {
    id: 'vender-saldo-generico',
    categoria: 'Caja',
    pregunta: 'Vendo algo de «SALDOS – DE TODO» o un producto viejo sin código propio, ¿qué pongo?',
    respuesta:
      'Elegí el producto genérico como siempre (por ejemplo «SALDOS – DE TODO»). Desde el 06/11, Caja te pide «¿Qué salió?»: escribí qué se vendió, por ejemplo «bombilla de alpaca», y el precio. Sin eso no deja agregar la venta, y «saldos» o «varios» no alcanzan, porque no dicen qué salió.\n\nLa venta queda guardada con el código del genérico y con lo que escribiste, así después se sabe qué se vendió como saldo. Lo que se escribió otras veces aparece como sugerencia.\n\nLos productos sin proveedor, sin costo y sin precio (los comodines) lo piden solos. Cualquier otro producto se puede marcar en Productos, al editarlo, con «Producto genérico: pide qué salió al venderlo».',
    palabrasClave: ['saldo', 'saldos', 'de todo', 'generico', 'comodin', 'producto viejo', 'que salio', 'descripcion'],
    requiereSeccion: 'caja',
  },
  {
    id: 'ruedita-numeros',
    categoria: 'Caja',
    pregunta: 'Cargué la cantidad de billetes, bajé en la pantalla con la ruedita y el número cambió o quedó en cero. ¿Qué pasó?',
    respuesta:
      'Era un problema de la compu: un campo de número con el cursor adentro cambia su valor si se gira la ruedita del mouse (o se desliza en el panel táctil) encima. Así un conteo podía quedar distinto, o en cero, sin que nadie lo viera.\n\nDesde la versión del 06/11 no pasa más: si girás la ruedita sobre un número, el número queda como estaba y la pantalla baja. Vale para todos los números de la app, no solo para el conteo.\n\nSi tenés una diferencia de caja de antes y sospechás que fue esto, decíselo a Emmanuel cuando le dé el visto bueno.',
    palabrasClave: ['ruedita', 'scroll', 'mouse', 'se borro el numero', 'quedo en cero', 'conteo', 'billetes', 'cambio solo'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cierre-con-diferencia',
    categoria: 'Caja',
    pregunta: 'La caja no me da justa al cerrar, ¿qué hago?',
    respuesta:
      'Cerrá igual. El turno nunca se frena esperando que alguien te autorice: contás la plata que hay de verdad, la app te muestra la diferencia y cerrás.\n\nDesde el 06/11 se cuenta primero y se ve después: mientras contás, la app no muestra cuánto debería haber. Cuando terminás, tocás «Ya conté: ver cómo da». Así el conteo no se acomoda a lo esperado. Si después recontás y cambia, el dueño ve los dos números.\n\nSi la diferencia es de $ 2.000 o más, la app te pide recontar los billetes grandes antes de cerrar. Y si encuentra algo del turno por el mismo monto, te lo muestra como pista: por ejemplo, una venta de ese monto cargada en efectivo que quizás fue por transferencia, o un egreso que quizás no salió del cajón. Si era eso, corregilo antes de cerrar.\n\nCuando la caja no da justa, elegís a qué se debe —error de conteo, vuelto mal dado, venta mal cargada, egreso sin cargar, pase a caja grande sin cargar, o «No sé»— y podés escribir lo que te acordés. Eso le llega al dueño junto con la diferencia.\n\nDespués el dueño lo mira y le da el visto bueno. Vos no tenés que hacer nada más: el aviso le llega solo, no hace falta que le escribas.\n\nSi volvés a ese turno, abajo de la diferencia dice cómo quedó: "Queda esperando el visto bueno del dueño" mientras nadie lo miró, y después el nombre de quién lo dio, cuándo, y lo que haya comentado.',
    palabrasClave: ['diferencia', 'no cierra', 'falta plata', 'sobra plata', 'cierre'],
    requiereSeccion: 'caja',
  },
  {
    id: 'turno-cerrado-sin-querer',
    categoria: 'Caja',
    pregunta: 'Cerré el turno y me falta cargar algo, ¿qué hago?',
    respuesta:
      'Reabrilo. En la pestaña "Cierre", abajo de todo, está el botón "Reabrir turno". Cargá lo que falte y volvé a cerrarlo como siempre.\n\nSi estás en Ventas o en Egresos y no te aparece nada para cargar, es por eso: el turno está cerrado. Ahí mismo tenés un botón que te lleva directo a reabrirlo.\n\nReabrir no borra nada de lo que ya cargaste. Y si el turno cerrado tenía diferencia, al volver a cerrarlo la app te vuelve a preguntar, porque el número puede haber cambiado.\n\nOjo con una cosa: si el turno es de un día anterior, reabrirlo se puede, pero para volver a cerrarlo vas a necesitar la autorización del dueño.',
    palabrasClave: [
      'reabrir',
      'cerre sin querer',
      'me falta cargar',
      'turno cerrado',
      'no me deja cargar',
      'no aparece nada',
    ],
    requiereSeccion: 'caja',
  },
  {
    id: 'turno-que-no-es-el-de-ahora',
    categoria: 'Caja',
    pregunta: 'La Caja me dice que el turno «sigue abierto» y que no es el de ahora, ¿qué hago?',
    respuesta:
      'Aparece en rojo arriba del turno cuando el que está en pantalla no es el de ahora: es de otro día (por ejemplo, la PC quedó abierta desde ayer), o es la mañana y ya son las 16:30, cuando abre la tarde. Lo que se cargue ahí queda en ese turno, no en el de ahora.\n\nTenés dos botones: «Ir al turno de ahora» te lleva a la fecha y el turno de este momento; «Cerrar este turno» te lleva a su cierre, para contarlo y cerrarlo (si es de otro día, pide autorización, como siempre).\n\nSi el turno es de otro día, antes de la primera venta la app pregunta «¿Vas a cargar ventas de ese día?». Si estás pasando ventas viejas del cuaderno a propósito, tocá «Sí, cargar en ese día» y no vuelve a preguntar en ese turno.\n\nAdemás, cuando cambia el día la Caja vuelve sola a hoy, aunque hayas elegido otra fecha a mano, salvo que tengas algo a medio cargar.',
    palabrasClave: ['turno viejo', 'sigue abierto', 'otro dia', 'ayer', 'turno equivocado', 'no es el de ahora', 'manana abierta'],
    requiereSeccion: 'caja',
  },
  {
    id: 'cierre-olvidado',
    categoria: 'Caja',
    pregunta: 'Me olvidé de cerrar un turno, ¿lo puedo cerrar después?',
    respuesta:
      'Sí, pero lo tiene que autorizar un dueño. Eso es para un turno de otro día, o para la mañana cuando ya arrancó la tarde: el de hoy se cierra como siempre, aunque sea tarde a la noche.\n\nEntrá a Caja, elegí la fecha y el turno que quedó sin cerrar, andá a la pestaña "Cierre" y contá la plata como siempre. En vez de "Cerrar turno" te va a aparecer "Pedir autorización para cerrar".\n\nTe va a pedir que cuentes qué pasó. Escribilo aunque sea corto ("me olvidé de cerrar anoche"): es lo que el dueño lee para poder autorizarlo.\n\nEl conteo que hiciste queda guardado tal cual. Cuando el dueño autoriza desde su celular, el turno se cierra solo con esos billetes: no hay que volver a contar nada. Mientras tanto podés seguir trabajando y vendiendo normalmente, no te frena nada.\n\nSi el dueño no lo autoriza, te va a aparecer el motivo en esa misma pantalla y podés corregirlo y volver a pedirlo.',
    palabrasClave: [
      'olvide cerrar',
      'cerrar despues',
      'turno sin cerrar',
      'cierre tardio',
      'ayer',
      'autorizacion',
    ],
    requiereSeccion: 'caja',
  },
  {
    id: 'autorizar-cierre-tardio',
    categoria: 'Caja',
    pregunta: '¿Cómo autorizo un turno que quedó sin cerrar?',
    respuesta:
      'Cuando alguien pide cerrar un turno de otro día —o el de la mañana cuando ya arrancó la tarde—, el turno NO se cierra solo: te aparece arriba de todo en Caja, con la fecha, lo que contaron, lo que debería haber, la diferencia que quedaría y el motivo que escribieron.\n\nTenés dos botones. "Autorizar y cerrar" cierra el turno con ese conteo exacto y queda firmado por vos. "No autorizar" pide un motivo, que es lo que va a leer del otro lado para corregirlo, y deja el turno abierto.\n\nNo podés editar el conteo desde acá, a propósito: el pedido es la constancia de lo que se contó en su momento. Si hay algo mal, no lo autorices y explicá qué corregir.\n\nEs lo primero que reclama el Panel, porque mientras no lo resolvés hay alguien esperándote.',
    palabrasClave: [
      'autorizar cierre',
      'cierre tardio',
      'turno sin cerrar',
      'pedido de cierre',
      'correccion',
    ],
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'visto-bueno-cierre',
    categoria: 'Caja',
    pregunta: '¿Cómo autorizo una diferencia de caja?',
    respuesta:
      'Entrá a Caja: si hay cierres con diferencia sin revisar, aparecen arriba de todo con la fecha, el turno, cuánto faltó o sobró, quién cerró y lo que anotó esa persona.\n\nTocás "Visto bueno" y podés dejar un comentario. Eso NO cambia la diferencia —queda registrada como fue— sino que deja la constancia de que la miraste vos, con tu nombre y la fecha.\n\nSolo un dueño puede darlo. Un empleado no puede aprobarse su propia diferencia: si pudiera, el control no controlaría nada. Está bloqueado también del lado del servidor, no solo en la pantalla.\n\nMientras queden cierres sin revisar, el Panel te lo recuerda.\n\nNo hace falta que te lo pidan: cualquier cierre con diferencia entra solo en esa lista, aunque quien cerró no haya escrito nada. Y quien cerró el turno ve, desde su propio celular, que ya le diste el visto bueno.',
    palabrasClave: ['visto bueno', 'autorizar', 'diferencia de caja', 'aprobar cierre'],
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  // ---------- Productos ----------
  {
    id: 'consulta-precio-salon',
    categoria: 'Productos',
    pregunta: '¿Cómo busco un precio rápido con el cliente adelante?',
    respuesta:
      'Si el celular está en modo consulta, la app abre directo en el buscador con el teclado listo: escribís dos letras del nombre (o el código) y el precio aparece en grande, sin tener que buscar nada más en la pantalla.\n\nEs una pantalla aparte, pensada para eso: no tiene avisos arriba y no muestra el costo ni el margen, así que podés girar el celular hacia el cliente sin problema.\n\nSi necesitás hacer otra cosa, abajo de todo está "Ir al resto de la app". La próxima vez que abras la app volvés al buscador.',
    palabrasClave: ['consulta', 'salon', 'precio rapido', 'mostrador', 'cliente', 'vendedor'],
    requiereSeccion: 'productos',
  },
  {
    id: 'prender-modo-consulta',
    categoria: 'Productos',
    pregunta: '¿Cómo dejo el celular del salón en modo consulta de precios?',
    respuesta:
      'Ajustes → "Modo consulta de precios" → "Prender en este dispositivo".\n\nSe configura por dispositivo y no viaja a los demás: el celular del salón lo tiene prendido y el tuyo sigue abriendo en el Panel como siempre. Desde ahí mismo está "Probarlo" para ver cómo queda antes de dejarlo así.\n\nNo es un candado: desde esa pantalla se puede ir al resto de la app, y el menú de abajo sigue estando. Lo único que cambia es por dónde arranca la app y que no muestra los avisos del negocio.',
    palabrasClave: ['modo consulta', 'salon', 'kiosco', 'celular del local'],
    soloOwner: true,
  },
  {
    id: 'filtrar-por-proveedor',
    categoria: 'Productos',
    pregunta: '¿Cómo veo todos los productos de un proveedor?',
    respuesta:
      'En Productos, abajo del buscador hay una lista para elegir el proveedor. Se combina con el buscador y con los filtros de alertas: por ejemplo, "los de MOHICANO que están sin stock".\n\nLa lista también tiene dos opciones especiales: "Sin proveedor asignado", para los que todavía no tienen ninguno, y "Proveedor inexistente", que es un caso particular que conviene conocer (está explicado en la pregunta de abajo).',
    palabrasClave: ['filtrar', 'por proveedor', 'ver los de', 'lista'],
    requiereSeccion: 'productos',
  },
  {
    id: 'proveedor-inexistente',
    categoria: 'Productos',
    pregunta: '¿Qué significa "proveedor inexistente" en un producto?',
    respuesta:
      'Que el producto tiene un proveedor cargado, pero la ficha de ese proveedor no está en la app. Pasa cuando el proveedor se creó en otro dispositivo y esa ficha nunca llegó al servidor.\n\nEsos productos eran los más difíciles de encontrar: no figuraban como "sin proveedor" —porque proveedor tienen— y tampoco aparecían dentro de ningún proveedor —porque esa ficha no existe—. Quedaban en el medio, invisibles.\n\nPara arreglarlos, filtrá por "Proveedor inexistente": abajo aparece la lista de esos proveedores con cuántos productos tiene cada uno, y un botón "Ver y asociar". Se hace de a un proveedor y te muestra antes qué productos va a tocar. No cambia precios, costos ni stock, y queda en el historial.',
    palabrasClave: ['proveedor inexistente', 'no existe', 'invisible', 'no aparece'],
    requiereSeccion: 'productos',
  },
  {
    id: 'asociar-proveedor-inexistente',
    categoria: 'Productos',
    pregunta: '¿Cómo arreglo de una todos los productos de un proveedor inexistente?',
    respuesta:
      'En Productos, filtrá por "Proveedor inexistente". Abajo del filtro aparece cada uno de esos proveedores con cuántos productos tiene, y un botón "Ver y asociar".\n\nAl abrirlo te muestra la lista completa de los productos que se van a asociar, para que mires antes de confirmar. Después tocás el botón y quedan todos enganchados a la ficha.\n\nSi ya existe una ficha con un nombre parecido, la app te la ofrece. Por ejemplo, para "THOR MATES BRIAN AGUIAR" te va a preguntar si es el mismo que "THOR MATES": si decís que sí, usa esa ficha y guarda el nombre largo como otro nombre suyo, así la próxima vez cae solo en el lugar correcto. Si decís que no, crea una ficha nueva.\n\nNo cambia precios, costos ni stock: solo el proveedor. Y queda todo en el historial.',
    palabrasClave: ['asociar', 'proveedor inexistente', 'enganchar', 'crear ficha', 'en bloque'],
    requiereSeccion: 'productos',
  },
  {
    id: 'buscar-producto',
    categoria: 'Productos',
    pregunta: '¿Cómo busco un producto en el catálogo?',
    respuesta:
      'Entrá a Productos y escribí en el buscador de arriba: podés poner el código o parte del nombre. Tocando un producto de la lista se abre para editarlo.',
    requiereSeccion: 'productos',
  },
  {
    id: 'ficha-producto-compu',
    categoria: 'Productos',
    pregunta: '¿Qué es la ficha del producto en la compu?',
    respuesta:
      'En la compu, tocar un producto de la lista abre su ficha: todo lo que se sabe de él, en una pantalla.\n\nArriba, el nombre, el código, el proveedor y el precio de venta, con marcas como «4 EN STOCK» o «CONVIENE REMARCAR». Al lado, «Compartir por WhatsApp» y «Editar», que abre el formulario de siempre. Al salir del formulario se vuelve a la ficha.\n\nDebajo hay tres recuadros:\n• Precio y margen: el costo, la rentabilidad buscada y lo que deja hoy.\n• Stock y ventas: cuántos hay, cuántos se vendieron en los últimos 30 días, para cuánto alcanzan a ese ritmo y cuándo fue la última venta.\n• Historial: los últimos cambios, con quién y cuándo.\n\nAbajo de todo están las compras, con el costo, el flete y el remito de cada una.\n\nSi el precio quedó atrás de lo que pide su rentabilidad, aparece «Su rentabilidad pide $ X». El dueño y la encargada tienen ahí el botón «Poner $ X»: pregunta antes y queda en el historial. En el celular, tocar un producto sigue abriendo el formulario directo.',
    palabrasClave: ['ficha', 'detalle del producto', 'compu', 'remarcar', 'poner precio', 'vendidos en 30 dias', 'alcanza para', 'compras del producto'],
    requiereSeccion: 'productos',
  },
  {
    id: 'producto-nuevo',
    categoria: 'Productos',
    pregunta: '¿Cómo cargo un producto nuevo?',
    respuesta:
      'En Productos, tocá "+ Producto nuevo". Cargá el código, la descripción, el proveedor (o creá uno nuevo ahí mismo), el precio de compra y el precio de venta. El código no se puede repetir.',
    requiereSeccion: 'productos',
  },
  {
    id: 'rentabilidad',
    categoria: 'Productos',
    pregunta: '¿Qué es la "rentabilidad objetivo"?',
    respuesta:
      'Es el porcentaje que se le quiere ganar a un producto sobre su costo. Por ejemplo, 130% significa que el precio de venta sugerido es el costo multiplicado por 2,3. Cargando el costo y la rentabilidad, la app calcula sola un precio de venta sugerido que podés usar con un toque, o cambiar a mano. Ese precio sugerido siempre se redondea para arriba, a un múltiplo de 100 — nunca queda un número con sueltos ni un centavo de menos, para que sea fácil de cobrar.\n\nTambién al revés: si escribís el precio de venta a mano, al salir del campo la rentabilidad se pone sola en lo que da ese precio sobre el costo. Así el producto no queda marcado como «precio atrasado» por una rentabilidad vieja. La app te avisa cuánto quedó y cuánto era antes, con un botón para dejar la de antes si preferís. Si el precio no supera el costo no la toca: eso lo avisa el margen.',
    palabrasClave: ['markup', 'ganancia', 'porcentaje', 'redondeo', 'redondear', 'numero facil de cobrar', 'precio a mano', 'precio manual', 'precio atrasado'],
    requiereSeccion: 'productos',
  },
  {
    id: 'bolsa-de-regalo',
    categoria: 'Productos',
    pregunta: '¿Por qué el precio sugerido incluye la bolsa de regalo?',
    respuesta:
      'Cada artículo que se vende lleva una bolsa de regalo, y esa bolsa también cuesta. Su costo es uno solo para todo el local y lo pone quien está al mando en Ajustes → «Bolsa de regalo». Va aparte del costo del proveedor: no lo cambian la planilla del proveedor, el ingreso de mercadería ni los aumentos.\n\nEl precio sugerido es el costo con su rentabilidad, más la bolsa: a la bolsa no se le gana, el precio sube justo lo que cuesta. El aviso de precio atrasado se mide contra ese mismo precio, y el margen de un producto ya descuenta la bolsa.\n\nCada venta guarda lo que costaba la bolsa ese día, y en el margen y el resultado del mes cuenta como costo de esa venta. Si se cambia el costo de la bolsa, rige para las ventas que vienen: las de antes no cambian. El recargo de tarjeta no lleva bolsa.\n\nLos productos muy baratos pueden ir sin bolsa (desde el 24/12): un producto que no la lleva cuenta 0 de bolsa en el precio sugerido, el margen, el aviso de bajo costo y sus ventas. En la ficha del producto dice si la lleva.',
    palabrasClave: ['bolsa', 'bolsa de regalo', 'packaging', 'precio sugerido', 'margen', 'costo de la bolsa', 'precio atrasado', 'sin bolsa'],
    requiereSeccion: 'productos',
  },
  {
    id: 'productos-sin-bolsa',
    categoria: 'Productos',
    pregunta: '¿Cómo hago para que los productos baratos no lleven bolsa de regalo?',
    respuesta:
      'En Ajustes → «Bolsa de regalo», en «No llevan bolsa los productos de menos de», escribí el monto: los productos con precio de lista por debajo de eso no la llevan. Antes de guardar, ahí mismo dice cuántos productos quedan sin bolsa. Vacío: todos la llevan, como antes.\n\nPara las excepciones, en cada producto (Editar) está «Lleva bolsa de regalo»: «Según el monto de Ajustes» (de entrada), «Sí» o «No». Lo elegido en el producto manda sobre el monto.\n\nUn producto que no lleva bolsa cuenta 0 de bolsa en todo: el precio sugerido, el margen real, el aviso de bajo costo y lo que guarda cada venta nueva. Lo ya vendido no cambia: cada venta guardó su bolsa. El monto se compara con el precio de lista de hoy: si un producto sube de precio y pasa el monto, empieza a llevarla. Todo queda en el historial.',
    palabrasClave: ['bolsa', 'sin bolsa', 'bolsa de regalo', 'productos baratos', 'no lleva bolsa', 'excepcion', 'bajo costo', 'margen'],
    soloOwner: true,
  },
  {
    id: 'bajo-costo',
    categoria: 'Productos',
    pregunta: '¿Qué significa "BAJO COSTO" en rojo al lado de un producto?',
    respuesta:
      'Que el precio de venta es igual o menor que el precio de compra más la bolsa de regalo, si el producto la lleva: cada vez que se vende ese producto, el local pierde plata. Pasa cuando el proveedor aumentó y el precio de venta quedó sin actualizar, o con productos baratos (vasos, pines, imanes) en los que la bolsa se come el margen (quien está al mando puede sacarles la bolsa en Ajustes → «Bolsa de regalo»). El aviso dice con qué bolsa se cuenta, y la ficha muestra el «Margen real» con la bolsa, en pesos y en %, de la misma cuenta.\n\nEs el aviso más urgente de la app, por eso aparece primero y en rojo en el mate 🧉 de arriba y, para quien está al mando, en los avisos de Productos (abajo del buscador, «Ver los avisos»). Tocando "Ver esos productos" quedan filtrados los que hay que corregir. Al abrir cada uno, el precio sugerido según la rentabilidad te da el valor al que debería estar.',
    palabrasClave: ['bajo costo', 'perdida', 'pierdo plata', 'margen negativo', 'vender a perdida', 'bolsa', 'productos baratos', 'margen real'],
  },
  {
    id: 'avisos-de-productos',
    categoria: 'Productos',
    pregunta: '¿Dónde están los avisos de Productos (sin precio, costo vencido, bajo costo…)?',
    respuesta:
      'Abajo del buscador, en una sola línea: «N avisos del catálogo · M urgentes». Tocá «Ver los avisos» para abrirlos, y en cada uno «Ver esos productos» para filtrar la lista. «Ocultar los avisos» los vuelve a plegar.\n\nAntes estaban arriba de todo y quien atendía el mostrador tenía que bajar para llegar a buscar. Ahora el buscador va primero, y los avisos los ve solo quien está al mando: son trabajo de administración, no del mostrador.\n\nSi llegás a Productos desde un aviso del Panel, ya vienen abiertos y con el filtro puesto.',
    palabrasClave: ['avisos', 'alertas', 'buscador', 'sin precio', 'costo vencido', 'bajo costo', 'sin stock', 'ver esos productos'],
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'de-donde-salen-los-precios',
    categoria: 'Productos',
    pregunta: '¿De dónde salen los precios y los costos que trae la app?',
    respuesta:
      'De la planilla "BASE DE DATOS ECDM 2026", que es la lista de precios de siempre del local. Cada tanto se vuelve a traer de ahí lo que haya cambiado: costo de compra, rentabilidad, precio de venta y las dos fechas (la de la última compra y la de la última vez que se actualizó el precio de venta).\n\nTraer la lista nueva nunca pisa lo que se editó desde la app: si un costo se corrigió acá — a mano o cargando una compra en la cuenta corriente del proveedor — ese producto se deja como está, porque lo de la app es más nuevo que la planilla.',
    palabrasClave: ['base de datos', 'lista de precios', 'planilla', 'de donde salen'],
  },
  {
    id: 'costo-viejo',
    categoria: 'Productos',
    pregunta: '¿Por qué dice "COSTO VIEJO" al lado de un producto?',
    respuesta:
      'Porque el precio de compra cargado tiene más de 6 meses, o directamente no está cargado.\n\nOjo con qué significa: esto NO quiere decir que le estés cobrando mal al cliente. El precio de venta puede estar perfecto. Lo que pasa es que, si el costo cargado es más viejo que el real, el margen que muestra el reporte sale más alto de lo que en verdad es. Es un problema del reporte, no de la caja.\n\nConviene actualizar esos costos seguido — el módulo de Proveedores ayuda a hacerlo en bloque. Si es un producto que ya no se fabrica más, mejor que actualizarlo es marcarlo como descontinuado: así deja de avisar para siempre.',
    palabrasClave: ['vencido', 'desactualizado', 'inflado'],
    requiereSeccion: 'productos',
  },
  {
    id: 'producto-descontinuado',
    categoria: 'Productos',
    pregunta: 'Marqué un producto como descontinuado y me sigue apareciendo, ¿por qué?',
    respuesta:
      'Ya no debería. Antes pasaba: al tildar "Ya no se fabrica / no se repone" solo dejaba de reclamar el COSTO, pero seguía apareciendo en "sin stock", en "precio viejo" y en "por debajo de su markup". O sea, hacías el trabajo y el aviso seguía ahí.\n\nAhora un producto descontinuado deja de pedir todo lo que no tiene sentido hacerle: no pide reponer stock (no se repone), no pide remarcarlo (lo estás terminando) y no pide actualizarle el costo (no lo vas a volver a comprar).\n\nLo único que sí sigue avisando es si lo estás vendiendo por debajo de lo que te costó, porque eso es plata que sale cada vez que sale uno del mostrador.\n\nPara marcarlo: abrí el producto y tildá la casilla abajo del stock. Lo puede hacer cualquiera, dueño o empleado. Sigue viéndose y se puede seguir vendiendo — no es lo mismo que archivarlo.',
    palabrasClave: ['descontinuado', 'no se fabrica', 'no se repone', 'costo viejo', 'sigue apareciendo'],
    requiereSeccion: 'productos',
  },
  {
    id: 'stock',
    categoria: 'Productos',
    pregunta: '¿Cómo controlo el stock de un producto?',
    respuesta:
      'Es opcional. Si en el producto cargás un número en "Stock", cada venta de ese producto lo va a descontar sola, y cada compra que registres al proveedor se lo va a sumar sola. Si lo dejás vacío, ese producto no lleva control de stock (es lo normal para la mayoría del catálogo, salvo que quieras controlar algo puntual).',
    requiereSeccion: 'productos',
  },
  {
    id: 'stock-dos-aparatos',
    categoria: 'Productos',
    pregunta: 'Si vendemos el mismo producto en la compu y en el celular, ¿el stock queda bien?',
    respuesta:
      'Sí, desde el 18/12. Cada venta, cambio, ingreso de mercadería o venta borrada le dice al servidor cuánto se movió («uno menos», «cinco más») y no el número final. El servidor suma todo lo que le llega, aunque llegue tarde: si un celular estuvo sin internet y vende, cuando vuelve se descuenta igual, sin pisar lo que vendió la compu mientras tanto.\n\nLo que se escribe a mano en el producto (el stock contado) sí va como número: es el que vale desde ese momento.\n\nAntes, dos aparatos que vendían lo mismo se pisaban y se perdía un descuento.',
    palabrasClave: ['stock', 'dos aparatos', 'celular y compu', 'sin internet', 'stock mal', 'no descuenta'],
    requiereSeccion: 'productos',
  },
  {
    id: 'sin-stock',
    categoria: 'Productos',
    pregunta: 'Un producto dice "SIN STOCK", ¿qué significa y qué hago?',
    respuesta:
      'Significa que ese producto lleva control de stock y llegó a cero (o a un número negativo). Aparece con un cartel rojo en Productos, en el mate 🧉 de arriba y en "Mi día", y desde ahí podés filtrar para ver todos los que están así de una sola vez.\n\nPara reponerlo: cargá lo que llegó en Proveedores → «📦 Ingreso de mercadería». El stock se suma solo y el cartel desaparece.\n\nSi el número quedó en negativo, quiere decir que se vendió más de lo que la app creía que había (por ejemplo, llegó mercadería y no se registró la compra). No es un error grave: se acomoda solo en cuanto registres la compra que faltaba.',
    palabrasClave: ['sin stock', 'agotado', 'se acabo', 'reponer', 'faltante', 'stock negativo'],
    requiereSeccion: 'productos',
  },
  {
    id: 'borrar-producto',
    categoria: 'Productos',
    pregunta: '¿Puedo borrar un producto del catálogo?',
    respuesta:
      'No se borra de verdad: se "archiva" (abriendo el producto y tocando "Archivar producto" al final). Deja de verse en el catálogo y en Caja, pero las ventas que ya tuvo y su historial de ediciones quedan guardados para siempre. Un dueño lo puede archivar directo; un empleado tiene que solicitarlo y esperar que un dueño lo autorice (ver la categoría "Usuarios y roles"). Un producto archivado se puede reactivar desde Productos → "Ver archivados".',
    palabrasClave: ['archivar', 'reactivar'],
    requiereSeccion: 'productos',
  },

  {
    id: 'compartir-whatsapp',
    categoria: 'Productos',
    pregunta: '¿Cómo le paso un producto a un cliente por WhatsApp?',
    respuesta:
      'En la lista de Productos, cada producto tiene un botón 💬 al lado del precio. También aparece abajo de todo cuando abrís un producto para editarlo.\n\nY arriba de todo, al lado del título, está el botón 💬 Catálogo: ese manda el enlace al catálogo entero, para cuando alguien pregunta "¿qué tenés?" en vez de por algo puntual.\n\nAl tocarlo se abre tu WhatsApp con el mensaje ya escrito: el nombre del producto, el precio y el enlace al catálogo. Vos elegís a quién mandárselo y tocás enviar.\n\nUsa el WhatsApp que ya tenés en el celular, con tu número de siempre. No hace falta ninguna cuenta nueva ni configurar nada.',
    palabrasClave: ['whatsapp', 'wsp', 'compartir', 'mandar', 'pasar precio', 'cliente'],
    requiereSeccion: 'productos',
  },
  {
    id: 'catalogo-publico',
    categoria: 'Productos',
    pregunta: '¿Qué es el catálogo público y qué ven los clientes?',
    respuesta:
      'Es una página web que puede abrir cualquiera, sin usuario ni contraseña: app.elclubdelmate.com/catalogo/. Muestra los productos con su nombre, su código y el precio de venta, con un buscador. Arriba dice de qué fecha son los precios («Precios al …»).\n\nSolo se publican esas tres cosas. El precio de compra, la rentabilidad, el proveedor y el stock NO se publican nunca.\n\nTampoco salen los productos inactivos, los archivados, los descontinuados ni los que no tienen precio cargado.\n\nEse mismo catálogo es con lo que arranca un celular recién instalado, así no abre con la pantalla vacía. Los costos y los proveedores le llegan recién al iniciar sesión, desde el servidor: en un celular sin vincular no están, y eso es a propósito.',
    palabrasClave: ['catalogo', 'publico', 'clientes', 'pagina', 'web', 'link', 'enlace'],
    requiereSeccion: 'productos',
  },
  {
    id: 'catalogo-desactualizado',
    categoria: 'Productos',
    pregunta: 'Cambié un precio y el catálogo público sigue mostrando el viejo',
    respuesta:
      'El catálogo público no se actualiza solo: es una página aparte, que se publica cada vez que se sube una lista de precios nueva.\n\nSi editaste precios desde la app y querés que salgan ya, andá a Ajustes → Catálogo público → "Exportar catálogo con los precios de hoy". Eso te descarga un archivo, con la fecha de hoy adentro, que hay que publicar.\n\nMientras tanto, el catálogo sigue mostrando los precios de la última lista publicada, y arriba dice de qué fecha es («Precios al …»): así se ve si quedó vieja. Por eso la página aclara abajo que los precios pueden cambiar sin aviso.',
    palabrasClave: ['catalogo viejo', 'precio desactualizado', 'no se actualiza', 'publicar'],
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'dos-fechas',
    categoria: 'Productos',
    pregunta: '¿Qué diferencia hay entre "costo viejo" y "precio viejo"?',
    respuesta:
      'Son dos cosas distintas y conviene no confundirlas, porque se arreglan de manera diferente.\n\nCada producto lleva DOS fechas. Una dice cuándo se actualizó el COSTO (lo que te cuesta a vos), y la otra cuándo se actualizó el PRECIO DE VENTA (lo que le cobrás al cliente). Se mueven por separado: podés remarcar un precio sin haber comprado, y podés comprar sin remarcar.\n\n• COSTO VIEJO → el reporte miente. El margen de contribución te va a dar más alto de lo real, porque el costo cargado es más barato que el de verdad. No perdés plata, pero no podés confiar en el número.\n\n• PRECIO VIEJO → estás cobrando de menos. Hace más de un año que ese precio no se toca, y mientras tanto todo aumentó.\n\n• BAJO SU MARKUP → el más importante de los tres. Con el costo y la rentabilidad que el producto ya tiene cargados, el precio debería ser más alto de lo que es. Este no depende de ninguna fecha: es una cuenta.\n\nEn la lista de Productos cada uno tiene su cartelito, y arriba de todo podés filtrar por cualquiera de ellos.',
    palabrasClave: ['costo viejo', 'precio viejo', 'dos fechas', 'markup', 'rentabilidad', 'desactualizado'],
    requiereSeccion: 'productos',
  },
  {
    id: 'fecha-costo-automatica',
    categoria: 'Productos',
    pregunta: '¿Tengo que poner la fecha a mano cuando cambio un costo?',
    respuesta:
      'No. Si cambiás el precio de compra y no tocás la fecha, la app le pone la de hoy sola. Lo mismo pasa con el precio de venta: cambiás el precio y la fecha se actualiza.\n\nSi querés poner otra fecha (por ejemplo, porque estás cargando una compra de la semana pasada), escribila vos y la app respeta la que pusiste.\n\nEsto es importante para que los avisos sirvan: si la fecha del costo queda vieja aunque el costo haya cambiado, la app te sigue reclamando algo que ya hiciste.',
    palabrasClave: ['fecha', 'automatica', 'costo', 'actualizar fecha'],
    requiereSeccion: 'productos',
  },
  {
    id: 'archivar-o-descontinuar',
    categoria: 'Productos',
    pregunta: '¿Archivo el producto o lo marco como descontinuado?',
    respuesta:
      'Depende de si todavía te queda para vender.\n\n• Si NO queda stock y no se repone más → archivalo. Desaparece del catálogo y de Caja, pero su historial de ventas se guarda para siempre.\n\n• Si TODAVÍA queda stock → marcalo como descontinuado, no lo archives. Así lo seguís viendo y lo podés seguir vendiendo hasta que se termine, pero deja de reclamarte que actualices el costo de algo que no vas a volver a comprar.\n\nSi archivás algo que todavía tenías en el mostrador, no lo vas a poder cargar en una venta. Por eso, cuando autorizás un pedido de archivado, la app te muestra cuánto stock queda antes de que decidas.',
    palabrasClave: ['archivar', 'descontinuado', 'no se fabrica', 'dar de baja', 'borrar producto'],
    requiereSeccion: 'productos',
  },
  {
    id: 'me-llego-lo-del-otro',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Cómo sé si lo que carga la otra persona me llegó?',
    respuesta:
      'Andá a Ajustes → Respaldo automático. Ahí hay dos renglones:\n\n• "Estado" tiene que decir Sincronizado.\n• "Último cambio recibido" te dice hace cuánto llegó algo de otro dispositivo: "recién", "hace 3 minutos", etc.\n\nNo hace falta recargar ni cerrar la app: los cambios llegan solos en segundos mientras haya internet. Si alguien edita un producto desde el local, en tu celular se actualiza sin que toques nada.\n\nSi dice "todavía nada" pero el estado está en Sincronizado, no hay problema: significa que nadie cargó nada desde que abriste la app.\n\nSi el estado no dice Sincronizado, lo que se cargó no se pierde: queda guardado en el dispositivo y se sube solo apenas vuelve la señal.\n\nSi arriba de todo hay un cartel rojo «Este aparato no está recibiendo los cambios de …», ese aparato dejó de recibir esa parte aunque reciba las demás. Ver «Apareció un cartel: este aparato no está recibiendo los cambios».',
    palabrasClave: ['sincronizar', 'me llego', 'no veo', 'otro celular', 'gabriela', 'actualiza'],
  },
  {
    id: 'productos-sin-precio',
    categoria: 'Productos',
    pregunta: 'Un producto no me aparece para vender, ¿qué pasa?',
    respuesta:
      'Fijate si tiene precio de venta cargado. Sin precio, la app no lo deja poner en una venta ni lo muestra en el catálogo que ven los clientes: no sabría cuánto cobrar.\n\nEn Productos, arriba de todo, hay un aviso rojo con cuántos están así y un botón para verlos todos juntos. Si el producto ya tiene el costo y la rentabilidad cargados, al abrirlo la app te sugiere el precio redondeado y lo ponés de una.',
    palabrasClave: ['sin precio', 'no aparece', 'no lo puedo vender', 'no me deja vender'],
    requiereSeccion: 'productos',
  },
  {
    id: 'stock-negativo',
    categoria: 'Productos',
    pregunta: '¿Por qué un producto tiene el stock en negativo?',
    respuesta:
      'Porque se vendieron más unidades de las que figuraban cargadas. La app no frena la venta —primero está atender al cliente—, pero deja el número en negativo para que se note.\n\nGeneralmente es una de dos: falta registrar una compra al proveedor (llegó mercadería y no se cargó), o el conteo de stock quedó mal de antes.\n\nSe arregla contando lo que hay en el local y corrigiendo el número, o cargando lo que faltaba en Proveedores → «📦 Ingreso de mercadería», que suma el stock solo.',
    palabrasClave: ['stock negativo', 'menos de cero', 'stock mal'],
    requiereSeccion: 'productos',
  },
  {
    id: 'revision-completa',
    categoria: 'Panel y pendientes',
    pregunta: '¿Cómo sé todo lo que la app revisa?',
    respuesta:
      'Abajo de todo en el Panel está "Revisión completa". Ahí aparece la lista entera de controles que la app corre sola cada vez que la abrís, con el resultado de cada uno.\n\nEs distinto del resto del Panel: arriba solo se muestra lo que hay para hacer, y acá se ve todo, incluido lo que dio bien. Sirve para saber que el negocio está sano y no solo que la app se quedó callada.\n\nCada control tiene su marca: ✓ está en orden, ! encontró algo, · es un aviso menor, y ? quiere decir que ese control no se pudo revisar (por ejemplo, los del respaldo automático cuando la nube todavía no está activada). Un control que no se pudo correr no cuenta como aprobado.',
    palabrasClave: ['revision completa', 'que revisa', 'controles', 'auditoria', 'todo lo que mira'],
  },
  // ---------- Proveedores ----------
  {
    id: 'asignar-proveedor',
    categoria: 'Proveedores',
    pregunta: '¿Cómo asigno un proveedor a un producto?',
    respuesta:
      'Al editar un producto (en Productos), el campo "Proveedor" es una lista para elegir. Si el proveedor no existe todavía, elegí "+ Proveedor nuevo…" y escribí el nombre ahí mismo: se crea y se asigna en el momento, sin salir del formulario.',
    requiereSeccion: 'proveedores',
  },
  {
    id: 'aumento-bloque',
    categoria: 'Proveedores',
    pregunta: '¿Cómo actualizo de una vez los costos de un proveedor?',
    respuesta:
      'Ojo: esto cambia el COSTO (lo que te cobra el proveedor), no el precio de venta. Para los precios de venta está «Actualizar precios de venta por rentabilidad», en Productos.\n\nEntrá a Proveedores, elegí el proveedor y abajo vas a ver «Aumentar los costos de este proveedor», con la lista de sus productos que tienen costo, todos marcados. Si el proveedor no aumentó todo, destildá los que quedan igual («Todos» y «Ninguno» marcan o destildan de una). Cargá el porcentaje que avisó el proveedor (ej: 8) y tocá «Aplicar».\n\nAntes de cambiar nada, la app te pregunta: te dice a cuántos productos va a tocar de cuántos y te muestra un ejemplo con el más caro de los marcados ("de $ 20.000 a $ 21.600"), así se ve si el porcentaje es el que querías. Con un porcentaje grande (más de 50%) avisa en rojo, y otra vez en la pregunta, que es el costo y no el precio de venta. Es la acción de la app que cambia muchos costos con un solo toque y no se puede deshacer de una, por eso pregunta.\n\nSe actualiza el costo de los productos marcados, y queda anotada la fecha de hoy. Los que destildaste y los que no tenían costo cargado quedan igual. En el historial los cambios quedan agrupados como "Aumento +8% a Fulano" (o "Aumento +8% a Fulano (12 de 30 productos)" si fue a una parte), no como doscientas ediciones sueltas.',
    palabrasClave: ['aumento', 'lista de precios', 'todos juntos', 'masivo', 'algunos productos', 'elegir productos', 'no aumentó todo'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'precios-por-rentabilidad',
    categoria: 'Productos',
    pregunta: '¿Cómo actualizo de una vez los precios de venta con una rentabilidad?',
    respuesta:
      'En Productos, arriba, «📈 Actualizar precios de venta por rentabilidad». Cambia el PRECIO DE VENTA, no el costo (para el costo está «Aumentar los costos de este proveedor», en cada proveedor).\n\nEscribí la rentabilidad en % y elegí los productos: todos o los de un proveedor. Antes de tocar nada muestra la lista: el precio de hoy y el nuevo de cada uno, cuántos suben, cuántos quedarían más baratos y cuántos quedan afuera. Se puede destildar cualquiera («Todos» y «Ninguno» marcan o destildan de una).\n\nEl precio nuevo es el sugerido de siempre: costo × (1 + rentabilidad) + la bolsa de regalo, que va sin margen, redondeado para arriba a la centena.\n\nDe entrada SOLO SUBE: el que hoy está más caro queda como está, salvo que tildes «También bajar…». Quedan afuera, cada uno en su lista: los que no tienen costo, los que tienen el costo viejo (más de seis meses; conviene actualizarlo primero, si no el precio sale de un costo que ya no es), los descontinuados y los archivados.\n\nLa lista la puede mirar quien está al mando; aplicarla lo hace un dueño, porque cambia muchos precios de una. Antes pregunta con los números y un ejemplo, y en el historial queda agrupado como «Rentabilidad N%: tantos productos».\n\nEl catálogo público no se actualiza solo: después, Ajustes → Catálogo público → «Exportar catálogo con los precios de hoy», y publicarlo.',
    palabrasClave: ['precios de venta', 'rentabilidad', 'markup', 'actualizar precios', 'aumento de precios', 'masivo', 'todos los precios', 'remarcar', 'precio sugerido'],
    soloOwner: true,
    requiereSeccion: 'productos',
  },
  {
    id: 'producto-sin-proveedor',
    categoria: 'Proveedores',
    pregunta: 'Un producto no tiene proveedor asignado, ¿es grave?',
    respuesta:
      'No es grave, la app sigue funcionando igual. Solo que ese producto no va a aparecer agrupado en ningún proveedor, así que no se va a beneficiar del aumento en bloque. Conviene asignarle uno cuando tengas un rato, editándolo desde Productos.',
    requiereSeccion: 'proveedores',
  },
  {
    id: 'proveedor-inactivo',
    categoria: 'Proveedores',
    pregunta: 'Ya no trabajamos más con un proveedor, ¿qué hago?',
    respuesta:
      'Entrá al proveedor y tocá "Marcar inactivo". Te va a preguntar si querés que sus productos dejen de figurar como "costo desactualizado" — decile que sí y se marcan todos de una: no tiene sentido seguir pidiendo que se actualice el costo de algo que no se va a volver a comprar. El proveedor queda marcado como inactivo (no se borra, sigue viéndose en la lista) y deja de aparecer para elegir en productos nuevos, aunque los productos que ya tenía asignados siguen funcionando exactamente igual. Se puede reactivar en cualquier momento con el mismo botón.',
    palabrasClave: ['inactivo', 'ya no trabajamos', 'baja de proveedor'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'registrar-compra',
    categoria: 'Proveedores',
    pregunta: 'Llegó mercadería, ¿cómo la cargo?',
    respuesta:
      'Desde el 06/11 se carga en «📦 Ingreso de mercadería»: está arriba de todo en Proveedores, y adentro de cada proveedor como «📦 Registrar compra (ingreso)».\n\nElegí el proveedor y, si tenés el remito o la factura, anotá el número. Después buscá cada producto por código o nombre (ya no hay que elegirlo de una lista con todo el catálogo) y cargá cuántos llegaron y el costo por unidad de la factura, sin el flete. Cada renglón muestra la última compra de ese producto (cuándo, a quién y a cuánto) y el costo arranca con ese. Si un producto no existe, «+ Producto nuevo» lo da de alta con el proveedor puesto.\n\nAl tocar «Confirmar ingreso» pasan tres cosas juntas: sube el stock de cada producto, su costo pasa a ser el de esta compra (con el flete, si vino), y la mercadería queda en la cuenta del proveedor como algo que se le debe. Queda en el historial como «Ingreso de mercadería de…», con el número de remito.\n\nAl final la app muestra qué productos subieron de costo y si su precio de venta quedó por debajo de su rentabilidad. Emmanuel y Sandra los pueden remarcar ahí mismo, de un toque (la app pregunta antes diciendo cuántos). Si lo carga otra persona, ellos los ven en el Panel.\n\nEn Productos, la ficha de cada producto muestra sus compras: a quién, cuándo, cuántas, a qué costo y con qué flete.\n\nSi tenés que dejarlo a medias —se cierra la app, se apaga el celular, tocás "Actualizar"—, no se pierde: al volver a «Ingreso de mercadería» aparece en «A medio cargar en este aparato». El borrador queda solo en ese aparato y se borra al confirmar o al cancelar.',
    palabrasClave: ['compra', 'ingreso de mercaderia', 'llego mercaderia', 'remito', 'factura', 'reponer stock', 'cargar compra', 'registrar compra'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'flete-en-el-costo',
    categoria: 'Proveedores',
    pregunta: 'La mercadería vino por transporte, ¿dónde pongo el flete?',
    respuesta:
      'En el ingreso de mercadería, marcá «Vino con flete» y poné cuánto salió (y el transporte, si querés). La app lo reparte entre los productos y lo suma a su costo, así el costo de cada uno es lo que de verdad cuesta tenerlo en el local, y el margen y el precio sugerido salen bien.\n\nHay dos formas de repartirlo:\n• Por costo (la que viene puesta): cada producto carga según lo que vale. Un mate de $ 40.000 carga diez veces más flete que una bombilla de $ 4.000.\n• Por unidades: cada unidad carga lo mismo. Sirve cuando los productos son parecidos.\n\nEn cada renglón se ve cuánto flete le tocó y el costo final por unidad, y abajo, el costo puesto en el local.\n\nEl flete no es deuda del proveedor: a él se le debe solo la mercadería. Si el flete se pagó en efectivo al recibir, cargalo como egreso del cajón como siempre, así el cierre da.',
    palabrasClave: ['flete', 'transporte', 'encomienda', 'prorrateo', 'costo puesto', 'envio'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'borrar-datos-del-aparato',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Qué hace «Borrar los datos de este aparato» (Ajustes, Zona peligrosa)?',
    respuesta:
      'Borra la copia de la app en ese aparato: ventas, turnos, gastos y catálogo. No borra nada del servidor: al recargar, la app baja todo de nuevo.\n\nLo único que se pierde de verdad es lo que ese aparato tenga sin subir. Antes de borrar, la app te dice cuántos cambios sin subir tiene (y si tiene turnos retenidos). Si tiene alguno, conviene esperar a que suban, o mirarlo antes con Emmanuel.\n\nSirve, por ejemplo, cuando un aparato quedó con datos viejos o raros y se quiere empezar de nuevo desde el servidor.',
    palabrasClave: ['borrar datos', 'zona peligrosa', 'borrar todo', 'empezar de nuevo', 'reiniciar', 'limpiar el aparato'],
    soloOwner: true,
    soloDueno: true,
  },
  {
    id: 'descuento-efectivo',
    categoria: 'Caja',
    pregunta: '¿Cómo cobro con el descuento por medio de pago (efectivo, débito, transferencia)?',
    respuesta:
      'No hay que hacer nada a mano: al elegir el medio de pago, la Caja aplica sola el descuento que tiene ese medio en Ajustes (por ejemplo, uno para efectivo y otro para débito y transferencia) y muestra el precio de lista, el descuento y el total a cobrar. Un medio sin descuento (de entrada, crédito) cobra el precio de lista. Vale en el ticket de la compu, en la venta de un producto del celular y en un cambio de producto (ahí va sobre la diferencia).\n\n• Redondear el total: abajo del total, en «O el total a cobrar, para redondear», escribí lo que le cobrás (por ejemplo, un número redondo para el cambio). La app saca el porcentaje justo, con decimales, y dice «Redondeado a $ …». Tiene que quedar entre lo que da con el descuento del medio y el precio de lista; si en Ajustes hay un «Redondeo permitido», se puede bajar hasta esa plata por debajo (la pantalla dice hasta dónde). Más abajo, solo quien está al mando. En un cambio se escribe la diferencia que se cobra (o lo que se devuelve).\n\n• Otro porcentaje en un cobro: en el mismo lugar está el campo del %, con el del medio. Lo podés bajar, o poner 0 para cobrar sin descuento. Más que el del medio, solo quien está al mando; si no, la pantalla avisa y no deja cobrar. El ticket que sigue vuelve al del medio.\n\n• Un producto sin descuento: en el ticket de la compu, cada producto tiene «Con descuento»; destildalo y ese va a precio de lista, los demás con el descuento.\n\n• Con pago mixto, cada parte lleva el descuento de su medio. Escribí lo que paga con el primero (por ejemplo, $ 30.000 en efectivo): esa plata cubre más precio de lista (con 25 %, $ 30.000 cubren $ 40.000). Lo que falta de lista se cobra con el otro medio y su %, y la app lo completa sola (o con «Poner lo que falta»). El total es la suma de las partes. Si un medio no tiene descuento (por ejemplo, crédito), paga su parte a precio de lista y no le saca el descuento al otro. Abajo del total, la pantalla dice lo de cada medio: cuánto paga, cuánto de lista cubre y cuánto se le descontó. (Hasta el 24/12 iba el % más chico de los medios sobre todo, y con un medio sin descuento no había ninguno.)\n\n• En un cambio, si lo que vuelve se había pagado con tarjeta, poné 0 en el descuento del cambio.\n\nLo cobrado queda con el descuento: es lo que cuentan la caja, el cierre y los reportes. Cada venta guarda además el precio sin descuento y el porcentaje que se usó, y en Reportes se ve cuánto se descontó en el mes, de cada medio (en un pago mixto, según lo que descontó cada uno).\n\nLos porcentajes los carga quien está al mando en Ajustes → «Descuento por medio de pago», uno por medio (vacío o 0: sin descuento): es el que viene en cada cobro y el tope para quien no está al mando. Ahí mismo va el «Redondeo permitido ($)»: cuánto por debajo puede cobrar quien no está al mando al escribir el total (vacío: nada). Lo ya cobrado no cambia.',
    palabrasClave: ['descuento', 'efectivo', 'pago en efectivo', 'debito', 'transferencia', 'precio de lista', 'contado', 'sin descuento', 'rebaja', 'otro porcentaje', 'cambiar el descuento', 'descuento a un producto', 'redondear', 'redondeo', 'numero redondo', 'total a cobrar', 'cambio', 'pago mixto', 'dos medios', 'redondeo permitido', 'lo que falta'],
    requiereSeccion: 'caja',
  },
  {
    id: 'doble-toque',
    categoria: 'Caja',
    pregunta: 'Toqué dos veces «Agregar» (o «Guardar»). ¿Se cargó dos veces?',
    respuesta:
      'No. Desde el 17/12, los botones que guardan plata dejan pasar un solo toque: mientras guarda, el botón dice «Guardando…» y no se puede volver a tocar. Vale para la venta de la Caja, los egresos y el pase a caja grande del turno, los gastos, «Guardar pago» de un proveedor, pagar un vencimiento y el conteo y los pases de la caja grande.\n\nSi un gasto no se guarda, la pantalla dice qué falta (el concepto o el monto).\n\nSi aun así ves algo repetido, borrá el que sobra: queda en el historial.',
    palabrasClave: ['dos veces', 'doble', 'repetida', 'se cargo dos veces', 'guardando', 'toque dos veces', 'doble click'],
    requiereSeccion: 'caja',
  },
  {
    id: 'ingreso-que-no-toca',
    categoria: 'Proveedores',
    pregunta: 'Al guardar un ingreso dice «Lo que no se tocó». ¿Qué significa?',
    respuesta:
      'Desde el 17/12 el ingreso de mercadería cuida tres cosas, y al guardar te dice cuáles tocaron.\n\n• Un ingreso con fecha vieja (por ejemplo, una compra de octubre que pasás ahora a la cuenta corriente) no cambia el costo de un producto que ya tiene uno más nuevo: el costo de hoy no vuelve al de octubre. El stock sí se suma.\n\n• Un producto que vino solo bonificado (costo 0) no queda con costo 0: el costo sigue el que tenía.\n\n• Un producto que nunca se contó (sin stock cargado) no arranca su stock con lo que entró, porque no se sabe cuántos había en el local: si arrancara, al vender llegaría a 0 con mercadería en el mostrador. Para empezar a llevarlo, contalos y cargá el stock en Productos. Un producto nuevo que creás en el mismo ingreso sí arranca con lo que llegó.\n\nEl costo que queda es lo que pagaste por ese producto en el ingreso, con su parte del flete, dividido las unidades que llegaron.',
    palabrasClave: ['no se toco', 'costo no cambio', 'fecha vieja', 'bonificado', 'stock sin contar', 'ingreso viejo', 'costo 0'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'cuenta-corriente-proveedor',
    categoria: 'Proveedores',
    pregunta: '¿Qué es la "cuenta corriente" de un proveedor?',
    respuesta:
      'Es cuánto se le debe a ese proveedor en este momento: cada compra que le registrás suma a la deuda, y cada pago que le registrás la descuenta. Se ve arriba de todo en la ficha del proveedor ("Le debemos $X", o "A favor nuestro" si se pagó de más), con el detalle de todos los movimientos abajo. Sirve para saber de un vistazo cuánto falta pagarle, sin tener que llevarlo aparte en un cuaderno.',
    palabrasClave: ['cuenta corriente', 'deuda', 'le debemos', 'saldo proveedor'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'registrar-pago-proveedor',
    categoria: 'Proveedores',
    pregunta: '¿Cómo registro un pago a un proveedor?',
    respuesta:
      'Entrá al proveedor y tocá "+ Registrar pago", dentro de "Cuenta corriente". Cargá la fecha, el monto, el medio de pago (efectivo, transferencia, etc.) y una nota si hace falta. Al guardar, ese monto descuenta la deuda con el proveedor, y además queda cargado solo como un gasto en Gastos (categoría PROVEEDORES, variable), para no tener que cargarlo dos veces.\n\nEn «¿De dónde sale la plata?» elegí la caja o la cuenta de donde salió: no viene ninguna elegida y sin elegir no se guarda. Si pagaste con plata del cajón, elegí «Cajón del turno» (con un turno abierto aparece primero): así se descuenta del efectivo que tiene que haber y el cierre da bien. Si elegís la caja grande con plata del cajón, el turno cierra con faltante. Abajo del selector dice qué caja descuenta.',
    palabrasClave: ['pagar proveedor', 'pago', 'cancelar deuda', 'efectivo', 'transferencia', 'cajon', 'caja grande', 'no da el cierre', 'de donde sale'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'pagos-como-gasto',
    categoria: 'Proveedores',
    pregunta: 'Pagué a un proveedor cargándolo en Gastos y su cuenta corriente sigue mostrando la deuda, ¿cómo lo arreglo?',
    respuesta:
      'En Gastos, elegí el mes del pago: arriba aparece «Pagos a proveedores sin pasar a la cuenta corriente», con los gastos de categoría PROVEEDORES (también los egresos del turno) que no están en ninguna cuenta. En cada uno elegí de qué proveedor era (viene sugerido por el concepto, «parece este») y tocá «Es un pago a este proveedor».\n\nQueda como pago en su cuenta corriente, enganchado a ese mismo gasto: no se carga otro gasto ni se toca ninguna caja, porque la plata ya había salido. Queda en el historial.\n\nSi te equivocaste de proveedor, abajo de la lista, en «Pasados a una cuenta corriente», tocá «Deshacer» (o «Borrar» en la cuenta del proveedor): se saca solo el pago y el gasto queda como estaba.\n\nEl Panel avisa cuántos hay sin pasar, del mes y del anterior. Para que no vuelva a pasar, los pagos a proveedores se cargan desde el proveedor con «Registrar pago».',
    palabrasClave: ['pago proveedor', 'cuenta corriente', 'deuda pagada', 'gasto proveedores', 'sigue debiendo', 'pasar a la cuenta'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'cuentas-corrientes',
    categoria: 'Proveedores',
    pregunta: '¿Dónde veo cuánto le debemos a cada proveedor y los ingresos de mercadería?',
    respuesta:
      'En Proveedores, arriba, el botón «💰 Cuentas corrientes». Ahí está todo junto:\n\n• Arriba, cuánto les debemos a los proveedores en total, y aparte lo que está a favor nuestro (si a alguno se le pagó de más).\n• «Proveedores con saldo»: los que tienen algo pendiente, primero a quién le debemos más y al final los saldos a favor nuestro, con la fecha del último movimiento. Tocá uno y se abre su cuenta corriente de siempre, donde se registra un pago o se borra lo que se cargó mal.\n• «Ingresos de mercadería recientes»: las últimas compras de todos los proveedores, con la fecha, el comprobante y el monto. «Ver detalle» muestra qué llegó (cada producto con su cantidad y su costo, el flete y las notas) sin salir de acá. «✎ Corregir» abre el ingreso para corregirlo (ver «Cargué mal un ingreso de mercadería, ¿cómo lo corrijo?»). «Ver la cuenta» abre la cuenta de ese proveedor, con esa compra en la lista de movimientos.\n\nEl saldo es el mismo de la ficha de cada proveedor: cada compra suma a lo que se le debe y cada pago lo descuenta. La pantalla no cambia nada por sí sola: solo junta lo que ya está cargado. El aviso del Panel «Se le debe plata a N proveedores» también lleva acá.',
    palabrasClave: ['cuentas corrientes', 'cuanto debemos', 'deuda proveedores', 'saldo', 'ingresos de mercaderia', 'compras recientes', 'donde veo las compras'],
    soloOwner: true,
    requiereSeccion: 'proveedores',
  },
  {
    id: 'compra-mal-sin-saber-proveedor',
    categoria: 'Proveedores',
    pregunta: 'Cargué mal un ingreso de mercadería y no me acuerdo de qué proveedor era, ¿cómo lo encuentro?',
    respuesta:
      'En Proveedores → «💰 Cuentas corrientes», abajo, en «Ingresos de mercadería recientes», están las últimas compras de todos los proveedores. Buscá la que cargaste mal (por la fecha, el comprobante o el monto); «Ver detalle» muestra qué productos tiene. Para arreglarla, «✎ Corregir»: no hace falta borrarla (ver «Cargué mal un ingreso de mercadería, ¿cómo lo corrijo?»).\n\nSi de verdad hay que sacarla entera, «Ver la cuenta» abre la cuenta corriente de ese proveedor, con la compra y su botón «Borrar». Al borrarla se descuenta del stock lo que había sumado, y el costo de los productos hay que corregirlo a mano si hace falta.',
    palabrasClave: ['borrar compra', 'ingreso mal', 'me equivoque', 'no se de que proveedor', 'corregir ingreso'],
    soloOwner: true,
    requiereSeccion: 'proveedores',
  },
  {
    id: 'corregir-ingreso',
    categoria: 'Proveedores',
    pregunta: 'Cargué mal un ingreso de mercadería, ¿cómo lo corrijo?',
    respuesta:
      'En Proveedores → «💰 Cuentas corrientes» → «Ingresos de mercadería recientes», el ingreso → «✎ Corregir» (también está en la cuenta corriente del proveedor, al lado de «Borrar»). Se abre el mismo formulario del ingreso con lo cargado: productos, cantidades, costos, flete, comprobante y fecha. El proveedor no se cambia: si era de otro, se borra y se carga de nuevo.\n\nCorregí lo que haga falta (una cantidad, un costo, sacar o agregar un producto), escribí el motivo y tocá «Guardar la corrección». Antes de guardar dice cuántos productos se ajustan y cuánto cambia la cuenta del proveedor.\n\nSe ajusta SOLO la diferencia:\n• El stock suma o resta lo que cambió. Si eran 10 y llegaron 12, suma 2; si se saca un producto, resta lo que había sumado.\n• El costo de cada producto tocado pasa a ser el corregido (con su parte del flete), si esta es su compra más nueva. Si después llegó otra compra de ese producto, el costo es el de esa y no se toca: al final te dice cuáles quedaron así.\n• La cuenta corriente del proveedor pasa al monto nuevo de la compra.\n\nSi parte de lo que se resta ya se vendió, el stock quedaría negativo: la app lo avisa y deja guardar igual, para que se vea que algo no cierra.\n\nQueda en el historial: el stock y el costo de cada producto y el monto de la compra con el antes y el después, y el motivo con lo que cambió. Lo hace quien está al mando.',
    palabrasClave: ['corregir ingreso', 'corregir compra', 'editar ingreso', 'modificar compra', 'ingreso mal', 'me equivoque en la cantidad', 'costo mal', 'remito', 'detalle del ingreso', 'lapiz'],
    soloOwner: true,
    requiereSeccion: 'proveedores',
  },
  {
    id: 'borrar-movimiento-proveedor',
    categoria: 'Proveedores',
    pregunta: 'Cargué mal una compra o un pago, ¿cómo lo borro?',
    respuesta:
      'En la lista de movimientos de la cuenta corriente, cada uno tiene su botón "Borrar". La app deshace también lo que ese movimiento había provocado:\n\nSi borrás un PAGO, se borra además el gasto que había generado en Gastos, así no queda un gasto de más inflando el mes.\n\nSi borrás una COMPRA, se descuenta del stock lo que esa compra había sumado. Lo único que no se revierte solo es el costo que quedó cargado en cada producto (la app no sabe cuál era el anterior): si hace falta, corregilo a mano desde Productos o desde la tabla de costos del mismo proveedor.',
    palabrasClave: ['borrar compra', 'borrar pago', 'me equivoque', 'deshacer', 'anular'],
    requiereSeccion: 'proveedores',
  },

  // ---------- Gastos ----------
  {
    id: 'cuenta-de-un-gasto',
    categoria: 'Gastos',
    pregunta: '¿Cómo anoto de qué cuenta salió un gasto?',
    respuesta:
      'Al cargarlo hay un campo "¿De qué cuenta salió?" con caja grande, banco y Mercado Pago. Es opcional, pero conviene completarlo: es lo que después permite comparar cada cuenta con su resumen.\n\nLos gastos que salen del cajón del turno se cargan desde Caja, en "Egresos", y ya quedan contra ese turno. Lo pagado por transferencia durante el turno también se puede cargar desde ahí, con «Pago por transferencia»: queda como gasto de la cuenta, igual que acá, y el cierre no lo descuenta.\n\nA los gastos que ya están cargados también se les puede poner la cuenta: en la lista de Gastos, cada uno tiene un selector abajo. Sirve para los movimientos viejos, que se cargaron cuando este campo no existía.',
    palabrasClave: ['cuenta', 'banco', 'mercado pago', 'de donde salio', 'conciliar', 'clasificar'],
    requiereSeccion: 'gastos',
  },
  {
    id: 'fijo-variable',
    categoria: 'Gastos',
    pregunta: '¿Qué diferencia hay entre un gasto fijo y uno variable?',
    respuesta:
      'Un gasto fijo se paga todos los meses más o menos igual, vendas mucho o poco (alquiler, sueldos, contador). Un gasto variable depende de cuánto se vende (flete, packaging). Esta diferencia importa para el reporte: los variables se restan del margen de contribución, los fijos se restan después, para llegar al resultado final del mes.\n\nLas comisiones de tarjeta no se cargan como gasto: Reportes las calcula con el % de cada cobro. Los pagos a proveedores y los retiros de los dueños se cargan, pero no restan en el resultado (ver «¿Qué resta en el resultado del mes y qué no?»).',
    palabrasClave: ['margen de contribucion', 'resultado del mes'],
    requiereSeccion: 'gastos',
  },
  {
    id: 'desglose-gastos',
    categoria: 'Reportes',
    pregunta: '¿Cómo veo de qué están hechos los gastos del mes?',
    respuesta:
      'En Reportes, debajo de "Cómo se arma", está la tarjeta "Gastos del mes en detalle". Separa los gastos en fijos y variables —que es lo que cambia el cálculo del margen— y adentro los agrupa por categoría, de mayor a menor, con cuánto pesa cada una.\n\nTocando una categoría se despliega el detalle: cada gasto con su fecha, su concepto y su monto. Los que salieron de la caja del turno (en vez de la caja grande) quedan marcados, para poder distinguirlos.',
    palabrasClave: ['desglose', 'detalle de gastos', 'en que se gasto', 'categorias'],
    soloOwner: true,
    requiereSeccion: 'reportes',
  },
  {
    id: 'cargar-gasto',
    categoria: 'Gastos',
    pregunta: '¿Cómo cargo un gasto?',
    respuesta:
      'En Gastos, tocá "+ Cargar gasto". Elegí si es un gasto pagado con la caja grande o un ingreso a la caja grande, la fecha, el monto, el concepto, la categoría, y si es fijo o variable (la app sugiere una opción según la categoría, pero se puede cambiar).\n\nEl formulario abre en PROVEEDORES y marcado como variable, igual que los pagos que se cargan desde Proveedores. Alquiler, servicios, sueldos, contador, impuestos y mantenimiento arrancan como fijos.',
    requiereSeccion: 'gastos',
  },
  {
    id: 'borrar-gasto',
    categoria: 'Gastos',
    pregunta: 'Quiero borrar un gasto y no me aparece el botón, ¿por qué?',
    respuesta:
      'Porque ese gasto salió de la caja de un turno que ya está cerrado. Es parte de la cuenta de ese turno: si se borra, cambia el efectivo que tenía que haber y el arqueo deja de coincidir.\n\nEn ese renglón, en lugar de «Borrar», dice «Es de un turno cerrado: lo borra quien está al mando». Avisale a quien está al mando del local: lo puede borrar, y la app le avisa antes qué turno se mueve.\n\nLos gastos de un turno que sigue abierto y los que se pagaron con la caja grande se borran como siempre. Todo borrado queda en el historial con quién lo hizo.',
    palabrasClave: ['borrar gasto', 'eliminar gasto', 'no puedo borrar', 'turno cerrado', 'egreso', 'no aparece borrar'],
    requiereSeccion: 'gastos',
  },

  // ---------- Reportes ----------
  {
    id: 'margen-contribucion',
    categoria: 'Reportes',
    pregunta: '¿Qué es el margen de contribución?',
    respuesta:
      'Es lo que queda de las ventas después de restar el costo de la mercadería vendida y los gastos variables. Ese número tiene que alcanzar para cubrir los gastos fijos (alquiler, sueldos) — si sobra, el mes dio a favor; si no alcanza, dio en contra. Se ve completo en Reportes, con el detalle de cómo se arma.',
    requiereSeccion: 'reportes',
  },
  {
    id: 'resultado-del-mes',
    categoria: 'Reportes',
    pregunta: '¿Qué resta en el resultado del mes y qué no?',
    respuesta:
      'Desde el 18/12, Reportes arma el resultado así (igual en Por mes y en Por año): ventas, menos el costo de la mercadería vendida, menos los gastos variables, da el margen de contribución. Al margen se le restan las comisiones de tarjeta, el impuesto a los débitos y créditos y los gastos fijos, y eso da el resultado del mes.\n\n• Los pagos a proveedores (categoría PROVEEDORES) no restan. La mercadería ya resta como costo de lo que se vende: si también restara el pago, se contaría dos veces. Se siguen viendo en Gastos y en la cuenta corriente del proveedor. Si un gasto de PROVEEDORES no es mercadería (un servicio, un flete aparte), pasalo a su categoría para que reste.\n\n• Los retiros de los dueños (RETIRO SOCIOS) no son un gasto del negocio. Van abajo del resultado: «Retiros de los dueños» y «Lo que queda después de los retiros».\n\n• Las comisiones de tarjeta salen del % que tenía el plan cuando se cobró. Los cobros de antes, que no guardaron su %, se estiman con el % que tiene HOY su plan (o su tarjeta con esas cuotas), en un renglón aparte: «Comisiones estimadas de cobros viejos». Si el % cambió desde entonces, ese número es aproximado. Los que no tienen con qué estimarse (sin % en su plan, o con dos posibles) no restan, y Reportes avisa cuántos son: ahí el resultado sale más alto que el real. El % se carga en Ajustes → Tarjetas y planes.\n\n• El impuesto a los débitos y créditos se resta solo de lo que entra en las cuentas marcadas en Ajustes → Cuentas del negocio. Si ya lo cargás como gasto en IMPUESTOS, no marques la cuenta, para no contarlo dos veces.\n\n• Las ventas sin costo cargado no restan nada: mientras haya, el margen y el resultado salen más altos que los reales. Reportes dice cuántas son.',
    palabrasClave: ['resultado del mes', 'resultado del año', 'por año', 'proveedores', 'retiros', 'retiro socios', 'comisiones', 'comision de tarjeta', 'comisiones estimadas', 'cobros viejos', 'impuesto al cheque', 'debitos y creditos', 'cuenta dos veces'],
    soloOwner: true,
    requiereSeccion: 'reportes',
  },
  {
    id: 'margen-no-cierra',
    categoria: 'Reportes',
    pregunta: '¿Por qué el margen de contribución no coincide con lo que sé que gané?',
    respuesta:
      'Lo más probable es que haya productos vendidos con el costo de compra vencido o sin cargar (mirá el aviso "COSTO VIEJO"). Como el margen se calcula con el costo que está cargado en ese momento, si ese costo está desactualizado el número sale más alto de lo real. Reportes muestra, mes a mes, la lista de productos que más afectan este problema — actualizando esos primero, el número se corrige solo.',
    palabrasClave: ['no coincide', 'esta mal', 'no cierra el numero'],
    requiereSeccion: 'reportes',
  },
  {
    id: 'reporte-anual',
    categoria: 'Reportes',
    pregunta: '¿Puedo ver el año completo en vez de un mes?',
    respuesta:
      'Sí. Arriba de todo en Reportes hay dos pestañas: "Por mes" y "Por año". En la anual elegís el año y ves el resultado del año entero, cómo se arma, y una tabla mes por mes con las ventas, el margen y el resultado de cada uno, para ver la evolución.\n\nTambién te muestra el promedio de ventas por mes, cuál fue el mejor mes y cuál el más flojo, el desglose de los gastos del año y los productos que más facturaron.\n\nEl mes que todavía está corriendo aparece marcado como "en curso". Lo vendido suma al total del año, pero ese mes no se usa para el promedio ni para elegir el mejor y el más flojo: como todavía le faltan días, siempre saldría el más flojo y bajaría el promedio sin que eso signifique nada.\n\nSolo aparecen los meses que tienen algo cargado: un año recién empezado no se llena de meses en cero.',
    palabrasClave: ['anual', 'año', 'todo el año', 'evolucion', 'comparar meses'],
    soloOwner: true,
    requiereSeccion: 'reportes',
  },
  {
    id: 'meses-viejos-planilla',
    categoria: 'Reportes',
    pregunta: '¿De dónde salen los meses anteriores a que empezáramos a usar la app?',
    respuesta:
      'Todo 2026 desde enero se trajo de las planillas de Excel que se usaban antes. Son 2.141 ventas y 482 turnos que la app carga sola la primera vez que se abre, así el reporte anual tiene el año completo y no arranca del día que empezaste a usarla.\n\nEsa carga no pisa nada: un turno que abriste y cerraste vos desde la app queda intacto aunque la planilla tenga ese mismo día.\n\nCada mes importado se controló contra los totales que la propia planilla calculaba: de 482 turnos, 480 dan exactamente igual. Los otros dos son errores de la planilla vieja (una venta que su fórmula no sumaba y otra anotada dos veces), y en la app están bien.',
    palabrasClave: ['excel', 'planilla', 'historico', 'meses viejos', 'enero', 'importado'],
    soloOwner: true,
    requiereSeccion: 'reportes',
  },
  {
    id: 'ver-mes-anterior',
    categoria: 'Reportes',
    pregunta: '¿Cómo veo el reporte de un mes anterior?',
    respuesta:
      'En Reportes, arriba de todo hay un selector de mes. Cambialo y todos los números de la pantalla (margen, actividad, ranking de productos, día por día) se recalculan para ese mes.',
    requiereSeccion: 'reportes',
  },

  // ---------- Sincronización y respaldo ----------
  {
    id: 'pasar-venta-de-turno',
    categoria: 'Caja',
    pregunta: 'Cargué una venta en el turno equivocado, ¿cómo la paso al otro?',
    respuesta:
      'En la lista de ventas del turno, cada venta tiene un botón "Pasar a mañana" o "Pasar a tarde", según cuál sea el otro turno del día. La plata deja de contar en esta caja y pasa a contar en la otra, y queda registrado en el historial.\n\nSolo se puede entre turnos del MISMO día, y solo si los dos están abiertos. Si alguno está cerrado, la app te va a decir que lo reabras primero: un turno cerrado se cerró contando una plata, y meterle o sacarle una venta después haría que ese conteo ya no corresponda. Reabriéndolo, el cierre se vuelve a contar con la plata de verdad.\n\nUn ticket con varios productos pasa entero, con su recargo si tiene.',
    palabrasClave: ['pasar venta', 'turno equivocado', 'mover venta', 'mañana', 'tarde'],
    requiereSeccion: 'caja',
  },
  {
    id: 'turnos-repetidos-mes',
    categoria: 'Caja',
    pregunta: '¿Cómo encuentro todos los días con turnos repetidos de un mes?',
    respuesta:
      'Ajustes → "Turnos del día" → elegí el mes en "Buscar días con turnos repetidos". La app te muestra solo los días que tienen más de un turno cargado para el mismo momento, y tocando uno lo abrís abajo para ver los dos y borrar el que sobra.\n\nSin eso había que entrar día por día a ciegas, 31 veces por mes.',
    palabrasClave: ['duplicados', 'repetidos', 'mes', 'agosto', 'buscar'],
    soloOwner: true,
  },
  {
    id: 'borrar-turno',
    categoria: 'Caja',
    pregunta: 'Quedó el mismo día cargado dos veces, ¿cómo saco el que sobra?',
    respuesta:
      'Ajustes → "Turnos del día". Elegís el día y ahí se ven todos los turnos cargados, incluso si hay dos para el mismo momento — en Caja se ve uno solo, por eso el duplicado parece invisible.\n\nCada uno muestra la caja inicial, cuántas ventas tiene, por cuánto y quién atendió, así se distingue cuál es el bueno. El que sobra se borra con "Borrar este turno": te muestra todo lo que se va a borrar, te pide confirmar, y después te pide el motivo, que es obligatorio.\n\nSe borra el turno con sus ventas y sus movimientos de caja. Queda registrado en el historial con tu nombre y el motivo, y no se puede deshacer.\n\nEl stock no se devuelve, a propósito: se descontó en el dispositivo donde se cargó la venta, así que devolverlo acá lo dejaría inflado. Si hace falta, se corrige a mano.',
    palabrasClave: ['borrar turno', 'duplicado', 'dos veces', 'turno repetido', 'sacar turno'],
    soloOwner: true,
  },
  {
    id: 'turno-borrado-vuelve',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Si borro un turno, ¿puede volver a aparecer solo?',
    respuesta:
      'No. Cuando se borra algo a propósito queda anotado como borrado, y los demás dispositivos lo respetan.\n\nHace falta porque cada dispositivo, al abrir la app, sube lo que tiene y el servidor no. Sin esa marca, un celular que estaba apagado cuando se borró el turno lo volvería a subir al encenderse, y el borrado se desharía solo.\n\nEl borrado llega a todos los dispositivos en segundos, igual que cualquier otro cambio. Un dispositivo que esté apagado lo recibe la próxima vez que abra la app con internet.',
    palabrasClave: ['vuelve a aparecer', 'resucita', 'borrado', 'duplicado otra vez'],
    soloOwner: true,
  },
  {
    id: 'carteles-sin-conectar',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Me aparece un cartel rojo que dice que el dispositivo no está conectado',
    respuesta:
      'Quiere decir que ese aparato no tiene activada la sincronización: lo que cargues ahí se guarda solo en ese aparato, no lo ve nadie más del equipo, y se pierde si el aparato se pierde o se rompe.\n\nNo sigas cargando: avisá para que lo conecten. Se arregla actualizando la app e iniciando sesión; si ya cargaste cosas ahí, avisá antes de borrar nada, porque ese aparato puede ser la única copia.\n\nEl cartel está arriba de todo y en todas las pantallas a propósito. Este aviso existía antes pero estaba escondido en Ajustes, donde un empleado ni siquiera entra, y por eso un celular estuvo tres días cargando datos que nadie veía.',
    palabrasClave: ['no conectado', 'cartel rojo', 'sin nube', 'no sube', 'solo en este dispositivo'],
  },
  {
    id: 'venta-rechazo-stock',
    categoria: 'Caja',
    pregunta: 'Cargué una venta y salió el cartel rojo «no aceptó un cambio en productos». ¿Se guardó la venta?',
    respuesta:
      'Sí: la venta se guarda aparte y siempre entra. Lo que el servidor rechazaba era el descuento de stock de ese producto.\n\nPasaba así: Sandra cambiaba el precio de un producto en su computadora, tu celular todavía no lo había recibido (sin señal, o la app cerrada), y al vender, la app mandaba el producto entero con el precio viejo. Como un empleado no puede tocar el precio, el servidor rechazaba todo el cambio, y el stock quedaba sin descontar.\n\nDesde la versión del 31/10 cada cambio manda solo lo que tocaste —en una venta, el stock— y esto no vuelve a pasar. Si te sigue saliendo ese cartel, tocá Actualizar 🔄 y fijate en Ajustes que la versión sea del 31/10 o posterior.',
    palabrasClave: ['cartel rojo', 'no acepto', 'rechazo', 'venta no se guardo', 'stock', 'empleado'],
    requiereSeccion: 'caja',
  },
  {
    id: 'turno-cargado-dos-veces',
    categoria: 'Caja',
    pregunta: 'El Panel dice que un turno está cargado más de una vez. ¿Qué pasó y qué hago?',
    respuesta:
      'Hay dos turnos para la misma fecha y el mismo horario (dos «29/10 mañana», por ejemplo). Pasa cuando dos aparatos cargan el mismo turno sin verse: uno estaba sin señal o con la app atrasada, desde el otro se volvió a cargar, y cuando el primero se conectó subió el suyo al lado.\n\nEs un problema porque Caja muestra uno solo de los dos, pero los reportes suman las ventas de los dos, así que ese día figura vendido de más.\n\nEntrá a Turnos del día (desde el aviso, o desde Ajustes) y elegí la fecha: aparecen los dos turnos, con cuántas ventas tiene cada uno y por cuánto. Si uno es copia del otro, borralo: te pide el motivo y queda en el historial. Si cada uno tiene ventas distintas, primero pasá las ventas de uno al otro desde Caja, y recién después borrá el que quedó vacío.\n\nDesde la versión del 31/10 la app frena esto antes de que pase: ver «Hay cargas de este aparato que no se subieron». Y desde la del 06/11, el aviso no cuenta los turnos retenidos en ese aparato: esos están solo ahí y se resuelven en Ajustes → «Cargas retenidas».\n\nLos repetidos de la importación de la planilla vieja (los meses hasta agosto, con la nota «Importado desde la planilla de Google Sheets.») tampoco avisan: no los cargó nadie desde la app y no hace falta borrarlos de a uno: un dueño los limpia de una vez (ver «¿Cómo se limpian los turnos repetidos de la importación de la planilla vieja?»). Se ven contados en una línea de la revisión completa del Panel y en Turnos del día, con el cartel «de la importación».',
    palabrasClave: ['turno repetido', 'duplicado', 'dos turnos', 'dos veces', 'turnos del dia', 'sumado doble', 'importacion', '217 turnos', 'planilla'],
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'limpiar-turnos-importacion',
    categoria: 'Caja',
    pregunta: '¿Cómo se limpian los turnos repetidos de la importación de la planilla vieja?',
    respuesta:
      'Los limpia un dueño desde Turnos del día → «Limpiar los turnos repetidos de la importación» (solo aparece si hay). Son las copias de los meses de la planilla vieja, de enero a agosto, que trajo cada aparato: los reportes de esos meses suman sus ventas de más.\n\nPrimero «Armar la lista», que no borra nada. Dice cuántos turnos copia se borran, con cuántas ventas y movimientos y cuánta plata estaban sumando de más los reportes, y cuáles no se tocan.\n\nSe borran solo las copias iguales: las mismas ventas, los mismos movimientos de caja y el mismo conteo. Queda un turno por fecha y horario: el cargado desde la app, si hay uno, o si no cualquiera de las copias, que son iguales. Las que no son iguales no se tocan, porque una puede tener la versión corregida de la importación y juntarlas contaría dos veces lo corregido. Esas se miran a mano con «Ver el día».\n\nAntes de borrar pregunta, con los números. Cada turno se borra con sus ventas y movimientos, con constancia para que ningún aparato atrasado lo vuelva a subir, y queda en el historial con el motivo «Limpieza de turnos repetidos de la importación». Al terminar confirma con el servidor que los turnos ya no están y que las constancias llegaron. Si algo cambió desde que se armó la lista, ese turno no se toca.\n\nEl stock no cambia: estas ventas son de hace meses.',
    palabrasClave: ['turnos repetidos', 'importacion', 'planilla', 'limpiar', 'copias', 'reportes de mas', 'duplicados'],
    soloOwner: true,
    soloDueno: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'cerrar-turnos-viejos-sin-conteo',
    categoria: 'Caja',
    pregunta: 'Hay turnos de hace días o meses que quedaron abiertos y nadie los va a contar. ¿Cómo se cierran?',
    respuesta:
      'Los cierra un dueño desde Turnos del día → «Turnos viejos que quedaron abiertos» (solo aparece si hay). Son los turnos abiertos de hace 3 días o más: el número se puede cambiar arriba de la lista.\n\nDe cada uno se ve la fecha, el turno, quién lo abrió, cuántas ventas tiene y cuánto efectivo tendría que haber habido en el cajón. Vienen todos tildados: destildá los que alguien todavía va a contar, o usá «Todos» y «Ninguno».\n\n«Cerrar los elegidos sin conteo» pregunta antes cuántos son y de qué fecha a qué fecha. Quedan cerrados con la marca «cerrado sin conteo: turno viejo», sin arqueo de cierre ni diferencia (no se inventa ningún número), y no piden visto bueno. Sus ventas y egresos quedan como están. Queda en el historial, turno por turno, con el motivo «Cerrado sin conteo: turno viejo». En la Caja, ese turno dice quién lo cerró así y cuándo.\n\nNo cuentan como cierre con diferencia en los reportes ni en el Panel, que deja de reclamarlos como abiertos.\n\nLos que tienen un pedido de cierre esperando no aparecen para cerrar: tienen un conteo de verdad y se autorizan desde la Caja, como siempre.',
    palabrasClave: ['turnos abiertos', 'turno viejo', 'sin conteo', 'cerrar turnos', 'quedaron abiertos', 'panel en rojo', 'sin cerrar'],
    soloOwner: true,
    soloDueno: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'cartel-servidor-no-acepto',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Me apareció un cartel rojo: "El servidor no aceptó un cambio". ¿Qué hago?',
    respuesta:
      'Quiere decir que lo que cargaste no quedó guardado en el servidor. Lo que ves ahora en pantalla es lo que el servidor tiene, así que puede que tu cambio se haya deshecho.\n\nEl cartel dice el motivo, por ejemplo con qué rol figura tu usuario en el servidor o qué dato quedaba vacío. Sacale una foto y mandásela a Emmanuel, y después tocá "Entendido".\n\nNo hace falta que vuelvas a cargar lo mismo enseguida: si el motivo es del servidor, va a volver a pasar. Esperá a que te avisen que está arreglado.\n\nCuando lo único que fallaba era un dato que el cambio dejaba vacío (por ejemplo el proveedor), la app lo vuelve a mandar sola sin tocar ese dato, y en ese caso no aparece ningún cartel: el cambio entra.',
    palabrasClave: ['no acepto', 'rechazo', 'cartel rojo', 'no se guardo', 'se deshizo', 'volvio'],
  },
  {
    id: 'cargas-retenidas',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Apareció un cartel: «Hay cargas de este aparato que no se subieron, a propósito». ¿Qué pasó?',
    respuesta:
      'Este aparato tenía guardado un turno con sus ventas que nunca había llegado al servidor (estuvo sin señal, o con la app fallando), y mientras tanto ese mismo turno —misma fecha y mismo horario— se cargó desde otro aparato. Al conectarse, la app lo notó y frenó la subida: si subía el suyo al lado del otro, el día quedaba vendido dos veces.\n\nNo se perdió nada y no se duplicó nada: el turno sigue guardado en este aparato, y el servidor tiene el que se cargó desde el otro.\n\nQué hacer: avisale a Emmanuel o a Sandra. Lo resuelven desde Ajustes de este mismo aparato, en «Cargas retenidas», donde cada turno retenido tiene dos botones: «Ya está cargado: descartar» (se borra de este aparato nada más, el servidor no cambia) y «Falta de verdad: subirlo» (se sube igual, y quedan dos turnos para esa fecha, que después se ven en Turnos del día). Mientras tanto podés seguir trabajando normal.\n\nCuando son muchos —una importación vieja de la planilla, por ejemplo— la tarjeta los compara uno por uno con el turno que tiene el servidor: mismas ventas, mismos montos, mismos medios de pago y mismos egresos. Los que coinciden en todo se pueden sacar de este aparato de una sola vez con «Sacar de este aparato las copias exactas»: la app dice cuántos turnos y ventas son antes de hacerlo, el servidor no cambia, y queda un renglón en el historial con el motivo. Los que no coinciden quedan en la lista para mirarlos de a uno. El Panel no cuenta lo retenido como turnos repetidos: está solo en este aparato.\n\nEste freno actúa sobre la subida que hace la app al iniciar sesión. Lo que se carga con la sesión ya abierta y sin señal se sube solo al volver la señal, como siempre.',
    palabrasClave: ['retenido', 'no se subieron', 'a proposito', 'cargas retenidas', 'duplicar', 'turno repetido'],
  },
  {
    id: 'borrar-app-del-celular',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Voy a borrar la app del celular, ¿se pierde algo? ¿Alcanza con borrar el ícono?',
    respuesta:
      'Antes de borrar nada, fijate en Ajustes si dice que hay cosas sin subir o cargas retenidas. Si hay, avisá primero: ese celular puede ser la única copia de esas ventas.\n\nBorrar el ícono no alcanza. En Android la app guarda sus datos adentro de Chrome, y siguen ahí aunque se desinstale. Para que no quede nada: sin abrir la app, en Chrome → ⋮ → Configuración → Configuración de sitios → Todos los sitios → app.elclubdelmate.com → «Borrar y restablecer». Recién después, mantené apretado el ícono y desinstalala (si pregunta si también borrar los datos de Chrome, decí que sí). En iPhone, borrar la app de la pantalla alcanza; por las dudas, Ajustes → Safari → Avanzado → Datos de sitios web → app.elclubdelmate.com → Eliminar.\n\nLo que ya estaba en el servidor no se pierde: al volver a instalarla y entrar con tu usuario, baja todo de nuevo. Lo único que se pierde es lo que estaba solo en ese celular y nunca llegó a subir.',
    palabrasClave: ['desinstalar', 'borrar la app', 'eliminar', 'reinstalar', 'datos del sitio', 'chrome', 'icono'],
  },
  {
    id: 'cartel-sin-subir',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Dice "hay N cosas sin subir al servidor", ¿qué hago?',
    respuesta:
      'Significa que este aparato tiene cosas guardadas que el servidor no tiene. Normalmente es pasajero: pasa cuando se cargó algo sin señal, y se sube solo apenas vuelve internet.\n\nSi el número no baja en un minuto, la app revisa sola qué es cada cosa: sube lo que faltaba, saca de este aparato lo que ya se había borrado a propósito desde otro, y deja a la vista lo que el servidor no acepta. Tocá «Ver qué es» en el cartel para ver la lista y qué se hizo con cada cosa. Desde ahí también podés tocar «Revisar ahora».\n\nLo único que sigue contando después de revisar es lo que el servidor no acepta, con el motivo al lado. Sacale una foto y mandásela a Emmanuel. Mientras tanto podés seguir cargando: lo que cargás en el momento sube enseguida, aparte. Eso sí, no borres los datos de la app ni la desinstales, porque ese aparato puede ser la única copia de lo que figura ahí.\n\nNo cuentan, a propósito: los turnos retenidos para no duplicarlos (tienen su propio cartel rojo) y los renglones del historial firmados por otra persona, que suben solos cuando esa persona entra desde ese aparato.\n\nSi el aparato no está recibiendo alguna parte (hay un cartel rojo que lo dice), lo de esa parte no se sube en la revisión: podría ser algo que se borró a propósito desde otro aparato, y subirlo lo reviviría. Se revisa solo cuando vuelve a recibir.',
    palabrasClave: ['sin subir', 'pendiente', 'no sincroniza', 'no llega', 'cartel', 'ver que es', 'revisar', 'no baja', '1 cosa', '3 cosas'],
  },
  {
    id: 'feriados',
    categoria: 'Panel y pendientes',
    pregunta: '¿El Panel reclama la caja de un feriado?',
    respuesta:
      'No. Los domingos y los feriados nacionales el local no abre, así que ni el Panel ni «Cómo venimos» reclaman la caja de esos días. Un feriado, el Panel dice «Hoy es feriado».\n\nLos días no laborables con fines turísticos (los «puentes») sí se cuentan: ahí cada comercio decide si abre. Si el local no abrió, el aviso lo dice como siempre: «puede ser que el local haya estado cerrado».\n\nSi el local abre un feriado, el turno se carga como siempre y cuenta.\n\nLa lista de feriados viene en la app. Si falta uno, avisale a Emmanuel.',
    palabrasClave: ['feriado', 'feriados', 'cerrado', 'puente', 'no laborable', 'dia sin caja', 'domingo', 'fin de semana largo'],
    requiereSeccion: 'caja',
  },
  {
    id: 'como-venimos',
    categoria: 'Panel y pendientes',
    pregunta: '¿Cómo sé si el equipo está cargando en la app y no en el cuaderno o en el Excel?',
    respuesta:
      'En Ajustes → «Cómo venimos». Muestra las últimas seis semanas, una tarjeta por semana:\n\n• Caja cargada: de lunes a sábado, cuántos días tienen al menos un turno, y cuáles no. Los feriados nacionales no se cuentan y se nombran en la tarjeta.\n• Turnos de días anteriores que siguen abiertos.\n• Ventas, y qué parte se cargó el mismo día. Las «después» se pasaron más tarde, casi siempre desde el cuaderno.\n• Ventas sin código.\n• Costos actualizados e ingresos de mercadería: lo que entró de los proveedores y se cargó en la app esa semana. Si llegó mercadería y los dos números están en cero, se anotó en otro lado.\n\nCada semana lleva un cartel: «BIEN», «PARA MIRAR» (más de una de cada diez ventas se cargó después) o «FALTA CARGAR» (faltó la caja de algún día o quedó un turno sin cerrar).\n\n«Copiar el resumen» deja las seis semanas en texto, para pegar en WhatsApp.\n\nLa pantalla no cambia nada y no tiene números por persona: es para ver qué parte de la app todavía cuesta más que el cuaderno, y arreglar esa parte.',
    palabrasClave: [
      'uso',
      'seguimiento',
      'como venimos',
      'excel',
      'cuaderno',
      'cargan en el dia',
      'dias sin caja',
      'semana',
      'lunes',
      'resumen semanal',
    ],
    soloOwner: true,
  },
  {
    id: 'cargar-apenas-abro',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Cargué algo y después no estaba, o volvió algo que había borrado. ¿Puede pasar?',
    respuesta:
      'Podía pasar hasta el 19/11, y ese día se arregló.\n\nEl problema: mientras la app estaba recibiendo datos del servidor —al abrirla, sobre todo, o en el medio de una carga de varios pasos— lo que uno cargaba en ese rato quedaba guardado en el aparato pero no se mandaba al servidor. Si era algo nuevo (una venta, un turno) subía más tarde, y de ahí el cartel de «cosas sin subir» que aparecía y se iba. Si era un cambio sobre algo que ya existía (cerrar un turno, cambiar un precio) o un borrado, no subía, y al abrir la app de nuevo se veía otra vez lo viejo.\n\nDesde el 19/11 lo que cargás se manda siempre, esté la app recibiendo o no. No hace falta esperar a que termine de abrir para empezar a trabajar. Y desde ese día la app termina de ponerse al día mucho más rápido cuando la abrís.\n\nEl mismo día se cerró otro camino por el que algo borrado podía volver: un aparato que estaba cerrado mientras desde otro se borraba un gasto, una compra o un pago ya no lo vuelve a subir cuando se abre.\n\nLo que se haya perdido antes de esa fecha no se recupera solo. Si ves un turno abierto que estabas segura de haber cerrado, o un dato que habías cambiado y está como antes, avisale a quien está al mando: se corrige a mano.\n\nOtro caso, arreglado el 22/12: cambiar una parte de algo que tiene varias —un % del descuento por medio de pago en Ajustes, los billetes al corregir la apertura o el conteo de un cierre— decía «Listo», pero al servidor no llegaba, y al rato el aparato volvía a mostrar lo de antes. Desde el 22/12 llega entero. Si cambiaste algo así antes y lo ves como estaba, volvé a cargarlo una vez.\n\nPara tener la versión nueva, tocá «Actualizar» cuando la app lo ofrezca.',
    palabrasClave: [
      'no se guardo',
      'no me guardo',
      'desaparecio',
      'volvio',
      'volvio lo borrado',
      'turno abierto',
      'cerre y aparece abierto',
      'se perdio',
      'no subio',
      'apenas abro',
      'esperar',
      'descuento volvio',
      'sin descuento',
      'porcentaje no queda',
      'billetes',
      'listo pero no',
    ],
  },
  {
    id: 'app-lenta',
    categoria: 'Sincronización y respaldo',
    pregunta: 'La app va lenta en la PC del local. ¿Se puede hacer algo?',
    respuesta:
      'Se está trabajando en eso desde el 28/11. Ese día se arreglaron tres cosas que la frenaban, sobre todo al abrirla: volvía a guardar todo lo que ya tenía cada vez que se abría, el control automático (el Panel, los avisos y «Mi día») lo hacía cada pantalla por su cuenta, y la pantalla se volvía a dibujar entera con cada cosa que llegaba del servidor. En una PC común, al abrir la app queda trabada bastante menos rato que antes.\n\nLo que todavía falta es lo de con la app abierta, cuando otro aparato vende: con cada venta que llega, la app tarda en procesarla, y más cuanto más grande es la base. Es lo próximo.\n\nMientras tanto: tocá «Actualizar» cuando la app lo ofrezca, así tenés siempre lo último. Y si va lenta, avisale a Emmanuel con qué usuario y en qué aparato: sirve para saber si es la PC o la sesión.',
    palabrasClave: ['lenta', 'lento', 'tarda', 'se traba', 'se cuelga', 'pc del local', 'excel', 'demora'],
  },
  {
    id: 'no-esta-recibiendo',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Apareció un cartel: «Este aparato no está recibiendo los cambios de …». ¿Qué hago?',
    respuesta:
      'Quiere decir que este aparato dejó de enterarse de lo que se carga en los otros en esa parte (productos, ventas, turnos…). Lo que cargues acá se guarda y se sube igual: no se pierde nada. Lo que no te llega es lo de los demás: por ejemplo, un producto nuevo que cargaron en la PC.\n\nLa app lo vuelve a intentar sola, cada vez con un poco más de espera, y el cartel se va cuando vuelve a recibir. Si en diez minutos sigue, recargá la app. Si después de recargar sigue, sacale una foto y avisale a Emmanuel.\n\nSi el cartel dice que el servidor llegó al límite de lecturas del día, recargar no sirve: vuelve solo a la madrugada. Mientras tanto se puede seguir vendiendo; lo que no llega son los cambios de los otros aparatos.\n\nHasta el 13/11 esto pasaba sin cartel: el aparato dejaba de recibir hasta que alguien recargaba, y Ajustes igual decía «Sincronizado».',
    palabrasClave: ['no esta recibiendo', 'no me llega', 'no aparece', 'falta un producto', 'cartel rojo', 'recargar', 'limite de lecturas', 'sincronizado'],
  },
  {
    id: 'turno-no-llego',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Apareció un cartel rojo: «El turno del … no llegó al servidor». ¿Qué hago?',
    respuesta:
      'Quiere decir que ese turno está guardado solo en este aparato: el servidor no lo tiene, aunque sus ventas puede que sí. Mientras siga así, los demás no lo ven, y si este aparato se pierde o se borra la app, el turno se pierde con él.\n\nNo borres la app ni sus datos, no cierres la sesión y no vuelvas a cargar ese turno en otro aparato: quedaría repetido. Sacale una foto al cartel y avisale a Emmanuel. Desde ahí se decide cómo subirlo.\n\nLa app revisa los turnos de las últimas tres semanas, uno por uno, un rato después de abrirse y cada cinco minutos. Un turno recién abierto no avisa en los primeros dos minutos: puede estar viajando todavía.',
    palabrasClave: ['no llego al servidor', 'turno no subio', 'cartel rojo', 'turno perdido', 'solo en este aparato'],
  },
  {
    id: 'aviso-turnos-sin-subir',
    categoria: 'Sincronización y respaldo',
    pregunta: 'El Panel dice «N turnos no llegaron al servidor: sus ventas sí». ¿Qué es?',
    respuesta:
      'Hay ventas del mes cuyo turno no está en el servidor. Las ventas cuentan en los reportes, pero del turno falta todo lo demás: con cuánto abrió, el conteo del cierre y la diferencia. Pasó con tres turnos de Gabriela del 03/11 y el 04/11.\n\nCasi siempre el turno quedó guardado solo en el aparato donde se cargó. El aviso dice la fecha y quién lo cargó: en ese aparato tiene que aparecer el cartel rojo «El turno del … no llegó al servidor».\n\nSe completa desde Turnos del día (el aviso lleva ahí). Arriba de todo está la lista de los turnos que faltan, que se le pregunta al servidor al abrir la pantalla (hace falta conexión): lo que tenga guardado tu aparato no cuenta. De cada uno dice lo que se puede rearmar:\n• De dónde sale el horario: el historial; si no lo tiene, la hora de apertura o de cierre (en 24 horas, aunque en el servidor esté como «06:41 p. m.»), o la de las ventas, pero solo de las que se cargaron ese mismo día (una tarde cargada a la mañana siguiente desde el cuaderno tiene la hora de la carga). Si faltan los dos turnos de un día, el que cerró antes de las 14 es la mañana; si no, el que arrancó primero, y como control, el orden en que la caja engancha con el turno siguiente. Si no queda ningún dato del horario, ese turno no se rearma: dice que hay que mirarlo.\n• Con cuánto abrió: lo que contó el turno anterior al cerrar.\n• Cuánto contó al cerrar: lo que ya está en el servidor o el conteo del historial, billete por billete.\n• Cuánto tendría que haber dado y la diferencia.\n• Si engancha con el turno que sigue.\n\nUn turno que se borró a propósito (desde Turnos del día, con su motivo) no aparece aunque haya quedado alguna venta suya: rearmarlo sería revivirlo.\n\nA veces el turno está en el servidor a medias: con el conteo del cierre o un pedido de cierre, pero sin el día ni el horario. La lista lo dice («En el servidor está a medias») y se completa ese mismo, sin perder lo que tenía.\n\nMirala y tocá «Rearmar los N turnos»: pregunta cuántos va a rearmar y queda en el historial con su motivo. Las ventas y los egresos no se tocan. Si la caja no dio justa, el cierre espera tu visto bueno como cualquier otro. Si el turno había quedado con un pedido de cierre sin autorizar, queda abierto con ese pedido: lo autorizás en Caja, como cualquier cierre tardío.\n\nLo que no se puede saber no se inventa: si falta el turno anterior o el conteo del cierre, ese turno dice por qué y no se rearma.\n\nSi el aparato donde se cargó todavía tiene el turno, que no borren la app: es el mismo turno (el mismo id) y no queda repetido.',
    palabrasClave: ['turnos no llegaron', 'ventas sin turno', 'turno que falta', 'panel urgente', 'rearmar turno', 'completar turno'],
    soloOwner: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'pasar-al-turno-del-servidor',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Un turno que no llegó dice «Ya hay un turno del … en el servidor». ¿Qué hago?',
    respuesta:
      'Quiere decir que sus ventas están en el servidor, pero colgadas de un turno que no llegó, y que en el servidor ya hay otro turno de esa misma fecha y horario. No se arma otro: sus ventas van a ese.\n\nUn dueño tiene el botón «Pasar estas ventas al turno que ya está en el servidor», en Turnos del día, en la tarjeta «Turnos que no llegaron al servidor». Antes pregunta cuántas son y qué cambia: si ese turno ya está cerrado, lo que tendría que haber dado sube por lo cobrado en efectivo, así que su diferencia de caja se vuelve a calcular. Si esa plata ya estaba en el cajón cuando se contó, la diferencia mejora.\n\nSe pasan las ventas y los egresos de ese turno, y queda en el historial con su motivo. No se crea ningún turno.\n\n• Si avisa «ya parecen estar en ese turno»: hay ventas iguales (mismo producto, cantidad y precio) en el turno del servidor, seguramente porque alguien las volvió a cargar. Si son copias, NO las pases: tocá «Son copias: no pasarlas». No se pasa ni se borra nada: queda la constancia y el turno sale de la lista.\n\n• Si ya las pasaste y eran copias: abajo, en «Ventas pasadas al turno del servidor», está «Deshacer este pase». Las ventas vuelven al turno que no llegó, sin reabrir el turno del servidor ni tocar su hora de cierre, y queda en el historial. Después vuelven a la lista y ahí van «Son copias».\n\nOjo: las ventas de un turno que no llegó igual cuentan en Reportes por su fecha. Si son copias, ese mes las cuenta dos veces; sacarlas de ahí es borrarlas, y eso se decide aparte.\n\nLa lista mira las ventas de los últimos 60 días: un turno más viejo ya no aparece.',
    palabrasClave: ['ya hay un turno', 'pasar ventas', 'turno colgado', 'turno que no llego', 'turno del servidor', 'copias', 'deshacer el pase', 'ventas dobles'],
    soloOwner: true,
    soloDueno: true,
    requiereSeccion: 'caja',
  },
  {
    id: 'codigos-con-barra',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Hay productos que veo en un celular y no en otro, ¿por qué?',
    respuesta:
      'Había un problema con los 34 productos cuyo código lleva una barra (EL11/05, EL22/102 y los demás que empiezan con EL). Para el servidor la barra separa carpetas, así que esos productos se guardaban bien en el celular pero nunca llegaban a subir, y en los demás dispositivos no aparecían.\n\nPeor todavía: en la primera sincronización de un celular, el error cortaba la subida ahí mismo, y lo que venía después —proveedores, turnos, gastos— tampoco subía. De ahí salieron varios de los problemas de proveedores.\n\nYa está arreglado (17/10/2026). El código que ves no cambió: sigue siendo EL11/05. Lo que cambió es cómo se llama ese dato adentro del servidor. Se arregla solo la próxima vez que inicies sesión.',
    palabrasClave: ['barra', 'no aparece', 'no sube', 'EL11', 'falta un producto', 'desincronizado'],
    soloOwner: true,
  },
  {
    id: 'reactivar-proveedor',
    categoria: 'Proveedores',
    pregunta: 'Marqué un proveedor como inactivo por error, ¿cómo lo deshago?',
    respuesta:
      'Entrá al proveedor y tocá "Reactivar".\n\nOjo con esto: marcar un proveedor como inactivo también deja sus productos marcados como DESCONTINUADOS (es lo que apaga el aviso de "costo desactualizado", porque nadie va a actualizar el costo de algo que no se vuelve a comprar).\n\nAl reactivarlo, la app te pregunta si querés sacarles también esa marca. Te conviene decir que sí si lo habías marcado por error. Si en cambio esos productos de verdad se dejaron de vender, decí que no y quedan descontinuados.',
    palabrasClave: ['reactivar', 'inactivo', 'descontinuado', 'deshacer', 'error'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'caja-grande',
    categoria: 'Gastos',
    pregunta: '¿Dónde veo la caja grande y cuánta plata tiene?',
    respuesta:
      'En Gastos, arriba de todo, «Ver caja grande». La ven Emmanuel y Sandra.\n\nLa primera vez hay que contarla: «Contar la caja grande», cargás los billetes y guardás. Desde ahí la app lleva la cuenta sola: le suma los pases desde el cajón del turno y los ingresos, y le resta los gastos pagados con ella y los depósitos. Lo que la movió desde el último conteo aparece en una lista.\n\nConviene contarla de vez en cuando, por ejemplo una vez por semana. Como en el cierre del turno, primero se cuenta y después se ve cuánto debería haber. Si no da justo, falta anotar algo: un gasto pagado con esa plata, un pase, un depósito, o un ingreso que quedó en otra cuenta (ver «Saqué plata del cajero para la caja grande, ¿cómo la cargo?»).\n\nPara un depósito al banco o un pase a Mercado Pago: «Depositar o pasar plata». No es un gasto, la plata sigue siendo del negocio. Los pases desde el cajón del turno se siguen cargando en Caja, en Egresos.\n\nAbajo está la caja virtual: lo cobrado hoy y en el mes con débito, crédito, transferencia y QR, por medio y por la cuenta donde entró. Con QR o transferencia es la que se eligió al cobrar (desde el 9/12); con tarjeta, la de su plan.\n\nEl saldo del banco y de Mercado Pago está en la misma pantalla, en «Saldo de las cuentas» (ver «¿Cómo controlo el saldo del banco y de Mercado Pago?»).',
    palabrasClave: ['caja grande', 'saldo', 'contar', 'deposito', 'banco', 'mercado pago', 'caja virtual', 'tres cajas'],
    // La pantalla es solo para quien esta al mando: a un empleado no le sirve leer como se usa.
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'saldo-de-las-cuentas',
    categoria: 'Gastos',
    pregunta: '¿Cómo controlo el saldo del banco y de Mercado Pago?',
    respuesta:
      'En Gastos → «Ver caja grande», en «Saldo de las cuentas». Están las cuentas que no son efectivo: el Banco Santander, Mercado Pago y las que se agregaron en Ajustes (por ejemplo, el Macro).\n\nLa primera vez, tocá «Anotar el saldo de …», escribí el saldo que muestra hoy el home banking o la app de esa cuenta y guardá. Desde ahí la app calcula lo que debería haber:\n• le suma lo cobrado con QR o transferencia en esa cuenta;\n• le suma lo cobrado con tarjeta que, según los días de su plan, ya acreditó ahí, menos lo que se queda la procesadora según su plan;\n• le resta los gastos pagados desde esa cuenta y le suma o resta los pases (depósitos, extracciones) y los ingresos.\n\nCuenta lo que pasó después del saldo anotado, por la fecha de cada cosa. Un gasto de antes que se cargó después no se resta otra vez, porque ya estaba en ese saldo. Lo de tarjeta que acredita el mismo día del saldo anotado se toma como que ya estaba.\n\nCada tanto, por ejemplo una vez por semana, se vuelve a anotar. Antes de guardar se ve la diferencia con lo que debería haber. Esa diferencia es lo que la app no sabe: comisiones del banco o de Mercado Pago, impuestos, retenciones, débitos automáticos o algo que falta cargar. Si falta un gasto, cargalo como gasto de esa cuenta. Se puede dejar una nota, y en «Saldos anotados antes» quedan las diferencias.\n\nSi a un plan de tarjeta le faltan los días de acreditación, el % de la procesadora o la cuenta, arriba lo dice. Se carga en Ajustes → «Tarjetas y planes». Mientras tanto:\n• sin los días, esos cobros no entran, porque no se sabe si ya acreditaron, y se avisa cuántos son;\n• sin el %, entran enteros;\n• sin la cuenta, van a la de Ajustes → «Cuentas del negocio».\n\nNo cambia nada de lo cargado: es solo una cuenta.',
    palabrasClave: ['saldo', 'banco', 'santander', 'macro', 'mercado pago', 'home banking', 'conciliar', 'diferencia', 'anotar el saldo', 'cuanto hay en el banco'],
    // La pantalla es solo para quien esta al mando, como la caja grande.
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'cobros-por-cuenta',
    categoria: 'Gastos',
    pregunta: '¿Cómo saco la lista de lo que se cobró en una cuenta (el Macro, por ejemplo), para facturar?',
    respuesta:
      'En Gastos → «Ver caja grande», abajo de «Caja virtual», tocá «Ver cobro por cobro, por cuenta». Elegí la cuenta y el mes (o «Desde» y «Hasta»). Arriba dice el titular de esa cuenta, que es con quien se factura. Si no está cargado, se carga en Ajustes → «Cuentas del negocio».\n\nCada renglón es un cobro: la fecha, la hora y el turno, lo que se vendió, cómo se cobró (QR, transferencia o la tarjeta con su plan) y cuánto entró en esa cuenta. Abajo va el total.\n\n• Un ticket pagado con dos medios va con la parte de esa cuenta nada más, y dice de cuánto era el ticket entero.\n• Con tarjeta, cuenta la cuenta de su plan (Ajustes → «Tarjetas y planes»).\n• Un cambio de producto va con la diferencia que se cobró.\n• El efectivo no aparece: no entra en una cuenta.\n\nOjo con lo de antes del 9/12: los cobros con QR o transferencia de antes no guardaron la cuenta, y la app los pone todos en la de Ajustes → «Cuentas del negocio» → «Dónde acredita cada cobro». Lo mismo con un cambio de producto, o con un plan de tarjeta que no tenía cuenta. En la lista salen marcados «SIN CUENTA ELEGIDA»: revisalos antes de facturar.\n\n«Bajar la lista (para Excel)» baja un archivo que se abre con Excel o con Google Sheets, con un renglón por cobro y el total al final.\n\nNo cambia nada de lo cargado: es solo una lista.',
    palabrasClave: ['facturar', 'factura', 'macro', 'santander', 'mercado pago', 'listado', 'lista de ventas', 'por cuenta', 'qr', 'transferencia', 'titular', 'cuit', 'excel', 'csv', 'bajar'],
    // La pantalla es solo para quien esta al mando, como la caja grande.
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'ingreso-caja-grande',
    categoria: 'Gastos',
    pregunta: 'Saqué plata del cajero para la caja grande, ¿cómo la cargo?',
    respuesta:
      'En Gastos, «+ Cargar gasto», y en Tipo elegí «Ingreso a caja grande». La pregunta es «¿De dónde vino la plata?»:\n\n• Si salió del banco (una extracción del cajero) o de Mercado Pago, elegí esa cuenta. Queda como un pase: sale de esa cuenta y entra en la caja grande, igual que «Depositar o pasar plata». No es un ingreso nuevo: la plata ya era del negocio.\n• Si es plata que no venía de ninguna cuenta del negocio (por ejemplo, un aporte), elegí «De afuera».\n\nEl monto es lo que entró a la caja grande. El concepto es opcional («Extracción del cajero»).\n\nEn la lista de Gastos de ese mes, «Ingresos a caja grande» los muestra uno por uno. Hasta el 7/12 la pregunta era «¿De qué cuenta salió?», y un ingreso cargado con el banco quedaba como plata que entró AL banco: la caja grande no lo sumaba y daba menos de lo contado. Esos aparecen con un aviso amarillo. Quien está al mando lo corrige eligiendo de dónde vino la plata, y la caja grande pasa a sumarlo. Si de verdad era plata que entró al banco, se deja como está.',
    palabrasClave: ['cajero', 'extraccion', 'saque plata', 'ingreso a caja grande', 'de donde vino', 'banco', 'caja grande no da', 'aporte'],
    requiereSeccion: 'gastos',
  },
  {
    id: 'pedidos-insumos',
    categoria: 'Caja',
    pregunta: 'Se terminaron las bolsas o el papel, ¿dónde lo anoto?',
    respuesta:
      'En «🧻 Pedidos de insumos»: está abajo de todo en Caja («¿Falta algo en el local?» → «Anotar») y en Mi día. Escribí qué falta y, si querés, la cantidad o una nota (marca, medida), y tocá «Anotar». Si ya lo anotó otra persona, la app te avisa y no lo anota dos veces.\n\nEmmanuel y Sandra lo ven en el Panel y lo marcan «Pedido» cuando lo encargan y «Recibido» cuando llega; en la lista se ve en qué anda cada cosa y quién la pidió. Si anotaste algo que al final no hace falta, tocá «Ya no hace falta».\n\nEs para lo del local (bolsas, papel, rollos de ticket, limpieza). La mercadería para vender se le pide al proveedor.',
    palabrasClave: ['insumos', 'falta', 'bolsas', 'papel', 'rollos', 'ticket', 'limpieza', 'pedido', 'anotar', 'se termino'],
  },
  {
    id: 'equipamiento',
    categoria: 'Gastos',
    pregunta: '¿En qué categoría cargo algo que se compra para el local, como una compu o una heladera?',
    respuesta:
      'En EQUIPAMIENTO: lo que se compra para el local y queda (una compu, una heladera, una estantería). Arranca como gasto fijo, porque no depende de cuánto se vende.\n\nEntra en el resultado del mes en que se paga. Si se paga en cuotas, cada cuota en su mes: así la compra se reparte sola. Para llevar las cuotas, mirá «¿Cómo llevo una deuda en cuotas?».\n\nSi algo ya está cargado con otra categoría (por ejemplo, como OTROS), se corrige desde la lista de Gastos: al lado de cada gasto está el selector de la categoría. Toma el fijo o variable de la categoría nueva y queda en el historial. Lo puede hacer quien está al mando.',
    palabrasClave: ['equipamiento', 'inversion', 'compu', 'computadora', 'heladera', 'compra para el local', 'categoria', 'cambiar categoria', 'otros'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'asistente',
    categoria: 'Primeros pasos',
    pregunta: '¿Cómo le escribo al asistente desde la app?',
    respuesta:
      'En «Asistente», en el menú (si todavía no aparece, es que no está prendido). Escribí lo que necesites y tocá «Mandar». El asistente lo lee enseguida o, si mandás varios seguidos, dentro de los 10 minutos, y la respuesta aparece en la misma pantalla.\n\nLos mensajes los ven solo quienes están al mando y el asistente. No quedan guardados en el aparato: hace falta conexión para verlos.',
    palabrasClave: ['asistente', 'claude', 'mensaje', 'consulta', 'preguntar', 'chat'],
    soloOwner: true,
  },
  {
    id: 'cuentas-del-negocio',
    categoria: 'Gastos',
    pregunta: '¿Cómo cambio el nombre de una cuenta, agrego un banco o elijo dónde acredita cada cobro?',
    respuesta:
      'En Ajustes → «Cuentas del negocio». Están el cajón del turno y la caja grande (no se renombran ni se apagan), el Banco Santander, Mercado Pago y las que se agreguen con «+ Banco» o «+ Billetera virtual».\n\nDe cada una se puede cambiar el nombre, poner el titular (de quién es la cuenta: es lo que va a decir con qué CUIT se factura lo que se cobra ahí) y apagarla si ya no se usa. Una cuenta apagada deja de ofrecerse para elegir, pero lo que ya se cargó con ella se sigue viendo.\n\nCambiar un nombre no toca nada de lo cargado: cada gasto y cada pase guardan su cuenta, y se ven con el nombre nuevo. Lo que antes decía «Banco» ahora dice «Banco Santander».\n\nAbajo, «Dónde acredita cada cobro»: en qué cuenta entra lo cobrado con débito, crédito, transferencia y QR. Con QR y transferencia es la que viene elegida al cobrar, y en la Caja se puede elegir otra en cada cobro (ver «Cobro con QR o transferencia, ¿qué cuenta elijo?»). Cambiarla no mueve lo ya cobrado: cada cobro guarda su cuenta. Se ve en Caja grande → «Caja virtual».\n\nNo pongas números de cuenta ni CBU. Lo cambia quien está al mando y queda en el historial.',
    palabrasClave: ['cuentas', 'banco', 'santander', 'mercado pago', 'titular', 'acredita', 'agregar banco', 'cuenta nueva', 'qr'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'compras-de-bolsas',
    categoria: 'Gastos',
    pregunta: '¿Cómo cargo una compra de bolsas de regalo?',
    respuesta:
      'Como cualquier gasto, con la categoría BOLSAS DE REGALO (la seña, el saldo y el flete también). Esos gastos no restan en el resultado del mes: cada bolsa ya cuenta como costo de la venta que la llevó, desde que está cargado su costo en Ajustes → «Bolsa de regalo». En Gastos se ven aparte, abajo del total.\n\nSi una compra de bolsas de antes quedó cargada como OTROS, se puede pasar a BOLSAS DE REGALO desde la lista de Gastos, con el selector de la categoría: deja de restar en su mes. Hacelo solo con las compras de las bolsas que se venden con el costo de la bolsa ya cargado; si no, esas bolsas no se cuentan en ningún lado.',
    palabrasClave: ['bolsas', 'bolsa de regalo', 'compra de bolsas', 'packaging', 'categoria', 'doble', 'resultado'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'deuda-en-cuotas',
    categoria: 'Gastos',
    pregunta: '¿Cómo llevo una deuda del local en cuotas, por ejemplo con un dueño?',
    respuesta:
      'Con la agenda: Gastos → «📅 Vencimientos» → «Ver agenda» → «+ Agregar un vencimiento» → «Una deuda en cuotas». Se carga qué es, qué día del mes vence, el monto de cada cuota, cuántas cuotas son en total, la primera que paga el local, en qué mes vence esa cuota y a quién se le debe.\n\nPor ejemplo: algo del local que un dueño pagó con su tarjeta en 6 cuotas, y el local le devuelve de la 2 a la 6. Se pone 6 en total, 2 la primera y el mes de la cuota 2.\n\nDesde ahí la agenda avisa cada mes. Al marcar una cuota pagada se carga el gasto, que dice qué cuota es («cuota 3 de 6») y queda a nombre de esa persona. Antes de la primera cuota no se reclama nada, y después de la última la deuda queda terminada.\n\nArriba de la agenda, «Deudas en cuotas» dice cuántas van pagadas, cuántas quedan y cuánto es, aproximado.\n\nSi una cuota ya estaba cargada en Gastos, incluso como OTROS, al marcarla pagada aparece «¿Ya lo cargaste en Gastos?»: con «Es este» se engancha, pasa a la categoría de la deuda y no se carga dos veces.',
    palabrasClave: ['deuda', 'cuotas', 'cuota', 'reintegro', 'devolver', 'tarjeta de un dueño', 'prestamo', 'le debemos', 'compu'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'vencimientos',
    categoria: 'Gastos',
    pregunta: '¿Cómo hago para que la app me avise antes de que venza el alquiler, la luz o el monotributo?',
    respuesta:
      'En Gastos, «📅 Vencimientos» → «Ver agenda». Cada pago que se repite todos los meses se carga una vez: qué es, qué día del mes vence, un monto aproximado, la categoría y de dónde sale la plata. Hay botones para los de siempre: alquiler, luz, internet, contador, monotributo (el 20, a confirmar con el contador) y el resumen de la tarjeta.\n\nLa app avisa en el Panel: unos días antes (3, o los que elijas) en «Esta semana», y el día que vence o si ya venció, en «Hoy».\n\nCuando lo pagues, tocá «Marcar pagado»: ponés cuánto se pagó y de dónde salió, y la app carga el gasto con su categoría, así no hay que cargarlo aparte en Gastos. Si ya lo habías cargado a mano, te lo muestra: tocá «Es este» y queda enganchado, sin cargarlo dos veces. Si sale del cajón, va contra el turno abierto y el cierre lo descuenta solo.\n\nSi un mes quedó sin pagar, la agenda lo sigue mostrando como vencido hasta que se marque. Si se borra el gasto, vuelve a figurar sin pagar. Lo que está en la agenda ya no aparece en el aviso de «gastos habituales que faltan cargar»: lo avisa la agenda, antes.\n\nLa ven Emmanuel y Sandra. Para sacar algo de la agenda: «Editar» → «Sacar de la agenda» (sus pagos quedan en Gastos).',
    palabrasClave: ['vencimiento', 'vencimientos', 'agenda', 'alquiler', 'luz', 'internet', 'monotributo', 'contador', 'tarjeta', 'aviso', 'pago mensual', 'recordatorio'],
    soloOwner: true,
    requiereSeccion: 'gastos',
  },
  {
    id: 'sueldos',
    categoria: 'Gastos',
    pregunta: '¿Dónde veo lo que se acordó con cada persona, lo que lleva cobrado y lo que falta?',
    respuesta:
      'En Gastos → «Ver sueldos». La pantalla la ven los dueños y quien está de encargado. Lo acordado no se guarda en el aparato: se lee del servidor cada vez, así que hace falta conexión.\n\nPor cada persona del equipo muestra lo que le corresponde en el mes, lo que cobró y lo que falta pagar.\n\nArriba de todo, «Lo que se debe a hoy»: lo que se le debe a cada persona sumando todos los meses desde que tiene sueldo, y contando del mes en curso solo los sábados que ya pasaron. Si cobró de más, lo dice. En «Mes por mes» se ve de qué mes sale cada parte (por ejemplo, «noviembre $ … · diciembre a hoy $ …»), y abajo lo de los sábados que todavía no llegaron.\n\nEn la tarjeta de la persona, mientras el mes no termina, lo que falta pagar se parte en dos: «A hoy» (los sábados que ya pasaron) y «de los sábados que vienen».\n\nEl aguinaldo y los otros extras van aparte: se ven en la tarjeta («Aguinaldo y extras del mes, aparte» y lo pagado en el año), pero no bajan lo que se le debe del sueldo. El adelanto sí cuenta: es sueldo cobrado antes.\n\nQuien cobra por semana tiene un monto fijo por sábado: en cada mes le corresponde ese monto por los sábados que tiene el mes, que son cuatro o cinco. La tarjeta muestra la cuenta («… por semana × 4 sábados · van 2»). Mientras el mes no termina, lo que falta es lo de los sábados que todavía no llegaron. Quien cobra por mes tiene un monto por mes, se le pague como se le pague.\n\nLo cobrado sale de los gastos de categoría SUELDOS que dicen de quién son, se hayan cargado desde Caja o desde Gastos. Tres cosas se ordenan desde ahí:\n\n• «Pagos de sueldo sin asignar»: están como sueldo pero no dicen de quién. Elegís la persona.\n• «¿Esto es un sueldo?»: gastos con otra categoría que nombran a alguien del equipo o dicen «sueldo», «adelanto» o «semana». Si la app sabe de quién es, alcanza con tocar «Sí, es de …»; si no, elegís la persona y pasan a SUELDOS, como gasto fijo.\n• «Corresponde a»: un pago del 3 de diciembre puede ser sueldo de noviembre. Se cambia el mes en ese pago. Para el resultado del mes sigue contando la fecha en que salió la plata.\n• «Qué es»: en cada pago, Sueldo, Adelanto, Aguinaldo u Otro extra. Si el pago dice «aguinaldo» o «SAC» y cuenta como sueldo, aparece «¿Es aguinaldo?»: lo confirmás y pasa a ir aparte, con el motivo en el historial. Lo ven los dueños y quien está de encargado; quien solo mira no.\n• «¿Es de noviembre?»: aparece cuando el detalle del pago nombra otro mes («adelanto noviembre») y el pago está contando para el mes de su fecha. Lo confirmás y pasa a contar para el mes que nombra, con el motivo «El pago nombra noviembre 2026: corresponde a ese mes» en el historial. Lo ven los dueños y quien está de encargado; quien solo mira no.\n\nCada uno de esos cambios toca un solo gasto y queda en el historial como «Ordenado desde Sueldos».\n\nLo acordado lo define un dueño. Cada persona ve lo suyo en «Mi sueldo».',
    palabrasClave: ['sueldo', 'sueldos', 'cuanto cobra', 'adelanto', 'falta pagar', 'empleados', 'pagar sueldos', 'por semana', 'semanal', 'sabado', 'sabados', 'a hoy', 'se le debe', 'deuda', 'mes por mes', 'es de noviembre', 'aguinaldo', 'sac', 'extra', 'que es'],
    soloOwner: true,
  },
  {
    id: 'definir-sueldo',
    categoria: 'Gastos',
    pregunta: '¿Cómo defino o cambio el sueldo de alguien?',
    respuesta:
      'En Gastos → «Ver sueldos» → en la tarjeta de la persona, «Definir sueldo» (o «Cambiar el sueldo»). Lo puede hacer solo un dueño: quien está de encargado ve lo acordado, pero no lo cambia, tampoco el suyo.\n\nPrimero elegís cómo cobra:\n\n• Por semana: un monto fijo cada sábado. Pide el monto de la semana y desde qué día rige. Cuentan los sábados desde ese día: si empezó un miércoles, su primer sábado es el de esa semana.\n• Por mes: pide el monto del mes y desde qué mes rige. Si empezó a mitad de mes, cargá primero ese mes con lo que le corresponde y después el mes siguiente con el sueldo entero.\n\nAntes de guardar pregunta. Por semana dice además cuánto le queda correspondiendo ese mes, con los sábados contados: es el momento de ver si el día elegido es el que querías.\n\nCuando el sueldo cambia se carga de nuevo con el día (o el mes) desde el que vale: lo anterior sigue mostrando lo que se había acordado entonces.\n\nSi algo quedó mal:\n\n• El monto: cargalo de nuevo con el mismo día. Vale el último que se cargó.\n• El día, y era más tarde: cargá 0 desde el día equivocado y después el monto desde el día correcto.\n\nPara pasar a alguien de «por semana» a «por mes», elegí desde el mes siguiente: en el mes en que ya empezó a cobrar por semana, la app avisa que no cambiaría nada.\n\nLo acordado lo ven los dueños, quien está de encargado y la propia persona en «Mi sueldo». No queda en el historial ni guardado en ningún aparato.',
    palabrasClave: ['definir sueldo', 'cambiar sueldo', 'aumento', 'cuanto cobra', 'mitad de mes', 'proporcional', 'por semana', 'por mes', 'sabado', 'sabados', 'semanal', 'me equivoque'],
    soloDueno: true,
  },
  {
    id: 'retiros-de-los-duenos',
    categoria: 'Gastos',
    pregunta: '¿Dónde veo cuánto retiró cada dueño?',
    respuesta:
      'En Gastos → «Ver sueldos», abajo: «Retiros de los dueños». Muestra lo que retiró cada dueño en el mes, de a poco o de una vez, con cada retiro y su fecha.\n\nUn retiro es un gasto de categoría RETIRO SOCIOS que dice de quién es. Se carga desde Caja (si sale del cajón) o desde Gastos: al elegir RETIRO SOCIOS aparece «¿De quién es el retiro?». Si el concepto nombra a un dueño, la app ofrece cargarlo así.\n\nDos listas ayudan a ordenar lo que ya estaba cargado:\n\n• «Retiros sin asignar»: están como retiro pero no dicen de quién.\n• «¿Esto es un retiro de un dueño?»: gastos con otra categoría que nombran a un dueño o dicen «retiro».\n\nAparecen los dueños de la lista de Ajustes → «Usuarios del equipo». Un dueño que no usa la app está ahí sin cuenta: no hace falta crearle una.\n\nNo es un sueldo: no hay nada acordado contra qué comparar.',
    palabrasClave: ['retiro', 'retiros', 'socios', 'dueño', 'dueños', 'retiro socios', 'cuanto saco', 'cuanto retiro'],
    soloOwner: true,
  },
  {
    id: 'dueno-sin-cuenta',
    categoria: 'Usuarios y roles',
    pregunta: '¿Cómo anoto los retiros de un dueño que no usa la app?',
    respuesta:
      'Agregalo sin cuenta: Ajustes → «Usuarios del equipo» → «+ Dueño que no usa la app», con su nombre. Antes de guardar pregunta.\n\nQueda sin mail ni clave, así que no puede entrar a la app: está solo para anotarle los retiros. No le crees una cuenta si no la va a usar: una cuenta de dueño que nadie usa es un acceso total de más.\n\nDesde ahí aparece en «¿De quién es el retiro?», en Caja y en Gastos, y en Gastos → «Ver sueldos» → «Retiros de los dueños». Si en los gastos figura con otro nombre, cargale los apodos.\n\nSi deja de retirar, «Desactivar» lo saca de la lista. Lo que ya retiró queda a su nombre.\n\nLo puede hacer solo un dueño.',
    palabrasClave: ['dueño', 'dueños', 'socio', 'socios', 'sin cuenta', 'no usa la app', 'retiro', 'retiros', 'agregar dueño'],
    soloDueno: true,
  },
  {
    id: 'acceso-para-mirar',
    categoria: 'Usuarios y roles',
    pregunta: '¿Cómo le doy acceso para mirar a un dueño que no usa la app?',
    respuesta:
      'Ajustes → «Usuarios del equipo» → en la fila del dueño sin cuenta, «Darle acceso para mirar». Escribís su mail y, antes de crear nada, la app dice qué va a poder y cuántos retiros pasan a su cuenta.\n\nVa a ver el Panel y los Reportes, y nada más: no puede cargar, cambiar ni borrar nada. Tampoco pidiéndoselo directo al servidor: las reglas no lo dejan.\n\nLa contraseña no la escribís vos: le llega un mail para que la elija. Si no lo ve, que mire en correo no deseado, o que entre a la app, escriba su mail y toque «Olvidé mi contraseña». Nunca se pasa una contraseña por chat.\n\nSus retiros y las deudas del local con él pasan a su cuenta: no se pierde nada. Queda en el historial con su motivo.\n\nSi un día no tiene que entrar más, «Desactivar» en la misma lista le corta el acceso. Lo hace solo un dueño.',
    palabrasClave: ['acceso', 'solo mirar', 'solo lectura', 'socio', 'dueño', 'cuenta', 'mail', 'contraseña', 'sebastián', 'elena'],
    soloDueno: true,
  },
  {
    id: 'solo-mirar',
    categoria: 'Usuarios y roles',
    pregunta: 'Entro solo a mirar. ¿Qué veo y qué puedo hacer?',
    respuesta:
      'Si sos uno de los dueños y entrás solo a mirar, ves el Panel y los Reportes: cómo viene el mes, las ventas, el margen, el resultado y los avisos de lo que hay que revisar, con el porqué de cada uno.\n\nNo podés cargar, cambiar ni borrar nada, y por eso no te aparecen los botones para resolver los avisos: eso lo hacen Emmanuel, Sandra y Gabriela. Si ves algo raro, avisale a Emmanuel.\n\nLo que ves está al día: es lo mismo que tiene el servidor.',
    palabrasClave: ['solo mirar', 'solo lectura', 'socio', 'dueño', 'qué puedo ver', 'no puedo cargar'],
    requiereSeccion: 'panel',
  },
  {
    id: 'apodos',
    categoria: 'Usuarios y roles',
    pregunta: 'La app no reconoce de quién es un pago. ¿Cómo le digo cómo le dicen a cada uno?',
    respuesta:
      'Con los apodos. Si a Gabriela le dicen Gabi y los pagos se anotan «SEMANA GABI», la app tiene que saber que «Gabi» es Gabriela.\n\nHay dos formas:\n\n• Sola: en Gastos → «Ver sueldos», cuando decís a mano de quién es un gasto, la app pregunta «¿A … le dicen …?». Con «Sí, recordarlo» ya queda.\n• A mano: en Ajustes → «Usuarios del equipo» → «Apodos», separados por coma.\n\nDesde ahí, al cargar un gasto que diga ese apodo la app ofrece cargarlo como sueldo (o como retiro, si es un dueño) de esa persona.\n\nLos apodos los ve todo el equipo, como el nombre.',
    palabrasClave: ['apodo', 'apodos', 'como le dicen', 'no reconoce', 'no encuentra', 'nombre', 'sobrenombre'],
    soloOwner: true,
  },
  {
    id: 'mi-sueldo',
    categoria: 'Primeros pasos',
    pregunta: '¿Dónde veo mi sueldo: lo acordado, lo que cobré y lo que me falta?',
    respuesta:
      'En «Mi día» → «Mi sueldo». Si estás de encargado, en Gastos → «Ver sueldos» → «Ver solo lo mío». Muestra lo que te corresponde en el mes, cada pago que cobraste y lo que te falta cobrar. Podés cambiar el mes para mirar los anteriores.\n\nArriba de todo, «Lo que te deben a hoy»: todos los meses juntos, desde que tenés sueldo, contando del mes en curso solo los sábados que ya pasaron. En «Mes por mes» ves de qué mes sale cada parte.\n\nSi cobrás por semana, lo del mes es tu monto por los sábados que tiene el mes, que son cuatro o cinco. Mientras el mes no termina, lo que falta se parte en «a hoy» (los sábados que ya pasaron) y «de los sábados que vienen».\n\nEl aguinaldo y los otros extras se ven aparte, con lo cobrado en el año: no se descuentan de tu sueldo. Un adelanto sí, porque es sueldo que cobraste antes.\n\nVes solo lo tuyo. Lo que se acordó con vos lo ven también los dueños y quien está de encargado, y no queda guardado en el aparato: por eso hace falta conexión para verlo.\n\nSi cobraste y el pago no figura, puede estar cargado sin tu nombre: avisale a quien lleva la administración.\n\nLos dueños no tienen «Mi sueldo»: lo suyo son los retiros, que están en Gastos → «Ver sueldos».',
    palabrasClave: ['mi sueldo', 'cuanto cobre', 'cuanto me falta', 'cobrar', 'lo que me deben', 'adelanto', 'mis pagos', 'por semana', 'sabado', 'sabados', 'a hoy', 'me deben', 'mes por mes', 'aguinaldo'],
  },
  {
    id: 'aguinaldo',
    categoria: 'Gastos',
    pregunta: '¿Cómo cargo el aguinaldo o un extra de alguien del equipo?',
    respuesta:
      'Como cualquier pago de sueldo: categoría SUELDOS y de quién es, desde Gastos («+ Cargar gasto») o desde la Caja (Egresos). Abajo aparece «¿Qué es?»: Sueldo, Adelanto, Aguinaldo u Otro extra.\n\nSi la descripción dice «aguinaldo» o «SAC», viene elegido Aguinaldo. Si no lo es, lo cambiás.\n\n• Sueldo y Adelanto cuentan para lo acordado: bajan lo que se le debe. El adelanto es sueldo cobrado antes de tiempo.\n• Aguinaldo y Otro extra van aparte: no bajan lo que se le debe de las semanas. En Sueldos y en «Mi sueldo» se ven en su renglón, con lo pagado en el año.\n\nEn Reportes, todo sigue siendo un gasto fijo de sueldos, como siempre.\n\nSi ya quedó cargado como sueldo: quien está al mando lo cambia en Gastos → «Ver sueldos», en el pago («Qué es», o «¿Es aguinaldo?» si la descripción lo dice). Toca ese solo pago y queda en el historial.',
    palabrasClave: ['aguinaldo', 'sac', 'medio aguinaldo', 'extra', 'premio', 'bono', 'adelanto', 'que es', 'sueldo'],
  },
  {
    id: 'pago-de-donde-sale',
    categoria: 'Proveedores',
    pregunta: 'Le pagué a un proveedor con plata del cajón, ¿cómo lo cargo?',
    respuesta:
      'Al registrar el pago, arriba de todo está "¿De dónde sale la plata?" con cuatro opciones: cajón del turno, caja grande, banco y Mercado Pago.\n\n**Cajón del turno**: se descuenta del efectivo esperado del turno abierto, así el cierre da bien. Es el único que toca la caja. Solo aparece si hay un turno abierto.\n\n**Caja grande, banco y Mercado Pago**: no tocan ninguna caja, pero el gasto queda registrado igual, una sola vez, con la cuenta anotada. Eso es lo que después permite conciliar cada cuenta con su resumen.\n\nEsto importa: antes todo pago se tomaba como salido de la caja grande, así que pagar del cajón hacía que el turno cerrara con un faltante por ese monto y nada lo explicaba.\n\n**No lo cargues dos veces.** Un pago del cajón ya se descuenta solo: no hace falta cargarlo además como egreso en Caja. Si cargás un egreso del mismo monto el mismo día, la app te pregunta antes, diciendo cuál es el que ya está. Pasó el 23/10 con Dosanto: $37.500 quedaron descontados dos veces.',
    palabrasClave: ['pago', 'cajon', 'caja grande', 'banco', 'mercado pago', 'faltante', 'efectivo', 'de donde sale'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'producto-nuevo-desde-compra',
    categoria: 'Proveedores',
    pregunta: 'Estoy cargando una compra y el producto no está en el catálogo, ¿qué hago?',
    respuesta:
      'No hace falta salir de la compra. En la lista de productos del renglón, elegí "+ Producto nuevo…": te pide el código y el nombre, lo crea con ese proveedor ya asignado, y queda elegido en el renglón.\n\nEl costo y el stock se los pone la compra sola cuando la guardás, igual que a cualquier otro producto. El precio de venta queda vacío a propósito: eso lo decidís después, mirando el costo y la rentabilidad, y mientras tanto el producto aparece en el aviso de "sin precio de venta" para que no se te pase.',
    palabrasClave: ['producto nuevo', 'compra', 'alta', 'no esta en el catalogo'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'ficha-proveedor',
    categoria: 'Proveedores',
    pregunta: '¿Qué datos le puedo cargar a un proveedor?',
    respuesta:
      'Todo lo que hace falta para comprarle: teléfono/WhatsApp, cómo se le compra (WhatsApp, página web, en persona, viajante, teléfono), página web o Instagram, ciudad, alias o CBU para transferirle con el titular de esa cuenta, y las condiciones (forma de pago, plazo, mínimo de compra).\n\nSon los mismos campos al crearlo y al editarlo, así que un proveedor nuevo se puede cargar completo de una. Todos son opcionales menos el nombre.\n\nDespués se leen en la ficha del proveedor, sin entrar a editar — que es cuando se necesitan: a la hora de reponer. El teléfono queda como un link: tocándolo se abre el WhatsApp.',
    palabrasClave: ['ficha', 'datos del proveedor', 'telefono', 'cbu', 'alias', 'ciudad', 'condiciones'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'alias-proveedor',
    categoria: 'Proveedores',
    pregunta: 'El mismo proveedor me quedó cargado con dos nombres distintos, ¿cómo los junto?',
    respuesta:
      'Entrá a Proveedores, abrí la ficha que querés conservar, tocá "Editar" y cargá el otro nombre en "Otros nombres". Si hay varios, separalos con coma.\n\nDesde ese momento la app sabe que son el mismo: no vuelve a crear una ficha aparte, lo escriba quien lo escriba y desde donde lo escriba.\n\nSirve para los casos que la app no puede adivinar sola, como "ARANDU" y "ARANDUPÒ": para ella son dos palabras distintas, pero vos sabés que es el mismo proveedor. Se resuelve cargando el alias, sin esperar una versión nueva de la app.',
    palabrasClave: ['alias', 'otros nombres', 'dos nombres', 'juntar', 'unificar', 'arandu'],
    requiereSeccion: 'proveedores',
  },
  {
    id: 'aplicar-limpieza-proveedores',
    categoria: 'Proveedores',
    pregunta: '¿Qué hace el botón "Aplicar el plan" de la revisión de proveedores?',
    respuesta:
      'Junta las fichas repetidas en una sola, devuelve los productos a su proveedor, crea las fichas que faltaban y reactiva las que volvieron a tener productos.\n\nAntes de hacer nada te muestra exactamente qué va a pasar: cuántas fichas quedan, cuántas se juntan, cuántas se crean y cuántos productos cambian. Si cancelás, no se toca nada.\n\nNo se borra ningún producto ni ninguna venta, y todo queda en el historial como «Limpieza de proveedores», con el valor de antes y el de después de cada cambio. Si una ficha que se absorbe tenía cargado el contacto o las notas y la que queda no, esos datos se rescatan.\n\nSe puede correr más de una vez sin problema: si ya está todo en orden, no hace nada.',
    palabrasClave: ['aplicar', 'limpieza', 'unificar proveedores', 'arreglar proveedores'],
    soloOwner: true,
  },
  {
    id: 'hay-respaldo-de-todo',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Hay una copia de todo, por si se pierde algo otra vez?',
    respuesta:
      'Sí. Todas las noches, a las 03:17, se baja una copia completa de todo lo que hay en el servidor —productos, ventas, turnos, gastos, proveedores e historial— y se guarda en un lugar privado, aparte de la app.\n\nCada noche queda su propia copia, así que se puede volver a cualquier día, no solo al último. Y como se guarda una al lado de la otra, se puede ver exactamente qué cambió de un día para el otro.\n\nAdemás avisa sola: si de un día para el otro desaparecen registros, o si muchos productos se quedan sin costo o sin proveedor, manda un mail. Eso es lo que faltó el 20/10/2026, cuando los costos se vaciaron a las 16:40 y nos enteramos al otro día.\n\nNo reemplaza al servidor ni a la sincronización: es la red por si el servidor queda mal.',
    palabrasClave: ['respaldo', 'copia', 'backup', 'se perdio', 'recuperar', 'seguridad'],
    soloOwner: true,
  },
  {
    id: 'borrar-datos-del-celular',
    categoria: 'Sincronización y respaldo',
    pregunta: 'La app quedó rara en mi celular, ¿borro los datos y la reinstalo?',
    respuesta:
      'Avisá antes de hacerlo. Casi siempre no hace falta: con cerrar la app y volver a abrirla, o con el botón "Actualizar" cuando aparece, alcanza.\n\nEl 20/10/2026 un celular al que le borraron los datos volvió a armarse desde el catálogo público —que tiene los nombres y los precios de venta, pero no los costos ni los proveedores— y esa copia a medias se subió al servidor encima de la buena. Quedaron cientos de productos sin costo y sin proveedor.\n\nEso ya no puede volver a pasar: desde el 20/10 a la noche, lo que la app arma sola se guarda en el celular y no se sube nunca, y el servidor tampoco acepta que un dato cargado se reemplace por uno vacío. Igual conviene avisar antes, porque si el celular tenía algo sin sincronizar, eso sí se pierde al borrar los datos.',
    palabrasClave: [
      'borrar datos',
      'reinstalar',
      'desinstalar',
      'app rara',
      'vaciar',
      'empezar de cero',
    ],
  },
  {
    id: 'unir-productos-repetidos',
    categoria: 'Productos',
    pregunta: '¿Cómo junto dos productos que son el mismo?',
    respuesta:
      'Pasa cuando un producto se cargó dos veces con códigos distintos, como LST014 y LST016.\n\nEntrá a editar el que querés que desaparezca, tocá "Cambiar el código" y escribí el código del que se queda. Como ese código ya existe, la app te muestra qué producto es y te ofrece "Unir".\n\nAl unir: las ventas, las compras y el stock del que se va pasan al que se queda. El que se queda conserva su descripción, su costo y su precio: si alguno estaba mejor en el otro, corregilo después a mano. El que se va queda archivado, así que no se ve más en el catálogo ni en Caja, pero su historial sigue ahí.\n\nAntes de confirmar te dice cuántas ventas y compras se mueven, y queda en el historial como "Unión de productos repetidos".',
    palabrasClave: ['unir', 'juntar', 'repetido', 'duplicado', 'mismo producto', 'dos codigos'],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'cambiar-codigo-producto',
    categoria: 'Productos',
    pregunta: '¿Puedo cambiarle el código a un producto que ya está cargado?',
    respuesta:
      'Sí. Entrá a editar el producto y abajo del código vas a ver el botón "Cambiar el código".\n\nNo es solo escribir otro número: el código es la identidad del producto, así que al cambiarlo la app se lleva con él todas sus ventas y las compras donde aparece. Si no hiciera eso, las ventas quedarían apuntando a un código que ya no existe y el reporte perdería el producto.\n\nAntes de confirmar te dice cuántas ventas y cuántas compras se mueven, y que el código viejo queda libre.\n\nDos cosas a tener en cuenta. Si el código nuevo ya es de otro producto, no lo pisa: te muestra cuál es y te ofrece unirlos (ver "¿Cómo junto dos productos que son el mismo?"). Y los renglones del historial viejo quedan guardados bajo el código anterior, porque el historial no se puede editar a propósito — el cambio en sí queda anotado, así que el rastro se puede seguir.\n\nEsto es también la forma de liberar un código: en vez de borrar el producto, cambiale el código y el viejo queda libre.\n\nEl código viejo queda anotado como borrado. Eso es lo que evita que un celular que estaba apagado, o con datos de antes, lo vuelva a subir al servidor y aparezca repetido.\n\nMientras el servidor no tenga las reglas que permiten borrar productos, el viejo queda archivado (invisible) en vez de libre: no se pierde nada, pero ese código todavía no se puede volver a usar.',
    palabrasClave: [
      'cambiar codigo',
      'modificar codigo',
      'renumerar',
      'codigo nuevo',
      'liberar codigo',
      'borrar producto',
    ],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'producto-ya-existe-descripcion',
    categoria: 'Productos',
    pregunta: 'Al cargar un producto me avisa que "ya existe uno con esa descripción", ¿qué hago?',
    respuesta:
      'Es un aviso, no un freno: podés seguir y crearlo igual.\n\nSirve para no cargar dos veces el mismo producto con códigos distintos. Cuando pasa eso, el stock y las ventas quedan repartidos entre los dos y ninguno de los dos números sirve.\n\nPero hay productos que se llaman igual y son distintos de verdad: "LIMPIA BOMBILLA" lo venden cuatro proveedores y cada uno tiene su costo. Por eso la app no decide: te muestra cuáles ya existen, con su código y su costo, y elegís vos.\n\nSi es el mismo producto, conviene editar el que ya está en vez de crear otro.',
    palabrasClave: ['ya existe', 'descripcion repetida', 'duplicado', 'mismo nombre', 'aviso'],
    requiereSeccion: 'productos',
  },
  {
    id: 'codigo-ya-existe-servidor',
    categoria: 'Productos',
    pregunta: 'Me dice que el código ya existe en el servidor, pero yo no lo veo en la lista',
    respuesta:
      'Es correcto, y es a propósito. Alguien cargó ese código desde otro dispositivo y a este todavía no le llegó.\n\nSi la app te dejara crearlo igual, al sincronizar tu producto reemplazaría al del servidor y ese producto desaparecería. Por eso frena: elegí otro código.\n\nY si no hay internet, la app no puede comprobarlo y directamente no deja crear productos nuevos: dice "Sin conexión no se pueden crear productos nuevos. Conectate y probá de nuevo.".\n\nEs a propósito. Los productos se dan de alta desde la computadora, que está conectada; en el mostrador no se crean productos, así que esto no traba ninguna venta. Y si se creara uno a ciegas con un código que ya existe, el producto del servidor se perdería sin forma de recuperarlo.\n\nTodo lo demás sí se puede hacer sin internet: vender, cobrar, cargar gastos y editar productos que ya existen.',
    palabrasClave: ['codigo existe', 'servidor', 'no lo veo', 'repetido', 'sin internet'],
    requiereSeccion: 'productos',
  },
  {
    id: 'filtro-repetidos-por-nombre',
    categoria: 'Productos',
    pregunta: '¿Cómo veo si hay productos cargados dos veces?',
    respuesta:
      'En Productos hay un filtro que dice cuántos comparten la descripción con otro. Al tocarlo quedan agrupados, uno al lado del otro, con su código y su costo.\n\nNo todos están mal: cuatro proveedores venden "LIMPIA BOMBILLA" y son cuatro productos distintos. Lo que hay que buscar son los que además tienen el mismo costo y el mismo proveedor: esos son el mismo cargado dos veces.\n\nCuando encontrás uno repetido de verdad, lo que conviene es dejar el que tiene las ventas y archivar el otro, no borrarlo.',
    palabrasClave: ['repetidos', 'dos veces', 'duplicados', 'misma descripcion', 'filtro'],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'costo-que-no-cierra',
    categoria: 'Productos',
    pregunta: '¿Qué significa "costo que no cierra" o el cartel de COSTO RARO?',
    respuesta:
      'Que ese producto se vende mucho más caro de lo que su costo explica. Casi siempre es un cero que falta al cargar el costo: por ejemplo TM051, con costo $ 3.100 y precio $ 71.900, cuando el costo real era $ 31.000.\n\nNo es lo mismo que "BAJO COSTO", que es el problema opuesto: ahí el costo es mayor que el precio y cada venta pierde plata.\n\nPor qué importa, más allá del reporte: con el costo diez veces más chico, el precio que la app sugiere para ese producto sale diez veces más barato. Alcanza con que alguien acepte esa sugerencia para vender a un décimo del precio.\n\nDónde están: en Productos, el filtro "costo que no cierra", o desde el Panel. La app solo avisa cuando el desvío es grande (seis veces o más), así que una oferta fuerte no lo dispara.',
    palabrasClave: ['costo raro', 'no cierra', 'cero', 'margen absurdo', 'costo mal cargado'],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'actualizar-muchos-costos',
    categoria: 'Productos',
    pregunta: 'Tengo que actualizar muchos costos, ¿hay forma de no entrar uno por uno?',
    respuesta:
      'Sí: Ajustes → "Revisión de costos", o el enlace que aparece en Productos junto al aviso de costo vencido.\n\nMuestra los productos sin costo o con el costo vencido, se puede filtrar por proveedor —lo más cómodo es tener la factura de ese proveedor delante— y el costo se corrige en la misma lista, sin abrir cada ficha.\n\nSe guardan el costo y su fecha, y nada más: el precio de venta, la rentabilidad, el stock y el proveedor quedan como están. Y solo cambian los renglones que cargás vos.\n\nDos cosas que hace sola: mientras escribís te muestra en cuánto quedaría el margen, y si el número no cierra —un cero de más o de menos— te pregunta antes de guardar. Si alguien cambió ese costo desde otro dispositivo mientras tenías la lista abierta, no lo pisa: te avisa para que mires cuál de los dos va.\n\nSi un costo vencido sigue siendo el mismo —el proveedor cobra lo mismo que la última vez—, no hace falta volver a escribirlo: con el casillero vacío, el botón dice "Sigue igual". Tocándolo se renueva la fecha y el producto sale de la lista. Queda en el historial como "Costo confirmado: sigue valiendo lo mismo", así se distingue de una corrección.\n\nLos descontinuados no aparecen: nadie los va a reponer.\n\nSi lo que tenés delante es la factura de una entrega y querés ver TODOS los productos de ese proveedor, no solo los vencidos, eso es la planilla del proveedor: buscá «Llegó mercadería y cambiaron los costos».',
    palabrasClave: [
      'actualizar costos',
      'muchos costos',
      'costo vencido',
      'revision de costos',
      'de a muchos',
      'lista',
      'sigue igual',
      'confirmar costo',
      'mismo costo',
    ],
    requiereSeccion: 'productos',
    soloOwner: true,
  },
  {
    id: 'planilla-del-proveedor',
    categoria: 'Proveedores',
    pregunta: 'Llegó mercadería y cambiaron los costos de un proveedor, ¿cómo los actualizo todos juntos?',
    respuesta:
      'Con la planilla del proveedor: es lo que se hacía en el Excel, adentro de la app.\n\nEntrá a Proveedores, tocá el proveedor y después «Actualizar costos (planilla)». También se llega desde Ajustes → «Revisión de costos», eligiendo el proveedor y la pestaña «Todos sus productos».\n\nAparecen todos sus productos en el orden de sus códigos, cada uno con su costo, la fecha de ese costo, el precio de venta y el markup. Con la factura delante:\n\n• Arriba, poné la «Fecha de la compra» si no es la de hoy: es la fecha con la que queda cada costo que guardes.\n• Escribí el costo nuevo y apretá Enter: se guarda y pasa solo al producto de abajo, como en una planilla. Con el botón «Guardar» también se guarda, sin pasar al siguiente.\n• Si un costo no cambió, tocá «Sigue igual»: se renueva la fecha sin escribir nada.\n\nEl precio de venta no cambia solo. Cuando el costo nuevo deja el precio por debajo de lo que pide su markup, en ese renglón aparece «Su markup pide $…» con el botón para ponerlo. Y al final de la lista, «Precios por debajo de su markup» los junta a todos: un botón los cambia de una, después de preguntarte diciendo cuántos son. Queda en el historial como «Remarcado desde la planilla del proveedor». Acordate de cambiar las etiquetas en el local.\n\nSi la diferencia con lo que pide el markup es chica (menos del 5 %), la app no dice nada: lo toma como redondeo o como una decisión de precio.\n\nLo que la planilla NO hace: no suma stock ni anota la compra en la cuenta del proveedor. Para eso está «📦 Ingreso de mercadería», que además deja el costo al día. Si cargás el ingreso, no hace falta pasar por la planilla.\n\nLos descontinuados no aparecen (la planilla dice cuántos hay). Si llegó un producto que todavía no existe, dalo de alta en Productos → «+ Producto nuevo» con ese proveedor, y aparece en su planilla.',
    palabrasClave: [
      'planilla',
      'excel',
      'lista de precios',
      'actualizar costos',
      'factura',
      'llego mercaderia',
      'todos los productos del proveedor',
      'enter',
      'fecha de la compra',
      'poner precios',
      'remarcar',
      'markup',
    ],
    requiereSeccion: 'proveedores',
    soloOwner: true,
  },
  {
    id: 'productos-sin-costo-20-10',
    categoria: 'Productos',
    pregunta: 'Hay productos que quedaron sin costo y sin proveedor, ¿cómo los recupero?',
    respuesta:
      'En Ajustes → "Recuperar costos y proveedores". Esa pantalla busca el dato que falta y lo rellena.\n\nLo busca en este orden, y gana la primera fuente que lo tenga: (1) el historial de la app, que guarda campo por campo el último valor que tuvo cada producto; (2) los archivos que le cargues, como el Excel viejo o una copia anterior de los productos.\n\nDos cosas importantes. La primera: solo rellena lo que está vacío. Nunca pisa un costo ni un proveedor cargado, así que no deshace nada de lo que se cargó después. La segunda: cada costo entra con la fecha que tenía de verdad, no con la de hoy. Por eso muchos van a aparecer como "costo vencido" apenas entren, y está bien que así sea: significa que hay que revisarlos, no que estén mal. Un costo de hace un año que entrara con la fecha de hoy pasaría por actual y nadie lo volvería a mirar.\n\nAntes de tocar nada muestra la vista previa: cuántos productos se rellenan, qué le entra a cada uno y de qué fuente sale.\n\nSi un código aparece dos veces en el mismo archivo, queda afuera y la pantalla lo avisa. Son dos productos distintos con la misma clave y no hay forma de saber cuál de los dos es el que está en la app: elegir a ciegas sería cargarle a uno el costo del otro. Esos se cargan a mano.',
    palabrasClave: [
      'sin costo',
      'sin proveedor',
      'recuperar',
      'se perdieron',
      'quedaron vacios',
      'costos perdidos',
    ],
    soloOwner: true,
  },
  {
    id: 'no-deja-borrar-costo',
    categoria: 'Productos',
    pregunta: 'No me deja dejar en blanco el costo de un producto, ¿por qué?',
    respuesta:
      'Es a propósito, desde el 20/10/2026. El servidor no acepta que un costo, un proveedor o una rentabilidad que ya están cargados se reemplacen por un valor vacío.\n\nEstá puesto para que un dispositivo con una versión vieja de la app, o con los datos a medias, no pueda borrar lo que ya está bien. Ese fue justamente el problema del 20/10.\n\nLa contra es esta: vaciar un costo a propósito tampoco se puede. Si un costo quedó mal, se corrige poniendo el que corresponde, no dejándolo en blanco.',
    palabrasClave: [
      'no deja borrar',
      'no guarda',
      'costo vacio',
      'dejar en blanco',
      'error al guardar',
    ],
    soloOwner: true,
  },
  {
    id: 'unir-proveedores',
    categoria: 'Proveedores',
    pregunta: 'El mismo proveedor quedó cargado dos veces, ¿cómo los junto?',
    respuesta:
      'En Ajustes → "Unir proveedores". Primero muestra las fichas que parecen la misma —SALDO y SALDOS, VICTOR ESTEBANEZ y VICTOR ESTEVANEZ, ARIEL GARCIA y ARIEL GARCIA MISIONES— y también se pueden elegir dos a mano.\n\nElegís cuál queda y cuál se absorbe. A la que queda le pasan los productos de la otra y toda su cuenta corriente: las compras y los pagos. Eso es lo importante — si la plata se quedara en una ficha borrada, no la encontraría nadie.\n\nEl nombre de la ficha que se borra queda guardado como "otro nombre" de la que queda. Así, si mañana alguien escribe el nombre viejo al cargar un producto, la app lo reconoce y no vuelve a crear la copia.\n\nSi la ficha que queda tiene datos vacíos —el teléfono, la ciudad, el alias para transferir— se completan con los de la otra. Los que ya tenía cargados no se tocan.\n\nAntes de confirmar muestra exactamente qué va a pasar: cuántos productos cambian, cuántas compras y pagos se mudan y cuánto saldo pasa. Queda todo en el historial.\n\nArriba de todo, si hay fichas con el mismo nombre exacto que otra y sin ningún producto, ni compras, ni pagos —las que dejó la importación de agosto—, aparecen en «Fichas repetidas vacías», con la lista entera. Un solo botón las une todas a su gemela, la que tiene los datos: antes dice cuántas son, y de cada una pasan a la gemela el teléfono, la ciudad o el alias si la gemela no los tenía. Ningún producto, compra ni pago cambia de lugar.\n\nSi todas las fichas de un nombre están vacías, también entran: queda una —la que ya tiene el número interno de su nombre o, si no, la que tiene más datos cargados, la activa, la más vieja— y las demás se le unen. En la lista dicen «vacía también».\n\nSi el mismo proveedor tiene datos en más de una ficha —con el mismo nombre, o con un nombre que solo cambia en mayúsculas, acentos o espacios, como «José Sarmiento» y «JOSE SARMIENTO»—, aparecen en «Proveedores repetidos, con datos en más de una ficha». De cada uno dice cuál queda (la de más productos), qué se le une con sus productos, compras y pagos, y qué datos pasan. Si una ficha que se une tiene saldo distinto de cero, lo marca: ese saldo pasa a la cuenta corriente de la que queda. Destildá los que no estés segura («Todos» y «Ninguno» tildan o destildan de una) y tocá «Unir los N proveedores repetidos elegidos»: antes pregunta cuántas fichas son, cuántos productos y compras pasan y cuáles tienen saldo. Queda en el historial como «Unión de proveedores repetidos». Los nombres parecidos pero distintos (SALDO y SALDOS) no entran: esos se miran de a uno.\n\nCada ficha que se une deja una constancia en el servidor: es lo que impide que un aparato atrasado la vuelva a subir. Después de unir, la app le pregunta al servidor si las constancias llegaron y lo dice: en verde si están todas, en rojo si falta alguna. Si sale en rojo, no repitas la limpieza: sacale una foto y mandásela a Emmanuel. La tarjeta «Constancias en el servidor» dice cuántas hay en total; «Revisar de nuevo» vuelve a preguntar.\n\nLo pueden hacer el dueño y la encargada.',
    palabrasClave: [
      'unir',
      'juntar',
      'fichas vacias',
      'importacion',
      'proveedor repetido',
      'dos veces',
      'fichas repetidas',
      'duplicado',
      'fusionar',
    ],
    soloOwner: true,
  },
  {
    id: 'proveedores-repetidos-por-que',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Por qué aparece el mismo proveedor cargado varias veces?',
    respuesta:
      'Porque hasta ahora cada dispositivo le ponía al proveedor un número interno distinto. El celular de cada persona armó su propia ficha de "MOHICANO", y cuando los celulares sincronizaron quedaron todas, con los productos repartidos entre ellas.\n\nDesde el 17/10/2026 ese número sale del nombre: dos celulares que nunca se hablaron llegan a la misma ficha para el mismo proveedor, así que no se vuelve a armar solo. Las fichas que ya estaban repetidas se juntan con el arreglo de "Revisión de proveedores".\n\nEs lo mismo que hace que, cuando alguien escribe un proveedor a mano, la app reconozca al que ya existe en vez de crear una copia — aunque lo escriba con otra mayúscula, con acento o con un espacio de más.',
    palabrasClave: ['repetidos', 'duplicados', 'dos veces', 'mismo proveedor'],
    soloOwner: true,
  },
  {
    id: 'revisar-proveedores',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Al editar un producto solo me aparece "Sin proveedor", ¿qué pasó?',
    respuesta:
      'La lista de proveedores del formulario muestra solo los que están activos. Si casi todos quedaron marcados como inactivos, la lista queda vacía y solo se ve "Sin proveedor" y "+ Proveedor nuevo…".\n\nEn Ajustes → "Revisión de proveedores" está el panorama completo y el plan para arreglarlo, paso por paso y con los números de tu base: cuántas fichas se unifican, cuántos productos vuelven a su proveedor, cuántas fichas hay que crear y cuáles hay que reactivar. Esa pantalla no cambia nada: es para mirar y decidir.\n\nMientras tanto, "+ Proveedor nuevo…" sigue funcionando, y si escribís un nombre que ya existe la app lo reconoce y lo reusa en vez de duplicarlo — aunque lo escribas con otra mayúscula o con un espacio de más.',
    palabrasClave: ['sin proveedor', 'proveedores repetidos', 'duplicados', 'inactivos', 'revision'],
    soloOwner: true,
  },
  {
    id: 'que-es-sincronizar',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Qué es el "respaldo automático" de Ajustes?',
    respuesta:
      'Es lo mismo que la sincronización entre dispositivos, mirado desde otro lado: al vincular un dispositivo (en Ajustes → "Respaldo automático"), todo lo que se carga se guarda en un servidor en la nube, no solo en el celular. Eso quiere decir dos cosas a la vez: (1) es un respaldo automático, porque si el celular se rompe o se pierde, los datos siguen a salvo en el servidor; y (2) todos los dispositivos vinculados ven los mismos datos en segundos, como una venta cargada en el mostrador que aparece enseguida en tu celular.\n\nSigue funcionando exactamente igual sin internet: los cambios se guardan primero en el celular y se suben solos apenas vuelve la señal. No hace falta estar conectado para trabajar.',
    palabrasClave: ['respaldo automatico', 'backup', 'servidor', 'nube', 'sincronizacion'],
  },
  {
    id: 'sync-atrasada',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Me dice que este dispositivo no sincroniza hace días, ¿perdí algo?',
    respuesta:
      'No. Todo lo que cargaste está guardado en el celular y sube solo apenas se vuelva a conectar. El aviso no es que se hayan perdido datos, es que mientras tanto este aparato está trabajando por su cuenta: lo que cargaste acá todavía no lo ven los demás, y lo que cargaron los demás todavía no está acá.\n\nQué hacer: fijate que el celular tenga internet y dejá la app abierta un rato. El aviso desaparece solo cuando vuelve a recibir datos.\n\nSi tenés internet y sigue igual, avisale al dueño: puede ser que se haya cerrado la sesión en este dispositivo y haya que volver a entrar.\n\nLa app avisa recién a los tres días para no molestar por un franco o un fin de semana largo.',
    palabrasClave: [
      'no sincroniza',
      'desactualizado',
      'atrasado',
      'sin internet',
      'no se ve en el otro celular',
      'dias',
    ],
  },
  {
    id: 'vincular-dispositivo',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Cómo entro en un dispositivo nuevo?',
    respuesta:
      'Abrí la app en ese dispositivo y iniciá sesión con tu propio mail y contraseña (los mismos que usás en los demás celulares). No hay que vincular nada aparte: apenas entrás, tus datos y los del resto del equipo aparecen solos.',
    palabrasClave: ['nuevo celular', 'otro dispositivo', 'iniciar sesion'],
  },
  {
    id: 'hacer-respaldo',
    categoria: 'Sincronización y respaldo',
    pregunta: '¿Cómo hago una copia manual de los datos?',
    respuesta:
      'En Ajustes → "Copia manual" → "Descargar copia". Se descarga un archivo con todo lo cargado (productos, proveedores, turnos, ventas, gastos). Convenís guardarlo en Google Drive de vez en cuando, sobre todo si todavía no activaste el respaldo automático de arriba.',
    palabrasClave: ['backup', 'copia de seguridad', 'exportar', 'respaldo manual'],
    soloOwner: true,
  },
  {
    id: 'perdi-celular',
    categoria: 'Sincronización y respaldo',
    pregunta: 'Se me rompió o perdió el celular, ¿pierdo los datos?',
    respuesta:
      'Si el negocio tiene el respaldo automático activado, no: los datos siguen en el servidor, así que en un celular nuevo alcanza con iniciar sesión con tu mismo mail y contraseña para volver a tenerlos. Si no lo tenías activado, dependés de la última copia manual descargada desde Ajustes — por eso conviene activar el respaldo automático o hacer copias manuales seguido.',
    palabrasClave: ['se rompio', 'se perdio', 'recuperar datos'],
  },
]

/**
 * Deja solo las preguntas que le sirven a quien esta mirando: un empleado
 * no ve las de dueño (usuarios, respaldos) ni las de secciones que tiene
 * apagadas. Sin perfil (app sin nube) se ve todo, como siempre.
 */
export function ayudaParaPerfil(
  entradas: EntradaAyuda[],
  esOwner: boolean,
  secciones: SeccionId[],
  /** Si es el dueño. Sin decirlo, vale lo mismo que estar al mando (como antes). */
  esElDueno: boolean = esOwner,
): EntradaAyuda[] {
  if (esOwner) return esElDueno ? entradas : entradas.filter((e) => !e.soloDueno)
  return entradas.filter((e) => {
    if (e.soloOwner || e.soloDueno) return false
    if (e.requiereSeccion && !secciones.includes(e.requiereSeccion)) return false
    return true
  })
}

function coincide(entrada: EntradaAyuda, palabras: string[]): number {
  const texto = normalizar(
    [entrada.pregunta, entrada.respuesta, entrada.categoria, ...(entrada.palabrasClave ?? [])].join(
      ' ',
    ),
  )
  const preguntaNorm = normalizar(entrada.pregunta)
  let puntaje = 0
  for (const palabra of palabras) {
    if (preguntaNorm.includes(palabra)) puntaje += 3
    else if (texto.includes(palabra)) puntaje += 1
  }
  return puntaje
}

/** Busca preguntas frecuentes por coincidencia de palabras, sin depender de ningun servicio externo. */
export function buscarAyuda(consulta: string, entradas: EntradaAyuda[] = AYUDA): EntradaAyuda[] {
  const palabras = normalizar(consulta).split(/\s+/).filter((p) => p.length > 1)
  if (palabras.length === 0) return []

  return entradas
    .map((entrada) => ({ entrada, puntaje: coincide(entrada, palabras) }))
    .filter((r) => r.puntaje > 0)
    .sort((a, b) => b.puntaje - a.puntaje)
    .map((r) => r.entrada)
}
