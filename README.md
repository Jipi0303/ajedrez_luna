# Ajedrez Local

Ajedrez para dos jugadores en el mismo dispositivo (hotseat), con reloj, incremento, movimientos legales, registro PGN y controles habituales.

## Requisitos

- Node.js 20.19+ o 22.12+.
- npm (incluido con Node.js).
- VS Code o cualquier editor.

## Ejecutar en VS Code

1. Descomprime la carpeta `ajedrez-local`.
2. Abre esa carpeta en VS Code: **Archivo → Abrir carpeta**.
3. Abre la terminal integrada: **Terminal → Nueva terminal**.
4. Instala dependencias (solo la primera vez):

   ```bash
   npm install
   ```

5. Inicia el servidor local:

   ```bash
   npm run dev
   ```

6. Abre en el navegador la dirección que muestre Vite, normalmente `http://localhost:5173/`.

Para detenerlo, vuelve a la terminal y pulsa `Ctrl + C`.

## Funciones

- Dos jugadores en el mismo equipo; no requiere cuenta ni servidor externo.
- Controles de tiempo: 3+2, 5+0, 10+0, 15+10 y 30+0.
- Pausar y reanudar el reloj.
- Movimientos legales, jaque, jaque mate, enroque, captura al paso y promoción.
- Detección de ahogado, material insuficiente, triple repetición y regla de 50 movimientos.
- Rendición independiente para blancas y negras.
- Ofrecer, aceptar o rechazar tablas.
- Deshacer el último movimiento, voltear el tablero y copiar la partida en PGN.

## Ejecutar pruebas de reglas

```bash
npm test
```

Las pruebas comprueban movimientos legales, enroque, captura al paso, promoción, jaque mate, ahogado y triple repetición.

## Compilar versión de producción

```bash
npm run build
```

Los archivos listos para publicar se generan en `dist/`.

## Dependencias

- [chess.js](https://www.npmjs.com/package/chess.js): reglas, validación de movimientos y estado de partida.
- [Vite](https://vite.dev/): servidor local de desarrollo y compilación.

La aplicación se ejecuta localmente. Para instalar dependencias la primera vez sí se necesita conexión a internet. La tipografía decorativa se carga desde Google Fonts; si no hay conexión, se usan fuentes del sistema.
