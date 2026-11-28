# Facturar desde la app con ARCA: propuesta (COD-013, 28/11)

Es solo una propuesta: no hay código. No tiene datos del negocio, y no los
tiene que tener nunca: ni CUIT, ni certificados, ni montos, ni topes. Eso vive
en la app (lo carga quien está al mando) o en Google Cloud (lo carga Emmanuel).

Lo que dice «a confirmar con el contador» depende de la situación fiscal de
cada persona, y ARCA lo cambia seguido. Antes de facturar de verdad se mira
con él.

## 1. Dos caminos

**A. Directo a ARCA** (los web services WSAA y WSFEv1).

- WSAA da el permiso: se le manda un pedido firmado con el certificado de
  cada CUIT y devuelve un «ticket de acceso» que dura unas 12 horas.
- WSFEv1 hace la factura: con ese ticket se pide el CAE de cada comprobante
  (`FECAESolicitar`), se consulta el último número (`FECompUltimoAutorizado`)
  y los datos de cada punto de venta (`FEParamGetPtosVenta`).
- Hay un ambiente de prueba (homologación) con sus propios certificados, donde
  no se factura nada de verdad.
- **A favor:** sin abono mensual, sin depender de nadie, todo queda en el
  proyecto de Firebase que ya está en Blaze.
- **En contra:** hay que programar la firma, los reintentos y los casos raros
  de ARCA (caídas, números salteados), y mantenerlo cuando ARCA cambie algo.

**B. Un servicio intermediario** (hay varios: servicios de facturación con API
y sistemas de gestión con API, del tipo TusFacturas, Facturante, Afip SDK,
Xubio o Alegra).

- Se les delega el servicio de facturación de cada CUIT en ARCA (o se les
  sube el certificado), y la app les pide la factura a ellos.
- **A favor:** la firma, los reintentos, el PDF con el QR y los cambios de
  ARCA son problema de ellos. Se llega antes.
- **En contra:** abono mensual (por CUIT o por cantidad de comprobantes; los
  precios cambian, hay que pedirlos), y los datos de cada venta pasan por un
  tercero.

**Recomendación:** B para empezar si el abono es razonable para dos CUIT, y A
si el abono no cierra o si se quiere todo en casa. La app se arma igual en los
dos casos (ver «Cómo se arma»): cambiar después de uno a otro es cambiar una
sola pieza.

## 2. Dónde viven el certificado y la clave

Nunca en el repositorio (es público) ni en la app instalada (cualquiera que la
abra podría sacarlos).

- En **Google Cloud Secret Manager**, un secreto por CUIT (certificado y clave
  privada), dentro del mismo proyecto de Firebase.
- Los usa solo una **Cloud Function** (`facturar`): la app la llama con la
  sesión de quien vende; la función mira en el servidor qué rol tiene esa
  persona, arma el comprobante, lo firma y lo pide.
- El ticket de acceso de ARCA (que dura 12 horas) se guarda donde ningún
  aparato lo pueda leer: en la memoria de la función o en una colección que
  las reglas cierran para todos.
- La clave privada la genera Emmanuel en su compu (o la función, una sola
  vez) y la sube él mismo al Secret Manager desde la consola de Google Cloud.
  No pasa por el chat, ni por el asistente, ni por Code.
- Antes de facturar de verdad, el repositorio pasa a privado (ya está en los
  próximos pasos de seguridad del README).

## 3. Qué comprobante corresponde

Depende de la condición fiscal de quien factura (a confirmar con el contador
para cada CUIT):

| Quien factura | A un consumidor final | A un responsable inscripto o monotributista |
| --- | --- | --- |
| Monotributista | Factura C | Factura C |
| Responsable inscripto | Factura B | Factura A |

- Las devoluciones van con nota de crédito de la misma letra (C, B o A).
- A un consumidor final no hace falta pedirle documento hasta el monto que
  fija ARCA; arriba de ese monto, sí. El monto lo carga quien está al mando
  (cambia cada tanto).
- Lo que cambió en 2025 con la ley de transparencia fiscal (mostrar los
  impuestos contenidos en el ticket) y si aplica a cada emisor: a confirmar
  con el contador.
- El comprobante impreso o en PDF lleva el **código QR** de ARCA.

## 4. El punto de venta

Cada CUIT necesita un punto de venta **para web services**, distinto del que
use para facturar a mano en la página de ARCA:

- En ARCA: «Administración de puntos de venta y domicilios» → alta de un punto
  de venta nuevo.
- Sistema: «Factura Electrónica - Monotributo - Web Services» si es
  monotributista, o «RECE para aplicativo y web services» si es responsable
  inscripto.

