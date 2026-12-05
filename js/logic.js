// Block Pop — game rules. Pure functions with no DOM access, so they can be
// unit-tested in Node and reused by the UI in js/main.js.

export const SIZE = 8;
export const TRAY_SIZE = 3;
export const COLOR_COUNT = 7;

// Game modes (see docs/decisions.md, "Spin mode"). Classic: pieces are placed
// exactly as dealt. Spin: tapping a piece in the tray turns it a quarter turn.
// Turning makes every piece easier to fit, so Spin deals more big pieces (the
// `spin` weights below) and deals the hardest of up to `hardestOf` fair trays
// (see "Spin mode: harder deals"). Spin is played by an adult, so it also gets
// harder as a game goes on: after tray `orderRamp.from` more and more trays are
// ones where the order matters, and from tray `orderRamp.to` every tray is,
// whenever one turns up (see "Spin mode: trays where order matters").
export const MODES = {
  classic: { rotate: false, hardestOf: 1, orderRamp: null },
  spin: { rotate: true, hardestOf: 4, orderRamp: { from: 10, to: 30 } },
};
export const DEFAULT_MODE = 'classic';
const MODE_NAMES = Object.keys(MODES);
export const isMode = (mode) => MODE_NAMES.includes(mode);
// Games saved before modes existed have no `mode`: they are Classic games.
export const modeOf = (state) => (isMode(state.mode) ? state.mode : DEFAULT_MODE);
export const canRotate = (state) => MODES[modeOf(state)].rotate;

// Scoring constants (see docs/decisions.md, "Scoring").
export const POINTS_PER_BLOCK = 1;
export const POINTS_PER_LINE = 20;
export const BOARD_CLEAR_BONUS = 300;
export const STREAK_GRACE = 3; // placements in a row without a clear before the streak resets

// Shapes are drawn with '#' for a block. Each way round of a piece is its own
// shape: Classic deals them as they are, and Spin turns one into another
// (ROTATE_CW below). `w` is the relative chance of being dealt in Classic, and
// `spin` the chance in Spin, which favours the big pieces.
const SHAPE_DEFS = [
  // bars (no single block or bars shorter than 4)
  { id: 'bar4h', w: 2.5, spin: 1, rows: ['####'] },
  { id: 'bar4v', w: 2.5, spin: 1, rows: ['#', '#', '#', '#'] },
  { id: 'bar5h', w: 1.5, spin: 3, rows: ['#####'] },
  { id: 'bar5v', w: 1.5, spin: 3, rows: ['#', '#', '#', '#', '#'] },
  // squares
  { id: 'sq2', w: 4, spin: 1, rows: ['##', '##'] },
  { id: 'sq3', w: 1.5, spin: 4, rows: ['###', '###', '###'] },
  // rectangles (6 blocks)
  { id: 'rect3x2', w: 1.5, spin: 3, rows: ['###', '###'] },
  { id: 'rect2x3', w: 1.5, spin: 3, rows: ['##', '##', '##'] },
  // small corners (3 blocks)
  { id: 'c3a', w: 1.5, spin: 0.5, rows: ['##', '#.'] },
  { id: 'c3b', w: 1.5, spin: 0.5, rows: ['##', '.#'] },
  { id: 'c3c', w: 1.5, spin: 0.5, rows: ['#.', '##'] },
  { id: 'c3d', w: 1.5, spin: 0.5, rows: ['.#', '##'] },
  // L shapes (4 blocks, all 8 orientations)
  { id: 'l4a', w: 1, spin: 1.5, rows: ['#.', '#.', '##'] },
  { id: 'l4b', w: 1, spin: 1.5, rows: ['.#', '.#', '##'] },
  { id: 'l4c', w: 1, spin: 1.5, rows: ['##', '#.', '#.'] },
  { id: 'l4d', w: 1, spin: 1.5, rows: ['##', '.#', '.#'] },
  { id: 'l4e', w: 1, spin: 1.5, rows: ['###', '#..'] },
  { id: 'l4f', w: 1, spin: 1.5, rows: ['###', '..#'] },
  { id: 'l4g', w: 1, spin: 1.5, rows: ['#..', '###'] },
  { id: 'l4h', w: 1, spin: 1.5, rows: ['..#', '###'] },
  // big corners (5 blocks)
  { id: 'c5a', w: 1, spin: 1.75, rows: ['###', '#..', '#..'] },
  { id: 'c5b', w: 1, spin: 1.75, rows: ['###', '..#', '..#'] },
  { id: 'c5c', w: 1, spin: 1.75, rows: ['#..', '#..', '###'] },
  { id: 'c5d', w: 1, spin: 1.75, rows: ['..#', '..#', '###'] },
  // T shapes
  { id: 't4a', w: 1.25, spin: 1.5, rows: ['###', '.#.'] },
  { id: 't4b', w: 1.25, spin: 1.5, rows: ['.#.', '###'] },
  { id: 't4c', w: 1.25, spin: 1.5, rows: ['#.', '##', '#.'] },
  { id: 't4d', w: 1.25, spin: 1.5, rows: ['.#', '##', '.#'] },
  // S / Z shapes
  { id: 's4h', w: 1, spin: 1.5, rows: ['.##', '##.'] },
  { id: 'z4h', w: 1, spin: 1.5, rows: ['##.', '.##'] },
  { id: 's4v', w: 1, spin: 1.5, rows: ['#.', '##', '.#'] },
  { id: 'z4v', w: 1, spin: 1.5, rows: ['.#', '##', '#.'] },
];

