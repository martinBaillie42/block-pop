import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SIZE, SHAPES, MODES, createBoard, canPlace, placeAndClear, scoreMove, canPlaceAll,
  dealTray, newGame, playMove, trayFits, trayStatus, isValidState, repairState,
  ROTATE_CW, orientations, familyOf, turnable, pieceFits, rotatePiece, canRotate, modeOf, trayRoom,
  countOrders, orderRampChance,
} from '../js/logic.js';

// Small seeded RNG so tests are repeatable.
function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const fillRow = (b, r, except = -1) => { for (let c = 0; c < SIZE; c++) if (c !== except) b[r * SIZE + c] = 1; };
const fillCol = (b, c, except = -1) => { for (let r = 0; r < SIZE; r++) if (r !== except) b[r * SIZE + c] = 1; };
// A one-cell shape for testing the board logic directly (not dealt in play).
const DOT = { id: 'test-dot', cells: [[0, 0]], width: 1, height: 1 };

test('no single block or bars shorter than 4 are dealt', () => {
  for (const id of ['dot', 'bar2h', 'bar2v', 'bar3h', 'bar3v']) assert.equal(SHAPES[id], undefined, id);
  assert.equal(Object.keys(SHAPES).length, 32);
});

test('shapes are well formed', () => {
  for (const s of Object.values(SHAPES)) {
    assert.ok(s.cells.length >= 1 && s.cells.length <= 9, s.id);
    for (const [r, c] of s.cells) assert.ok(r < s.height && c < s.width, s.id);
    for (const mode of Object.keys(MODES)) assert.ok(s.weights[mode] > 0, `${s.id} has no ${mode} weight`);
  }
  assert.equal(SHAPES.sq3.cells.length, 9);
  assert.equal(SHAPES.rect3x2.width, 3);
  assert.equal(SHAPES.rect3x2.height, 2);
  assert.equal(SHAPES.rect2x3.cells.length, 6);
  assert.equal(SHAPES.bar5h.width, 5);
});

test('canPlace respects edges and filled cells', () => {
  const b = createBoard();
  assert.ok(canPlace(b, SHAPES.bar5h, 0, 3));
  assert.ok(!canPlace(b, SHAPES.bar5h, 0, 4));
  assert.ok(!canPlace(b, SHAPES.sq2, -1, 0));
  b[0] = 1;
  assert.ok(!canPlace(b, SHAPES.sq2, 0, 0));
  assert.ok(canPlace(b, SHAPES.c3d, 0, 0)); // '.#' / '##' leaves top-left empty
});

test('a full row clears', () => {
  const b = createBoard();
  fillRow(b, 7, 3);
  const res = placeAndClear(b, DOT, 7, 3, 2);
  assert.deepEqual(res.rows, [7]);
  assert.equal(res.lines, 1);
  assert.equal(res.cleared.length, 8);
  assert.ok(b.every((v) => v === 0));
});

test('a row and column clear together without double-counting the shared cell', () => {
  const b = createBoard();
  fillRow(b, 2, 5);
  fillCol(b, 5, 2);
  const res = placeAndClear(b, DOT, 2, 5);
  assert.deepEqual(res.rows, [2]);
  assert.deepEqual(res.cols, [5]);
  assert.equal(res.lines, 2);
  assert.equal(res.cleared.length, 15);
});

test('scoring', () => {
  assert.equal(scoreMove(4, 0, 0, false), 4);
  assert.equal(scoreMove(3, 1, 1, false), 3 + 20);
  assert.equal(scoreMove(3, 2, 1, false), 3 + 80);
  assert.equal(scoreMove(3, 1, 3, false), 3 + 60);
  assert.equal(scoreMove(1, 1, 1, true), 1 + 20 + 300);
});

