# Que cada mensaje de Sandra despierte al asistente: propuesta (COD-015, 28/11)

Es solo una propuesta: no hay código. Ninguna clave va en el repositorio, en
la app instalada ni en el chat.

## Lo que hay hoy y por qué no alcanza

El asistente lee el grupo de WhatsApp en horarios fijos: gasta aunque no haya
nada, y lo que llega fuera de horario espera.

Un dato que manda en las tres opciones: **las tareas programadas de Cowork
(donde corre hoy el asistente) no se pueden disparar desde afuera**. Solo
corren en su horario o a mano; Anthropic lo tiene como pedido abierto. Lo que
sí se puede disparar desde afuera son las **tareas programadas de Claude Code
en la nube** (las de claude.ai/code/routines, como la que corre esta bandeja
a las 13:05 y a las 21:05):

- Se les agrega un disparador «API» en su página (Editar → Disparador → API →
  «Generar token»). Da una dirección y una clave propia de esa tarea. La clave
  se ve **una sola vez**: se copia de esa ventana directo a donde se va a
  guardar.
- Se dispara con un pedido `POST` a
  `https://api.anthropic.com/v1/claude_code/routines/<id de la tarea>/fire`,
  con los encabezados `Authorization: Bearer <clave>` y `anthropic-version`, y
  un texto opcional (`{"text": "..."}`, hasta 64 KB) que la tarea recibe
  marcado como «no confiable».
- Cada disparo es una sesión nueva y gasta del plan de Claude como cualquier
  otra. Límites: 30 disparos por hora por tarea y 100 por hora por cuenta. No
  hay forma de evitar duplicados si se reintenta: el que dispara tiene que
  cuidar no disparar dos veces.
- La clave se puede regenerar (la vieja deja de andar en el momento) o borrar.
- Corren en la nube: **no ven la Mac**, ni su Chrome ni su WhatsApp Web. Sí
  usan los conectores de claude.ai (Google Sheets, Gmail…).

Es una función nueva («experimental» en la documentación): la forma del pedido
puede cambiar.

## (a) Un vigilante en WhatsApp Web, en la Mac

Un programa en la Mac mira el grupo en WhatsApp Web y, cuando entra un
mensaje de Sandra, despierta al asistente.

- **Cómo se dispara:** a Cowork no se puede. Quedaría disparar una tarea en la
  nube (que no ve WhatsApp, así que no puede contestar ahí) o arrancar un
  Claude Code local en la Mac con el pedido. Es rehacer el asistente en otro
  lado.
- **Dónde vive la clave:** en el llavero de la Mac.
- **Qué tan frágil:** mucho. Depende de que la Mac esté prendida, Chrome
  abierto y la sesión de WhatsApp Web viva; cualquier cambio de la página de
  WhatsApp lo rompe. Y WhatsApp prohíbe los programas que manejan una cuenta
  común: el número se puede suspender.
- **Costo:** nada aparte del plan de Claude.
- **Qué haría Emmanuel:** dejar la Mac prendida con todo abierto, y rehacer el
  asistente en Claude Code local.

## (b) Una pantalla «Asistente» en la app, y una función en Firebase

Sandra le escribe al asistente desde la app (una pantalla de mensajes, la
Fase 1 de la mensajería interna). Cada mensaje se guarda en Firebase; una
Cloud Function se entera y dispara la tarea del asistente.

- **Cómo se dispara:** la función (`alLlegarMensaje`) dispara la tarea en la
  nube con su clave. Para no gastar de más junta los mensajes: **como mucho un
  disparo cada 10 minutos**. Si ya disparó hace menos, anota «hay pendientes»
  y una función de cada 10 minutos dispara una vez con todo lo que se juntó.
  El texto del disparo dice cuántos mensajes hay, no qué dicen.
- **Cómo contesta:** la tarea lee los mensajes y escribe la respuesta por otra
  función (`responderAsistente`), que solo acepta pedidos con una segunda
  clave. Esa clave la guarda el entorno de la tarea en la nube como secreto
  (se carga en un formulario de claude.ai, no en el chat). Sandra ve la
  respuesta en la misma pantalla, y la app le avisa.
- **Dónde viven las claves:** la del disparo, en Google Cloud Secret Manager
  (la copia Emmanuel desde la ventana de claude.ai a la consola de Google
  Cloud); la de contestar, en Secret Manager y en los secretos del entorno de
  la tarea.
- **Qué tan frágil:** poco. No depende de ninguna compu prendida ni de
  WhatsApp. Si la función falla, el mensaje queda guardado y sale en el
  disparo siguiente.
- **Costo:** Cloud Functions y Secret Manager entran en lo gratis del mes
  para este uso (la alerta de gasto de Blaze ya está). Lo que más cuesta es
  cada corrida del asistente en el plan de Claude: el máximo de un disparo
  cada 10 minutos lo pone en techo.
- **Qué haría Emmanuel:** crear la tarea del asistente en claude.ai/code con
  sus instrucciones (las de hoy), agregarle el disparador API y copiar la
  clave a Secret Manager; publicar las dos funciones (Code las escribe y las
  deja listas); dar el OK a las reglas de la colección nueva de mensajes (solo
  la ve quien está al mando y el asistente) y pegarlas.

## (c) La API oficial de WhatsApp (Meta)

Un número de WhatsApp Business para el asistente. Cada mensaje que le llega lo
manda Meta a una Cloud Function, que dispara la tarea; la tarea contesta por
la API de Meta.

- **Cómo se dispara:** igual que (b), con el mensaje que manda Meta.
- **Dónde viven las claves:** la de Meta y la del disparo, en Secret Manager;
  la de contestar, en los secretos del entorno de la tarea.
- **Qué tan frágil:** poco, es lo oficial. Pero no es el grupo de hoy: sería un
  chat de Sandra con el número del asistente (los grupos no funcionan igual
  con esta API).
- **Costo:** responder dentro de las 24 horas de un mensaje del cliente no se
  cobra; los mensajes que inicia el negocio con plantilla sí (Meta cambia los
  precios seguido). Más lo de (b).
- **Qué haría Emmanuel:** verificar el negocio en Meta, conseguir un número que
  no se use en WhatsApp común, crear la app de Meta, y lo mismo que en (b).

## Recomendación: (b)

Es la única que no depende de una compu prendida ni de una página que cambia,
no pone en riesgo el número de nadie y usa lo que el local ya tiene (Firebase
en Blaze). Además es la base de la mensajería interna, que sirve para más que
el asistente. Si Sandra prefiere seguir en WhatsApp, (c) se suma después sobre
lo mismo: cambia de dónde llega el mensaje, no el resto.

Para arrancar, en orden: Emmanuel da el OK a las reglas de la colección de
mensajes; Code hace la pantalla y las dos funciones con sus pruebas; Emmanuel
crea la tarea del asistente con el disparador API, guarda las claves y publica
las funciones; se prueba con un mensaje antes de avisarle a Sandra.
