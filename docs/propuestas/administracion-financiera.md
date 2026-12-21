# Administración financiera: diagnóstico y plan por etapas (COD-063, 21/12)

Pedido de Sandra (21/12): antes de sumar un módulo de administración
financiera, saber cómo está armada hoy la app, cómo se registran ingresos y
egresos, cómo se conectan las cajas y las cuentas, y cómo se podrían sumar
los extractos bancarios y las liquidaciones de Getnet (Santander) y Payway
(Macro).

Es **solo un diagnóstico y una propuesta**: no cambia nada de la app. Las
etapas las autoriza Emmanuel después, de a una.

Este archivo está en un repositorio público: no tiene montos, números de
cuenta, CBU, CUIT ni nada del negocio, y no los tiene que tener nunca. Los
ejemplos de extractos y liquidaciones que haga falta mirar se pasan por un
canal privado y no se suben acá.

---

## Resumen en una página

- **Ingresos:** cada venta es un renglón de `ventas` y guarda cómo se cobró
  (medio, monto, tarjeta y plan, cuenta donde acredita, y el % de comisión
  del plan en ese momento).
- **Egresos:** son `movimientos`, con un tipo, una categoría y la cuenta de
  donde salió la plata. Los pagos a proveedores generan su gasto.
- **Cuentas:** la **caja grande** es la única con saldo: el último conteo
  más lo que entró y salió después. El **cajón** se cuenta en cada turno.
  Los **bancos y Mercado Pago no tienen saldo** en la app.
- **Caja virtual y Tarjetas a cobrar:** son vistas de lo cobrado sin
  efectivo, no saldos. Lo cobrado con tarjeta o transferencia nunca se
  vuelve un movimiento de la cuenta del banco. Por eso hoy no hay con qué
  comparar un extracto.
- **El hueco:** entre «se cobró» y «entró al banco» no hay registro. No
  está lo que liquidó la procesadora ni lo que acreditó el banco, y tampoco
  lo que se descontó en el medio (arancel, costo de las cuotas,
  retenciones). Las comisiones de Reportes salen del % de cada plan, que es
  una estimación.
- **La propuesta** son 4 etapas chicas, cada una útil por sí sola:
  1. el saldo de cada cuenta;
  2. importar el extracto y conciliarlo;
  3. las liquidaciones de Getnet y Payway contra lo cobrado y lo
     acreditado;
  4. reportes con lo real.

  Nada de lo cargado se reescribe. Lo nuevo vive aparte y se engancha con
  vínculos, que quedan en el historial.

---

## 1. Cómo se registran hoy los ingresos y egresos

### Ingresos: las ventas

- Tabla `ventas` (`Venta` en `src/db/db.ts`): **un renglón por producto
  vendido**.
  - Un ticket de varios productos son varios renglones con el mismo
    `ticketId` (`src/db/ticket.ts`).
  - Un cambio de producto son dos renglones con el mismo `cambioId`: el que
    vuelve en negativo y el que se lleva (`src/db/cambioProducto.ts`).
  - El recargo de tarjeta es un renglón aparte.
- Cada renglón tiene `total` (lo cobrado), `medioPago` y, cuando hace falta,
  `pagos` (`PagoDeVenta`):
  - el medio y el monto de cada parte;
  - con tarjeta, la tarjeta, el plan, las cuotas, el recargo y, desde el
    30/11, `comisionPct`, `diasAcreditacion` y `cuenta` **del plan en el
    momento del cobro**;
  - con QR o transferencia, la cuenta donde entró (COD-025).

  `cobrosDe(v)` lee las dos formas. Un ticket pagado con dos medios reparte
  los pagos entre sus renglones (`repartirPagos`).
- **El descuento por medio de pago** (COD-050/051/062) ya viene restado:
  `precioUnitario` y `total` son lo cobrado. El renglón guarda además
  `precioSinDescuento` y `descuentoPct`.
- **El costo** de la mercadería (`costoUnitario`) y el de la bolsa
  (`costoBolsa`) quedan congelados en la venta.

### Egresos y movimientos de plata

