import assert from 'node:assert/strict';
import test from 'node:test';
import {DOTS_SIZES, newDotsBoard, dotsMove, dotsEdgeInfo, dotsBoxEdges, chooseDotsMove, type DotsBoard} from '../lib/dots.ts';

for (const size of DOTS_SIZES) {
  test(`${size} dots: all edges connect neighbors and boxes share the correct boundaries`, () => {
    const board = newDotsBoard(size);
    assert.equal(board.edges.length, 2 * size * (size - 1));
    assert.equal(board.boxes.length, (size - 1) ** 2);
    assert.deepEqual(board.scores, [0, 0]);
    const references = board.edges.map(() => 0);
    for (let box = 0; box < board.boxes.length; box++) {
      const sides = dotsBoxEdges(size, box);
      assert.equal(new Set(sides).size, 4);
      assert.deepEqual(sides.map(edge => dotsEdgeInfo(size, edge).orientation), ['h', 'h', 'v', 'v']);
      for (const edge of sides) references[edge]++;
    }
    for (let edge = 0; edge < board.edges.length; edge++) {
      const {row, col, orientation} = dotsEdgeInfo(size, edge);
      assert.ok(row >= 0 && row < size - Number(orientation === 'v'));
      assert.ok(col >= 0 && col < size - Number(orientation === 'h'));
      assert.ok(references[edge] === 1 || references[edge] === 2);
    }
  });
}

test('invalid boards and edge coordinates are rejected', () => {
  for (const size of [0, 2, 7, 9, 3.5, NaN]) assert.throws(() => newDotsBoard(size));
  for (const edge of [-1, 12, 0.5, NaN]) assert.throws(() => dotsEdgeInfo(3, edge));
  for (const box of [-1, 4, 0.5, NaN]) assert.throws(() => dotsBoxEdges(3, box));
});

test('moves are immutable, alternate turns, and reject repeated/out-of-turn/invalid moves', () => {
  const original = newDotsBoard(3), snapshot = structuredClone(original);
  const next = dotsMove(original, 0, 0);
  assert.deepEqual(original, snapshot);
  assert.equal(next.edges[0], 1);
  assert.equal(next.turn, 1);
  assert.deepEqual(next.scores, [0, 0]);
  assert.throws(() => dotsMove(next, 1, 0), /turn/);
  assert.throws(() => dotsMove(next, 0, 1), /already/);
  assert.throws(() => dotsMove(next, 100, 1));
  assert.throws(() => dotsMove(next, '1' as unknown as number, 1));
  assert.throws(() => dotsMove(next, 1, 2 as 0), /turn/);
});

test('the fourth side awards a square and another turn', () => {
  let board = newDotsBoard(3);
  const sides = dotsBoxEdges(3, 0);
  for (const edge of sides.slice(0, 3)) board = dotsMove(board, edge, board.turn);
  const player = board.turn;
  board = dotsMove(board, sides[3], player);
  assert.equal(board.boxes[0], player + 1);
  assert.equal(board.scores[player], 1);
  assert.equal(board.turn, player);
});

test('a shared fourth side captures both neighboring boxes in one move', () => {
  let board = newDotsBoard(3);
  const left = dotsBoxEdges(3, 0), right = dotsBoxEdges(3, 1);
  const shared = left.find(edge => right.includes(edge))!;
  for (const edge of [...new Set([...left, ...right])].filter(edge => edge !== shared)) board = dotsMove(board, edge, board.turn);
  const player = board.turn;
  board = dotsMove(board, shared, player);
  assert.equal(board.scores[player], 2);
  assert.deepEqual(board.boxes.slice(0, 2), [player + 1, player + 1]);
  assert.equal(board.turn, player);
});

function finish(board: DotsBoard, difficulty: 'easy' | 'medium' | 'hard') {
  let moves = 0;
  while (board.status === 'playing') {
    const edge = chooseDotsMove(board, difficulty);
    assert.equal(board.edges[edge], 0);
    board = dotsMove(board, edge, board.turn);
    if (++moves > board.edges.length) throw new Error('The computer did not finish its match.');
  }
  assert.equal(board.scores[0] + board.scores[1], board.boxes.length);
  assert.ok(board.boxes.every(owner => owner === 1 || owner === 2));
  assert.ok(board.edges.every(owner => owner === 1 || owner === 2));
  assert.equal(board.winner, board.scores[0] === board.scores[1] ? 'draw' : board.scores[0] > board.scores[1] ? 0 : 1);
  assert.throws(() => dotsMove(board, 0, board.turn), /finished/);
  assert.throws(() => chooseDotsMove(board, difficulty), /finished/);
  return board;
}

for (const difficulty of ['easy', 'medium', 'hard'] as const) {
  test(`${difficulty} computer finishes legal matches on every board size without mutating its input`, () => {
    for (const size of DOTS_SIZES) {
      const initial = newDotsBoard(size), snapshot = structuredClone(initial);
      finish(initial, difficulty);
      assert.deepEqual(initial, snapshot);
    }
  });
}

test('Medium and Hard take a square rather than leaving it unclaimed', () => {
  let board = newDotsBoard(3);
  const sides = dotsBoxEdges(3, 0);
  for (const edge of sides.slice(0, 3)) board = dotsMove(board, edge, board.turn);
  for (const difficulty of ['medium', 'hard'] as const) assert.equal(chooseDotsMove(board, difficulty), sides[3]);
});

test('Medium and Hard avoid giving an immediate square when a safe edge exists', () => {
  let board = newDotsBoard(4);
  const sides = dotsBoxEdges(4, 0);
  for (const edge of sides.slice(0, 2)) board = dotsMove(board, edge, board.turn);
  for (const difficulty of ['medium', 'hard'] as const) {
    const edge = chooseDotsMove(board, difficulty);
    assert.ok(!sides.slice(2).includes(edge));
  }
});

test('a tied completed match reports a draw', () => {
  // A deterministic legal four-box game ending 2-2.
  let board = newDotsBoard(3);
  for (const edge of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) board = dotsMove(board, edge, board.turn);
  assert.deepEqual(board.scores, [2, 2]);
  assert.equal(board.winner, 'draw');
});

test('computer rejects unknown difficulty', () => {
  assert.throws(() => chooseDotsMove(newDotsBoard(3), 'expert' as 'hard'), /Easy, Medium, or Hard/);
});

test('Hard chooses optimal moves in sampled small endgames, accounting for extra turns', () => {
  let seed = 5271;
  const random = (limit: number) => {seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % limit;};
  for (let sample = 0; sample < 25; sample++) {
    let board = newDotsBoard(3);
    for (let move = 0; move < 6; move++) {
      const legal = board.edges.flatMap((owner, edge) => owner ? [] : [edge]);
      board = dotsMove(board, legal[random(legal.length)], board.turn);
    }
    const player = board.turn, opponent = player === 0 ? 1 : 0;
    const cache = new Map<string, number>();
    function optimal(position: DotsBoard): number {
      if (position.status === 'completed') return position.scores[player] - position.scores[opponent];
      const key = `${position.edges.map(Number).join('')}:${position.turn}`;
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const outcomes = position.edges.flatMap((owner, edge) => owner ? [] : [optimal(dotsMove(position, edge, position.turn))]);
      const result = position.turn === player ? Math.max(...outcomes) : Math.min(...outcomes);
      cache.set(key, result);
      return result;
    }
    const expected = optimal(board);
    const edge = chooseDotsMove(board, 'hard');
    assert.equal(optimal(dotsMove(board, edge, player)), expected, `Hard should preserve the best possible result in sample ${sample}.`);
  }
});
