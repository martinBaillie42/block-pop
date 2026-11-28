// Block Pop — game rules. Pure functions with no DOM access, so they can be
// unit-tested in Node and reused by the UI in js/main.js.

export const SIZE = 8;
export const TRAY_SIZE = 3;
export const COLOR_COUNT = 7;

// Scoring constants (see docs/decisions.md, "Scoring").
export const POINTS_PER_BLOCK = 1;
export const POINTS_PER_LINE = 20;
export const BOARD_CLEAR_BONUS = 300;
export const STREAK_GRACE = 3; // placements in a row without a clear before the streak resets

// Shapes are drawn with '#' for a block. No rotation in play, so each
// orientation is its own shape. `w` is the relative chance of being dealt.
const SHAPE_DEFS = [
  // singles and bars
  { id: 'dot', w: 3, rows: ['#'] },
  { id: 'bar2h', w: 3, rows: ['##'] },
  { id: 'bar2v', w: 3, rows: ['#', '#'] },
  { id: 'bar3h', w: 3, rows: ['###'] },
  { id: 'bar3v', w: 3, rows: ['#', '#', '#'] },
  { id: 'bar4h', w: 2.5, rows: ['####'] },
  { id: 'bar4v', w: 2.5, rows: ['#', '#', '#', '#'] },
  { id: 'bar5h', w: 1.5, rows: ['#####'] },
  { id: 'bar5v', w: 1.5, rows: ['#', '#', '#', '#', '#'] },
  // squares
  { id: 'sq2', w: 4, rows: ['##', '##'] },
  { id: 'sq3', w: 1.5, rows: ['###', '###', '###'] },
  // small corners (3 blocks)
  { id: 'c3a', w: 1.5, rows: ['##', '#.'] },
  { id: 'c3b', w: 1.5, rows: ['##', '.#'] },
  { id: 'c3c', w: 1.5, rows: ['#.', '##'] },
  { id: 'c3d', w: 1.5, rows: ['.#', '##'] },
  // L shapes (4 blocks, all 8 orientations)
  { id: 'l4a', w: 1, rows: ['#.', '#.', '##'] },
  { id: 'l4b', w: 1, rows: ['.#', '.#', '##'] },
  { id: 'l4c', w: 1, rows: ['##', '#.', '#.'] },
  { id: 'l4d', w: 1, rows: ['##', '.#', '.#'] },
  { id: 'l4e', w: 1, rows: ['###', '#..'] },
  { id: 'l4f', w: 1, rows: ['###', '..#'] },
  { id: 'l4g', w: 1, rows: ['#..', '###'] },
  { id: 'l4h', w: 1, rows: ['..#', '###'] },
  // big corners (5 blocks)
  { id: 'c5a', w: 1, rows: ['###', '#..', '#..'] },
  { id: 'c5b', w: 1, rows: ['###', '..#', '..#'] },
  { id: 'c5c', w: 1, rows: ['#..', '#..', '###'] },
  { id: 'c5d', w: 1, rows: ['..#', '..#', '###'] },
  // T shapes
  { id: 't4a', w: 1.25, rows: ['###', '.#.'] },
  { id: 't4b', w: 1.25, rows: ['.#.', '###'] },
  { id: 't4c', w: 1.25, rows: ['#.', '##', '#.'] },
  { id: 't4d', w: 1.25, rows: ['.#', '##', '.#'] },
  // S / Z shapes
  { id: 's4h', w: 1, rows: ['.##', '##.'] },
  { id: 'z4h', w: 1, rows: ['##.', '.##'] },
  { id: 's4v', w: 1, rows: ['#.', '##', '.#'] },
  { id: 'z4v', w: 1, rows: ['.#', '##', '#.'] },
];

function buildShape(def) {
  const cells = [];
  def.rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  return { id: def.id, weight: def.w, cells, height: def.rows.length, width: def.rows[0].length };
}

export const SHAPES = Object.fromEntries(SHAPE_DEFS.map((d) => [d.id, buildShape(d)]));
const SHAPE_LIST = Object.values(SHAPES);
const TOTAL_WEIGHT = SHAPE_LIST.reduce((sum, s) => sum + s.weight, 0);

export function createBoard() {
  return new Array(SIZE * SIZE).fill(0);
}