Tabla `movimientos` (`Movimiento` en `src/db/db.ts`). El **tipo** decide la
aritmética y la **cuenta** dice de dónde salió la plata:

| Tipo | Qué es | Qué cuenta toca |
|---|---|---|
| `EGRESO_CAJA` | gasto chico pagado con el cajón del turno | resta del cajón |
| `A_CAJA_GRANDE` | pase del cajón a la caja grande | cajón → caja grande |
| `GASTO_CAJA_GRANDE` | gasto que no sale del cajón | resta de `cuenta` (caja grande, banco, Mercado Pago…) |
| `INGRESO_CAJA_GRANDE` | plata de afuera que entra (un aporte) | suma en `cuenta` |
| `PASE_ENTRE_CUENTAS` | depósito, extracción, transferencia propia | `cuenta` → `cuentaDestino` |

- **Datos de cada gasto:** `categoria` (alquiler, servicios, proveedores,
  sueldos, impuestos, retiro de socios, etc.) y `esVariable`, que dice si
  resta del margen o recién del resultado.
- **Campos según el caso:** `persona` (sueldos y retiros), `tipoSueldo`
  (COD-061), `periodoSueldo` y `vencimiento` (el pago de un vencimiento de
  la agenda).
- **Proveedores:** la cuenta corriente vive en `movimientosProveedor`. Un
  pago genera su gasto de categoría PROVEEDORES y lo guarda en
  `movimientoGastoId` (`src/lib/pagoProveedor.ts`). Un gasto viejo se puede
  pasar a la cuenta corriente sin crear otro (`src/lib/pagosComoGasto.ts`,
  COD-029).
- **El turno:** `jornadas` guarda la caja inicial y el arqueo de billetes al
  abrir y al cerrar. El efectivo esperado del cierre es la caja inicial,
  más lo cobrado en efectivo, menos los egresos del cajón y los pases a
  caja grande (`resumirJornada`, `src/lib/calculos.ts`).

### El resultado del mes

`resumirMes` (`src/lib/calculos.ts`) arma Reportes:

- ventas en efectivo y por banco, costo de la mercadería y de la bolsa;
- comisiones de tarjeta: con el % que guardó cada cobro, o estimadas con el
  % de hoy de su plan (COD-058);
- el impuesto a los débitos y créditos de las cuentas marcadas (COD-047);
- gastos variables y fijos, y retiros de los dueños.

### Lo que deja rastro

- **Cada cambio queda en `historial`:** qué campo, el valor de antes y el
  nuevo, quién, cuándo y con qué motivo (los ganchos en `src/db/db.ts`).
- **Lo borrado a propósito queda en `borrados`**, para que la subida de
  otro aparato no lo resucite.

## 2. Cómo se conectan Caja grande, Caja virtual y Gastos

```
Venta en efectivo ──► cajón del turno ──(Egresos → «Pase a caja grande»)──► Caja grande
                         │                                                      │
                         └─ egresos del turno (EGRESO_CAJA)                     ├─ gastos pagados con ella
                                                                                ├─ ingresos de afuera
                                                                                └─ pases a / desde bancos
Venta con tarjeta / QR / transferencia ──► (no pasa por ninguna caja)
         └─► Caja virtual: lo cobrado por medio y por cuenta, hoy y en el mes   ← solo una vista
         └─► Tarjetas a cobrar: cuándo acredita y con qué comisión, por plan     ← solo una proyección
Gastos ─► el formulario «¿De qué cuenta salió?» decide el tipo (cajón → EGRESO_CAJA; otra → GASTO_CAJA_GRANDE)
```

- **Caja grande** (`src/paginas/CajaGrande.tsx`, `src/lib/cajaGrande.ts`):
  - **El saldo:** `saldoDeCuenta` toma el último conteo (`arqueosCuenta`) y
    le suma el efecto de cada movimiento posterior (`efectoEnCuenta`).
  - **Contarla de nuevo** guarda lo contado y lo esperado, así queda la
    diferencia a la vista.
  - **Depositar o pasar plata** es un `PASE_ENTRE_CUENTAS`.
