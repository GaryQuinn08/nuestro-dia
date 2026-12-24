# Nyappy, el bot de Discord de Nuestro Día

El bot registra la actividad de dos cuentas en un servidor de Discord y la guarda en Firestore. Ambos participantes deben estar de acuerdo con el registro y con los canales a los que tendrá acceso el bot.

| Actividad | Qué se guarda |
| --- | --- |
| Spotify | Título, artista si está disponible y tiempo observado por usuario. Ambos deben conectar Spotify a Discord y mostrarlo como estado. |
| Jam | Cuando cualquiera de los dos comparte un enlace de Spotify en el chat configurado, Nyappy empieza a contar. Pueden cerrarla por su cuenta con `/jam terminar`. |
| Juegos | Tiempo y nombre del juego visible por persona. Si Discord muestra el mismo juego para ambos, se guarda la coincidencia. Usen `/juego confirmar` para registrar que están jugando juntos y `/juego terminar` para cerrar ese registro. También se cierra si dejan de mostrar el mismo juego. |
| Transmisiones | Duración de «Go Live» por persona. Si el usuario tiene un juego activo mientras transmite, se registra ese título como posible juego transmitido. Discord informa que hay transmisión, pero no la ventana que se comparte. |
| Llamadas | Tiempo en el mismo canal de voz y tiempo de ese intervalo con al menos una cámara encendida. |
| Mensajes | Conteo en los canales de texto visibles para el bot, con ID del mensaje, autor, canal y hora para evitar duplicados. No se guardan textos, archivos, audio ni video. |

Nyappy acepta enlaces de Spotify normales y cortos, como `open.spotify.com` y `spotify.link`. Un enlace a una canción también inicia el conteo en ese chat. Tienen hasta 60 segundos para aparecer escuchando la misma canción en Discord. Una vez que coinciden, Nyappy compara el ID de la canción y, si falta, usa título y artista. Si pasan 6 segundos con canciones distintas o con un estado ausente, la Jam se cierra desde el momento en que dejaron de coincidir.

`/resumen` muestra los totales de forma privada para cualquiera de los dos. El registro automático requiere que Discord comparta la actividad. Los mensajes directos y las llamadas privadas quedan fuera. Una interrupción repentina puede dejar hasta unos 30 segundos sin guardar en condiciones normales. El bot cierra las sesiones previas en el último momento guardado y vuelve a observar al reconectarse.

Si Discord muestra Netflix como actividad de quien transmite mientras ambos están en el mismo canal de voz, Nyappy cuenta el tiempo en «Películas, series y videos vistos juntos». Si Discord no muestra la plataforma o el título, usa `/ver iniciar titulo:… plataforma:Netflix`. El comando también sirve para otros videos. El registro termina al parar la transmisión, separarse de canal o usar `/ver terminar`.

Para indicar un juego que Discord no muestra mientras ambos están en el mismo canal de voz, usa `/juego confirmar titulo:…`. Ese registro termina con `/juego terminar` o al separarse de canal. Para un juego que uno transmite al otro, usa `/juego ver titulo:…`.

## Puesta en marcha

