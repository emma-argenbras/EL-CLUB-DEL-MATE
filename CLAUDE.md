# Cómo se trabaja en este proyecto

Instrucciones para Claude Code. Lo de acá vale por encima de cualquier
costumbre: son reglas que salieron de cosas que pasaron.

## Cuándo se publica

**No se publica mientras el local atiende: de lunes a sábado, de 9 a 12
y de 16:30 a 20:30.**

En ese horario Sandra y Gabriela están trabajando en la app. Publicar
les cambia la app en la mano, a veces en el medio de una venta o de un
ingreso de mercadería.

Se publica (horarios del 30/11, confirmados por Emmanuel):
- **De lunes a sábado, de 12:00 a 16:15** (la siesta). La publicación
  tiene que terminar, despliegue incluido, antes de las 16:15. Lo que no
  llega, espera a la noche.
- **De lunes a sábado, después de las 20:30** y hasta las 9.
- **Los domingos, todo el día.**

Si algo queda listo fuera de esas ventanas: se commitea, se sube a la
rama de trabajo, **no se mergea**, y se publica en la ventana siguiente
(o cuando Emmanuel diga).

Antes de mergear, mirar la hora de Argentina:

```bash
TZ=America/Argentina/Cordoba date '+%A %H:%M'
```

## Qué se verifica antes de dar algo por hecho

- `npm test`, `npx tsc --noEmit` y `npm run build` tienen que pasar.
- `npm run revisar-publicos` y `npm run revisar-versionados`: nada
  privado en lo que se publica ni en lo que entra a git.
- `npm run test:reglas` cuando se toca `firestore.rules` (necesita Java).
- Las pruebas nuevas se verifican **rompiendo lo que prueban a
  propósito** y confirmando que se ponen en rojo. Una prueba que nunca
  se vio fallar no probó nada.
- Lo que se puede ver en pantalla, se mira en el navegador antes de
  decir que anda.

## Qué se actualiza siempre

- La **Ayuda** de la app (`src/data/ayuda.ts`), respetando que un
  empleado solo ve lo que le compete (`soloOwner`, `requiereSeccion`).
- El **README**, incluidos los "Próximos pasos".

## Sobre los datos del negocio

- Nada privado (costos, márgenes, proveedores, ventas, arqueos) puede
  quedar en `public/` ni versionado en git. Lo verifican los dos
  chequeos de arriba.
- No se le pide a nadie que pegue claves ni tokens en el chat.
- Una operación que escribe en muchos registros de una pide
  confirmación diciendo **cuántos** va a tocar, y queda en el historial
  con su motivo.