- **Caja virtual** (`cajaVirtualPorCuenta`, `src/lib/cuentaDelCobro.ts`):
  lo cobrado sin efectivo, hoy y en el mes, agrupado por medio y por la
  cuenta donde entró. No resta comisiones ni sabe si ya acreditó.
- **Tarjetas a cobrar** (`src/lib/tarjetasACobrar.ts`): lo cobrado con
  débito o crédito que **según el plan** todavía no acreditó, por día y por
  cuenta, con la comisión del plan. Solo entran los cobros de planes con
  días y comisión cargados.
- **Gastos** (`src/paginas/Gastos.tsx`): donde se cargan y se ven los
  movimientos. Los ingresos a caja grande desde un banco se guardan como
  pase (COD-024, `src/lib/ingresosCajaGrande.ts`).
- **Cuentas del negocio** (`src/lib/cuentas.ts`, Ajustes):
  - la lista de cuentas, con nombre, tipo y titular, y si pagan el impuesto
    a los débitos y créditos;
  - dónde acredita cada medio por defecto.

  Las de siempre tienen ids fijos (`cajon`, `cajaGrande`, `banco`,
  `mercadoPago`) y las nuevas, un id propio. Lo cargado guarda el id, no el
  nombre.

## 3. Cómo se actualizan hoy los saldos de las cuentas

| Cuenta | ¿Tiene saldo en la app? | Cómo |
|---|---|---|
| Cajón del turno | por turno | se cuenta al abrir y al cerrar; el cierre compara con lo esperado |
| Caja grande | **sí** | último conteo + movimientos posteriores |
| Banco Santander | no | — |
| Mercado Pago | no | — |
| Banco Macro (u otra agregada) | no | — |

`saldoDeCuenta` sirve para cualquier cuenta, pero en un banco hoy daría mal
por tres motivos:

1. **No entra lo cobrado.** Las ventas con tarjeta, QR o transferencia no
   son movimientos, así que el saldo de un banco solo vería los gastos y los
   pases, no lo que entra por ventas.
2. **Lo que descuentan la procesadora y el banco no está en ningún lado.**
   El arancel, el costo de las cuotas, las retenciones, el impuesto a los
   débitos y créditos y las comisiones bancarias no son movimientos.
   Reportes los estima para el resultado, pero no salen de ninguna cuenta.
3. **No hay conteo:** la pantalla solo cuenta la caja grande. Para un banco,
   «contar» sería anotar el saldo que muestra el home banking o el extracto.

**Hay que pensar en cinco cuentas de plata:** el cajón, la caja grande y las
cuentas que no son efectivo (Santander, Mercado Pago, Macro, o las que haya
en Ajustes). Hoy solo las dos primeras tienen un número que se puede
controlar.

## 4. Cómo se podrían integrar los extractos bancarios

**Idea:** el extracto es **otra fuente**, que no reemplaza nada. Se importa
aparte y se **concilia** con lo que la app ya tiene. Lo de la app no se toca:
se engancha.

1. **Importar.**
   - Quien está al mando sube el archivo que deja bajar el home banking o
     Mercado Pago (mejor CSV o Excel; PDF solo si no hay otra, porque leerlo
     es frágil) y elige la cuenta.
   - La app muestra cuántos renglones trae, de qué fechas, cuántos ya
     estaban y cuántos son nuevos, y pide confirmar.
   - Guarda cada renglón: fecha, importe con signo, descripción, referencia
     si la trae, y saldo si lo trae.
2. **Que importar dos veces no duplique.** Cada renglón tiene un **id que
   sale de su contenido**: cuenta, fecha, importe, descripción, referencia,
   y cuál es entre iguales del mismo día. Un archivo que se superpone con
   otro (del 1 al 15 y del 10 al 31) no repite renglones. El archivo entero
   guarda su huella: si es el mismo, avisa que ya se importó.
