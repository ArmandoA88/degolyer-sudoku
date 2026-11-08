/** Dots and Boxes rules shared by the classroom server and student board. */
export type DotsDifficulty = 'easy' | 'medium' | 'hard';
/** Size is the number of dots in each row, rather than the number of boxes. */
export const DOTS_SIZES = [3, 4, 5, 6, 8] as const;
export type DotsBoard = {
  size: number;
  edges: number[];
  boxes: number[];
  turn: 0 | 1;
  scores: [number, number];
  status: 'playing' | 'completed';
  winner: 0 | 1 | 'draw' | null;
};

type Geometry = {boxes: number[][]; adjacent: number[][]};
const geometries = new Map<number, Geometry>();

function checkSize(size: number) {
  if (!(DOTS_SIZES as readonly number[]).includes(size)) throw new Error('Choose an available dots board size.');
}

function geometry(size: number): Geometry {
  checkSize(size);
  const cached = geometries.get(size);
  if (cached) return cached;
  const horizontal = size * (size - 1);
  const adjacent: number[][] = Array.from({length: horizontal * 2}, () => []);
  const boxes = Array.from({length: (size - 1) ** 2}, (_, box) => {
    const row = Math.floor(box / (size - 1)), col = box % (size - 1);
    const edges = [row * (size - 1) + col, (row + 1) * (size - 1) + col, horizontal + row * size + col, horizontal + row * size + col + 1];
    for (const edge of edges) adjacent[edge].push(box);
    return edges;
  });
  const result = {boxes, adjacent};
  geometries.set(size, result);
  return result;
}

export function dotsEdgeInfo(size: number, edge: number): {row: number; col: number; orientation: 'h' | 'v'} {
  checkSize(size);
  const horizontal = size * (size - 1);
  if (!Number.isInteger(edge) || edge < 0 || edge >= horizontal * 2) throw new Error('Choose a line between two neighboring dots.');
  return edge < horizontal
    ? {row: Math.floor(edge / (size - 1)), col: edge % (size - 1), orientation: 'h'}
    : {row: Math.floor((edge - horizontal) / size), col: (edge - horizontal) % size, orientation: 'v'};
}

export function dotsBoxEdges(size: number, box: number): number[] {
  const shape = geometry(size);
  if (!Number.isInteger(box) || box < 0 || box >= shape.boxes.length) throw new Error('Choose a box on this board.');
  return [...shape.boxes[box]];
}

export function newDotsBoard(size: number): DotsBoard {
  const shape = geometry(size);
  return {size, edges: Array(shape.adjacent.length).fill(0), boxes: Array(shape.boxes.length).fill(0), turn: 0, scores: [0, 0], status: 'playing', winner: null};
}

export function dotsMove(board: DotsBoard, edge: number, player: 0 | 1): DotsBoard {
  const shape = geometry(board.size);
  if (board.status !== 'playing') throw new Error('This dots match is finished. Start a new match.');
  if ((player !== 0 && player !== 1) || board.turn !== player) throw new Error('Wait for your turn.');
  if (!Number.isInteger(edge) || edge < 0 || edge >= shape.adjacent.length) throw new Error('Choose a line between two neighboring dots.');
  if (board.edges[edge]) throw new Error('That line has already been connected. Choose another line.');
  const result: DotsBoard = {...board, edges: [...board.edges], boxes: [...board.boxes], scores: [...board.scores]};
  result.edges[edge] = player + 1;
  let captured = 0;
  for (const box of shape.adjacent[edge]) {
    if (!result.boxes[box] && shape.boxes[box].every(side => result.edges[side])) {
      result.boxes[box] = player + 1;
      captured++;
    }
  }
  result.scores[player] += captured;
  if (!captured) result.turn = player === 0 ? 1 : 0;
  if (result.scores[0] + result.scores[1] === shape.boxes.length) {
    result.status = 'completed';
    result.winner = result.scores[0] === result.scores[1] ? 'draw' : result.scores[0] > result.scores[1] ? 0 : 1;
  }
  return result;
}

const pick = (choices: number[]) => choices[Math.min(choices.length - 1, Math.floor(Math.random() * choices.length))];
const freeEdges = (edges: number[]) => edges.flatMap((owner, edge) => owner ? [] : [edge]);
const sideCount = (edges: number[], sides: number[]) => sides.reduce((total, side) => total + Number(!!edges[side]), 0);
function moveDetails(edges: number[], shape: Geometry, edge: number) {
  let captures = 0, danger = 0, doubles = 0;
  for (const box of shape.adjacent[edge]) {
    const sides = sideCount(edges, shape.boxes[box]);
    if (sides === 3) captures++;
    if (sides === 2) danger++;
    if (sides === 1) doubles++;
  }
  return {captures, danger, doubles};
}

