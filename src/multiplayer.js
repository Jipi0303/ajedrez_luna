import { Chess } from 'chess.js';
import { io } from 'socket.io-client';

const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const $ = (selector) => document.querySelector(selector);
const board = $('#mp-board');
const overlay = $('#mp-board-overlay');
const promotionDialog = $('#promotion-dialog');
const toast = $('#toast');
const socketUrl = import.meta.env.VITE_SOCKET_URL?.trim() || `${window.location.protocol}//${window.location.hostname}:3001`;
const socket = io(socketUrl, { reconnection: true, timeout: 8000 });

let game = new Chess();
let historyGame = new Chess();
let room = null;
let color = null;
let latestState = null;
let selectedSquare = null;
let pendingPromotion = null;
let manuallyFlipped = false;
let toastTimeout = null;
let lastFen = null;
let lastPgn = null;
let pendingUrlJoin = new URLSearchParams(window.location.search).get('room');
// Último estado de interacción pintado en el tablero. El FEN puede permanecer
// igual mientras la sala pasa de espera a partida iniciada.
let lastBoardInteractive = false;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 3000);
}

function colorName(side) {
  return side === 'w' ? 'Blancas' : 'Negras';
}

function otherColor(side) {
  return side === 'w' ? 'b' : 'w';
}