3. **Conciliar.** Para cada renglón, la app **propone** con qué va:
   - un débito con un gasto o un pase de esa cuenta, mismo importe y fecha
     cercana;
   - un crédito con una liquidación de tarjeta (etapa 3), o con los cobros
     por transferencia o QR de ese día en esa cuenta;
   - un pase entre cuentas con su pareja en la otra cuenta.

   Quien está al mando confirma. Nada se concilia solo.
4. **Lo que queda sin pareja se ve.**
   - Un débito sin gasto (una comisión del banco, un impuesto, un débito
     automático) se puede **crear como gasto desde el renglón**, ya
     vinculado: así nunca queda cargado dos veces.
   - Un crédito sin venta puede ser una venta que no se cargó.
5. **El saldo.** El saldo del extracto sirve de «conteo» de la cuenta, así
   la app lleva el saldo de cada banco como lleva el de la caja grande.

## 5. El control de las liquidaciones de Getnet y Payway

**Hoy:** cada plan de Ajustes → «Tarjetas y planes» tiene el % de la
procesadora, en cuántos días acredita y en qué cuenta. Cada cobro guarda esos
datos del momento, y «Tarjetas a cobrar» proyecta qué debería entrar y
cuándo. Es una **expectativa**: no hay registro de lo que la procesadora
liquidó de verdad.

**Lo que hay que controlar** es una cadena de tres puntas:

```
cobros de la app (por día, tarjeta, plan)  →  liquidación de la procesadora  →  crédito en el extracto del banco
     «se cobró»                                «se liquidó: bruto − descuentos»     «entró»
```

- **Importar la liquidación.** Se sube el archivo del portal de Getnet o de
  Payway (a confirmar cómo es: CSV o Excel del portal, o PDF). Suele traer,
  por pago, la fecha, el bruto y los descuentos:
  - el arancel y su IVA;
  - el costo financiero de las cuotas;
  - las retenciones y percepciones (IVA, Ingresos Brutos, Ganancias);
  - el neto y los lotes o cupones que incluye.

  El id de cada liquidación es **su propio número**: importarla dos veces no
  la duplica.
- **Esperado contra liquidado.** Por día y por tarjeta, lo cobrado en la app
  contra el bruto liquidado. Las diferencias marcan:
  - un cobro cargado con otro medio;
  - una venta que no se cargó;
  - un cupón que la procesadora todavía no pagó.
- **Liquidado contra acreditado.** El neto de la liquidación contra el
  crédito del extracto (etapa 2).
- **Comisión real contra la del plan.** Si la procesadora cobra otro %, se
  ve. Con eso se corrige el plan para lo que viene. **Lo ya cobrado no se
  toca:** la comisión real vive en la liquidación, y Reportes la usa cuando
  existe.
- **Las retenciones y percepciones no son un gasto como los demás:** suelen
  ser a cuenta de impuestos. Cómo mostrarlas en el resultado se define con
  el contador. Mientras tanto, la app las muestra aparte.
- **Getnet y Payway** se tratan igual. Cada procesadora tiene su lector de
  archivo, y cada posnet sabe a qué cuenta acredita. Eso ya está en los
  planes y en la cuenta de cada cobro (COD-025).

## 6. Qué haría falta en la base de datos

**No cambia nada de lo que existe.** Se suman colecciones nuevas y algún
campo opcional:

| Nueva | Qué guarda | Id |
|---|---|---|
| `extractos` | cada archivo importado: cuenta, desde, hasta, saldos inicial y final si los trae, huella del archivo, quién y cuándo | la huella |
| `extractoRenglones` | fecha, importe, descripción, referencia, saldo, estado (sin conciliar, conciliado, ignorado con motivo) | sale del contenido (ver 4.2) |
| `liquidaciones` | procesadora, número, fecha de pago, cuenta, bruto, cada descuento por tipo, neto, lotes o cupones | el número de la procesadora |
| `conciliaciones` | el vínculo: un renglón de extracto o una liquidación con las ventas, movimientos o liquidaciones que explica, quién, cuándo, y motivo si hay diferencia | propio |

**Lo que se reusa:**

- `arqueosCuenta`: el saldo de un banco es un «conteo» como el de la caja
  grande. Ya tiene lo contado, lo esperado, quién y la nota.