function buildShape(def) {
  const cells = [];
  def.rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '#') cells.push([r, c]);
    });
  });
  const weights = { classic: def.w, spin: def.spin };
  return { id: def.id, weights, cells, height: def.rows.length, width: def.rows[0].length };
}

export const SHAPES = Object.fromEntries(SHAPE_DEFS.map((d) => [d.id, buildShape(d)]));
const SHAPE_LIST = Object.values(SHAPES);
const TOTAL_WEIGHT = Object.fromEntries(MODE_NAMES.map((mode) => [mode, SHAPE_LIST.reduce((sum, s) => sum + s.weights[mode], 0)]));

// Spin mode turns a shape a quarter turn clockwise: the block at (r, c) moves
// to (c, height - 1 - r). Every way round of every piece is in SHAPES, so a
// turned shape is always another dealt shape; ROTATE_CW names it.
const shapeKey = (cells, width, height) => `${width}x${height}:${cells.map(([r, c]) => r * 10 + c).sort((a, b) => a - b)}`;
const BY_KEY = new Map(SHAPE_LIST.map((s) => [shapeKey(s.cells, s.width, s.height), s.id]));
export const ROTATE_CW = Object.fromEntries(SHAPE_LIST.map((s) => {
  const turned = BY_KEY.get(shapeKey(s.cells.map(([r, c]) => [c, s.height - 1 - r]), s.height, s.width));
  if (!turned) throw new Error(`no shape for ${s.id} turned`);
  return [s.id, turned];
}));

// Every different way round a shape can be turned, itself first. Mirror
// images (an L and a J, an S and a Z) are different pieces: turning a piece
// never flips it over.
export function orientations(shape) {
  const all = [shape];
  if (!ROTATE_CW[shape.id]) return all; // a shape that is never dealt (tests)
  for (let id = ROTATE_CW[shape.id]; id !== shape.id; id = ROTATE_CW[id]) all.push(SHAPES[id]);
  return all;
}

// Shapes that are the same piece turned share a family name.
const FAMILY = Object.fromEntries(SHAPE_LIST.map((s) => [s.id, orientations(s).map((o) => o.id).sort()[0]]));
export const familyOf = (shape) => FAMILY[shape.id] ?? shape.id;

// Whether a quarter turn changes how a piece looks. Squares look the same
// turned, so Spin doesn't turn them.
export const turnable = (shape) => orientations(shape).length > 1;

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

