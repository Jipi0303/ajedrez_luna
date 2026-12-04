import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { Chess } from 'chess.js';

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
    });

    res.end(JSON.stringify({
      status: 'ok',
      service: 'ajedrez-luna',
    }));

    return;
  }

  if (req.url === '/') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
    });

    res.end('Ajedrez Luna multiplayer server is running.');
  }
}); 

const allowedOrigins = process.env.FRONTEND_ORIGIN
  ? process.env.FRONTEND_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
  : '*';
const io = new Server(httpServer, { cors: { origin: allowedOrigins } });
const rooms = new Map();
const PORT = Number(process.env.PORT) || 3001;

const PRESETS = {
  '180+2': [180_000, 2_000],
  '300+0': [300_000, 0],
  '600+0': [600_000, 0],
  '900+10': [900_000, 10_000],
  '1800+0': [1_800_000, 0],
};

function cleanName(value, fallback = 'Jugador') {
  const name = String(value ?? '').replace(/[<>]/g, '').trim().slice(0, 24);
  return name || fallback;
}

function createRoomCode() {
  let code;
  do {
    code = Math.random().toString(36).slice(2, 8).toUpperCase();
  } while (rooms.has(code));
  return code;
}

function roomState(room) {
  return {
    room: room.id,
    fen: room.chess.fen(),
    pgn: room.chess.pgn(),
    turn: room.chess.turn(),
    times: { ...room.times },
    started: room.started,
    paused: room.paused,
    offer: room.offer,
    result: room.result,
    players: {
      w: room.players.w?.name ?? null,
      b: room.players.b?.name ?? null,
    },
    connected: {
      w: Boolean(room.players.w?.connected),
      b: Boolean(room.players.b?.connected),
    },
  };
}

function emitState(room) {
  io.to(room.id).emit('state', roomState(room));
}

function finish(room, result) {
  room.result = result;
  room.started = false;
  room.last = Date.now();
  emitState(room);
}

// Resta el tiempo únicamente al color que tiene el turno en el servidor.
function tick(room, now = Date.now()) {
  if (!room.started || room.paused || room.result) return;
  const activeColor = room.chess.turn();
  const elapsed = Math.max(0, now - room.last);
  room.last = now;
  room.times[activeColor] = Math.max(0, room.times[activeColor] - elapsed);

  if (room.times[activeColor] <= 0) {
    const winner = activeColor === 'w' ? 'b' : 'w';
    room.result = `${winner} wins on time`;
    room.started = false;
  }
}

function getRoomFor(socket) {
  const roomId = socket.data.room;
  if (!roomId) return null;
  const room = rooms.get(roomId);
  if (!room) return null;
  const side = socket.data.color;
  if (!side || room.players[side]?.id !== socket.id) return null;
  return room;
}

io.on('connection', (socket) => {
  socket.on('create', (payload = {}) => {
    const preset = PRESETS[payload.preset] ? payload.preset : '600+0';
    const [baseTime, increment] = PRESETS[preset];
    const id = createRoomCode();

    const room = {
      id,
      chess: new Chess(),
      times: { w: baseTime, b: baseTime },
      increment,
      players: {
        w: { id: socket.id, name: cleanName(payload.name), connected: true },
        b: null,
      },
      started: false,
      paused: false,
      last: Date.now(),
      offer: null,
      result: null,
    };

    socket.join(id);
    socket.data.room = id;
    socket.data.color = 'w';
    socket.emit('joined', { room: id, color: 'w' });
    rooms.set(id, room);
    emitState(room);
  });

  socket.on('join', (payload = {}) => {
    const id = String(payload.room ?? '').trim().toUpperCase();
    const room = rooms.get(id);
    if (!room) {
      socket.emit('errorMsg', 'No encontramos esa sala. Revisa el código.');
      return;
    }
    if (room.players.b) {
      socket.emit('errorMsg', 'La sala ya tiene dos jugadores.');
      return;
    }
    if (room.result) {
      socket.emit('errorMsg', 'Esta partida ya terminó.');
      return;
    }

    room.players.b = {
      id: socket.id,
      name: cleanName(payload.name, 'Jugador 2'),
      connected: true,
    };
    socket.join(id);
    socket.data.room = id;
    socket.data.color = 'b';
    socket.emit('joined', { room: id, color: 'b' });
    room.started = true;
    room.last = Date.now();
    emitState(room);
  });

  socket.on('move', (move = {}) => {
    const room = getRoomFor(socket);
    if (!room || !room.started || room.paused || room.result) return;
    if (socket.data.color !== room.chess.turn()) {
      socket.emit('errorMsg', 'No es tu turno.');
      return;
    }

    tick(room);
    if (room.result || room.times[room.chess.turn()] <= 0) {
      emitState(room);
      return;
    }

    const mover = room.chess.turn();
    try {
      room.chess.move({
        from: String(move.from ?? ''),
        to: String(move.to ?? ''),
        ...(move.promotion ? { promotion: String(move.promotion) } : {}),
      });
      room.times[mover] += room.increment;
      room.offer = null;
      room.last = Date.now();

      if (room.chess.isCheckmate()) {
        const winner = mover;
        finish(room, `${winner} wins by checkmate`);
      } else if (room.chess.isDraw()) {
        finish(room, 'Draw');
      } else {
        emitState(room);
      }
    } catch {
      socket.emit('errorMsg', 'Movimiento ilegal.');
    }
  });

  socket.on('resign', () => {
    const room = getRoomFor(socket);
    if (!room || !room.started || room.result) return;
    const winner = socket.data.color === 'w' ? 'b' : 'w';
    finish(room, `${winner} wins by resignation`);
  });

  socket.on('drawOffer', () => {
    const room = getRoomFor(socket);
    if (!room || !room.started || room.result) return;
    if (room.offer) return;
    room.offer = socket.data.color;
    emitState(room);
  });

  socket.on('drawResponse', (accepted) => {
    const room = getRoomFor(socket);
    if (!room || !room.offer || room.result) return;
    if (socket.data.color === room.offer) return;
    if (accepted === true) finish(room, 'Draw by agreement');
    else {
      room.offer = null;
      emitState(room);
    }
  });

  socket.on('disconnect', () => {
    const room = getRoomFor(socket);
    if (!room) return;
    const side = socket.data.color;
    if (room.players[side]) room.players[side].connected = false;
    io.to(room.id).emit('disconnectPlayer', side);
    emitState(room);
  });
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (!room.started || room.paused || room.result) continue;
    tick(room);
    emitState(room);
  }
}, 500);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Ajedrez multiplayer escuchando en http://localhost:${PORT}`);
});
