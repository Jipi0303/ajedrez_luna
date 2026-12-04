import { Chess } from 'chess.js';
import './style.css';

const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const TIME_CONTROLS = {
  '180+2': { base: 180_000, increment: 2_000 },
  '300+0': { base: 300_000, increment: 0 },
  '600+0': { base: 600_000, increment: 0 },
  '900+10': { base: 900_000, increment: 10_000 },
  '1800+0': { base: 1_800_000, increment: 0 },
};

const $ = (selector) => document.querySelector(selector);
const boardElement = $('#board');
const statusElement = $('#game-status');
const whiteClockElement = $('#clock-w');
const blackClockElement = $('#clock-b');
const startButton = $('#start-button');
const pauseButton = $('#pause-button');
const undoButton = $('#undo-button');
const newButton = $('#new-button');
const timeControlSelect = $('#time-control');
const movesListElement = $('#moves-list');
const promotionDialog = $('#promotion-dialog');
const toastElement = $('#toast');

let game = new Chess();
let remaining = { w: 600_000, b: 600_000 };
let increment = 0;
let clockRunning = false;
let gameStarted = false;
let lastTick = 0;
let selectedSquare = null;
let pendingPromotion = null;
let flipped = false;
let drawOfferBy = null;
let gameOver = null;
let toastTimeout = null;
let timeline = [];

function selectedTimeControl() {
  return TIME_CONTROLS[timeControlSelect.value] ?? TIME_CONTROLS['600+0'];
}

function renderTimeHint() {
  const { increment: extra } = selectedTimeControl();
  $('#time-hint').textContent = extra
    ? `Cada jugador recibe ${extra / 1000} s extra por movimiento. Blancas comienzan.`
    : 'Sin incremento. Blancas comienzan al iniciar el reloj.';
}

function otherColor(color) {
  return color === 'w' ? 'b' : 'w';
}

function colorName(color) {
  return color === 'w' ? 'Blancas' : 'Negras';
}