/** Count the boxes an opponent can immediately take after a sacrifice. */
function chainCost(original: number[], shape: Geometry, edge: number): number {
  const edges = [...original];
  edges[edge] = 1;
  let cost = 0;
  for (;;) {
    let chosen = -1, best = 0;
    for (let next = 0; next < edges.length; next++) {
      if (edges[next]) continue;
      const captures = moveDetails(edges, shape, next).captures;
      if (captures > best) {chosen = next; best = captures;}
    }
    if (chosen < 0) return cost;
    edges[chosen] = 1;
    cost += best;
  }
}

function strategicMove(board: DotsBoard, shape: Geometry, available: number[], hard: boolean): number {
  const ranked = available.map(edge => ({edge, ...moveDetails(board.edges, shape, edge)}));
  const bestCapture = Math.max(...ranked.map(move => move.captures));
  if (bestCapture) return pick(ranked.filter(move => move.captures === bestCapture).map(move => move.edge));
  const safe = ranked.filter(move => !move.danger);
  if (safe.length) {
    if (!hard) return pick(safe.map(move => move.edge));
    // Leaving single-sided boxes instead of double-sided boxes postpones chains.
    const fewestDoubles = Math.min(...safe.map(move => move.doubles));
    return pick(safe.filter(move => move.doubles === fewestDoubles).map(move => move.edge));
  }
  if (!hard) return pick(available);
  const costs = available.map(edge => ({edge, cost: chainCost(board.edges, shape, edge)}));
  const smallest = Math.min(...costs.map(move => move.cost));
  return pick(costs.filter(move => move.cost === smallest).map(move => move.edge));
}

/**
 * Search small endgames, including extra turns and deliberate chain handouts.
 * A strict node budget keeps Hard responsive when several students play at once.
 */
function searchEndgame(board: DotsBoard, shape: Geometry, available: number[], fallback: number): number {
  const edges = [...board.edges];
  const rootPlayer = board.turn;
  let nodes = 0, exceeded = false, bestEdge = fallback;
  const nodeLimit = 6000;
  const remainingBoxes = shape.boxes.length - board.scores[0] - board.scores[1];
  const currentDifference = board.scores[rootPlayer] - board.scores[rootPlayer === 0 ? 1 : 0];

  function ordered(legal: number[], principal?: number) {
    return legal.map(edge => ({edge, ...moveDetails(edges, shape, edge)}))
      .sort((a, b) => Number(b.edge === principal) - Number(a.edge === principal) || b.captures - a.captures || a.danger - b.danger || a.doubles - b.doubles);
  }

  function visit(legal: number[], turn: 0 | 1, depth: number, difference: number, left: number, alpha: number, beta: number): number {
    if (++nodes > nodeLimit) {exceeded = true; return difference;}
    if (!legal.length || left === 0) return difference;
    if (depth === 0) return difference;
    const maximize = turn === rootPlayer;
    let best = maximize ? -Infinity : Infinity;
    for (const move of ordered(legal)) {
      edges[move.edge] = 1;
      const nextTurn = move.captures ? turn : turn === 0 ? 1 : 0;
      const value = visit(legal.filter(edge => edge !== move.edge), nextTurn, depth - 1, difference + (maximize ? move.captures : -move.captures), left - move.captures, alpha, beta);
      edges[move.edge] = 0;
      if (exceeded) return difference;
      best = maximize ? Math.max(best, value) : Math.min(best, value);
      if (maximize) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
      if (alpha >= beta) break;
    }
    return best;
  }

  // Each completed iteration can replace the fallback; interrupted work cannot.
  for (let depth = 1; depth <= available.length && !exceeded; depth++) {
    let candidate = bestEdge, best = -Infinity;
    for (const move of ordered(available, bestEdge)) {
      edges[move.edge] = 1;
      const value = visit(available.filter(edge => edge !== move.edge), move.captures ? rootPlayer : rootPlayer === 0 ? 1 : 0, depth - 1, currentDifference + move.captures, remainingBoxes - move.captures, best, Infinity);
      edges[move.edge] = 0;
      if (exceeded) break;
      if (value > best) {best = value; candidate = move.edge;}
    }
    if (!exceeded) bestEdge = candidate;
  }
  return bestEdge;
}

export function chooseDotsMove(board: DotsBoard, difficulty: DotsDifficulty): number {
  const shape = geometry(board.size);
  if (!['easy', 'medium', 'hard'].includes(difficulty)) throw new Error('Choose Easy, Medium, or Hard for the computer.');
  if (board.status !== 'playing') throw new Error('This dots match is finished.');
  const available = freeEdges(board.edges);
  if (!available.length) throw new Error('There are no lines left on this board.');
  if (difficulty === 'easy') return pick(available);
  const fallback = strategicMove(board, shape, available, difficulty === 'hard');
  return difficulty === 'hard' && available.length <= 18 ? searchEndgame(board, shape, available, fallback) : fallback;
}