function formatClock(milliseconds) {
  const safe = Math.max(0, Number(milliseconds) || 0);
  if (safe < 10_000) return (safe / 1000).toFixed(1);
  const totalSeconds = Math.ceil(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function canMove() {
  return Boolean(latestState && color && latestState.started && !latestState.result && !latestState.paused && latestState.turn === color && socket.connected);
}

function replayPgn(pgn) {
  const replay = new Chess();
  if (pgn) {
    try {
      replay.loadPgn(pgn);
      return replay;
    } catch (error) {
      console.warn('No se pudo reconstruir el historial PGN:', error);
    }
  }
  return replay;
}

function findKingSquare(side) {
  for (const rank of game.board()) {
    for (const piece of rank) {
      if (piece?.type === 'k' && piece.color === side) return piece.square;
    }
  }
  return null;
}

function getLastMoveSquares() {
  const moves = historyGame.history({ verbose: true });
  if (!moves.length) return [];
  const last = moves[moves.length - 1];
  return [last.from, last.to];
}

function renderBoard() {
  const reverse = (color === 'b') !== manuallyFlipped;
  const files = reverse ? 'hgfedcba' : 'abcdefgh';
  const ranks = reverse ? '12345678' : '87654321';
  const legalMoves = selectedSquare && canMove()
    ? game.moves({ square: selectedSquare, verbose: true })
    : [];
  const destinations = new Set(legalMoves.map((move) => move.to));
  const lastMoveSquares = new Set(getLastMoveSquares());
  const checkedKing = game.isCheck() ? findKingSquare(game.turn()) : null;
  const fragment = document.createDocumentFragment();
  const interactive = canMove();
  lastBoardInteractive = interactive;

  for (const rank of ranks) {
    for (const file of files) {
      const square = `${file}${rank}`;
      const piece = game.get(square);
      const fileNumber = 'abcdefgh'.indexOf(file);
      const isLight = (fileNumber + Number(rank)) % 2 === 0;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `square ${isLight ? 'light-square' : 'dark-square'}`;
      button.dataset.square = square;
      button.setAttribute('aria-label', `${piece ? `${colorName(piece.color)} ${piece.type}` : 'Casilla vacía'} ${square}`);
      button.disabled = !interactive;

      if (lastMoveSquares.has(square)) button.classList.add('last-move');
      if (selectedSquare === square) button.classList.add('selected-square');
      if (checkedKing === square) button.classList.add('in-check');
      if (destinations.has(square)) button.classList.add(piece ? 'capture-target' : 'legal-target');

      if (piece) {
        const pieceElement = document.createElement('span');
        pieceElement.className = `piece ${piece.color === 'w' ? 'white-piece' : 'black-piece'}`;
        pieceElement.textContent = PIECES[piece.color][piece.type];
        pieceElement.setAttribute('aria-hidden', 'true');
        button.append(pieceElement);
      }

      if ((reverse && rank === '1') || (!reverse && rank === '8')) {
        const coordinate = document.createElement('span');
        coordinate.className = `coordinate rank-coordinate ${isLight ? 'on-light' : 'on-dark'}`;
        coordinate.textContent = rank;
        button.append(coordinate);
      }
      if ((reverse && file === 'h') || (!reverse && file === 'a')) {
        const coordinate = document.createElement('span');
        coordinate.className = `coordinate file-coordinate ${isLight ? 'on-light' : 'on-dark'}`;
        coordinate.textContent = file;
        button.append(coordinate);
      }

      button.addEventListener('click', () => handleSquareClick(square));
      fragment.append(button);
    }
  }

  board.replaceChildren(fragment);
  board.classList.toggle('board-locked', !interactive);
}

function handleSquareClick(square) {
  if (!canMove() || pendingPromotion) return;
  const clickedPiece = game.get(square);

  if (selectedSquare) {
    const legal = game.moves({ square: selectedSquare, verbose: true }).filter((move) => move.to === square);
    if (legal.length) {
      const promotion = legal.some((move) => move.promotion);
      if (promotion) {
        pendingPromotion = { from: selectedSquare, to: square };
        selectedSquare = null;
        const glyphs = PIECES[color];
        document.querySelectorAll('[data-promotion]').forEach((button) => {
          button.firstChild.textContent = glyphs[button.dataset.promotion];
        });
        promotionDialog.showModal();
        renderBoard();
        return;
      }
      sendMove({ from: selectedSquare, to: square });
      return;
    }
  }

  if (clickedPiece?.color === color) {
    selectedSquare = square;
  } else {
    selectedSquare = null;
  }
  renderBoard();
}

function sendMove(move) {
  if (!canMove()) return;
  socket.emit('move', move);
  selectedSquare = null;
  pendingPromotion = null;
  if (promotionDialog.open) promotionDialog.close();
  renderBoard();
}

function renderMoveList() {
  const moves = historyGame.history({ verbose: true });
  $('#move-count').textContent = `${moves.length} ${moves.length === 1 ? 'jugada' : 'jugadas'}`;

  if (!moves.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-moves';
    empty.innerHTML = '<span aria-hidden="true">♟</span>Los movimientos aparecerán aquí.';
    $('#moves-list').replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (let index = 0; index < moves.length; index += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';
    const number = document.createElement('span');
    number.className = 'move-number';
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(number);

    for (const offset of [0, 1]) {
      const move = moves[index + offset];
      const cell = document.createElement('span');
      cell.className = 'move-cell';
      if (move) {
        cell.textContent = move.san;
        if (index + offset === moves.length - 1) cell.classList.add('latest-move');
      }
      row.append(cell);
    }
    fragment.append(row);
  }
  const list = $('#moves-list');
  list.replaceChildren(fragment);
  list.scrollTop = list.scrollHeight;
}

function resultText(result) {
  if (!result) return '';
  if (result === 'Draw' || result === 'Draw by agreement') return 'Tablas por acuerdo.';
  if (result === 'Draw by checkmate') return 'Partida terminada.';
  if (result.includes('wins on time')) return `${colorName(result[0])} gana por tiempo.`;
  if (result.includes('wins by resignation')) return `${colorName(result[0])} gana por rendición.`;
  if (result.includes('wins by checkmate')) return 'Jaque mate. Partida terminada.';
  return result;
}

function renderOverlay() {
  const state = latestState;
  let show = true;
  let title = 'Crea o únete a una sala';
  let copy = 'La partida aparecerá aquí cuando haya dos jugadores.';
  let glyph = '♟';

  if (!socket.connected) {
    title = 'Sin conexión con el servidor';
    copy = 'Comprueba que el servidor de partidas siga encendido.';
    glyph = '⌁';
  } else if (!state) {
    // No hay una sala activa todavía.
  } else if (state.result) {
    title = 'Partida terminada';
    copy = resultText(state.result);
    glyph = '♜';
  } else if (!state.started) {
    title = 'Esperando a tu rival';
    copy = `Comparte el código ${room || state.room || ''} para que se una.`;
    glyph = '♟';
  } else {
    show = false;
  }

  overlay.hidden = !show;
  $('#overlay-title').textContent = title;
  $('#overlay-copy').textContent = copy;
  $('.overlay-icon').textContent = glyph;
}

function renderStatus() {
  let message = 'Conéctate para crear o unirte a una sala.';
  let status = 'neutral';
  if (!socket.connected) {
    message = 'Sin conexión con el servidor.';
    status = 'paused';
  } else if (latestState?.result) {
    message = resultText(latestState.result);
    status = 'finished';
  } else if (latestState && !latestState.started) {
    message = `Sala ${room || latestState.room}: esperando al segundo jugador.`;
  } else if (latestState?.started) {
    const connected = latestState.connected || { w: true, b: true };
    if (!connected[otherColor(color)]) {
      message = 'Tu rival se desconectó. La sala permanece abierta, pero aún no hay reconexión automática.';
      status = 'paused';
    } else if (game.isCheck()) {
      message = `Jaque a ${colorName(game.turn())}.`;
      status = 'check';
    } else {
      message = `Turno de ${colorName(game.turn())}${game.turn() === color ? ' · Tu turno' : ' · Turno del rival'}.`;
      status = 'playing';
    }
  }
  const element = $('#game-status');
  element.textContent = message;
  element.dataset.state = status;
  $('#game-live-dot').className = `live-dot ${status}`;
}

function renderPlayers() {
  if (!latestState) return;
  const players = latestState.players || {};
  const connected = latestState.connected || { w: Boolean(players.w), b: Boolean(players.b) };
  for (const side of ['w', 'b']) {
    const nameElement = $(`#${side === 'w' ? 'white' : 'black'}-name`);
    const subtitleElement = $(`#${side === 'w' ? 'white' : 'black'}-subtitle`);
    const name = players[side] || `Esperando ${colorName(side).toLowerCase()}`;
    nameElement.textContent = name;
    if (!players[side]) subtitleElement.textContent = 'Esperando jugador';
    else if (!connected[side]) subtitleElement.textContent = 'Desconectado';
    else subtitleElement.textContent = side === color ? 'Tú · Conectado' : 'Rival · Conectado';

    const card = $(`#${side === 'w' ? 'white' : 'black'}-card`);
    card.classList.toggle('active-player', Boolean(latestState.started && latestState.turn === side && !latestState.result));
    const clock = $(`#clock-${side}`);
    clock.textContent = formatClock(latestState.times?.[side]);
    clock.classList.toggle('active-clock', Boolean(latestState.started && latestState.turn === side && !latestState.result));
    clock.classList.toggle('low-time', Number(latestState.times?.[side]) <= 10_000);
  }
}

function renderDrawControls() {
  const offer = latestState?.offer || null;
  const section = $('#draw-section');
  const active = Boolean(latestState?.started && !latestState.result);
  const incoming = Boolean(offer && offer !== color);
  const outgoing = Boolean(offer && offer === color);
  section.hidden = !incoming;
  if (incoming) {
    $('#draw-message').textContent = `${colorName(offer)} ofrecen tablas. ¿Aceptas?`;
  }
  $('#offer-draw').disabled = !active || Boolean(offer) || !color;
  $('#offer-draw').textContent = outgoing ? 'Oferta enviada' : 'Ofrecer tablas';
  $('#resign').disabled = !active || !color;
  $('#copy-pgn').disabled = !latestState?.pgn;
}

function renderButtons() {
  const connected = socket.connected;
  $('#create-room').disabled = !connected || Boolean(room);
  $('#join-room').disabled = !connected || Boolean(room);
  $('#copy-invite').disabled = !room;
  $('#room-code').disabled = Boolean(room);
}

function renderAll({ boardChanged = true, pgnChanged = true } = {}) {
  if (boardChanged) renderBoard();
  if (pgnChanged) renderMoveList();
  renderPlayers();
  renderOverlay();
  renderStatus();
  renderDrawControls();
  renderButtons();
}

function receiveState(state) {
  // Guardamos si el tablero estaba habilitado ANTES de recibir el estado.
  // Al comenzar la partida, el FEN inicial no cambia, pero las casillas sí
  // deben pasar de disabled a interactivas.
  const wasBoardInteractive = lastBoardInteractive;
  latestState = state;
  room = state.room || room;
  const newFen = state.fen;
  const newPgn = state.pgn || '';
  const boardChanged = newFen !== lastFen;
  const pgnChanged = newPgn !== lastPgn;

  if (boardChanged) {
    try {
      game.load(newFen);
      if (selectedSquare && game.get(selectedSquare)?.color !== color) selectedSquare = null;
      if (pendingPromotion) {
        pendingPromotion = null;
        if (promotionDialog.open) promotionDialog.close();
      }
    } catch (error) {
      console.error('Estado de tablero inválido recibido:', error);
      showToast('Se recibió un estado de partida inválido.');
    }
    lastFen = newFen;
  }
  if (pgnChanged) {
    historyGame = replayPgn(newPgn);
    lastPgn = newPgn;
  }

  const isBoardInteractive = canMove();
  const interactionChanged = isBoardInteractive !== wasBoardInteractive;

  // No basta comparar el FEN: started/turn/paused/result también determinan
  // si las casillas deben estar habilitadas, aunque la posición sea idéntica.
  renderAll({
    boardChanged: boardChanged || interactionChanged || !board.children.length,
    pgnChanged,
  });
}

function joinRoom(code) {
  if (!socket.connected) {
    showToast('Todavía no hay conexión con el servidor.');
    return;
  }
  const roomCode = String(code || '').trim().toUpperCase();
  if (!roomCode) {
    showToast('Escribe el código de la sala.');
    $('#room-code').focus();
    return;
  }
  socket.emit('join', { name: $('#player-name').value.trim() || 'Jugador', room: roomCode });
}

function copyText(value) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value)
      .then(() => showToast('Copiado al portapapeles.'))
      .catch(() => showToast('No se pudo copiar. Mantén pulsado el enlace para copiarlo.'));
  } else {
    window.prompt('Copia este enlace:', value);
  }
}