- `movimientos`: un gasto creado desde un renglón del extracto lleva un
  campo opcional nuevo, el renglón que lo originó. Así no se puede crear
  dos veces, y se ve de dónde salió.
- `configuracion`: por cuenta, qué procesadora acredita ahí. Sin números de
  cuenta, terminales ni CUIT en el código: lo carga quien está al mando en
  la app.

**Reglas de Firestore.** Hoy cualquier perfil activo **lee**
`movimientos` y `ventas`, y los roles que cargan escriben, por la regla
general. Los extractos y liquidaciones tienen datos de terceros y del banco,
así que **necesitan reglas propias**: leen y escriben los dueños y la
encargada; la empleada y quien solo mira, no. Va con `npm run test:reglas` y
con el **OK de Emmanuel en Code**, como toda regla.

**Sincronización.**

- Lo nuevo no necesita estar en todos los aparatos. Como `sueldos`, se puede
  leer del servidor solo cuando se abre la pantalla de administración: no
  pesa en la PC del local ni en el celular.
- Cada importación escribe de una vez muchos renglones, así que se confirma
  diciendo **cuántos** y queda en el historial con su motivo (CLAUDE.md).

## 7. Riesgos de duplicación y de alterar lo histórico

### Los que ya pasaron y cómo están cubiertos

| Riesgo | Cómo está hoy |
|---|---|
| Doble toque en la PC lenta: dos ventas o dos egresos | traba de un toque (`src/lib/unaVez.ts`, COD-046) |
| El mismo egreso cargado dos veces (desde Proveedores y a mano en Caja) | se pregunta antes, diciendo cuál ya está (`src/lib/egresoRepetido.ts`) |
| Un pago a proveedor cargado como gasto y otra vez como pago | se pasa el gasto a la cuenta corriente sin crear otro (COD-029) |
| Un ingreso a caja grande desde el banco cargado como ingreso al banco | se guarda como pase; los viejos se corrigen uno por uno (COD-024) |
| Turnos y ventas copiados en la importación o al pasarlos de turno | se detectan y se limpian con confirmación (COD-027, COD-052) |
| Algo borrado que vuelve a aparecer desde otro aparato | tabla `borrados` |
| Corregir el medio o la cuenta de una venta ya cargada | solo al mando, el total no cambia, queda en el historial con motivo (COD-025, COD-028) |

### Los nuevos, con extractos y liquidaciones

| Riesgo | Cómo se evita |
|---|---|
| Importar el mismo archivo dos veces, o dos que se superponen | id de cada renglón que sale de su contenido, huella del archivo, y aviso «ya importado» con cuántos son nuevos |
| Crear un gasto por un débito que ya estaba cargado a mano | nunca se crea solo: primero se propone el vínculo con lo que hay; se crea con un toque y queda vinculado |
| Conciliar la misma venta o el mismo gasto con dos renglones | un vínculo por cosa: si ya está conciliado, se ve con qué |
| «Arreglar» un monto viejo para que cierre | **nunca se reescribe lo histórico**. La diferencia queda como diferencia del conteo o como vínculo con motivo; la venta y el gasto quedan como fueron |
| Pisar el % de comisión de ventas viejas con el real | la comisión real vive en la liquidación; las ventas guardan lo que se sabía al cobrar |
| Un lector de archivo que entiende mal una columna (signo, fecha, separador de miles) | vista previa antes de guardar, totales del archivo contra el saldo inicial y final, pruebas con archivos de ejemplo sin datos reales |
| Datos del banco al alcance de quien no corresponde | reglas propias (ver 6); nada en el repo ni en `public/`; de cada renglón solo lo que hace falta para conciliar |
| Operación masiva sin control | confirmación con la cantidad e historial con motivo |

## 8. Plan por etapas

Cada etapa se publica sola, sirve sola y no rompe lo que ya anda. Lo de hoy
queda igual: Caja, cierre del turno, Caja grande, Caja virtual, Tarjetas a
cobrar, Gastos, Cuentas corrientes y Reportes. Lo nuevo suma pantallas y
vínculos.

