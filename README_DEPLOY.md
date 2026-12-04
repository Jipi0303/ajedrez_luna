# Ajedrez Multijugador V2.1.2 — listo para despliegue

Esta versión conserva el modo local y el multijugador. Incluye configuración para compilar las dos páginas HTML y definir por variable de entorno la URL del servidor Socket.IO.

## Probar localmente

Requisitos: Node.js 22.12+ (o versión compatible con Vite 8).

```bash
npm install
npm run server
```

En otra terminal:

```bash
npm run dev
```

Abre `http://localhost:5173/multiplayer.html`. Si `VITE_SOCKET_URL` no está configurada, el cliente usa automáticamente el servidor local en el puerto 3001.

## Despliegue público: arquitectura

La web estática se publica en Netlify o Vercel. El servidor Socket.IO se publica como servicio Node.js persistente en Render. No despliegues `server.js` como una función serverless de Netlify/Vercel: las salas viven en memoria y la aplicación necesita conexiones WebSocket persistentes.

### 1. Sube este proyecto a GitHub

Crea un repositorio y sube el contenido de esta carpeta (la que contiene `package.json`, `server.js`, `index.html` y `multiplayer.html`) directamente a la raíz del repositorio. No subas `node_modules` ni `dist`.

### 2. Publica el servidor en Render

Crea un **New → Web Service**, conecta el repositorio y configura:

- Runtime / Language: `Node`.
- Root Directory: `.` si `package.json` está en la raíz del repositorio.
- Build Command: `npm install`.
- Start Command: `npm run server`.

Render asigna `PORT` automáticamente; `server.js` ya lo utiliza. Después del despliegue, copia la URL HTTPS del servicio, por ejemplo `https://tu-servidor.onrender.com`.

En las variables de entorno de Render puedes establecer `FRONTEND_ORIGIN` con el dominio exacto de la web publicada (por ejemplo `https://tu-ajedrez.netlify.app`). Para el primer despliegue, puedes dejarla vacía y volver a configurarla cuando conozcas el dominio del frontend; si se deja vacía, Socket.IO permite cualquier origen.

### 3A. Publica la web en Netlify

Importa el mismo repositorio desde GitHub como proyecto nuevo y configura:

- Base directory: `.` (si `package.json` está en la raíz).
- Build command: `npm run build`.
- Publish directory: `dist`.
- Variable de entorno: `VITE_SOCKET_URL=https://tu-servidor.onrender.com` (usa la URL real de Render, sin barra final).

Inicia el despliegue. La página multijugador debe abrirse en `https://TU-SITIO.netlify.app/multiplayer.html`.

### 3B. Alternativa: publica la web en Vercel

Importa el repositorio desde GitHub como proyecto Vite y configura:

- Framework Preset: `Vite`.
- Root Directory: `.` (si `package.json` está en la raíz).
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Variable de entorno: `VITE_SOCKET_URL=https://tu-servidor.onrender.com`.

Abre `https://TU-SITIO.vercel.app/multiplayer.html`.

### 4. Restringe CORS al dominio final

Cuando ya conozcas el dominio de Netlify o Vercel, establece en Render la variable `FRONTEND_ORIGIN` con ese dominio exacto, sin barra final. Si tienes más de un dominio autorizado, sepáralos con comas. Guarda los cambios y vuelve a desplegar el servicio.

### 5. Comprueba la partida

1. Abre `/multiplayer.html` en dos dispositivos distintos.
2. En el primero crea una sala.
3. En el segundo únete usando el código o enlace.
4. Comprueba movimientos en ambos sentidos, relojes, tablas y rendición.
5. Revisa los logs de Render si aparece “Sin conexión con el servidor”.

## Limitaciones conocidas

- Las salas se guardan en memoria. Si Render reinicia o suspende el servicio, las partidas activas se pierden.
- No hay reconexión automática ni persistencia de partidas.
- El plan gratuito de Render puede suspender el servicio cuando está inactivo; la primera conexión posterior puede tardar. Para partidas siempre disponibles, usa un plan que no se suspenda.
- `VITE_SOCKET_URL` se incorpora durante el build del frontend: cambia la variable en Netlify/Vercel y vuelve a desplegar para que el navegador use otra URL.

## Scripts

- `npm run dev`: servidor Vite local.
- `npm run build`: compila las dos páginas en `dist/`.
- `npm run server`: inicia Socket.IO.
- `npm test`: pruebas de reglas disponibles.
