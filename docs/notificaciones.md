# Activar los avisos de MiDepa en iPhone

El dueño del proyecto hace los pasos 1 a 3 una vez en el computador. Después, cada administrador realiza el paso 4 en su teléfono. La PWA sigue publicada en GitHub Pages. No hace falta cambiar a Firebase Blaze.

## 1. Preparar Firestore

1. Entra en [Firestore → Reglas](https://console.firebase.google.com/project/midepa-a9aaa/firestore/rules) y guarda una copia de las reglas actuales.
2. En **Datos → privado → administradores**, comprueba que `correos` sea un array con las direcciones de Google autorizadas. Guarda cada dirección en minúsculas y sin espacios. Las cuentas deben tener el correo verificado. La misma lista controla el acceso al calendario y los destinatarios de los avisos. Si está vacía, nadie tendrá acceso.
3. Copia completo [firestore.rules](../firestore.rules) y pulsa **Publicar**. Si agregaste reglas para otras funciones, conserva también esos permisos necesarios al integrar el archivo. No crees a mano las colecciones de avisos.

MiDepa sigue funcionando con las reglas anteriores mientras los avisos no estén configurados. Después de publicar las reglas, todavía faltará el emisor.

## 2. Preparar las cuentas

1. En [Cloudflare](https://dash.cloudflare.com/sign-up) crea una cuenta gratuita o entra en la tuya. Elige **Workers Free**. Comprueba que no tengas ya otro servicio llamado `midepa-avisos` en esa cuenta.
2. En [Cuentas de servicio de Google Cloud](https://console.cloud.google.com/iam-admin/serviceaccounts?project=midepa-a9aaa), comprueba que estás en **MiDepa**. Crea una cuenta llamada `midepa-avisos`. Los pasos de asignación de roles y de acceso a otros usuarios son opcionales. Déjalos vacíos y finaliza.
3. Abre esa cuenta y ve a **Claves → Agregar clave → Crear nueva clave → JSON**. Guarda el archivo en Descargas, fuera de la carpeta del proyecto. Esta clave solo se necesita durante la activación. **No la compartas por chat, no la subas a GitHub ni la pegues en Cloudflare.** Si tu organización bloquea la creación de claves, consulta al responsable del proyecto antes de continuar.
4. Abre [Configuración de Firebase → General](https://console.firebase.google.com/project/midepa-a9aaa/settings/general). En **Tus apps**, busca la configuración de la aplicación web y localiza el valor de `apiKey`. Corresponde a la variable `VITE_FIREBASE_API_KEY` de MiDepa.

## 3. Publicar el emisor desde el computador

Abre una terminal en la carpeta de MiDepa, con Node.js 24 y pnpm 11 disponibles. Ejecuta estos comandos de a uno.

```powershell
pnpm install --frozen-lockfile
pnpm exec wrangler login
pnpm run avisos:activar
```

- Durante el inicio de sesión, autoriza a Wrangler en la cuenta de Cloudflare donde quieres publicar el servicio.
- El último comando pide la **ruta del archivo JSON**. En Windows puedes hacer clic derecho sobre el archivo y elegir **Copiar como ruta**. Después pide el valor de **apiKey** sin comillas.
- El asistente inicia una sesión técnica de Firebase llamada `midepa-avisos-v1`, comprueba las reglas y genera las claves de envío. Publica el Worker con sus secretos sin enviarle el archivo JSON. La cuenta técnica no entra en el calendario ni puede modificar reservas. No la agregues a `correos`.
- Al ver «Servicio publicado», **elimina la clave temporal en Google Cloud** desde la pestaña Claves de la cuenta de servicio y borra el JSON de Descargas. Conserva la cuenta técnica de Firebase Authentication.
- Cuando se ejecute por primera vez el Worker, en Firestore aparecerá `avisosSistema/config` con una clave pública. El primer inicio puede demorar [hasta 15 minutos](https://developers.cloudflare.com/workers/configuration/cron-triggers/). No tienes que crear variables nuevas en GitHub.

## 4. Activar cada iPhone

1. Usa iOS 16.4 o posterior. En Safari abre [MiDepa](https://iceluvs1.github.io/mi-depa/), toca **Compartir → Agregar a inicio** y, si aparece la opción, elige abrirla como app web. Si ya la instalaste, basta con cerrarla y volverla a abrir con internet.
2. Abre MiDepa **desde el ícono de inicio** e ingresa con Google. La primera vez que se abra el calendario con conexión y sin un permiso previo, verás «¿Quieres recibir notificaciones?». Toca **Activar notificaciones** y luego **Permitir** en el mensaje del iPhone.
3. Si eliges **Ahora no** o cierras la ventana, MiDepa recuerda que ya te preguntó en esa instalación. Para activarlas más tarde, toca **Campana → Notificaciones del dispositivo → Activar avisos → Permitir**. Si borras los datos de la app, la invitación puede volver a aparecer.
4. Repite el proceso en cada teléfono. Puedes desactivar los avisos desde la campana. Al cerrar sesión, MiDepa también intenta desuscribir ese dispositivo.

Para comprobarlo, con los administradores avisados, crea un bloqueo de prueba en fechas libres y revisa el otro iPhone con la app cerrada. Después quita el bloqueo. La cola se revisa cada minuto. La red, el modo Concentración y los ajustes de iOS pueden retrasar los avisos o esconder el texto.

## Qué llegará

| Título de la notificación | Ejemplo de mensaje |
| --- | --- |
| ✅ Nueva reserva confirmada | Se realizó una reserva para el 3 de enero por 4 noches. |
| Nueva reserva pendiente | Se registró una reserva pendiente para el 3 de enero por 4 noches. |
| ✅ Reserva confirmada | Se confirmó una reserva para el 3 de enero por 4 noches. |
| ❌ Reserva cancelada | Se canceló una reserva para el 3 de enero por 4 noches. |
| 🔒 Fechas bloqueadas | Se bloquearon las reservas desde el 3 de enero por 4 noches. |
| 🔔 Mañana llegan 2 huéspedes | La reserva empieza el 3 de enero y dura 4 noches. |

El recordatorio se prepara a las **18:00 de Santiago**, con cambio de hora automático. Si la reserva se crea después, llegará el aviso de alta. No hay recordatorios por bloqueos ni reservas pendientes. Cambiar notas o abonos y desbloquear fechas no genera avisos.

## Si necesitas revisar algo

- **Falta configurar el servicio**. Verifica las reglas de Firestore, el documento `avisosSistema/config` y las ejecuciones en **Cloudflare → Workers & Pages → midepa-avisos**.
- **Permiso denegado**. Revisa **Ajustes → Notificaciones → MiDepa** en el iPhone. Para ver el mensaje con la pantalla bloqueada revisa **Mostrar previsualizaciones**. El contenido puede quedar visible para otras personas.
- **Los cambios no llegan**. Abre la versión actualizada de MiDepa en todos los dispositivos. Solo los cambios hechos con la app actualizada generan eventos. La edición manual en la consola de Firestore no genera avisos. Desactiva y reactiva los avisos en el teléfono afectado si lo reinstalaste.
- **Actualizar el Worker**. Usa `pnpm exec wrangler deploy` después de iniciar sesión. Para recuperar credenciales perdidas, repite los pasos con una nueva clave temporal y usa `pnpm run avisos:activar --renovar`. Esto cambia las claves de envío. Reactiva las notificaciones en cada dispositivo.
- **Detener los envíos**. Desactiva el cron o elimina el Worker en Cloudflare, inhabilita el usuario técnico en Firebase Authentication y elimina `avisosSistema/config` en Firestore para que se dejen de crear eventos.

## Datos y límites

El Worker comprueba la lista de administradores antes del envío. Procesa los correos autorizados, las suscripciones privadas de los dispositivos y una agenda reducida con identificadores, fechas, estados y cantidad de huéspedes. La app no incluye nombres, teléfonos, motivos, notas ni montos en esta agenda o los mensajes. Las notificaciones se envían cifradas al proveedor de cada dispositivo.

El funcionamiento depende de las cuotas de [Cloudflare Workers Free](https://developers.cloudflare.com/workers/platform/limits/) y [Firestore Spark](https://firebase.google.com/docs/firestore/quotas). Con el calendario en reposo, el servicio revisa la configuración y la cola cada minuto, unas 3.000 lecturas diarias. No activa facturación por sí solo.

Consulta también [Web Push en iPhone](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [reglas de Firestore](https://firebase.google.com/docs/firestore/security/get-started), [claves de servicio](https://cloud.google.com/iam/docs/keys-create-delete) y [secretos de Cloudflare](https://developers.cloudflare.com/workers/configuration/secrets/).