test('streak grows on back-to-back clears and survives two misses', () => {
  const state = newGame(rng(5));
  state.tray = [{ shape: 'bar4h', color: 1 }, { shape: 'bar4h', color: 1 }, { shape: 'bar4h', color: 1 }];
  for (let c = 4; c < SIZE; c++) state.board[c] = state.board[SIZE + c] = 1; // rows 0 and 1, right half
  let m = playMove(state, 0, 0, 0);
  assert.equal(m.streak, 1);
  assert.equal(m.points, 4 + 20);
  m = playMove(state, 1, 1, 0);
  assert.equal(m.streak, 2);
  assert.equal(m.points, 4 + 40 + 300); // board now empty
  assert.ok(m.boardCleared);
  assert.ok(!m.dealt); // one piece still in the tray
  assert.equal(state.score, 24 + 344);
});

test('streak resets after three placements without a clear', () => {
  const state = newGame(rng(7));
  state.streak = 4;
  state.tray = [{ shape: 'bar4h', color: 1 }, { shape: 'bar4h', color: 1 }, { shape: 'bar4h', color: 1 }];
  playMove(state, 0, 4, 0);
  playMove(state, 1, 5, 0);
  assert.equal(state.streak, 4);
  playMove(state, 2, 6, 0);
  assert.equal(state.streak, 0);
});

test('illegal moves are rejected and leave state alone', () => {
  const state = newGame(rng(2));
  const before = JSON.stringify(state);
  assert.equal(playMove(state, 0, 7, 7 + 1), null);
  state.tray[1] = null;
  assert.equal(playMove(state, 1, 0, 0), null);
  state.tray[1] = JSON.parse(before).tray[1];
  assert.equal(JSON.stringify(state), before);
});

test('canPlaceAll finds an order that works', () => {
  // Row 0 empty; the rest is full apart from scattered single holes, one or
  // more in every row and column. Two 1x4 bars complete row 0; the 1x5 bar
  // only fits once that row has cleared.
  const b = new Array(SIZE * SIZE).fill(1);
  for (let c = 0; c < SIZE; c++) b[c] = 0;
  b[1 * SIZE + 0] = 0;
  b[1 * SIZE + 7] = 0;
  for (let r = 2; r < SIZE; r++) b[r * SIZE + r - 1] = 0;
  assert.ok(canPlaceAll(b, [SHAPES.bar5h, SHAPES.bar4h, SHAPES.bar4h]));
  assert.ok(!canPlaceAll(b, [SHAPES.bar5h, SHAPES.bar5h]));
});

test('dealt trays on an empty board can always all be placed', () => {
  const r = rng(11);
  for (let i = 0; i < 200; i++) {
    const tray = dealTray(createBoard(), r);
    assert.equal(tray.length, 3);
    assert.ok(canPlaceAll(createBoard(), tray.map((t) => SHAPES[t.shape])));
  }
});

test('dealt trays fit on a crowded board when possible', () => {
  const r = rng(3);
  const b = new Array(SIZE * SIZE).fill(1);
  // leave a 2x2 hole and a separate single cell
  for (const i of [0, 1, 8, 9, 63]) b[i] = 0;
  for (let i = 0; i < 50; i++) {
    const tray = dealTray(b, r);
    assert.ok(canPlaceAll(b, tray.map((t) => SHAPES[t.shape])), tray.map((t) => t.shape).join());
  }
});

test('game over when nothing in the tray fits', () => {
  const state = newGame(rng(4));
  // Full board except the diagonal and the two cells beside the top-left
  // corner, so no line is complete yet. The small corner fills row 0 and column 0.
  state.board = new Array(SIZE * SIZE).fill(1);
  for (let i = 0; i < SIZE; i++) state.board[i * SIZE + i] = 0;
  state.board[1] = state.board[SIZE] = 0;
  state.tray = [{ shape: 'c3a', color: 1 }, { shape: 'sq3', color: 1 }, { shape: 'sq3', color: 1 }];
  const m = playMove(state, 0, 0, 0);
  assert.ok(m);
  assert.ok(m.gameOver);
  assert.equal(m.lines, 2); // row 0 and column 0
  assert.deepEqual(trayFits(state), [false, false, false]);
});