## 5. Sin internet

El CAE se pide en el momento: sin internet no hay factura.

- **Lo que propongo:** la venta se carga igual (como hoy) y queda «factura
  pendiente». Cuando vuelve la conexión, la app la pide sola y avisa a quien
  está al mando si alguna no salió. El comprobante se le manda al cliente por
  WhatsApp o mail, o se imprime cuando sale.
- **El código anticipado (CAEA)**: ARCA da números por adelantado por
  quincena y después se le informa lo facturado. Está pensado para
  contingencias y ARCA fue limitando su uso: a confirmar con el contador antes
  de contar con él.

## 6. Varios emisores

Al momento de la venta se elige con qué CUIT se factura (hoy son dos personas
y pueden ser más). Quiénes son y su situación fiscal no van en este documento:
los carga quien está al mando en la app.

- **Emisores** (una lista que edita quien está al mando): nombre, CUIT,
  condición fiscal, categoría, punto de venta, activo o no, y cuál es el de
  todos los días. El certificado de cada uno está en su secreto, no en la
  lista.
- **La regla de Emmanuel: el emisor sigue a la cuenta donde entra la plata.**
  Cada cuenta del negocio tiene un titular (COD-008). Si la venta se cobra por
  un medio que acredita en una cuenta (transferencia, Mercado Pago, QR,
  tarjeta), la app propone la CUIT del titular de esa cuenta. En efectivo
  propone el emisor de todos los días, y se puede elegir otro.
- Si alguien cambia el emisor y no coincide con el titular de la cuenta, la
  app avisa antes de facturar («Esta venta entra en una cuenta de una persona
  y la estás facturando con la CUIT de otra»).
- **Tablero de topes** (para quien está al mando): por cada CUIT, cuánto lleva
  facturado en los últimos 12 meses contra el tope de su categoría, con el
  ritmo del último tiempo («a este ritmo llega al tope en marzo»). Avisa al
  80 % y al 95 %. Los topes los carga quien está al mando y se actualizan en
  cada recategorización (dos veces por año); la app recuerda cuándo toca. La
  categoría del monotributo depende también de otras cosas (alquiler,
  superficie, energía): el tablero mira la facturación, el resto lo mira el
  contador.
- Pasar la facturación de una CUIT a la otra de a poco es cambiar el emisor de
  todos los días y los titulares de las cuentas; el tablero muestra cómo va
  cada una.

## 7. Qué tiene que hacer cada dueño en ARCA (con clave fiscal nivel 3)

1. Con el contador: confirmar condición fiscal, categoría y qué comprobantes
   emite.
2. «Administración de puntos de venta y domicilios»: dar de alta el punto de
   venta para web services (punto 4).
3. Para el camino directo (A):
   - Adherir «Administración de Certificados Digitales», crear un alias y
     subir el pedido de certificado (lo genera Emmanuel junto con la clave
     privada, que no sale de su compu salvo al Secret Manager). Descargar el
     certificado.
   - En «Administrador de Relaciones de Clave Fiscal»: nueva relación con el
     servicio de facturación electrónica (`wsfe`), para ese certificado.
   - Para las pruebas, lo mismo en homologación (servicio «WSASS»).
4. Para el intermediario (B): delegarle el servicio de facturación electrónica
   en el «Administrador de Relaciones», como indique el servicio.

## 8. Cómo se arma, por fases

0. **Antes de empezar:** repositorio privado; el contador confirma lo del
   punto 3; se elige A o B. Las reglas nuevas (emisores, facturas, topes) van
   con el OK de Emmanuel y las pega él, como siempre.
1. **Prueba, sin facturar nada:** la Cloud Function contra homologación (o el
   ambiente de prueba del intermediario), y un botón «Facturar esta venta»
   que solo ve Emmanuel.
2. **Un emisor, a mano:** en producción con una CUIT. Desde una venta cargada,
   «Facturar» → sale el PDF con el QR para mandar por WhatsApp. Las
   devoluciones, con nota de crédito. Las facturas quedan guardadas con su
   CAE, número y emisor, y no se pueden borrar (como el historial).
3. **Varios emisores:** la lista de emisores, la regla de la cuenta (necesita
   COD-008) y el tablero de topes.
4. **Al cobrar:** la Caja factura sola al terminar la venta, con el emisor que
   propone la cuenta, y la cola de pendientes para cuando no hay internet.

Costo de la parte de Google: Cloud Functions y Secret Manager tienen un uso
gratis por mes que para un local alcanza; la alerta de gasto de Blaze ya está
puesta.