// True if the piece fits somewhere: as it is, or turned any way round when
// `rotate` is on (Spin mode).
export function pieceFits(board, shape, rotate = false) {
  return (rotate ? orientations(shape) : [shape]).some((s) => fitsAnywhere(board, s));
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

function pickShape(rng, mode) {
  let roll = rng() * TOTAL_WEIGHT[mode];
  for (const s of SHAPE_LIST) {
    roll -= s.weights[mode];
    if (roll < 0) return s;
  }
  return SHAPE_LIST[SHAPE_LIST.length - 1];
}

// How much room a tray has on `board`: the number of spots each piece fits,
// added up. With `rotate` on (Spin) a piece's spots are averaged over its ways
// round, so a piece that turns still counts as hard when each way round fits
// in few spots. Spin deals the tray with the least room out of a few fair ones.
export function trayRoom(board, shapes, rotate = false) {
  let room = 0;
  for (const shape of shapes) {
    const ways = rotate ? orientations(shape) : [shape];
    let spots = 0;
    for (const s of ways) {
      for (let row = 0; row <= SIZE - s.height; row++) {
        for (let col = 0; col <= SIZE - s.width; col++) {
          if (canPlace(board, s, row, col)) spots++;
        }
      }
    }
    room += spots / ways.length;
  }
  return room;
}

// True if every shape in `shapes` can be placed, in some order, on `board`
// (line clears included), turning them any way round if `rotate` is on.
// Gives up and answers true after `budget` placements to keep dealing fast,
// so callers should first check that each shape fits somewhere on its own
// (dealTray does).
export function canPlaceAll(board, shapes, { budget = { left: 4000 }, rotate = false } = {}) {
  if (shapes.length === 0) return true;
  const tried = new Set();
  for (let i = 0; i < shapes.length; i++) {
    // The same piece twice: trying either one first is the same search.
    const key = rotate ? familyOf(shapes[i]) : shapes[i].id;
    if (tried.has(key)) continue;
    tried.add(key);
    const rest = shapes.filter((_, j) => j !== i);
    for (const shape of rotate ? orientations(shapes[i]) : [shapes[i]]) {
      for (let row = 0; row <= SIZE - shape.height; row++) {
        for (let col = 0; col <= SIZE - shape.width; col++) {
          if (!canPlace(board, shape, row, col)) continue;
          if (--budget.left <= 0) return true;
          const next = board.slice();
          placeAndClear(next, shape, row, col);
          if (canPlaceAll(next, rest, { budget, rotate })) return true;
        }
      }
    }
  }
  return false;
}

// Whether `shapes` can all be placed in exactly the order given (line clears
// included), turning them any way round if `rotate` is on. Spends `budget`
// placements; if it runs out, the answer is null (not known).
function orderWorks(board, shapes, rotate, budget) {
  const [first, ...rest] = shapes;
  for (const shape of rotate ? orientations(first) : [first]) {
    for (let row = 0; row <= SIZE - shape.height; row++) {
      for (let col = 0; col <= SIZE - shape.width; col++) {
        if (!canPlace(board, shape, row, col)) continue;
        if (rest.length === 0) return true;
        if (--budget.left <= 0) return null;
        const next = board.slice();
        placeAndClear(next, shape, row, col);
        const works = orderWorks(next, rest, rotate, budget);
        if (works !== false) return works;
      }
    }
  }
  return false;
}

const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

// In how many of its different orders a tray of three can all be placed:
// { works, orders }. Orders that only swap two of the same piece count once,
// so `orders` is 6, 3 or 1. Answers null if `budget` runs out first.
export function countOrders(board, shapes, { budget = { left: Infinity }, rotate = false } = {}) {
  const seen = new Set();
  let works = 0;
  for (const order of ORDERS) {
    const seq = order.map((i) => shapes[i]);
    const key = seq.map((s) => (rotate ? familyOf(s) : s.id)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    const ok = orderWorks(board, seq, rotate, budget);
    if (ok === null) return null;
    if (ok) works++;
  }
  return { works, orders: seen.size };
}

// The chance that tray number `trays` of a game (the first tray is 1) is
// picked from trays where the order matters. 0 in Classic. In Spin, 0 up to
// tray `from`, rising steadily to 1 at tray `to`.
export function orderRampChance(mode, trays) {
  const ramp = MODES[mode].orderRamp;
  if (!ramp || trays <= ramp.from) return 0;
  if (trays >= ramp.to) return 1;
  return (trays - ramp.from) / (ramp.to - ramp.from);
}

const DEAL_BUDGET = 12000;
const ATTEMPT_BUDGET = 3000;

// Deals three shapes for a game in `mode`. Prefers a set that can all be
// placed (in some order) on the current board, so a game only ends when the
// player boxes themselves in. In Spin the pieces may be turned to fit, and a
// piece is dealt the way round it was picked: turning it is up to the player.
// Turning makes most sets easy, so Spin finds up to `hardestOf` sets that can
// all be placed and deals the one with the least room (trayRoom).
// `trays` is which tray of the game this is (the first is 1). As a Spin game
// goes on, more and more trays (orderRampChance) are picked from sets where
// the order matters: of up to `hardestOf` such sets, the one that works in the
// fewest of its orders (then the least room). When the board is open every
// order works, so this only changes trays once the board gets crowded.
export function dealTray(board, rng = Math.random, mode = DEFAULT_MODE, trays = 1) {
  const { rotate, hardestOf } = MODES[mode];
  const color = () => 1 + Math.floor(rng() * COLOR_COUNT);
  const asTray = (shapes) => shapes.map((s) => ({ shape: s.id, color: color() }));
  // Three of the same piece is dull. In Spin, an L three ways round is still
  // three Ls.
  const same = rotate ? (a, b) => familyOf(a) === familyOf(b) : (a, b) => a.id === b.id;
  const chance = orderRampChance(mode, trays);
  const wantTight = chance > 0 && rng() < chance;

  // One shared search budget across all attempts keeps a single deal fast
  // (a few milliseconds) even on a crowded board.
  let remaining = DEAL_BUDGET;
  let found = 0;
  let chosen = null; // the least room of the first `hardestOf` fair sets
  let chosenRoom = Infinity;
  let tightFound = 0;
  let tightest = null; // { shapes, share, room } of fair sets where order matters
  for (let attempt = 0; attempt < 40 && remaining > 0 && (wantTight ? tightFound : found) < hardestOf; attempt++) {
    const shapes = [pickShape(rng, mode), pickShape(rng, mode), pickShape(rng, mode)];
    if (same(shapes[0], shapes[1]) && same(shapes[1], shapes[2])) continue;
    // Cheap check first. canPlaceAll answers true when its budget runs out, so
    // without this a piece that fits nowhere could slip into the tray.
    if (!shapes.every((s) => pieceFits(board, s, rotate))) continue;
    const allowed = Math.min(ATTEMPT_BUDGET, remaining);
    const budget = { left: allowed };
    const ok = canPlaceAll(board, shapes, { budget, rotate });
    remaining -= allowed - Math.max(0, budget.left);
    if (!ok) continue;
    let share = 1; // the part of its orders that work
    if (wantTight && remaining > 0) {
      const countAllowed = Math.min(ATTEMPT_BUDGET, remaining);
      const countBudget = { left: countAllowed };
      const counted = countOrders(board, shapes, { budget: countBudget, rotate });
      remaining -= countAllowed - Math.max(0, countBudget.left);
      // No order works: canPlaceAll ran out of budget and guessed wrong.
      if (counted?.works === 0) continue;
      if (counted) share = counted.works / counted.orders;
    }
    found++;
    const room = hardestOf > 1 ? trayRoom(board, shapes, rotate) : 0;
    if (found <= hardestOf && (!chosen || room < chosenRoom)) {
      chosen = shapes;
      chosenRoom = room;
    }
    if (share < 1) {
      tightFound++;
      if (!tightest || share < tightest.share || (share === tightest.share && room < tightest.room)) {
        tightest = { shapes, share, room };
      }
    }
  }
  if (tightest) return asTray(tightest.shapes);
  if (chosen) return asTray(chosen);
  // Very crowded board: deal shapes that at least fit on their own.
  const fitting = SHAPE_LIST.filter((s) => pieceFits(board, s, rotate));
  const pool = fitting.length ? fitting : SHAPE_LIST;
  return asTray([0, 1, 2].map(() => pool[Math.floor(rng() * pool.length)]));
}

export function newGame(rng = Math.random, best = 0, mode = DEFAULT_MODE) {
  const board = createBoard();
  return {
    mode,
    board,
    tray: dealTray(board, rng, mode, 1),
    trays: 1, // trays dealt so far this game, the current one included
    score: 0,
    best,
    streak: 0,
    misses: 0,
    gameOver: false,
  };
}

// Whether each tray piece can still be placed: as it is in Classic, or turned
// any way round in Spin. The game ends when none can.
export function trayFits(state) {
  const rotate = canRotate(state);
  return state.tray.map((item) => item !== null && pieceFits(state.board, SHAPES[item.shape], rotate));
}

// How each tray piece can be placed, for the tray to show: 'fits' as it is;
// 'turn' (Spin only) not as it is, but once turned; 'stuck' not at all. Null
// for an empty slot. Only a piece that fits as it is can be picked up.
export function trayStatus(state) {
  const rotate = canRotate(state);
  return state.tray.map((item) => {
    if (!item) return null;
    const shape = SHAPES[item.shape];
    if (fitsAnywhere(state.board, shape)) return 'fits';
    return rotate && pieceFits(state.board, shape, true) ? 'turn' : 'stuck';
  });
}

// Spin mode: turns the piece in tray slot `trayIndex` a quarter turn
// clockwise (mutating `state`). Returns the turned shape, or null when the
// piece doesn't turn (Classic, an empty slot, a square, or the game is over).
export function rotatePiece(state, trayIndex) {
  if (!canRotate(state) || state.gameOver) return null;
  const item = state.tray[trayIndex];
  if (!item || !turnable(SHAPES[item.shape])) return null;
  item.shape = ROTATE_CW[item.shape];
  return SHAPES[item.shape];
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
    // Games saved before trays were counted start counting from here.
    state.trays = (state.trays ?? 1) + 1;
    state.tray = dealTray(state.board, rng, modeOf(state), state.trays);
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
    (s.mode === undefined || isMode(s.mode)) &&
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
    (s.startBest === undefined || isCount(s.startBest)) &&
    (s.trays === undefined || (Number.isInteger(s.trays) && s.trays >= 1))
  );
}

const isCount = (n) => Number.isFinite(n) && n >= 0;

// Makes a loaded game safe to resume: refills an empty tray and works out
// game over afresh, in case it was saved by an older version.
export function repairState(s, rng = Math.random) {
  // A fresh tray replaces the one that was lost, so the tray count stays.
  if (s.tray.every((t) => t === null)) s.tray = dealTray(s.board, rng, modeOf(s), s.trays ?? 1);
  s.gameOver = !trayFits(s).some(Boolean);
  return s;
}