test('random games play to completion and stay consistent', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = rng(seed);
    const state = newGame(r);
    let moves = 0;
    while (!state.gameOver && moves < 3000) {
      const options = [];
      state.tray.forEach((t, i) => {
        if (!t) return;
        const s = SHAPES[t.shape];
        for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
          if (canPlace(state.board, s, row, col)) options.push([i, row, col]);
        }
      });
      assert.ok(options.length > 0, 'not game over but no move available');
      const [i, row, col] = options[Math.floor(r() * options.length)];
      const before = state.score;
      const m = playMove(state, i, row, col, r);
      assert.ok(m);
      assert.equal(state.score, before + m.points);
      assert.ok(isValidState(JSON.parse(JSON.stringify(state))));
      moves++;
    }
    assert.ok(state.gameOver, `seed ${seed} never ended`);
  }
});

test('isValidState rejects junk', () => {
  assert.ok(!isValidState(null));
  assert.ok(!isValidState({ board: [], tray: [] }));
  const s = newGame(rng(1));
  assert.ok(isValidState(s));
  assert.ok(!isValidState({ ...s, tray: [{ shape: 'nope', color: 1 }, null, null] }));
});

test('isValidState rejects out-of-range colours and bad best scores', () => {
  const s = newGame(rng(1));
  assert.ok(!isValidState({ ...s, tray: [{ shape: 'sq2', color: 0 }, null, null] }));
  assert.ok(!isValidState({ ...s, tray: [{ shape: 'sq2', color: 12 }, null, null] }));
  assert.ok(!isValidState({ ...s, best: 'x' }));
  assert.ok(!isValidState({ ...s, startBest: -5 }));
  assert.ok(!isValidState({ ...s, score: -1 }));
  assert.ok(isValidState({ ...s, best: 10, startBest: 3 }));
});

test('repairState refills an empty tray and recomputes game over', () => {
  const s = newGame(rng(1));
  s.tray = [null, null, null];
  repairState(s, rng(2));
  assert.ok(s.tray.every(Boolean));
  assert.equal(s.gameOver, false);

  const stuck = newGame(rng(1));
  stuck.board = new Array(SIZE * SIZE).fill(1);
  for (let i = 0; i < SIZE; i++) stuck.board[i * SIZE + i] = 0;
  stuck.tray = [{ shape: 'sq3', color: 1 }, null, null];
  stuck.gameOver = false; // saved wrongly
  repairState(stuck);
  assert.equal(stuck.gameOver, true);
});

test('dealing stays fast on crowded boards', () => {
  const r = rng(9);
  let worst = 0;
  for (let n = 0; n < 200; n++) {
    const b = createBoard().map(() => (r() < 0.5 ? 1 : 0));
    // no pre-filled complete lines
    for (let i = 0; i < SIZE; i++) { b[i * SIZE + (i * 3) % SIZE] = 0; b[((i * 5) % SIZE) * SIZE + i] = 0; }
    const t0 = performance.now();
    dealTray(b, r);
    worst = Math.max(worst, performance.now() - t0);
  }
  assert.ok(worst < 150, `slowest deal took ${worst.toFixed(1)}ms`);
});

// ---- Spin mode (pieces can be turned) ----

// A shape drawn as text rows, e.g. ['#.', '##'].
const rowsOf = (shape) => Array.from({ length: shape.height }, (_, r) =>
  Array.from({ length: shape.width }, (_, c) => (shape.cells.some(([y, x]) => y === r && x === c) ? '#' : '.')).join(''));
// Text rows turned a quarter turn clockwise: each new row is an old column read bottom to top.
const turnRows = (rows) => Array.from({ length: rows[0].length }, (_, c) => rows.map((row) => row[c]).reverse().join(''));

