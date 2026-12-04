# Ajedrez Multijugador V2.1

El modo local original se conserva en `/`. La modalidad multijugador está en `/multiplayer.html` y reutiliza la misma hoja de estilos, tablero, piezas, indicadores de movimiento, historial visual y diálogo de promoción.

## Requisitos

- Node.js 22.12+ (o una versión LTS compatible con Vite 8).
- npm.

## Instalación

1. Abre esta carpeta en VS Code.
2. Ejecuta `npm install`.
3. En una terminal ejecuta `npm run server`.
4. En una segunda terminal ejecuta `npm run dev`.
5. En el equipo anfitrión abre `http://localhost:5173/multiplayer.html`.
6. Crea una sala y comparte el enlace o el código. El segundo jugador puede abrir el enlace para unirse automáticamente.

## Jugar en la misma red Wi-Fi

El servidor web ya inicia escuchando en la red (`vite --host 0.0.0.0`). Obtén la IPv4 del equipo anfitrión con `ipconfig` y abre en el otro dispositivo:

`http://IP-DE-TU-PC:5173/multiplayer.html`

Ambos dispositivos deben estar en la misma red. En el Firewall de Windows permite Node.js en redes privadas y asegúrate de que los puertos TCP 5173 y 3001 sean accesibles. Mantén ambas terminales y el equipo anfitrión encendidos.

## Incluye

- Salas privadas por código y enlace de invitación.
- Asignación automática de blancas y negras.
- Movimientos legales resaltados, capturas posibles, última jugada, jaque y promoción.
- Historial SAN presentado como lista de movimientos y copia del PGN.
- Relojes sincronizados desde el servidor e incrementos por movimiento.
- Oferta y aceptación/rechazo de tablas.
- Rendición y resultados por jaque mate, tablas o tiempo.
- Orientación del tablero según el color y opción de voltearlo manualmente.
- Diseño basado en el modo local y adaptado a tabletas y móviles.

## Limitaciones de esta versión

- El servidor guarda las salas en memoria; reiniciarlo termina todas las partidas.
- Aún no incluye reconexión de jugadores a una sala, chat, pausa online, deshacer online, cuentas ni hosting público.
- Para jugar fuera de la red local hay que desplegar el servidor Socket.IO en un host público y configurar el acceso desde la web.