function formatClock(milliseconds) {
  const safe = Math.max(0, milliseconds);
  if (safe < 10_000) return (safe / 1000).toFixed(1);
  const totalSeconds = Math.ceil(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function showToast(message) {
  toastElement.textContent = message;
  toastElement.classList.add('visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toastElement.classList.remove('visible'), 2600);
}

function saveTimelineState() {
  timeline.push({
    remaining: { ...remaining },
    gameStarted,
  });
}

function finishGame(result) {
  gameOver = result;
  clockRunning = false;
  selectedSquare = null;
  pendingPromotion = null;
  if (promotionDialog.open) promotionDialog.close();
  render();
}

function getAutomaticResult() {
  if (game.isCheckmate()) {
    const winner = otherColor(game.turn());
    return { type: 'checkmate', text: `Jaque mate. Ganan ${colorName(winner)}.`, winner };
  }
  if (game.isStalemate()) return { type: 'draw', text: 'Tablas por ahogado.' };
  if (game.isInsufficientMaterial()) return { type: 'draw', text: 'Tablas por material insuficiente.' };
  if (game.isThreefoldRepetition()) return { type: 'draw', text: 'Tablas por triple repetición.' };
  if (game.isDrawByFiftyMoves()) return { type: 'draw', text: 'Tablas por la regla de los 50 movimientos.' };
  return null;
}

function finishOnTime(color) {
  const winner = otherColor(color);
  if (game.isInsufficientMaterial()) {
    finishGame({ type: 'draw', text: 'Se agotó el tiempo, pero no hay material suficiente para dar mate. Tablas.' });
  } else {
    finishGame({ type: 'timeout', text: `Tiempo agotado para ${colorName(color)}. Ganan ${colorName(winner)}.`, winner });
  }
}

function tickClock(now = performance.now()) {
  if (!clockRunning || gameOver) return;
  const elapsed = Math.max(0, now - lastTick);
  lastTick = now;
  const activeColor = game.turn();
  remaining[activeColor] = Math.max(0, remaining[activeColor] - elapsed);
  if (remaining[activeColor] <= 0) finishOnTime(activeColor);
  else renderClocks();
}

function startOrResumeClock() {
  if (gameOver || clockRunning) return;
  gameStarted = true;
  clockRunning = true;
  lastTick = performance.now();
  render();
}

function pauseClock() {
  if (!clockRunning) return;
  tickClock();
  if (gameOver) return;
  clockRunning = false;
  render();
}

function resetGame({ keepSelectedControl = true } = {}) {
  if (!keepSelectedControl && !TIME_CONTROLS[timeControlSelect.value]) timeControlSelect.value = '600+0';
  game = new Chess();
  const selected = selectedTimeControl();
  remaining = { w: selected.base, b: selected.base };
  increment = selected.increment;
  clockRunning = false;
  gameStarted = false;
  lastTick = 0;
  selectedSquare = null;
  pendingPromotion = null;
  drawOfferBy = null;
  gameOver = null;
  flipped = false;
  timeline = [{ remaining: { ...remaining }, gameStarted: false }];
  if (promotionDialog.open) promotionDialog.close();
  renderTimeHint();
  render();
}

function findKingSquare(color) {
  for (const rank of game.board()) {
    for (const piece of rank) {
      if (piece?.type === 'k' && piece.color === color) return piece.square;
    }
  }
  return null;
}

function getLastMoveSquares() {
  const history = game.history({ verbose: true });
  if (!history.length) return [];
  const lastMove = history[history.length - 1];
  return [lastMove.from, lastMove.to];
}

function renderBoard() {
  const files = flipped ? 'hgfedcba' : 'abcdefgh';
  const ranks = flipped ? '12345678' : '87654321';
  const legalMoves = selectedSquare ? game.moves({ square: selectedSquare, verbose: true }) : [];
  const destinations = new Set(legalMoves.map((move) => move.to));
  const lastMoveSquares = new Set(getLastMoveSquares());
  const checkedKing = game.isCheck() ? findKingSquare(game.turn()) : null;
  const fragment = document.createDocumentFragment();

  for (const rank of ranks) {
    for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
      const file = files[fileIndex];
      const square = `${file}${rank}`;
      const piece = game.get(square);
      const fileNumber = 'abcdefgh'.indexOf(file);
      const rankNumber = Number(rank);
      const isLight = (fileNumber + rankNumber) % 2 === 0;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `square ${isLight ? 'light-square' : 'dark-square'}`;
      button.dataset.square = square;
      button.setAttribute('aria-label', `${piece ? pieceName(piece) : 'Casilla vacía'} ${square}`);
      button.disabled = !clockRunning || Boolean(gameOver);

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

      if ((flipped ? rank === '1' : rank === '8')) {
        const rankCoordinate = document.createElement('span');
        rankCoordinate.className = `coordinate rank-coordinate ${isLight ? 'on-light' : 'on-dark'}`;
        rankCoordinate.textContent = rank;
        button.append(rankCoordinate);
      }
      if ((flipped ? file === 'h' : file === 'a')) {
        const fileCoordinate = document.createElement('span');
        fileCoordinate.className = `coordinate file-coordinate ${isLight ? 'on-light' : 'on-dark'}`;
        fileCoordinate.textContent = file;
        button.append(fileCoordinate);
      }

      button.addEventListener('click', () => handleSquareClick(square));
      fragment.append(button);
    }
  }

  boardElement.replaceChildren(fragment);
  boardElement.classList.toggle('board-locked', !clockRunning || Boolean(gameOver));
}

function pieceName(piece) {
  const names = { k: 'Rey', q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo', p: 'Peón' };
  return `${piece.color === 'w' ? 'Blancas' : 'Negras'}: ${names[piece.type]}`;
}

function renderClocks() {
  whiteClockElement.textContent = formatClock(remaining.w);
  blackClockElement.textContent = formatClock(remaining.b);
  whiteClockElement.classList.toggle('active-clock', clockRunning && game.turn() === 'w' && !gameOver);
  blackClockElement.classList.toggle('active-clock', clockRunning && game.turn() === 'b' && !gameOver);
  whiteClockElement.classList.toggle('low-time', remaining.w <= 10_000);
  blackClockElement.classList.toggle('low-time', remaining.b <= 10_000);
  $('#white-card').classList.toggle('active-player', clockRunning && game.turn() === 'w' && !gameOver);
  $('#black-card').classList.toggle('active-player', clockRunning && game.turn() === 'b' && !gameOver);
}

function renderMoveList() {
  const history = game.history({ verbose: true });
  $('#move-count').textContent = `${history.length} ${history.length === 1 ? 'jugada' : 'jugadas'}`;

  if (!history.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-moves';
    empty.innerHTML = '<span aria-hidden="true">♟</span>Los movimientos aparecerán aquí.';
    movesListElement.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (let index = 0; index < history.length; index += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';
    const number = document.createElement('span');
    number.className = 'move-number';
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(number);

    for (const offset of [0, 1]) {
      const move = history[index + offset];
      const cell = document.createElement('span');
      cell.className = 'move-cell';
      if (move) {
        cell.textContent = move.san;
        if (index + offset === history.length - 1) cell.classList.add('latest-move');
      }
      row.append(cell);
    }
    fragment.append(row);
  }
  movesListElement.replaceChildren(fragment);
  movesListElement.scrollTop = movesListElement.scrollHeight;
}

function renderStatus() {
  let message;
  let state = 'neutral';
  if (gameOver) {
    message = gameOver.text;
    state = 'finished';
  } else if (!gameStarted) {
    message = 'Pulsa «Iniciar partida» para comenzar.';
  } else if (!clockRunning) {
    message = 'Reloj pausado. Reanuda para continuar.';
    state = 'paused';
  } else if (game.isCheck()) {
    message = `Jaque a ${colorName(game.turn())}.`;
    state = 'check';
  } else {
    message = `Turno de ${colorName(game.turn())}.`;
    state = 'playing';
  }
  statusElement.textContent = message;
  statusElement.dataset.state = state;
  $('#live-dot').className = `live-dot ${state}`;

  const overlay = $('#board-overlay');
  const shouldShowOverlay = !clockRunning || Boolean(gameOver);
  overlay.hidden = !shouldShowOverlay;
  if (gameOver) {
    $('#overlay-title').textContent = 'Partida terminada';
    $('#overlay-copy').textContent = gameOver.text;
    $('.overlay-icon').textContent = '♜';
  } else if (!gameStarted) {
    $('#overlay-title').textContent = 'Listos para jugar';
    $('#overlay-copy').textContent = 'Inicia el reloj para habilitar el tablero.';
    $('.overlay-icon').textContent = '♟';
  } else if (!clockRunning) {
    $('#overlay-title').textContent = 'Reloj pausado';
    $('#overlay-copy').textContent = 'Reanuda la partida para mover.';
    $('.overlay-icon').textContent = 'Ⅱ';
  }
}

function renderDrawOffer() {
  const section = $('#draw-section');
  if (!drawOfferBy || gameOver) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const recipient = otherColor(drawOfferBy);
  $('#draw-message').textContent = `${colorName(drawOfferBy)} ofrecen tablas. ¿Aceptan ${colorName(recipient)}?`;
  $('#accept-draw').textContent = `Aceptar · ${colorName(recipient)}`;
}

function renderControls() {
  const hasMoves = game.history().length > 0;
  const finished = Boolean(gameOver);
  startButton.disabled = finished || gameStarted;
  pauseButton.disabled = finished || !gameStarted;
  undoButton.disabled = !hasMoves || !gameStarted || gameOver?.type === 'timeout' || gameOver?.type === 'resign';
  $('#pgn-button').disabled = !hasMoves;
  timeControlSelect.disabled = gameStarted;
  startButton.textContent = gameStarted ? '✓ Partida iniciada' : '▶ Iniciar partida';
  pauseButton.textContent = clockRunning ? 'Ⅱ Pausar reloj' : '▶ Reanudar reloj';
  document.querySelectorAll('[data-resign], [data-offer]').forEach((button) => {
    button.disabled = finished || !gameStarted;
  });
  document.querySelectorAll('[data-offer]').forEach((button) => {
    const color = button.dataset.offer;
    button.textContent = drawOfferBy === color ? 'Oferta enviada' : 'Ofrecer tablas';
    button.disabled = finished || !gameStarted || Boolean(drawOfferBy);
  });
  $('#undo-button').disabled = !hasMoves || gameOver?.type === 'timeout' || gameOver?.type === 'resign';
  $('#flip-button').disabled = false;
}

function render() {
  renderBoard();
  renderClocks();
  renderMoveList();
  renderStatus();
  renderDrawOffer();
  renderControls();
}

function selectSquare(square) {
  selectedSquare = square;
  renderBoard();
}

function clearSelection() {
  selectedSquare = null;
  renderBoard();
}

function handleSquareClick(square) {
  if (!clockRunning || gameOver || pendingPromotion) return;
  const clickedPiece = game.get(square);
  const turn = game.turn();

  if (selectedSquare) {
    const options = game.moves({ square: selectedSquare, verbose: true }).filter((move) => move.to === square);
    if (options.length) {
      const promotionOptions = options.filter((move) => move.promotion);
      if (promotionOptions.length) {
        pendingPromotion = { from: selectedSquare, to: square };
        selectedSquare = null;
        const promotionGlyphs = PIECES[game.turn()];
        document.querySelectorAll('[data-promotion]').forEach((button) => {
          button.firstChild.textContent = promotionGlyphs[button.dataset.promotion];
        });
        promotionDialog.showModal();
        return;
      }
      makeMove({ from: selectedSquare, to: square });
      return;
    }
  }

  if (clickedPiece?.color === turn) {
    selectedSquare = square;
    renderBoard();
    return;
  }

  selectedSquare = null;
  renderBoard();
}

function makeMove(move) {
  if (!clockRunning || gameOver) return;
  tickClock();
  if (gameOver) return;

  const movingColor = game.turn();
  try {
    game.move(move);
    remaining[movingColor] += increment;
    selectedSquare = null;
    pendingPromotion = null;
    if (promotionDialog.open) promotionDialog.close();
    if (drawOfferBy && drawOfferBy !== movingColor) drawOfferBy = null;
    else if (drawOfferBy === movingColor) drawOfferBy = null;
    saveTimelineState();

    const automaticResult = getAutomaticResult();
    if (automaticResult) {
      finishGame(automaticResult);
      return;
    }
    lastTick = performance.now();
    render();
  } catch (error) {
    showToast('Ese movimiento no es legal.');
    console.error('No se pudo realizar el movimiento:', error);
  }
}

function resign(color) {
  if (gameOver || !gameStarted) return;
  const confirmed = window.confirm(`¿Confirmas que ${colorName(color)} se rinden?`);
  if (!confirmed) return;
  const winner = otherColor(color);
  finishGame({ type: 'resign', text: `${colorName(color)} se rinden. Ganan ${colorName(winner)}.`, winner });
}

function offerDraw(color) {
  if (gameOver || !gameStarted || drawOfferBy) return;
  drawOfferBy = color;
  renderDrawOffer();
  renderControls();
  showToast(`${colorName(color)} han ofrecido tablas.`);
}

function acceptDraw() {
  if (!drawOfferBy || gameOver) return;
  finishGame({ type: 'draw', text: 'Tablas por acuerdo entre los jugadores.' });
}

function rejectDraw() {
  if (!drawOfferBy) return;
  const declinedBy = otherColor(drawOfferBy);
  drawOfferBy = null;
  renderDrawOffer();
  renderControls();
  showToast(`${colorName(declinedBy)} rechazaron las tablas.`);
}

function undoMove() {
  if (!game.history().length || gameOver?.type === 'timeout' || gameOver?.type === 'resign') return;
  clockRunning = false;
  const undone = game.undo();
  if (!undone) return;
  timeline.pop();
  const previous = timeline[timeline.length - 1];
  remaining = { ...previous.remaining };
  gameStarted = previous.gameStarted;
  drawOfferBy = null;
  gameOver = null;
  selectedSquare = null;
  pendingPromotion = null;
  if (promotionDialog.open) promotionDialog.close();
  render();
  showToast('Último movimiento deshecho. El reloj quedó pausado.');
}

function copyPgn() {
  const pgn = game.pgn({ maxWidth: 80, newline: '\n' });
  if (!pgn) return;
  if (!navigator.clipboard?.writeText) {
    showToast('El navegador no permite usar el portapapeles en este contexto.');
    return;
  }
  navigator.clipboard.writeText(pgn)
    .then(() => showToast('Partida PGN copiada al portapapeles.'))
    .catch(() => showToast('No se pudo copiar. Ejecuta la app desde localhost para habilitar el portapapeles.'));
}

function handleTimeControlChange() {
  if (gameStarted) return;
  resetGame();
}

startButton.addEventListener('click', () => {
  if (!gameStarted || !clockRunning) startOrResumeClock();
});
pauseButton.addEventListener('click', () => {
  if (clockRunning) pauseClock();
  else startOrResumeClock();
});
undoButton.addEventListener('click', undoMove);
newButton.addEventListener('click', () => {
  const hasMoves = game.history().length > 0;
  if (hasMoves && !window.confirm('¿Empezar una partida nueva? Se perderá la partida actual.')) return;
  resetGame();
  showToast('Nueva partida preparada.');
});
timeControlSelect.addEventListener('change', handleTimeControlChange);
$('#flip-button').addEventListener('click', () => {
  flipped = !flipped;
  renderBoard();
});
document.querySelectorAll('[data-resign]').forEach((button) => {
  button.addEventListener('click', () => resign(button.dataset.resign));
});
document.querySelectorAll('[data-offer]').forEach((button) => {
  button.addEventListener('click', () => offerDraw(button.dataset.offer));
});
$('#accept-draw').addEventListener('click', acceptDraw);
$('#reject-draw').addEventListener('click', rejectDraw);
$('#pgn-button').addEventListener('click', copyPgn);
$('#cancel-promotion').addEventListener('click', () => {
  pendingPromotion = null;
  promotionDialog.close();
  renderBoard();
});
document.querySelectorAll('[data-promotion]').forEach((button) => {
  button.addEventListener('click', () => {
    if (!pendingPromotion) return;
    const move = { ...pendingPromotion, promotion: button.dataset.promotion };
    pendingPromotion = null;
    promotionDialog.close();
    makeMove(move);
  });
});
promotionDialog.addEventListener('click', (event) => {
  if (event.target === promotionDialog) {
    pendingPromotion = null;
    promotionDialog.close();
    renderBoard();
  }
});

window.setInterval(() => {
  if (clockRunning && !gameOver) tickClock();
}, 100);

resetGame();