// Full board apart from the diagonal (so no line is complete) and a 1x4 slot
// down the left edge: only an upright bar fits there.
function boardWithUprightSlot() {
  const b = new Array(SIZE * SIZE).fill(1);
  for (let i = 0; i < SIZE; i++) b[i * SIZE + i] = 0;
  for (let r = 0; r < 4; r++) b[r * SIZE] = 0;
  return b;
}

test('a turned shape is the same piece a quarter turn clockwise', () => {
  for (const [id, turned] of Object.entries(ROTATE_CW)) {
    assert.deepEqual(rowsOf(SHAPES[turned]), turnRows(rowsOf(SHAPES[id])), id);
  }
  assert.equal(ROTATE_CW.bar4h, 'bar4v');
  assert.equal(ROTATE_CW.sq2, 'sq2');
  // every shape is the turn of exactly one other, and four turns come back round
  assert.equal(new Set(Object.values(ROTATE_CW)).size, Object.keys(SHAPES).length);
  for (const id of Object.keys(SHAPES)) {
    assert.equal(ROTATE_CW[ROTATE_CW[ROTATE_CW[ROTATE_CW[id]]]], id, id);
  }
});

test('turning never flips a piece over', () => {
  assert.notEqual(familyOf(SHAPES.l4a), familyOf(SHAPES.l4b)); // L and its mirror image
  assert.notEqual(familyOf(SHAPES.s4h), familyOf(SHAPES.z4h));
  assert.equal(familyOf(SHAPES.l4a), familyOf(SHAPES.l4h));
  assert.deepEqual(orientations(SHAPES.t4a).map((s) => s.id), ['t4a', 't4d', 't4b', 't4c']);
  assert.equal(orientations(SHAPES.sq3).length, 1);
  assert.equal(orientations(SHAPES.bar5v).length, 2);
  assert.equal(new Set(Object.values(SHAPES).map(familyOf)).size, 12);
});

test('games are Classic unless they say otherwise', () => {
  assert.equal(newGame(rng(1)).mode, 'classic');
  assert.equal(newGame(rng(1), 0, 'spin').mode, 'spin');
  const old = newGame(rng(1));
  delete old.mode; // saved before there were modes
  assert.equal(modeOf(old), 'classic');
  assert.ok(!canRotate(old));
  assert.ok(isValidState(old));
  assert.ok(isValidState({ ...old, mode: 'spin' }));
  assert.ok(!isValidState({ ...old, mode: 'nope' }));
  assert.ok(!isValidState({ ...old, mode: 'toString' }));
});

test('only Spin games can turn pieces', () => {
  const classic = newGame(rng(1));
  classic.tray[0] = { shape: 'l4a', color: 2 };
  assert.equal(rotatePiece(classic, 0), null);
  assert.equal(classic.tray[0].shape, 'l4a');

  const spin = newGame(rng(1), 0, 'spin');
  spin.tray = [{ shape: 'l4a', color: 2 }, null, { shape: 'sq2', color: 3 }];
  assert.equal(rotatePiece(spin, 0).id, 'l4e');
  assert.deepEqual(spin.tray[0], { shape: 'l4e', color: 2 });
  assert.equal(rotatePiece(spin, 1), null); // empty slot
  assert.equal(rotatePiece(spin, 2), null); // a square looks the same turned
  assert.deepEqual(spin.tray[2], { shape: 'sq2', color: 3 });
  spin.gameOver = true;
  assert.equal(rotatePiece(spin, 0), null);
});

test('only squares look the same turned', () => {
  const still = Object.values(SHAPES).filter((s) => !turnable(s)).map((s) => s.id).sort();
  assert.deepEqual(still, ['sq2', 'sq3']);
  for (const s of Object.values(SHAPES)) assert.equal(turnable(s), ROTATE_CW[s.id] !== s.id, s.id);
});

