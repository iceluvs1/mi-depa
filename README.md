# MiDepa

[Abrir MiDepa en GitHub Pages](https://iceluvs1.github.io/mi-depa/)

Calendario para administrar un departamento entre dos personas. Usa React, TypeScript, Vite, Firebase Authentication y Cloud Firestore. La zona horaria es Santiago de Chile y los montos se registran en pesos chilenos (CLP).

## Probar el calendario

Usa Node.js 24.12 o superior y pnpm. Desde la carpeta del proyecto ejecuta lo siguiente.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Sin variables de Firebase se abre **Modo local**. El navegador guarda allí las reservas de prueba y tus cambios. Para empezar con el mes vacío usa **Mi cuenta → Quitar ejemplos**. Evita ingresar datos reales en la demo. Las reservas de prueba quedan separadas del calendario compartido y no se subirán a Firebase.

- Toca un día libre para reservarlo. Cambia el número de noches con **−** y **+**, o elige la fecha de salida.
- Del 5 al 8 se reservan las noches del 5, 6 y 7. El 8 está disponible para la siguiente entrada.
- Una reserva pendiente también aparta las noches. Tócala para confirmarla, editarla o cancelarla.
- Para uso familiar o mantención, selecciona **Bloquear fechas**. La segunda fecha indica cuándo vuelve a estar disponible el departamento.
- En **Reservas** puedes buscar por nombre, teléfono y notas, y filtrar por estado o período. La campana muestra las llegadas y salidas de hoy y las reservas por confirmar.
- En **Resumen** la ocupación se calcula con las noches confirmadas del mes. Los totales incluyen reservas confirmadas según el mes de entrada. El abono es la suma recibida hasta la fecha.

## Conectar Firebase

### 1. Configurar el proyecto

En la [consola de Firebase](https://console.firebase.google.com/), crea un proyecto para MiDepa, registra una app web y crea una base de datos de **Cloud Firestore** con ID `(default)`, en modo producción. En **Authentication → Método de acceso** habilita únicamente [Google](https://firebase.google.com/docs/auth/web/google-signin?hl=es-419). Comprueba en **Authentication → Configuración → Dominios autorizados** que figure el dominio donde abrirás la app. Para pruebas locales agrega `localhost` o `127.0.0.1` según corresponda.

### 2. Autorizar a las dos personas

En **Firestore Database → Datos** crea la colección `privado` y dentro el documento `administradores`. Agrega un campo llamado `correos` de tipo **array** con exactamente dos elementos de tipo **string**. Escribe el correo de Google de cada administrador, sin espacios. Ejemplo del documento `privado/administradores` con valores ficticios.

```json
{
  "correos": ["primera@example.com", "segunda@example.com"]
}
```

Publica [firestore.rules](firestore.rules) en la pestaña **Reglas** de Firestore. Usa un proyecto dedicado, porque esta configuración deniega por defecto el resto de los documentos. La primera reserva creará automáticamente `calendarios/depa`.

La comprobación de acceso sucede en Firestore. Se exige proveedor Google, email verificado y coincidencia con una de las dos direcciones. Una cuenta distinta puede aparecer en la lista de usuarios de Authentication, pero quedará en la pantalla de acceso restringido y no podrá leer ni escribir reservas. Solo se edita la lista desde la consola. [Reglas de seguridad y autenticación](https://firebase.google.com/docs/rules/rules-and-auth?hl=es-419).

### 3. Copiar la configuración web

En **Configuración del proyecto → General → Tus apps**, busca el objeto `firebaseConfig`. Para la versión en GitHub Pages usa estas cuatro [variables del repositorio](https://github.com/iceluvs1/mi-depa/settings/variables/actions). Crea cada una con **New repository variable** en **Settings → Secrets and variables → Actions → Variables**.

| Nombre de la variable | Valor de Firebase |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

Usa solo los datos de la aplicación web. Las variables `VITE_` son visibles en el navegador. Mantén fuera del proyecto las claves de cuentas de servicio. Si también quieres usar Firebase en tu computador, copia [.env.example](.env.example) a `.env.local`, completa los mismos cuatro valores y reinicia el servidor de desarrollo. El archivo local queda fuera de Git.

### 4. Activar el calendario compartido en GitHub Pages

1. En **Authentication → Configuración → Dominios autorizados** agrega `iceluvs1.github.io`, sin barras ni protocolo.
2. Después de guardar las cuatro variables, abre [Actions → Publicar MiDepa](https://github.com/iceluvs1/mi-depa/actions/workflows/pages.yml). Pulsa **Run workflow** en la rama `main`. El mismo flujo se ejecuta después de cada cambio en esa rama.
3. Cuando termine, abre [MiDepa](https://iceluvs1.github.io/mi-depa/). Si tenías la demo abierta, recarga la página para actualizarla. Debes ver **Continuar con Google**. Si todavía dice **Modo local**, comprueba las variables y vuelve a ejecutar el flujo. Una configuración parcial muestra un aviso y detiene la carga.
4. Entra con una cuenta autorizada. En GitHub Pages el acceso usa una ventana de Google. Comprueba que el navegador permita abrirla.

### 5. Instalar en el teléfono

- **Android**. Abre la web en Chrome y selecciona **Instalar MiDepa** en el menú de la cuenta o la opción de instalación del navegador.
- **iPhone**. Abre la web en Safari, toca **Compartir** y luego **Agregar a inicio**.

Comprueba con ambas cuentas que los cambios se reflejen en los dos teléfonos. Prueba también una cuenta distinta y verifica que solo muestre el aviso de acceso restringido.

## Funcionamiento y pruebas

La [PWA instalable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) conserva la interfaz en caché. La demo local funciona sin red después de cargar la versión compilada. Para abrir el calendario compartido y guardar cambios se requiere conexión. La app espera la autorización del servidor antes de mostrar las reservas.

Para un departamento, un documento único permite volver a comprobar los cruces dentro de cada [transacción](https://firebase.google.com/docs/firestore/manage-data/transactions?hl=es-419). Cada reserva tiene una versión para detectar ediciones simultáneas. Los dos administradores tienen permisos sobre todo el calendario. Las validaciones de fechas se realizan en la app. Si el historial crece, archiva los años antiguos antes de llegar al [límite de 1 MiB por documento](https://firebase.google.com/docs/firestore/quotas?hl=es-419).

- `pnpm test` verifica fechas, importes, bloqueos y conflictos.
- `pnpm run build:pages` verifica tipos y genera la PWA en `dist-pages/` con la ruta `/mi-depa/`. Para revisarla usa `pnpm run preview:pages`.
- `pnpm run build` genera la PWA en `dist/` para un dominio raíz. Usa `pnpm preview` para probarla. También se incluye la configuración opcional de [Firebase Hosting](https://firebase.google.com/docs/hosting/quickstart?hl=es-419). Cuando el dominio coincide con `authDomain`, los móviles usan [redirección](https://firebase.google.com/docs/auth/web/redirect-best-practices?hl=es-419).
- Con Java 21 y las herramientas indicadas, esta prueba usa el emulador y cuentas ficticias para comprobar permisos, sincronización y concurrencia.

```sh
pnpm dlx firebase-tools@15.4.0 emulators:exec --project demo-midepa --only firestore "node --test tests/firestore.rules.mjs"
```

La [ilustración de la costa](public/costa.webp) se generó para MiDepa. El [registro de generación](docs/ilustracion.md) incluye el prompt.