socket.on('connect', () => {
  $('#connection-label').textContent = 'Servidor conectado';
  $('#connection-dot').className = 'live-dot connected';
  renderButtons();
  if (pendingUrlJoin && !room) {
    const code = pendingUrlJoin;
    pendingUrlJoin = null;
    $('#room-code').value = code.toUpperCase();
    joinRoom(code);
  }
});

socket.on('disconnect', () => {
  $('#connection-label').textContent = 'Servidor desconectado';
  $('#connection-dot').className = 'live-dot disconnected';
  renderAll({ boardChanged: false, pgnChanged: false });
});

socket.on('connect_error', () => {
  $('#connection-label').textContent = 'No se pudo conectar';
  $('#connection-dot').className = 'live-dot disconnected';
  renderAll({ boardChanged: false, pgnChanged: false });
});

socket.on('joined', (data) => {
  room = data.room;
  color = data.color;
  $('#room-code').value = room;
  $('#room-label').textContent = `SALA ${room}`;
  $('#room-hint').textContent = `Juegas con ${colorName(color).toLowerCase()}. Comparte la invitación con tu rival.`;
  showToast(`Entraste a la sala ${room} con ${colorName(color).toLowerCase()}.`);
  renderButtons();
  renderBoard();
});

socket.on('state', receiveState);
socket.on('errorMsg', (message) => showToast(message));
socket.on('disconnectPlayer', (side) => showToast(`El jugador de ${colorName(side).toLowerCase()} se desconectó.`));