export function canPlace(board, shape, row, col) {
  if (row < 0 || col < 0 || row + shape.height > SIZE || col + shape.width > SIZE) return false;
  for (const [r, c] of shape.cells) {
    if (board[(row + r) * SIZE + col + c] !== 0) return false;
  }
  return true;
}

export function fitsAnywhere(board, shape) {
  for (let row = 0; row <= SIZE - shape.height; row++) {
    for (let col = 0; col <= SIZE - shape.width; col++) {
      if (canPlace(board, shape, row, col)) return true;
    }
  }
  return false;
}

// Rows and columns that would be complete if `shape` were placed at row/col.
// Assumes the placement is valid.
export function linesCompletedBy(board, shape, row, col) {
  const filled = board.slice();
  for (const [r, c] of shape.cells) filled[(row + r) * SIZE + col + c] = 1;
  return fullLines(filled);
}

export function fullLines(board) {
  const rows = [];
  const cols = [];
  for (let i = 0; i < SIZE; i++) {
    let rowFull = true;
    let colFull = true;
    for (let j = 0; j < SIZE; j++) {
      if (board[i * SIZE + j] === 0) rowFull = false;
      if (board[j * SIZE + i] === 0) colFull = false;
    }
    if (rowFull) rows.push(i);
    if (colFull) cols.push(i);
  }
  return { rows, cols };
}

// Places a shape (mutating `board`), clears any full lines and reports what happened.
export function placeAndClear(board, shape, row, col, color = 1) {
  for (const [r, c] of shape.cells) board[(row + r) * SIZE + col + c] = color;
  const { rows, cols } = fullLines(board);
  const cleared = []; // [{ r, c, color }] for each cell removed
  const seen = new Set();
  const take = (r, c) => {
    const i = r * SIZE + c;
    if (seen.has(i)) return;
    seen.add(i);
    cleared.push({ r, c, color: board[i] });
  };
  for (const r of rows) for (let c = 0; c < SIZE; c++) take(r, c);
  for (const c of cols) for (let r = 0; r < SIZE; r++) take(r, c);
  for (const { r, c } of cleared) board[r * SIZE + c] = 0;
  return { rows, cols, lines: rows.length + cols.length, cleared };
}

// Points for one placement. `streak` is the streak *after* this placement.
export function scoreMove(blocks, lines, streak, boardCleared) {
  let points = blocks * POINTS_PER_BLOCK;
  if (lines > 0) points += POINTS_PER_LINE * lines * lines * Math.max(1, streak);
  if (boardCleared) points += BOARD_CLEAR_BONUS;
  return points;
}

function pickShape(rng) {
  let roll = rng() * TOTAL_WEIGHT;
  for (const s of SHAPE_LIST) {
    roll -= s.weight;
    if (roll < 0) return s;
  }
  return SHAPE_LIST[SHAPE_LIST.length - 1];
}

// True if every shape in `shapes` can be placed, in some order, on `board`
// (line clears included). Gives up and answers true after `budget` placements
// to keep dealing fast, so callers should first check that each shape fits
// somewhere on its own (dealTray does).
export function canPlaceAll(board, shapes, budget = { left: 4000 }) {
  if (shapes.length === 0) return true;
  const tried = new Set();
  for (let i = 0; i < shapes.length; i++) {
    const shape = shapes[i];
    if (tried.has(shape.id)) continue;
    tried.add(shape.id);
    const rest = shapes.filter((_, j) => j !== i);
    for (let row = 0; row <= SIZE - shape.height; row++) {
      for (let col = 0; col <= SIZE - shape.width; col++) {
        if (!canPlace(board, shape, row, col)) continue;
        if (--budget.left <= 0) return true;
        const next = board.slice();
        placeAndClear(next, shape, row, col);
        if (canPlaceAll(next, rest, budget)) return true;
      }
    }
  }
  return false;
}

const DEAL_BUDGET = 12000;
const ATTEMPT_BUDGET = 3000;