1. En el [portal de desarrolladores de Discord](https://discord.com/developers/applications), crea una aplicación con bot llamada **Nyappy** y activa **Presence Intent** y **Message Content Intent** en **Bot → Privileged Gateway Intents**. Nyappy examina el texto del chat configurado para detectar los enlaces y descarta ese texto sin guardarlo.
2. Instala la aplicación en el servidor con los alcances `bot` y `applications.commands`. El bot requiere **Ver canal** en los canales a registrar, incluido el chat para compartir enlaces de Spotify. Limita ese chat a los dos participantes y al bot.
3. En Discord activa **Modo desarrollador** y copia los IDs del servidor, del chat y de las dos cuentas.
4. Usa el proyecto Firebase de la app o configura otro en `FIREBASE_PROJECT_ID`. Si usas una base con nombre, indica `FIRESTORE_DATABASE_ID`. Antes de ejecutarlo con datos reales, verifica que tus reglas de Firestore deneguen el acceso desde clientes a `discordActivity/{document=**}`, incluidos los accesos que concedan reglas más generales. Para el proceso del bot usa una cuenta de servicio con el rol **Cloud Datastore User** y credenciales de aplicación de Google. En tu equipo puedes indicar en `GOOGLE_APPLICATION_CREDENTIALS` la ruta a la credencial, fuera del repositorio. En Google Cloud puedes asignar la cuenta de servicio directamente al proceso.
5. Con Node.js 22 o posterior, abre la carpeta `discord-bot` y ejecuta:

   ```bash
   npm ci
   cp .env.example .env
   ```

   Completa `.env`. Escribe los dos IDs separados por coma y guarda el token solo en ese archivo o en las variables privadas del alojamiento. Después ejecuta `npm start`. Mantén una instancia en ejecución continua para que pueda recibir los eventos de Discord.

## Datos y pruebas

En Firestore, `discordActivity/<servidor>` contiene las subcolecciones `sessions`, `messages`, `stats` y `bot`. Las sesiones tienen fecha de inicio y fin, duración en milisegundos y participantes. Los totales se actualizan al cerrar cada sesión y el resumen incluye también las sesiones abiertas.

Ejecuta `npm test` para probar la detección de enlaces, la comparación de canciones y el temporizador de Jam. Si defines `FIRESTORE_EMULATOR_HOST`, la misma orden prueba también el guardado en el emulador de Cloud Firestore.

## Panel de administración

El panel se ejecuta junto a Nyappy. Puedes encender o apagar los registros, cambiar el canal de Jam, definir el saludo y rol de entrada, habilitar niveles y diversión, y crear respuestas de Discord. Guarda los ajustes en Firestore y los aplica sin reiniciar el bot. El panel permite entrar únicamente a cuentas con **Administrador** en el servidor configurado.

1. En la aplicación de Nyappy, abre **OAuth2** en el portal de Discord. Copia el secreto del cliente en `DISCORD_CLIENT_SECRET` en el entorno privado del servicio. En **Redirects** registra la dirección del panel seguida de `/auth/discord/callback`.
2. Configura `DASHBOARD_ORIGIN` con la dirección del panel, sin rutas. Para probar en el mismo equipo usa `http://localhost:3000`. Para usarlo desde otros equipos, publica el servicio bajo HTTPS con un alojamiento que mantenga el bot activo y que permita exponer su puerto web. Si tu alojamiento requiere escuchar en todas las interfaces, configura `DASHBOARD_HOST=0.0.0.0`.
3. Genera un secreto de sesión independiente del token de Nyappy, de al menos 32 caracteres, y guárdalo en `DASHBOARD_SESSION_SECRET`. Puedes generar uno con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
4. Para bienvenidas y autoroles, activa **Server Members Intent** en Discord y `NYAPPY_MEMBER_EVENTS=true` en el servicio. Concede **Enviar mensajes** en el canal de bienvenida. Para autoroles, concede **Gestionar roles** y coloca el rol de Nyappy por encima de los roles que va a asignar.
5. Ejecuta `npm start` y abre la dirección de `DASHBOARD_ORIGIN`. Si ejecutas Nyappy sin panel web, deja esa variable sin configurar.

Los comandos adicionales se instalan en el servidor al arrancar Nyappy. Si activas los niveles, `/nivel` muestra el progreso personal y `/ranking` los cinco mejores niveles del servidor. El XP se calcula con mensajes de miembros humanos en canales visibles para el bot. `/abrazo` y `/dado` pertenecen al módulo de diversión. `/respuesta nombre` muestra uno de los textos definidos en el panel.

## Juegos en el catálogo y Nuestro Wrapped

Para sincronizar con la web, el bot debe usar la base de Firestore que usa Nuestro Día. Una instancia conectada a un emulador solo actualiza datos locales.

Cuando Discord muestra el mismo juego para las dos cuentas, Nyappy busca el título en el catálogo y lo agrega si hace falta. Queda **En curso**. Las horas se guardan al terminar la coincidencia o al cambiar de modo. Cada minuto de coincidencia se cuenta una sola vez. La coincidencia de actividad indica que abrieron el mismo juego, aunque Discord puede no mostrar si están en la misma partida.

Fortnite, Overwatch, Marvel Rivals y otros títulos de solo multijugador reconocidos se cuentan como multijugador y se mantienen **En curso**. En otros juegos, Nyappy usa las etiquetas de modo que publica Discord cuando son claras para ambos. Si el juego oculta el modo, pueden usar `/juego modo` para indicar **Campaña** o **Multijugador** desde ese momento. El resto se guarda como **Modo sin identificar**. Wrapped muestra el tiempo por título y modo de cada año calendario en Ciudad de México.

Discord no facilita una señal universal de fin de campaña. Usen `/juego completar` mientras ambos muestran el juego o indiquen su título del catálogo después de cerrarlo. Nyappy marca el juego **Terminado**, crea un aviso para puntuar en Nuestro Día e intenta enviar un mensaje directo a cada participante que ya pertenezca al servidor.

### Campañas vistas por Discord

Mientras estén en el mismo canal de voz y uno transmita, usen `/juego ver`. Nyappy puede sugerir el juego que figura en la actividad de la persona que transmite. Indiquen `titulo` si comparten otra aplicación o Discord no muestra el juego, y `modo: Campaña` si quieren registrar ese modo. Si ambos transmiten, indiquen `transmite`.

El registro termina al apagar Go Live, al dejar de compartir el canal o con `/juego dejar-de-ver`. Si aceptaron el título detectado, también termina cuando cambia la actividad de juego del transmisor. Wrapped distingue lo jugado de lo visto y cuenta una sola vez el tiempo cuando ambos también tienen el juego abierto. Pueden usar `/juego completar` para cerrar la campaña que están viendo y avisar para puntuar.

Si Discord muestra el título mientras ambos están en el mismo canal de voz y solo uno transmite, Nyappy pregunta con botones **Sí** y **No** en el chat configurado para Jams. Cualquiera de los dos puede responder. **Sí** empieza a contar en ese momento. **No** descarta la sugerencia hasta que cambie la transmisión. La pregunta caduca en cinco minutos. Si el bot no puede escribir en el chat o Discord oculta el juego, sigue disponible `/juego ver`.

## Alojamiento en Altare Always Free

En [Altare Apps](https://docs.altare.gg/apps), selecciona **Always Free**, usa una sola instancia y configura el repositorio público `GaryQuinn08/nuestro-dia`. La carpeta de la app es `discord-bot`, el entorno es Node.js 22, el comando de instalación es `npm ci --omit=dev` y el de inicio es `npm start`. Evita vistas previas que arranquen otra copia del bot. Altare asigna `PORT` y una dirección HTTPS.

Configura las siguientes variables de **producción** en **Deployments → Settings** de Altare:

- `FIREBASE_PROJECT_ID=citas-e16ea`, con la base predeterminada que usa la web de Nuestro Día.
- `DASHBOARD_HOST=0.0.0.0` y `DASHBOARD_ORIGIN=https://nyappy-panel.rea-de-traba-1612.chatgpt.site`. En Discord conserva la redirección de ese origen seguida por `/auth/discord/callback`.
- `DISCORD_GUILD_ID`, `DISCORD_CHAT_CHANNEL_ID` y `DISCORD_USER_IDS`. Activa `NYAPPY_MEMBER_EVENTS=true` si ya habilitaste las bienvenidas.
- `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` y un `DASHBOARD_SESSION_SECRET` aleatorio. Guárdalos en Altare como variables privadas de producción.
- `FIREBASE_SERVICE_ACCOUNT_JSON` con el contenido completo de la clave JSON de una cuenta de servicio del proyecto **citas-e16ea**. Usa una cuenta dedicada con el rol **Cloud Datastore User**. Guarda la clave solo en las variables de producción de Altare.

Antes de arrancar la instancia en la nube, detén la instancia local. Verifica que el servicio HTTPS responda y que `/api/settings` devuelva **401** para visitantes sin sesión. Actualiza `NYAPPY_UPSTREAM` en el sitio público con la URL HTTPS asignada por Altare y vuelve a publicarlo. Desde el sitio, verifica el inicio de sesión con Discord. Las sesiones del emulador local se conservan aparte de la base real.