**Etapa 1 — El saldo de cada cuenta.** Tamaño: mediano (2 a 3 días). Sin
colecciones nuevas ni reglas. **Hecha el 21/12 (COD-064):** ver «El saldo de
cada cuenta» en el README.

- **Qué es:** la pantalla de Caja grande pasa a mostrar cada cuenta. En un
  banco o en Mercado Pago, «contar» es anotar el saldo del home banking.
- **Qué suma el saldo esperado:** los gastos y pases (como hoy), los cobros
  por QR y transferencia de esa cuenta, y lo de tarjeta que según el plan ya
  acreditó, menos la comisión del plan.
- **Al anotar el saldo,** queda la diferencia con lo esperado, como en la
  caja grande.
- **Sirve para:** ver de un vistazo cuánto debería haber en cada cuenta y
  dónde se va.
- **Necesita:** que cada plan tenga sus días, su % y su cuenta cargados
  (falta hoy).

**Etapa 2 — Importar el extracto y conciliar.** Tamaño: grande (alrededor de
una semana), en dos publicaciones.

- **2a. Importar y ver:**
  - subir el archivo de una cuenta, vista previa, renglones guardados sin
    repetir;
  - el saldo del extracto como saldo de la cuenta.

  Solo lectura de lo existente. Necesita reglas nuevas (OK de Emmanuel en
  Code).
- **2b. Conciliar:**
  - las parejas propuestas, confirmar o ignorar con motivo;
  - crear un gasto desde un renglón, ya vinculado;
  - lo que queda pendiente por cuenta y por mes.
- **Necesita:** un extracto de ejemplo de cada cuenta.

**Etapa 3 — Liquidaciones de Getnet y Payway.** Tamaño: grande (alrededor de
una semana).

- **3a. Importar:** subir la liquidación de cada procesadora, sin repetir.
- **3b. La cadena de tres puntas:** cobrado contra liquidado contra
  acreditado.
  - Tarjetas a cobrar pasa a mostrar qué se liquidó y qué falta.
  - Se ve la comisión real contra la del plan.
  - Las retenciones van aparte.
- **Necesita:** una liquidación de ejemplo de cada procesadora y la etapa 2
  para la tercera punta.

**Etapa 4 — Reportes con lo real.** Tamaño: mediano (2 a 3 días).

- **El resultado del mes** usa las comisiones reales donde hay liquidación,
  y la estimación donde no.
- **Por mes y por cuenta:** qué está conciliado y qué falta.
- **Las retenciones y percepciones,** como las defina el contador.
- **Un resumen para el contador** (CSV), sin tocar nada.

**Orden sugerido:** 1 → 2a → 2b → 3 → 4. La 1 ya ordena el día a día. La 2
y la 3 son el corazón. La 4 cierra. Se pueden frenar entre una y otra sin
dejar nada a medias.

## 9. Qué haría falta de Sandra

- **Las cinco cuentas:** cuáles son (nombre y titular, sin números), cuáles
  reciben posnet y de qué procesadora (Getnet, Payway), y cuál recibe las
  transferencias y el QR.
- **Un extracto de ejemplo de cada cuenta bancaria y de Mercado Pago,** en el
  formato que deja bajar cada una (mejor CSV o Excel que PDF), de unos pocos
  días. Con los números de cuenta, CBU y nombres de terceros tapados, y
  pasado por un canal privado: no va al repositorio.
- **Una liquidación de ejemplo de Getnet y una de Payway,** del portal de
  cada una, con el mismo cuidado.
- **Cómo concilia hoy a mano** (planilla, home banking), para que la app
  respete su circuito y no le agregue pasos.
- **Para cargar en Ajustes:** que cada plan tenga su % de la procesadora,
  sus días de acreditación y su cuenta. Sin eso no anda «Tarjetas a cobrar»
  ni la etapa 1.
- **Con el contador:** cómo se tratan las retenciones y percepciones de las
  liquidaciones y el IVA de los aranceles en el resultado del mes.
