import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';

test('la posición inicial tiene 20 movimientos legales', () => {
  const chess = new Chess();
  assert.equal(chess.moves().length, 20);
});

test('rechaza un movimiento ilegal', () => {
  const chess = new Chess();
  assert.throws(() => chess.move('e5'));
});

test('permite enroque corto y largo cuando el camino está libre', () => {
  const chess = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const moves = chess.moves({ square: 'e1' });
  assert.ok(moves.includes('O-O'));
  assert.ok(moves.includes('O-O-O'));
});

test('reconoce la captura al paso', () => {
  const chess = new Chess();
  for (const move of ['e4', 'a6', 'e5', 'd5']) chess.move(move);
  const moves = chess.moves({ square: 'e5' });
  assert.ok(moves.includes('exd6'));
  chess.move('exd6');
  assert.equal(chess.get('d5'), undefined);
});

test('permite promocionar un peón', () => {
  const chess = new Chess('8/P7/1k6/8/8/8/8/7K w - - 0 1');
  chess.move({ from: 'a7', to: 'a8', promotion: 'q' });
  assert.deepEqual(chess.get('a8'), { type: 'q', color: 'w' });
});

test('detecta jaque mate', () => {
  const chess = new Chess();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(move);
  assert.equal(chess.isCheckmate(), true);
});

test('detecta ahogado', () => {
  const chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(chess.isStalemate(), true);
});

test('detecta triple repetición', () => {
  const chess = new Chess();
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) chess.move(move);
  assert.equal(chess.isThreefoldRepetition(), true);
});