test('trayStatus says which pieces fit as they are, which only turned, and which not at all', () => {
  const board = boardWithUprightSlot(); // a bar of 4 only fits standing up; no square fits
  const tray = [{ shape: 'bar4h', color: 1 }, null, { shape: 'sq2', color: 2 }];

  const spin = newGame(rng(1), 0, 'spin');
  spin.board = board.slice();
  spin.tray = tray.map((t) => t && { ...t });
  assert.deepEqual(trayStatus(spin), ['turn', null, 'stuck']);
  rotatePiece(spin, 0); // now upright
  assert.deepEqual(trayStatus(spin), ['fits', null, 'stuck']);

  const classic = newGame(rng(1));
  classic.board = board.slice();
  classic.tray = tray.map((t) => t && { ...t });
  assert.deepEqual(trayStatus(classic), ['stuck', null, 'stuck']); // Classic can't turn it
  classic.tray[0].shape = 'bar4v';
  assert.deepEqual(trayStatus(classic), ['fits', null, 'stuck']);

  // A piece the tray shows as placeable is one the game says fits.
  for (const state of [spin, classic]) {
    trayStatus(state).forEach((st, i) => assert.equal(st === 'fits' || st === 'turn', trayFits(state)[i]));
  }
});

test('in Spin a piece that only fits turned keeps the game going', () => {
  const board = boardWithUprightSlot();
  assert.ok(!pieceFits(board, SHAPES.bar4h));
  assert.ok(pieceFits(board, SHAPES.bar4h, true));

  const classic = newGame(rng(1));
  classic.board = board.slice();
  classic.tray = [{ shape: 'bar4h', color: 1 }, null, null];
  repairState(classic);
  assert.deepEqual(trayFits(classic), [false, false, false]);
  assert.ok(classic.gameOver);

  const spin = newGame(rng(1), 0, 'spin');
  spin.board = board.slice();
  spin.tray = [{ shape: 'bar4h', color: 1 }, null, null];
  repairState(spin);
  assert.deepEqual(trayFits(spin), [true, false, false]);
  assert.ok(!spin.gameOver);
  assert.equal(playMove(spin, 0, 0, 0), null); // still lying down: doesn't fit
  rotatePiece(spin, 0);
  const m = playMove(spin, 0, 0, 0, rng(2));
  assert.ok(m);
  assert.equal(m.shape.id, 'bar4v');
  assert.deepEqual(m.rows, [0]); // row 0 was only missing its first block
  assert.ok(m.dealt);
  assert.ok(spin.tray.every((t) => t !== null));
});

test('canPlaceAll can turn pieces when allowed', () => {
  // Same board as 'canPlaceAll finds an order that works': only row 0 has room
  // for a bar, so upright bars only fit if they may be turned.
  const b = new Array(SIZE * SIZE).fill(1);
  for (let c = 0; c < SIZE; c++) b[c] = 0;
  b[1 * SIZE + 0] = 0;
  b[1 * SIZE + 7] = 0;
  for (let r = 2; r < SIZE; r++) b[r * SIZE + r - 1] = 0;
  const bars = [SHAPES.bar5v, SHAPES.bar4v, SHAPES.bar4v];
  assert.ok(!canPlaceAll(b, bars));
  assert.ok(canPlaceAll(b, bars, { rotate: true }));
  assert.ok(!canPlaceAll(b, [SHAPES.bar5v, SHAPES.bar5h], { rotate: true }));
});

test('Spin deals trays that fit when turned, even on crowded boards', () => {
  const r = rng(13);
  for (let i = 0; i < 200; i++) {
    const tray = dealTray(createBoard(), r, 'spin');
    assert.ok(canPlaceAll(createBoard(), tray.map((t) => SHAPES[t.shape]), { rotate: true }));
    assert.ok(!tray.every((t) => familyOf(SHAPES[t.shape]) === familyOf(SHAPES[tray[0].shape])), 'three of the same piece');
  }
  const board = boardWithUprightSlot();
  for (let i = 0; i < 50; i++) {
    const tray = dealTray(board, r, 'spin');
    for (const t of tray) assert.ok(pieceFits(board, SHAPES[t.shape], true), t.shape);
    assert.ok(canPlaceAll(board, tray.map((t) => SHAPES[t.shape]), { rotate: true }), tray.map((t) => t.shape).join());
  }
});