$('#create-room').addEventListener('click', () => {
  if (!socket.connected) return showToast('No hay conexión con el servidor.');
  socket.emit('create', {
    name: $('#player-name').value.trim() || 'Jugador',
    preset: $('#time-control').value,
  });
});

$('#join-room').addEventListener('click', () => joinRoom($('#room-code').value));
$('#room-code').addEventListener('input', (event) => {
  event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
$('#room-code').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') joinRoom(event.currentTarget.value);
});
$('#copy-invite').addEventListener('click', () => {
  if (!room) return;
  copyText(`${window.location.origin}/multiplayer.html?room=${encodeURIComponent(room)}`);
});
$('#offer-draw').addEventListener('click', () => {
  if (!latestState?.started || latestState.result || !color) return;
  socket.emit('drawOffer');
});
$('#accept-draw').addEventListener('click', () => socket.emit('drawResponse', true));
$('#reject-draw').addEventListener('click', () => socket.emit('drawResponse', false));
$('#resign').addEventListener('click', () => {
  if (window.confirm('¿Confirmas que deseas rendirte?')) socket.emit('resign');
});
$('#flip-button').addEventListener('click', () => {
  manuallyFlipped = !manuallyFlipped;
  renderBoard();
});
$('#copy-pgn').addEventListener('click', () => {
  if (latestState?.pgn) copyText(latestState.pgn);
});
$('#cancel-promotion').addEventListener('click', () => {
  pendingPromotion = null;
  promotionDialog.close();
  renderBoard();
});
document.querySelectorAll('[data-promotion]').forEach((button) => {
  button.addEventListener('click', () => {
    if (!pendingPromotion) return;
    const move = { ...pendingPromotion, promotion: button.dataset.promotion };
    sendMove(move);
  });
});
promotionDialog.addEventListener('click', (event) => {
  if (event.target === promotionDialog) {
    pendingPromotion = null;
    promotionDialog.close();
    renderBoard();
  }
});

const initialRoom = pendingUrlJoin;
if (initialRoom) {
  $('#room-code').value = initialRoom.toUpperCase();
  $('#room-hint').textContent = 'Detectamos un enlace de invitación. Te uniremos automáticamente al conectar.';
}

renderAll();