// Deals three shapes. Prefers a set that can all be placed (in some order) on
// the current board, so a game only ends when the player boxes themselves in.
export function dealTray(board, rng = Math.random) {
  const color = () => 1 + Math.floor(rng() * COLOR_COUNT);
  const asTray = (shapes) => shapes.map((s) => ({ shape: s.id, color: color() }));

  // One shared search budget across all attempts keeps a single deal fast
  // (a few milliseconds) even on a crowded board.
  let remaining = DEAL_BUDGET;
  for (let attempt = 0; attempt < 40 && remaining > 0; attempt++) {
    const shapes = [pickShape(rng), pickShape(rng), pickShape(rng)];
    if (shapes[0].id === shapes[1].id && shapes[1].id === shapes[2].id) continue;
    // Cheap check first. canPlaceAll answers true when its budget runs out, so
    // without this a piece that fits nowhere could slip into the tray.
    if (!shapes.every((s) => fitsAnywhere(board, s))) continue;
    const allowed = Math.min(ATTEMPT_BUDGET, remaining);
    const budget = { left: allowed };
    const ok = canPlaceAll(board, shapes, budget);
    remaining -= allowed - Math.max(0, budget.left);
    if (ok) return asTray(shapes);
  }
  // Very crowded board: deal shapes that at least fit on their own.
  const fitting = SHAPE_LIST.filter((s) => fitsAnywhere(board, s));
  const pool = fitting.length ? fitting : SHAPE_LIST;
  return asTray([0, 1, 2].map(() => pool[Math.floor(rng() * pool.length)]));
}

export function newGame(rng = Math.random, best = 0) {
  const board = createBoard();
  return {
    board,
    tray: dealTray(board, rng),
    score: 0,
    best,
    streak: 0,
    misses: 0,
    gameOver: false,
  };
}

export function trayFits(state) {
  return state.tray.map((item) => item !== null && fitsAnywhere(state.board, SHAPES[item.shape]));
}

// Applies a move to `state` (mutating it). Returns null if the move is not
// allowed, otherwise a description of what happened for the UI to animate.
export function playMove(state, trayIndex, row, col, rng = Math.random) {
  if (state.gameOver) return null;
  const item = state.tray[trayIndex];
  if (!item) return null;
  const shape = SHAPES[item.shape];
  if (!canPlace(state.board, shape, row, col)) return null;

  const result = placeAndClear(state.board, shape, row, col, item.color);
  state.tray[trayIndex] = null;

  if (result.lines > 0) {
    state.streak += 1;
    state.misses = 0;
  } else {
    state.misses += 1;
    if (state.misses >= STREAK_GRACE) state.streak = 0;
  }
  const boardCleared = result.lines > 0 && state.board.every((v) => v === 0);
  const points = scoreMove(shape.cells.length, result.lines, state.streak, boardCleared);
  state.score += points;
  const newBest = state.score > state.best;
  if (newBest) state.best = state.score;

  let dealt = false;
  if (state.tray.every((t) => t === null)) {
    state.tray = dealTray(state.board, rng);
    dealt = true;
  }
  state.gameOver = !trayFits(state).some(Boolean);

  return {
    ...result,
    shape,
    row,
    col,
    color: item.color,
    points,
    streak: state.streak,
    boardCleared,
    dealt,
    newBest,
    gameOver: state.gameOver,
  };
}

// Checks a saved game loaded from storage before trusting it.
export function isValidState(s) {
  return (
    s &&
    Array.isArray(s.board) &&
    s.board.length === SIZE * SIZE &&
    s.board.every((v) => Number.isInteger(v) && v >= 0 && v <= COLOR_COUNT) &&
    Array.isArray(s.tray) &&
    s.tray.length === TRAY_SIZE &&
    s.tray.every((t) => t === null || (t && SHAPES[t.shape] && Number.isInteger(t.color) && t.color >= 1 && t.color <= COLOR_COUNT)) &&
    isCount(s.score) &&
    isCount(s.streak) &&
    isCount(s.misses) &&
    (s.best === undefined || isCount(s.best)) &&
    (s.startBest === undefined || isCount(s.startBest))
  );
}

const isCount = (n) => Number.isFinite(n) && n >= 0;

// Makes a loaded game safe to resume: refills an empty tray and works out
// game over afresh, in case it was saved by an older version.
export function repairState(s, rng = Math.random) {
  if (s.tray.every((t) => t === null)) s.tray = dealTray(s.board, rng);
  s.gameOver = !trayFits(s).some(Boolean);
  return s;
}