test('Spin deals bigger pieces than Classic', () => {
  const blocksPerPiece = (mode) => {
    const r = rng(17);
    let blocks = 0;
    for (let i = 0; i < 300; i++) {
      for (const t of dealTray(createBoard(), r, mode)) blocks += SHAPES[t.shape].cells.length;
    }
    return blocks / 900;
  };
  const classic = blocksPerPiece('classic');
  const spin = blocksPerPiece('spin');
  assert.ok(spin > classic + 0.6, `Spin ${spin.toFixed(2)} vs Classic ${classic.toFixed(2)} blocks a piece`);
});

test('trayRoom counts the spots each piece fits, averaged over its ways round when turning', () => {
  const b = createBoard();
  assert.equal(trayRoom(b, [SHAPES.sq2]), 49); // 7 x 7 spots
  assert.equal(trayRoom(b, [SHAPES.bar5h]), 32); // 4 x 8 spots
  assert.equal(trayRoom(b, [SHAPES.bar5h], true), 32); // 32 lying down, 32 upright
  assert.equal(trayRoom(b, [SHAPES.c5a, SHAPES.sq2], true), 36 + 49);
  const slot = boardWithUprightSlot();
  assert.equal(trayRoom(slot, [SHAPES.bar4h]), 0);
  assert.equal(trayRoom(slot, [SHAPES.bar4h], true), 0.5); // no spot lying down, 1 upright
});

// A simple player: tries every piece in every spot (every way round in Spin)
// and takes the move that clears the most lines and leaves the fewest ragged
// edges. Returns how many moves the game lasted, up to `cap`.
function playWell(seed, mode, cap) {
  const ragged = (b) => {
    let n = 0;
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const full = b[r * SIZE + c] !== 0;
      // the board's edge counts as filled
      if (full !== (c + 1 < SIZE ? b[r * SIZE + c + 1] !== 0 : true)) n++;
      if (full !== (r + 1 < SIZE ? b[(r + 1) * SIZE + c] !== 0 : true)) n++;
      if (c === 0 && !full) n++;
      if (r === 0 && !full) n++;
    }
    return n;
  };
  const r = rng(seed);
  const state = newGame(r, 0, mode);
  let moves = 0;
  while (!state.gameOver && moves < cap) {
    let best = null;
    state.tray.forEach((t, i) => {
      if (!t) return;
      const ways = canRotate(state) ? orientations(SHAPES[t.shape]) : [SHAPES[t.shape]];
      ways.forEach((s, turns) => {
        for (let row = 0; row <= SIZE - s.height; row++) for (let col = 0; col <= SIZE - s.width; col++) {
          if (!canPlace(state.board, s, row, col)) continue;
          const b = state.board.slice();
          const { lines } = placeAndClear(b, s, row, col);
          const value = lines * 20 - ragged(b) - b.filter(Boolean).length / 2;
          if (!best || value > best.value) best = { value, i, turns, row, col };
        }
      });
    });
    for (let k = 0; k < best.turns; k++) rotatePiece(state, best.i);
    assert.ok(playMove(state, best.i, best.row, best.col, r));
    moves++;
  }
  return moves;
}

test('Spin games end for a player who turns pieces well, and the order ramp shortens them', () => {
  // With Classic's deals, turning made Spin almost endless: most of this
  // player's Spin games were still going at 1000 moves.
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const spin = seeds.map((seed) => playWell(seed, 'spin', 1000));
  const ramp = MODES.spin.orderRamp;
  let noRamp;
  try {
    MODES.spin.orderRamp = null;
    noRamp = seeds.map((seed) => playWell(seed, 'spin', 1000));
  } finally {
    MODES.spin.orderRamp = ramp;
  }
  assert.ok(median(spin) < 400, `Spin game lengths ${spin}`);
  assert.ok(median(spin) < median(noRamp), `with the ramp ${spin} vs without ${noRamp}`);
});

