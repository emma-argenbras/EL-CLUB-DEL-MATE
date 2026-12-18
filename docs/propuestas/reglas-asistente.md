# Reglas para el timbre del asistente (COD-018)

**Desde el 7/12 están en `firestore.rules`** (OK de Emmanuel en la conversación
de Code), con sus pruebas en `pruebas/reglas-asistente.test.ts`. Falta que
Emmanuel las pegue en la consola de Firebase (Firestore → Reglas). Hasta
entonces la pantalla «Asistente» queda apagada: con las reglas que están
publicadas, la colección nueva la podría leer cualquiera con usuario.

Lo de abajo es la propuesta tal como se escribió; el texto que vale es el de
`firestore.rules`.

## Lo que hacen

- `mensajesAsistente`: leen y escriben solo quienes están al mando (los dueños
  y la encargada). Una persona solo puede crear mensajes suyos (`de:
  'persona'`, con su mail), sin contestar, de hasta 4000 letras. De una
  respuesta del asistente solo puede marcar `leido`. Nadie borra.
- Las respuestas las escribe la función `mensajesAsistente` con permisos de
  administrador, que no pasan por las reglas.
- `timbreAsistente` (cuándo fue el último disparo) no lo toca nadie desde la
  app.
- Las dos salen de la regla general de «todo lo demás del negocio».

## El texto

Agregar, antes de la regla general:

```
    // El asistente (COD-018): lo ven y lo escriben solo quienes están al
    // mando. Las respuestas las escribe la función, como administrador.
    match /negocios/el-club-del-mate/mensajesAsistente/{id} {
      allow read: if estoyAlMando();
      allow create: if estoyAlMando()
        && request.resource.data.de == 'persona'
        && request.resource.data.quien == request.auth.token.email
        && request.resource.data.contestado == false
        && request.resource.data.texto is string
        && request.resource.data.texto.size() > 0
        && request.resource.data.texto.size() <= 4000;
      allow update: if estoyAlMando()
        && resource.data.de == 'asistente'
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['leido']);
      allow delete: if false;
    }

    match /negocios/el-club-del-mate/timbreAsistente/{doc} {
      allow read, write: if false;
    }
```

Y en la regla general (`match /negocios/el-club-del-mate/{coleccion}/{documento}`),
sumar en el `read` y en el `write`:

```
        coleccion != 'mensajesAsistente' &&
        coleccion != 'timbreAsistente' &&
```

## El índice que necesita la función

La lectura de los mensajes sin contestar filtra por `de` y `contestado` y
ordena por `cuando`. Firestore pide un índice compuesto
(`mensajesAsistente`: `de` ascendente, `contestado` ascendente, `cuando`
ascendente). La primera vez que la función lo necesite, el error trae el
enlace para crearlo con un clic; o se agrega en Firestore → Índices.