// ---- Spin's order ramp: trays where the order matters ----

// Row 0 is empty and the rest is full apart from scattered single holes, so
// the only room for a bar is row 0 (see 'canPlaceAll finds an order that works').
function boardWithOneOpenRow() {
  const b = new Array(SIZE * SIZE).fill(1);
  for (let c = 0; c < SIZE; c++) b[c] = 0;
  b[1 * SIZE + 0] = 0;
  b[1 * SIZE + 7] = 0;
  for (let r = 2; r < SIZE; r++) b[r * SIZE + r - 1] = 0;
  return b;
}

test('countOrders counts the orders a tray can all be placed in', () => {
  // On an open board every order works.
  assert.deepEqual(countOrders(createBoard(), [SHAPES.sq2, SHAPES.bar4h, SHAPES.c3a]), { works: 6, orders: 6 });
  // Two of the same piece: swapping them is the same order.
  assert.deepEqual(countOrders(createBoard(), [SHAPES.bar4h, SHAPES.sq2, SHAPES.bar4h]), { works: 3, orders: 3 });
  // The 5-long bar only fits once two 4-long bars have filled and cleared row 0.
  const b = boardWithOneOpenRow();
  assert.deepEqual(countOrders(b, [SHAPES.bar5h, SHAPES.bar4h, SHAPES.bar4h]), { works: 1, orders: 3 });
  // In Spin an upright bar is the same piece as one lying down.
  assert.deepEqual(countOrders(b, [SHAPES.bar5v, SHAPES.bar4h, SHAPES.bar4v], { rotate: true }), { works: 1, orders: 3 });
  assert.deepEqual(countOrders(b, [SHAPES.bar5v, SHAPES.bar4h, SHAPES.bar4v]), { works: 0, orders: 6 });
  // Gives up when out of budget.
  assert.equal(countOrders(b, [SHAPES.bar5h, SHAPES.bar4h, SHAPES.bar4h], { budget: { left: 1 } }), null);
});

test('the order ramp starts at tray 10 and covers every tray from tray 30, in Spin only', () => {
  assert.equal(orderRampChance('classic', 50), 0);
  assert.equal(orderRampChance('spin', 1), 0);
  assert.equal(orderRampChance('spin', 10), 0);
  assert.equal(orderRampChance('spin', 20), 0.5);
  assert.equal(orderRampChance('spin', 30), 1);
  assert.equal(orderRampChance('spin', 300), 1);
});

test('late Spin trays are more often ones where order matters, and still fair', () => {
  const r = rng(21);
  const tight = { 1: 0, 30: 0 };
  for (let n = 0; n < 200; n++) {
    const b = createBoard().map(() => (r() < 0.5 ? 1 : 0));
    // no pre-filled complete lines
    for (let i = 0; i < SIZE; i++) { b[i * SIZE + (i * 3) % SIZE] = 0; b[((i * 5) % SIZE) * SIZE + i] = 0; }
    for (const trays of [1, 30]) {
      const shapes = dealTray(b, r, 'spin', trays).map((t) => SHAPES[t.shape]);
      const { works, orders } = countOrders(b, shapes, { rotate: true });
      assert.ok(works > 0, `tray ${trays}: ${shapes.map((s) => s.id)} can't all be placed`);
      if (works < orders) tight[trays]++;
    }
  }
  // Measured: about 1 tray in 20 early on, and about 1 in 3 from tray 30.
  assert.ok(tight[30] > 3 * tight[1] && tight[30] > 40, `trays where order matters: ${tight[1]} early, ${tight[30]} late (of 200)`);
});

test('Spin dealing stays fast on crowded boards with the order ramp on', () => {
  const r = rng(9);
  let worst = 0;
  for (let n = 0; n < 200; n++) {
    const b = createBoard().map(() => (r() < 0.5 ? 1 : 0));
    for (let i = 0; i < SIZE; i++) { b[i * SIZE + (i * 3) % SIZE] = 0; b[((i * 5) % SIZE) * SIZE + i] = 0; }
    const t0 = performance.now();
    dealTray(b, r, 'spin', 30);
    worst = Math.max(worst, performance.now() - t0);
  }
  assert.ok(worst < 150, `slowest deal took ${worst.toFixed(1)}ms`);
});

test('a game counts its trays, and saved games are checked and kept counting', () => {
  const state = newGame(rng(3), 0, 'spin');
  assert.equal(state.trays, 1);
  state.tray = [{ shape: 'sq2', color: 1 }, { shape: 'sq2', color: 2 }, { shape: 'bar4h', color: 3 }];
  playMove(state, 0, 0, 0);
  playMove(state, 1, 0, 2);
  assert.equal(state.trays, 1);
  const m = playMove(state, 2, 3, 0, rng(4));
  assert.ok(m.dealt);
  assert.equal(state.trays, 2);

  assert.ok(isValidState({ ...state, trays: 7 }));
  for (const bad of [0, -1, 1.5, '3', null]) assert.ok(!isValidState({ ...state, trays: bad }), String(bad));
  const old = JSON.parse(JSON.stringify(state));
  delete old.trays; // saved before trays were counted
  assert.ok(isValidState(old));
  old.tray = [{ shape: 'sq2', color: 1 }, null, null];
  assert.ok(playMove(old, 0, 6, 6, rng(5)).dealt);
  assert.equal(old.trays, 2);

  const lost = { ...JSON.parse(JSON.stringify(state)), trays: 12, tray: [null, null, null] };
  repairState(lost, rng(6));
  assert.ok(lost.tray.every(Boolean));
  assert.equal(lost.trays, 12); // the fresh tray replaces the lost one
});

test('random Spin games play to completion and stay consistent', () => {
  let turned = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const r = rng(seed);
    const state = newGame(r, 0, 'spin');
    let moves = 0;
    while (!state.gameOver && moves < 3000) {
      const options = []; // [tray index, quarter turns, row, col]
      state.tray.forEach((t, i) => {
        if (!t) return;
        orientations(SHAPES[t.shape]).forEach((s, turns) => {
          for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
            if (canPlace(state.board, s, row, col)) options.push([i, turns, row, col]);
          }
        });
      });
      assert.ok(options.length > 0, 'not game over but no move available');
      const [i, turns, row, col] = options[Math.floor(r() * options.length)];
      for (let k = 0; k < turns; k++) assert.ok(rotatePiece(state, i));
      turned += turns;
      const before = state.score;
      const m = playMove(state, i, row, col, r);
      assert.ok(m);
      assert.equal(state.score, before + m.points);
      assert.equal(state.mode, 'spin');
      assert.ok(isValidState(JSON.parse(JSON.stringify(state))));
      moves++;
    }
    assert.ok(state.gameOver, `seed ${seed} never ended`);
    // Over means over: no piece fits any way round.
    for (const t of state.tray) if (t) assert.ok(!pieceFits(state.board, SHAPES[t.shape], true));
  }
  assert.ok(turned > 50, `only ${turned} turns`);
});

test('Spin dealing stays fast on crowded boards', () => {
  const r = rng(9);
  let worst = 0;
  for (let n = 0; n < 200; n++) {
    const b = createBoard().map(() => (r() < 0.5 ? 1 : 0));
    for (let i = 0; i < SIZE; i++) { b[i * SIZE + (i * 3) % SIZE] = 0; b[((i * 5) % SIZE) * SIZE + i] = 0; }
    const t0 = performance.now();
    dealTray(b, r, 'spin');
    worst = Math.max(worst, performance.now() - t0);
  }
  assert.ok(worst < 150, `slowest deal took ${worst.toFixed(1)}ms`);
});
