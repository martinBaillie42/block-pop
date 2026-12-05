// Block Pop — screen, input and animation. Game rules live in logic.js.
import {
  SIZE, SHAPES, DEFAULT_MODE, canPlace, linesCompletedBy, newGame, playMove, trayStatus, turnable,
  isValidState, repairState, rotatePiece, canRotate, modeOf, isMode,
} from './logic.js';
import * as sound from './sound.js';

// ---------- colours ----------
// Index 0 is unused (empty cell). Indexes 1–7 match COLOR_COUNT in logic.js.
// Bold, flat primaries: red, blue, yellow, green, orange, purple, cyan.
const COLORS = [null, '#ff1f2d', '#1f6bff', '#ffe100', '#00c43a', '#ff7a00', '#a426ff', '#00d2ff'];
// A block's bevel shades, worked out from its colour.
const shadesOf = (c) => ({
  base: c,
  top: mix(c, '#ffffff', 0.5),
  left: mix(c, '#ffffff', 0.18),
  right: mix(c, '#000000', 0.16),
  bottom: mix(c, '#000000', 0.34),
  edge: mix(c, '#000000', 0.62),
});
const SHADES = COLORS.map((c) => (c ? shadesOf(c) : null));
const PANEL = '#123a8c';
const PANEL_EDGE = '#0a2260';
const EMPTY_CELL = '#1f4fae';
const FONT = 'system-ui, -apple-system, "Helvetica Neue", "Segoe UI", sans-serif';

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const m = (s) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return `rgb(${m(16)}, ${m(8)}, ${m(0)})`;
}

// ---------- storage ----------
// Each mode keeps its own saved game and best score, so switching mode never
// loses a game. Classic uses the keys from before there were modes, so games
// and best scores saved then carry on.
// Spin's keys move on each time Spin's deals get harder (v2 for bigger pieces,
// v3 for trays where order matters, both 2026-12-05): scores from easier
// deals aren't comparable, so Spin starts afresh.
const STORE = {
  classic: { game: 'blockpop.game.v1', best: 'blockpop.best' },
  spin: { game: 'blockpop.spin.game.v3', best: 'blockpop.spin.best.v3' },
};
const MODE_KEY = 'blockpop.mode'; // the mode played last
try {
  for (const key of ['blockpop.spin.game.v1', 'blockpop.spin.best', 'blockpop.spin.game.v2', 'blockpop.spin.best.v2']) {
    localStorage.removeItem(key);
  }
} catch { /* storage unavailable: nothing to tidy */ }

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode or full: play on without saving */ }
}

function loadBest(mode) {
  const n = Number(storageGet(STORE[mode].best));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// A finished game stays saved (with gameOver set) until a new game starts,
// so the final score is shown even if the app is closed straight away.
function loadGame(mode) {
  const best = loadBest(mode);
  let game = null;
  try {
    const saved = JSON.parse(storageGet(STORE[mode].game));
    // A saved tray may hold a shape a later version removed: deal a fresh
    // tray (repairState refills an empty one) rather than lose the game.
    if (saved && Array.isArray(saved.tray) && saved.tray.some((t) => t && !SHAPES[t.shape])) {
      saved.tray = saved.tray.map(() => null);
    }
    if (isValidState(saved) && modeOf(saved) === mode) {
      game = repairState({ ...saved, mode, best: Math.max(best, saved.best ?? 0) });
    }
  } catch { /* fall through to a new game */ }
  game ??= newGame(Math.random, best, mode);
  game.startBest ??= game.best; // to spot a new best score at game over
  return game;
}

function saveGame() {
  const keys = STORE[modeOf(state)];
  storageSet(keys.best, String(state.best));
  storageSet(keys.game, JSON.stringify(state));
}

// ---------- state ----------
const lastMode = storageGet(MODE_KEY);
let state = loadGame(isMode(lastMode) ? lastMode : DEFAULT_MODE);
let shownScore = state.score;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const scoreEl = el('score');
const bestEl = el('best');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let L = null; // layout, in CSS pixels
let drag = null; // { index, x, y, lift, start, target: {row, col} | null }
// Spin mode: a finger down on a tray piece that may yet be a tap (turn the
// piece) or a drag. { index, x, y, pointerId, pointerType }
let press = null;
let turns = [null, null, null]; // Spin mode: each tray slot's turn animation
let nudges = [null, null, null]; // each tray slot's "no" shake
let fills = [null, null, null]; // each tray slot's piece, and whether it's filling in or hollowing out
let animations = [];
let trayBornAt = performance.now();
let gameOverTimer = 0;

// ---------- layout ----------
function layout() {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, rect.width);
  let h = Math.max(1, rect.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const gutter = 16;
  // The update banner and the "Add to Home Screen" tip are fixed over the
  // bottom of the screen; keep the tray clear of whichever is showing.
  let reserve = 0;
  for (const id of ['update', 'install']) {
    const banner = document.getElementById(id);
    if (banner && !banner.hidden) reserve = Math.max(reserve, banner.offsetHeight + 16);
  }
  const fullH = h;
  h = Math.max(1, h - reserve);
  const minTop = 17; // the board panel's border, and a little space under the mode switch
  const minGap = 28; // between board and tray: room for the board panel's border
  const hintRoom = Math.round(tapHintSize(w) * 1.6); // under the tray, for "Tap anywhere to play"
  const cell = Math.floor(Math.min(
    (w - gutter * 2) / SIZE,
    (h * 0.66) / SIZE,
    // Short screens: a smaller board, so a tray 2.4 cells tall still fits.
    (h - minTop - minGap - hintRoom) / (SIZE + 2.4),
    64,
  ));
  const boardSize = cell * SIZE;
  const slotW = (w - gutter * 2) / 3;
  // Tray pieces are shown a bit smaller than on the board; extra-wide ones
  // shrink further to stay inside their slot (see trayCellFor).
  const trayCell = Math.min(cell * 0.62, slotW / 4.2);
  const gap = Math.max(minGap, cell * 0.55);
  const trayH = Math.min(Math.max(trayCell * 5.2, cell * 3), Math.max(cell * 2.4, h - minTop - boardSize - gap - hintRoom));
  const total = boardSize + gap + trayH;
  // A little above the middle, keeping the room under the tray.
  const top = Math.max(minTop, Math.min((h - total) * 0.45, h - total - hintRoom));
  L = {
    w, h: fullH, bottom: h, cell, boardSize, slotW, trayCell, trayH,
    boardX: Math.round((w - boardSize) / 2),
    boardY: Math.round(top),
    trayY: Math.round(top + boardSize + gap),
    gutter,
  };
}

// Text size of "Tap anywhere to play" (see drawTapHint).
function tapHintSize(w) {
  return Math.round(Math.min(22, Math.max(15, w * 0.05)));
}

function trayCellFor(shape) {
  return Math.min(L.trayCell, (L.slotW * 0.92) / shape.width, (L.trayH * 0.92) / shape.height);
}

function slotCenter(i) {
  return { x: L.gutter + L.slotW * (i + 0.5), y: L.trayY + L.trayH / 2 };
}

// ---------- drawing ----------
// Everything is square: no rounded corners anywhere.

// A square block with a thin dark outline and a four-sided bevel:
// a pale top edge, a slightly light left edge, a slightly dark right edge
// and a darker bottom edge, around a flat face in the block's own colour.
// `hollow` (0 to 1) opens a hole in the middle, which shows whatever is
// behind (in the tray, the page's blue), and fades the bevel out. At 1 the
// block is a flat frame in its own colour, a fifth of the block wide, with a
// thin dark line on both sides.
function bevelSquare(bx, by, bs, shade, hollow = 0) {
  const ow = Math.max(1, bs * 0.03);
  const x0 = bx + ow;
  const y0 = by + ow;
  const x1 = bx + bs - ow;
  const y1 = by + bs - ow;
  const inner = x1 - x0;
  const hole = inner * 0.6 * hollow;
  const rim = Math.min(ow, hole / 4); // the dark line round the hole
  // Fills a square centred on the block, leaving out the hole and `edge` around it.
  const square = (color, x, y, size, edge) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    if (hole > 0) {
      const h = hole + edge * 2;
      ctx.rect(bx + (bs - h) / 2, by + (bs - h) / 2, h, h);
    }
    ctx.fill('evenodd');
  };
  square(shade.edge, bx, by, bs, 0);
  if (hollow < 1) {
    const b = inner * 0.11;
    const side = (color, pts) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.closePath();
      ctx.fill();
    };
    side(shade.top, [x0, y0, x1, y0, x1 - b, y0 + b, x0 + b, y0 + b]);
    side(shade.bottom, [x0, y1, x1, y1, x1 - b, y1 - b, x0 + b, y1 - b]);
    side(shade.left, [x0, y0, x0 + b, y0 + b, x0 + b, y1 - b, x0, y1]);
    side(shade.right, [x1, y0, x1, y1, x1 - b, y1 - b, x1 - b, y0 + b]);
    square(shade.base, x0 + b, y0 + b, inner - b * 2, rim);
  }
  if (hollow > 0) {
    // The flat frame, drawn over the bevel more strongly the more hollow it is.
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * hollow;
    square(shade.base, x0, y0, inner, rim);
    ctx.globalAlpha = alpha;
  }
}

function drawBlock(x, y, size, color, alpha = 1, scale = 1, rot = 0, hollow = 0) {
  const shade = SHADES[color];
  if (!shade || scale <= 0 || alpha <= 0) return;
  const s = size * scale;
  const pad = s * 0.03;
  const bs = s - pad * 2;
  ctx.globalAlpha = Math.min(1, alpha);
  if (rot) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(rot);
    bevelSquare(-bs / 2, -bs / 2, bs, shade, hollow);
    ctx.restore();
  } else {
    bevelSquare(x + (size - s) / 2 + pad, y + (size - s) / 2 + pad, bs, shade, hollow);
  }
  ctx.globalAlpha = 1;
}

// Draws a whole piece, optionally tilted around its centre.
function drawShape(shape, color, x, y, cellSize, alpha = 1, scale = 1, rot = 0, hollow = 0) {
  if (rot) {
    const cx = x + (shape.width * cellSize) / 2;
    const cy = y + (shape.height * cellSize) / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.translate(-cx, -cy);
  }
  for (const [r, c] of shape.cells) drawBlock(x + c * cellSize, y + r * cellSize, cellSize, color, alpha, scale, 0, hollow);
  if (rot) ctx.restore();
}

// A dark blue panel with a darker blue outline. No drop shadow.
function drawPanel(x, y, w, h) {
  ctx.fillStyle = PANEL_EDGE;
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, h);
}

function drawBoard(now) {
  const { boardX: bx, boardY: by, cell, boardSize } = L;
  drawPanel(bx - 8, by - 8, boardSize + 16, boardSize + 16);

  // Work out the drag preview first so filled cells can be recoloured.
  let ghost = null;
  let clearSet = null;
  if (drag && drag.target) {
    const item = state.tray[drag.index];
    const shape = SHAPES[item.shape];
    ghost = { shape, color: item.color, ...drag.target };
    const { rows, cols } = linesCompletedBy(state.board, shape, drag.target.row, drag.target.col);
    if (rows.length || cols.length) {
      clearSet = new Set();
      for (const r of rows) for (let c = 0; c < SIZE; c++) clearSet.add(r * SIZE + c);
      for (const c of cols) for (let r = 0; r < SIZE; r++) clearSet.add(r * SIZE + c);
    }
  }

  const placing = new Map(); // cell index -> slam scale, for just-placed blocks
  for (const a of animations) {
    if (a.type !== 'place') continue;
    const t = Math.min(1, (now - a.start) / a.duration);
    const scale = 1.22 - 0.22 * easeOutBack(t);
    for (const i of a.cells) placing.set(i, scale);
  }

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const x = bx + c * cell;
      const y = by + r * cell;
      const i = r * SIZE + c;
      const v = state.board[i];
      if (v === 0) {
        ctx.fillStyle = EMPTY_CELL;
        ctx.fillRect(x + cell * 0.05, y + cell * 0.05, cell * 0.9, cell * 0.9);
      } else {
        const color = clearSet && clearSet.has(i) ? ghost.color : v;
        drawBlock(x, y, cell, color, 1, placing.get(i) ?? 1);
      }
    }
  }

  if (ghost) {
    for (const [r, c] of ghost.shape.cells) {
      const i = (ghost.row + r) * SIZE + ghost.col + c;
      const strong = clearSet && clearSet.has(i);
      drawBlock(bx + (ghost.col + c) * cell, by + (ghost.row + r) * cell, cell, ghost.color, strong ? 0.9 : 0.4);
    }
    if (clearSet) {
      // fast flicker over the lines that will pop
      const pulse = 0.18 + 0.16 * Math.sin(now / 70);
      ctx.fillStyle = `rgba(255,255,255,${pulse})`;
      for (const i of clearSet) {
        const r = Math.floor(i / SIZE);
        const c = i % SIZE;
        ctx.fillRect(bx + c * cell + cell * 0.03, by + r * cell + cell * 0.03, cell * 0.94, cell * 0.94);
      }
    }
  }
}

function drawTray(now) {
  const status = trayStatus(state);
  const born = reduceMotion ? 1 : Math.min(1, (now - trayBornAt) / 380);
  state.tray.forEach((item, i) => {
    if (!item || (drag && drag.index === i)) return;
    const shape = SHAPES[item.shape];
    const { x: slotX, y } = slotCenter(i);
    let cs = trayCellFor(shape);
    let turn = 0;
    if (turns[i]) {
      const pose = turnPose(turns[i], shape, now);
      if (pose.done) turns[i] = null;
      else ({ cs, angle: turn } = pose);
    }
    if (press && press.index === i) cs *= PRESSED;
    const raw = Math.max(0, Math.min(1, born * 1.35 - i * 0.17));
    const appear = easeOutBack(raw);
    if (appear <= 0) return;
    const wobble = nudgePose(i, cs, now);
    const x = slotX + wobble.dx;
    const ox = x - (shape.width * cs) / 2;
    const oy = y - (shape.height * cs) / 2;
    // New pieces spin in, alternating direction.
    const spin = (1 - raw) * (i % 2 ? 1 : -1) * 1.2;
    // Hollow: it can't go on the board as it is. It fills in once it can.
    const hollow = hollowness(i, item, status[i] !== 'fits', now);
    drawShape(shape, item.color, ox, oy, cs, wobble.alpha, appear, spin + turn, hollow);
  });
}

// ---------- hollow pieces ----------
// A tray piece that can't go on the board as it is is drawn hollow. When that
// changes (a clear makes room, a move fills its last spot, or in Spin a turn
// makes it fit) it quickly fills in or hollows out.
const FILL_MS = 240;

// How hollow to draw tray piece `item` in slot `index`: 0 solid, 1 hollow.
function hollowness(index, item, stuck, now) {
  const want = stuck ? 1 : 0;
  const f = fills[index];
  if (!f || f.item !== item) {
    // A new piece starts out as it should be: there's no change to show.
    fills[index] = { item, from: want, to: want, start: 0 };
    return want;
  }
  if (f.to !== want) fills[index] = { item, from: fillLevel(f, now), to: want, start: now };
  return fillLevel(fills[index], now);
}

function fillLevel(f, now) {
  const t = reduceMotion ? 1 : Math.min(1, (now - f.start) / FILL_MS);
  return f.from + (f.to - f.from) * easeOutCubic(t);
}

const filling = (now) => fills.some((f) => f && now - f.start < FILL_MS);

// ---------- "no" shake ----------
// A tray piece that can't be picked up (it doesn't fit as it is), or a square
// tapped in Spin (it looks the same turned), shakes its head.
const NUDGE_MS = 380;

function nudge(index) {
  nudges[index] = { start: performance.now() };
  sound.play('nope');
  requestRender();
}

function nudgePose(index, cs, now) {
  const n = nudges[index];
  const t = n ? Math.max(0, (now - n.start) / NUDGE_MS) : 1;
  if (t >= 1) {
    nudges[index] = null;
    return { dx: 0, alpha: 1 };
  }
  // Reduce Motion: a quick dip in brightness instead of a shake.
  if (reduceMotion) return { dx: 0, alpha: 1 - 0.6 * Math.sin(t * Math.PI) };
  return { dx: cs * 0.3 * Math.sin(t * Math.PI * 6) * (1 - t), alpha: 1 };
}

const nudging = (now) => nudges.some((n) => n && now - n.start < NUDGE_MS);

// ---------- turning pieces (Spin mode) ----------
const TURN_MS = 220;
const PRESSED = 0.9; // a pressed tray piece shrinks a little, like a button

// How far a tray piece has got with its turn: the angle still to go (it is
// drawn turned back by that much) and its cell size, which changes when a
// long piece turns between lying down and standing up.
function turnPose(turn, shape, now) {
  const t = (now - turn.start) / TURN_MS;
  if (t >= 1) return { done: true, angle: 0, cs: trayCellFor(shape) };
  const e = easeOutBack(t);
  return { done: false, angle: turn.from * (1 - e), cs: turn.fromCs + (trayCellFor(shape) - turn.fromCs) * e };
}

const turning = (now) => turns.some((t) => t && now - t.start < TURN_MS);

// Turns tray piece `index` a quarter turn clockwise. `scale` is how big it
// was drawn just before (smaller if a finger was pressing it).
function turnPiece(index, scale = 1) {
  const item = state.tray[index];
  if (!item) return;
  // A square looks the same turned, so it doesn't turn: it shakes instead.
  if (!turnable(SHAPES[item.shape])) {
    nudge(index);
    return;
  }
  const now = performance.now();
  const before = SHAPES[item.shape];
  const pose = turns[index] ? turnPose(turns[index], before, now) : { angle: 0, cs: trayCellFor(before) };
  if (!rotatePiece(state, index)) return;
  // The turned piece starts drawn a quarter turn back (plus whatever was left
  // of a turn still going), so it looks like the old one, then swings round.
  turns[index] = reduceMotion ? null : { start: now, from: pose.angle - Math.PI / 2, fromCs: pose.cs * scale };
  sound.play('turn');
  saveGame();
  requestRender();
}

function drawDragged(now) {
  if (!drag) return;
  const item = state.tray[drag.index];
  const shape = SHAPES[item.shape];
  const { x, y, cs } = dragGeometry(shape, now);
  // Hard drop shadow, then the piece, tilted a little in the direction of travel.
  const off = cs * 0.22;
  ctx.save();
  const cx = x + (shape.width * cs) / 2;
  const cy = y + (shape.height * cs) / 2;
  ctx.translate(cx, cy);
  ctx.rotate(drag.tilt);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (const [r, c] of shape.cells) ctx.fillRect(x + c * cs + off, y + r * cs + off, cs, cs);
  ctx.restore();
  drawShape(shape, item.color, x, y, cs, drag.target ? 1 : 0.9, 1, drag.tilt);
}

// Where the dragged piece is drawn: above the finger so the finger doesn't
// hide it. For the first moment it grows from tray size and rises.
// `cx`/`cy` is its centre, which is also what picks the landing cell.
function dragGeometry(shape, now) {
  const t = reduceMotion ? 1 : Math.min(1, (now - drag.start) / 110);
  const small = trayCellFor(shape);
  const cs = small + (L.cell - small) * t;
  const cx = drag.x;
  const cy = drag.y - drag.lift * t - (shape.height * cs) / 2;
  return { t, cs, cx, cy, x: cx - (shape.width * cs) / 2, y: cy - (shape.height * cs) / 2 };
}

const GRAVITY = 1500; // px/s², for flying blocks and confetti

function drawEffects(now, layer) {
  const keep = [];
  for (const a of animations) {
    const t = (now - a.start) / a.duration;
    if (t >= 1) continue;
    keep.push(a);
    if ((a.type === 'flash') !== (layer === 'top')) continue;
    if (t < 0) {
      // Cleared blocks are already gone from the board; hold them in place
      // until their turn to pop so they don't blink out early.
      if (a.type === 'clear') drawBlock(a.x, a.y, L.cell, a.color);
      continue;
    }
    const sec = (now - a.start) / 1000;
    if (a.type === 'clear') {
      const flashFor = 0.1;
      if (t < flashFor) {
        // Swell up and flash white...
        const k = t / flashFor;
        const swell = reduceMotion ? 1 : 1 + 0.25 * k;
        drawBlock(a.x, a.y, L.cell, a.color, 1, swell);
        ctx.fillStyle = `rgba(255,255,255,${0.9 * k})`;
        const s = L.cell * swell;
        ctx.fillRect(a.x + (L.cell - s) / 2, a.y + (L.cell - s) / 2, s, s);
      } else {
        // ...then get blasted off the board, tumbling, under gravity.
        const k = (t - flashFor) / (1 - flashFor);
        const ft = sec - flashFor * (a.duration / 1000);
        const x = a.x + a.vx * ft;
        if (reduceMotion) {
          // Reduce Motion: no falling or shrinking, just fade out in place.
          drawBlock(a.x, a.y, L.cell, a.color, 1 - k);
        } else {
          const y = a.y + a.vy * ft + GRAVITY * ft * ft;
          drawBlock(x, y, L.cell, a.color, 1 - k * k, 1.25 - 0.6 * k, a.spin * ft);
        }
      }
    } else if (a.type === 'beam') {
      // A laser bar along the cleared line that blasts wider and fades.
      const e = easeOutCubic(t);
      const thick = L.cell * (0.4 + 1.6 * e);
      const core = L.cell * 0.9 * (1 - t);
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = SHADES[a.color].base;
      const mid = a.pos + L.cell / 2;
      if (a.row) {
        ctx.fillRect(-L.w, mid - thick / 2, L.w * 3, thick);
        ctx.fillStyle = '#fff';
        ctx.fillRect(-L.w, mid - core / 2, L.w * 3, core);
      } else {
        ctx.fillRect(mid - thick / 2, -L.h, thick, L.h * 3);
        ctx.fillStyle = '#fff';
        ctx.fillRect(mid - core / 2, -L.h, core, L.h * 3);
      }
      ctx.globalAlpha = 1;
    } else if (a.type === 'ring') {
      // Square shockwave spinning out from where the piece landed.
      const e = easeOutCubic(t);
      const size = L.cell * 0.8 + a.reach * e;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot + t * 1.2);
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = a.stroke;
      ctx.lineWidth = Math.max(1, L.cell * 0.35 * (1 - t));
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (a.type === 'spark') {
      const x = a.x + a.vx * sec;
      const y = a.y + a.vy * sec + GRAVITY * 0.7 * sec * sec;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a.spin * sec);
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = COLORS[a.color];
      // Flip through a confetti flutter by squashing one side.
      const w = a.size;
      const h = a.size * 0.55 * Math.abs(Math.cos(sec * a.flutter));
      ctx.fillRect(-w / 2, -h / 2, w, Math.max(1, h));
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (a.type === 'text') {
      drawText(a, t);
    } else if (a.type === 'flash') {
      ctx.globalAlpha = a.strength * (1 - t) ** 2;
      ctx.fillStyle = a.fill;
      ctx.fillRect(0, 0, L.w, L.h);
      ctx.globalAlpha = 1;
    }
  }
  if (layer === 'top') animations = keep;
}

// Words slam in big and tilted, with a thick black outline, then drift up.
function drawText(a, t) {
  const slam = Math.min(1, t / 0.16);
  const scale = a.slam ? 2.6 - 1.6 * easeOutBack(slam) : 0.6 + 0.4 * easeOutBack(slam);
  const rise = easeOutCubic(t) * L.cell * (a.slam ? 0.5 : 1.2);
  const size = Math.max(8, Math.round(a.size * scale));
  ctx.save();
  ctx.translate(a.x, a.y - rise);
  ctx.rotate(a.rot || 0);
  ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : Math.min(1, slam * 2);
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'miter';
  // Square corners stay sharp, but very sharp ones (some fonts have them)
  // don't grow long spikes.
  ctx.miterLimit = 2.5;
  ctx.lineWidth = Math.max(4, size * 0.16);
  ctx.strokeStyle = '#000';
  ctx.strokeText(a.text, 0, 0);
  ctx.fillStyle = a.fill || '#fff';
  ctx.fillText(a.text, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 1;
}

// "Tap anywhere to play", in the empty space under the tray, while the game
// is waiting for the tap iPhone needs before it lets the sound start. Pieces
// can't be picked up until then.
let tapHint = false;
function drawTapHint() {
  if (!tapHint) return;
  const top = L.trayY + L.trayH;
  const size = tapHintSize(L.w);
  const y = Math.min((top + L.bottom) / 2, L.bottom - size * 0.8);
  ctx.save();
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText('TAP ANYWHERE TO PLAY', L.w / 2, y);
  ctx.restore();
}

// ---------- screen shake ----------
let shake = null; // { start, duration, mag }
const hudEl = document.getElementById('hud');

function startShake(mag, duration) {
  if (reduceMotion) return;
  const now = performance.now();
  // A bigger shake replaces a fading one; a smaller one doesn't cut it short.
  if (shake) {
    const left = shake.mag * (1 - Math.min(1, (now - shake.start) / shake.duration)) ** 2;
    if (left > mag) return;
  }
  shake = { start: now, duration, mag };
}

function shakeOffset(now) {
  if (!shake) return null;
  const t = (now - shake.start) / shake.duration;
  if (t >= 1) {
    shake = null;
    hudEl.style.transform = '';
    return null;
  }
  const amp = shake.mag * (1 - t) ** 2;
  const x = amp * (Math.sin(now * 0.11) * 0.6 + (Math.random() - 0.5) * 0.9);
  const y = amp * (Math.cos(now * 0.13) * 0.6 + (Math.random() - 0.5) * 0.9);
  const rot = amp * 0.0018 * Math.sin(now * 0.09);
  hudEl.style.transform = `translate(${(x * 0.7).toFixed(1)}px, ${(y * 0.7).toFixed(1)}px) rotate(${rot.toFixed(4)}rad)`;
  return { x, y, rot };
}

function draw(now) {
  ctx.clearRect(0, 0, L.w, L.h);
  const s = shakeOffset(now);
  ctx.save();
  if (s) {
    const cx = L.boardX + L.boardSize / 2;
    const cy = L.boardY + L.boardSize / 2;
    ctx.translate(cx + s.x, cy + s.y);
    ctx.rotate(s.rot);
    ctx.translate(-cx, -cy);
  }
  drawBoard(now);
  drawTray(now);
  drawEffects(now, 'world');
  ctx.restore();
  drawTapHint();
  drawEffects(now, 'top');
  drawDragged(now);
}

// ---------- easing ----------
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeOutBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

// ---------- render loop (only runs while something is moving) ----------
let rafId = 0;
function requestRender() {
  if (!rafId) rafId = requestAnimationFrame(frame);
}
function frame(now) {
  rafId = 0;
  if (shownScore !== state.score) {
    const diff = state.score - shownScore;
    shownScore += Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * 0.12));
    if (Math.sign(state.score - shownScore) !== Math.sign(diff)) shownScore = state.score;
  }
  updateHud();
  if (drag) {
    updateTarget(now); // the piece is still growing/rising early in a drag
    // Lean the piece into the direction it's moving, settling back when still.
    const lean = reduceMotion ? 0 : Math.max(-0.2, Math.min(0.2, drag.vx * 0.012));
    drag.tilt += (lean - drag.tilt) * 0.25;
    drag.vx *= 0.75;
  }
  draw(now);
  const trayAnimating = now - trayBornAt < 700 || turning(now) || nudging(now) || filling(now);
  if (animations.length || drag || shake || trayAnimating || shownScore !== state.score) requestRender();
}

function updateHud() {
  const text = String(shownScore);
  if (scoreEl.textContent !== text) {
    scoreEl.textContent = text;
    scoreEl.classList.toggle('long', text.length === 5);
    scoreEl.classList.toggle('longer', text.length >= 6);
  }
  bestEl.textContent = String(state.best);
}

// ---------- input ----------
function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function trayIndexAt(x, y) {
  if (y < L.trayY - L.cell * 0.5) return -1;
  return Math.max(0, Math.min(2, Math.floor((x - L.gutter) / L.slotW)));
}

function updateTarget(now = performance.now()) {
  const item = state.tray[drag.index];
  const shape = SHAPES[item.shape];
  const { cx, cy } = dragGeometry(shape, now);
  const col = Math.round((cx - (shape.width * L.cell) / 2 - L.boardX) / L.cell);
  const row = Math.round((cy - (shape.height * L.cell) / 2 - L.boardY) / L.cell);
  drag.target = canPlace(state.board, shape, row, col) ? { row, col } : null;
}

const overlayOpen = () => !el('gameover').hidden || !el('confirm').hidden;

// How far (px) a finger can wobble on a piece and still count as a tap.
const TAP_SLOP = 10;

canvas.addEventListener('pointerdown', (e) => {
  // While "Tap anywhere to play" shows, pieces stay put until that first tap.
  if (drag || press || tapHint || state.gameOver || !e.isPrimary || overlayOpen()) return;
  const { x, y } = pointerPos(e);
  const index = trayIndexAt(x, y);
  if (index < 0 || !state.tray[index]) return;
  e.preventDefault();
  const finger = { index, x, y, pointerId: e.pointerId, pointerType: e.pointerType };
  const spin = canRotate(state);
  // Classic: a piece that doesn't fit stays put and shakes its head.
  if (!spin && trayStatus(state)[index] !== 'fits') {
    nudge(index);
    return;
  }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  if (spin) {
    // Spin: a tap turns the piece, so it only lifts once the finger moves.
    press = finger;
    requestRender();
  } else {
    startDrag(finger);
  }
});

function startDrag({ index, x, y, pointerId, pointerType }) {
  // Fingers cover what they touch, so lift the piece above a finger. A mouse
  // pointer is precise enough to drag the piece from just above it.
  const lift = pointerType === 'mouse' ? L.cell * 0.25 : L.cell * 1.4;
  drag = { index, x, y, lift, start: performance.now(), target: null, pointerId, vx: 0, tilt: 0 };
  sound.play('pickup');
  updateTarget();
  requestRender();
}

canvas.addEventListener('pointermove', (e) => {
  if (press && e.pointerId === press.pointerId) {
    e.preventDefault();
    const { x, y } = pointerPos(e);
    if (Math.hypot(x - press.x, y - press.y) < TAP_SLOP) return;
    // Moved too far for a tap: pick the piece up, if it fits as it is.
    const finger = { ...press, x, y };
    press = null;
    if (trayStatus(state)[finger.index] === 'fits') {
      startDrag(finger);
    } else {
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      nudge(finger.index);
    }
    return;
  }
  if (!drag || e.pointerId !== drag.pointerId) return;
  e.preventDefault();
  const { x, y } = pointerPos(e);
  drag.vx = drag.vx * 0.5 + (x - drag.x);
  drag.x = x;
  drag.y = y;
  updateTarget();
  requestRender();
});

function endDrag(e, cancelled) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (!cancelled) {
    // Land where the finger actually lifted, not where the last move event was.
    const { x, y } = pointerPos(e);
    drag.x = x;
    drag.y = y;
    updateTarget();
  }
  const { index, target } = drag;
  drag = null;
  if (!cancelled && target && !overlayOpen()) commitMove(index, target.row, target.col);
  else if (!cancelled) sound.play('putBack');
  requestRender();
}
// Spin: the finger lifted without dragging, so the piece turns.
function endPress(e, cancelled) {
  if (!press || e.pointerId !== press.pointerId) return false;
  const { index } = press;
  press = null;
  if (!cancelled && !overlayOpen()) turnPiece(index, PRESSED);
  requestRender();
  return true;
}

canvas.addEventListener('pointerup', (e) => endPress(e, false) || endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endPress(e, true) || endDrag(e, true));

// Lets go of any piece being dragged or pressed, e.g. when a dialog opens.
function dropPiece() {
  const held = drag || press;
  if (held) {
    try { canvas.releasePointerCapture(held.pointerId); } catch { /* ignore */ }
  }
  drag = null;
  press = null;
}

// Stop iOS pinch-zoom and double-tap zoom getting in the way of play.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- moves ----------
const ONE_LINE = ['POP!', 'BAM!', 'WOW!', 'BOOM!'];
const CHEERS = ['', '', 'GREAT!', 'AMAZING!', 'INCREDIBLE!', 'UNREAL!'];
const TEXT_FILLS = ['#ffe100', '#00d2ff', '#ff1f2d', '#00c43a'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomColor = () => 1 + Math.floor(Math.random() * (COLORS.length - 1));

function bumpScore() {
  if (reduceMotion) return;
  scoreEl.classList.remove('bump');
  void scoreEl.offsetWidth; // restart the CSS animation
  scoreEl.classList.add('bump');
}

function commitMove(index, row, col) {
  const move = playMove(state, index, row, col);
  if (!move) return;
  const now = performance.now();
  const { cell, boardX, boardY } = L;

  animations.push({
    type: 'place',
    start: now,
    duration: 220,
    cells: move.shape.cells.map(([r, c]) => (row + r) * SIZE + col + c),
  });

  const cx = boardX + (col + move.shape.width / 2) * cell;
  const cy = boardY + (row + move.shape.height / 2) * cell;

  // Sounds, timed to match the animations below.
  sound.play('place', { blocks: move.shape.cells.length });
  if (move.lines > 0) sound.play('clear', { lines: move.lines, streak: move.streak }, 0.03);
  if (move.boardCleared) sound.play('allClear', null, 0.12);
  if (move.lines > 0 && move.streak >= 2) sound.play('combo', { streak: move.streak }, 0.22);
  if (move.dealt && !move.gameOver) sound.play('deal', null, move.lines > 0 ? 0.35 : 0.08);

  if (move.lines > 0) {
    const big = move.lines >= 2 || move.boardCleared;

    // Laser beams along every cleared line.
    for (const r of move.rows) animations.push({ type: 'beam', row: true, pos: boardY + r * cell, color: move.color, start: now, duration: 520 });
    for (const c of move.cols) animations.push({ type: 'beam', row: false, pos: boardX + c * cell, color: move.color, start: now, duration: 520 });

    // Screen flash and square shockwaves from where the piece landed.
    animations.push({ type: 'flash', fill: '#fff', strength: big ? 0.55 : 0.35, start: now, duration: big ? 320 : 220 });
    if (!reduceMotion) {
      const rings = Math.min(3, move.lines);
      for (let k = 0; k < rings; k++) {
        animations.push({
          type: 'ring', x: cx, y: cy, start: now + k * 90, duration: 600,
          reach: L.boardSize * (1.1 + 0.25 * k), rot: Math.PI / 4 + k * 0.4,
          stroke: k % 2 ? COLORS[move.color] : '#fff',
        });
      }
    }

    // Every cleared block swells, flashes white and gets blasted off the
    // board, rippling outwards from the placed piece. Confetti everywhere.
    const confetti = reduceMotion ? 0 : (move.cleared.length > 24 ? 2 : 3);
    for (const { r, c, color } of move.cleared) {
      const x = boardX + c * cell;
      const y = boardY + r * cell;
      const dx = x + cell / 2 - cx;
      const dy = y + cell / 2 - cy;
      const dist = Math.hypot(dx, dy) / cell;
      const delay = reduceMotion ? 0 : dist * 24;
      if (reduceMotion) {
        animations.push({ type: 'clear', start: now, duration: 300, x, y, color, vx: 0, vy: 0, spin: 0 });
        continue;
      }
      const away = dist > 0.01 ? dx / (dist * cell) : (Math.random() - 0.5);
      animations.push({
        type: 'clear', start: now + delay, duration: 900, x, y, color,
        vx: away * (160 + Math.random() * 160) + (Math.random() - 0.5) * 120,
        vy: -(380 + Math.random() * 320) + (dy / cell) * 20,
        spin: (Math.random() - 0.5) * 16,
      });
      for (let k = 0; k < confetti; k++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 200 + Math.random() * 380;
        animations.push({
          type: 'spark', start: now + delay, duration: 900 + Math.random() * 400,
          color: k === 0 ? color : randomColor(),
          x: x + cell / 2, y: y + cell / 2,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 380,
          size: cell * (0.22 + Math.random() * 0.18),
          spin: (Math.random() - 0.5) * 20,
          flutter: 6 + Math.random() * 10,
        });
      }
    }

    const mag = move.boardCleared ? 26 : [0, 10, 15, 19, 23][Math.min(move.lines, 4)];
    startShake(mag, 380 + 90 * Math.min(move.lines, 4));
    bumpScore();
  }

  const textX = Math.min(Math.max(cx, boardX + cell * 1.5), boardX + L.boardSize - cell * 1.5);
  animations.push({
    type: 'text', text: `+${move.points}`, x: textX, y: cy, start: now, duration: 900,
    size: cell * (move.lines ? 0.85 : 0.7), rot: move.lines ? (Math.random() - 0.5) * 0.3 : 0,
  });

  const midX = boardX + L.boardSize / 2;
  const midY = boardY + L.boardSize / 2;
  let headline = null;
  if (move.boardCleared) headline = 'ALL CLEAR!';
  else if (move.lines === 1) headline = pick(ONE_LINE);
  else if (move.lines >= 2) headline = CHEERS[Math.min(move.lines, CHEERS.length - 1)];
  if (headline) {
    animations.push({
      type: 'text', text: headline, fill: pick(TEXT_FILLS), slam: !reduceMotion,
      x: midX, y: midY - cell * 0.6, start: now + 60, duration: 1300,
      size: cell * (move.lines >= 2 || move.boardCleared ? 1.2 : 1.0), rot: (Math.random() < 0.5 ? -1 : 1) * 0.12,
    });
  }
  if (move.lines > 0 && move.streak >= 2) {
    animations.push({
      type: 'text', text: `COMBO x${move.streak}`, fill: '#ff1f2d', slam: !reduceMotion,
      x: midX, y: midY + cell * 0.8, start: now + 220, duration: 1300, size: cell * 0.85, rot: 0.08,
    });
  }

  turns[index] = null;
  nudges[index] = null;
  if (move.dealt) {
    trayBornAt = now;
    turns = [null, null, null];
    nudges = [null, null, null];
    fills = [null, null, null];
  }
  saveGame();

  if (move.gameOver) {
    clearTimeout(gameOverTimer);
    gameOverTimer = setTimeout(endGame, 1100);
  }
  requestRender();
}

// ---------- overlays ----------
function showGameOver() {
  el('final-score').textContent = String(state.score);
  el('final-best').textContent = String(state.best);
  const newBest = state.score > 0 && state.score > (state.startBest ?? state.best);
  el('new-best').hidden = !newBest;
  el('gameover').hidden = false;
}

// The sound only plays when the game ends during play, not when a finished
// game is shown again on launch.
function endGame() {
  const newBest = state.score > 0 && state.score > (state.startBest ?? state.best);
  sound.play('gameOver');
  if (newBest) sound.play('newBest', null, 1.5);
  showGameOver();
}

function startNewGame() {
  clearTimeout(gameOverTimer);
  state = newGame(Math.random, state.best, modeOf(state));
  state.startBest = state.best; // to spot a new best score at game over
  resetScreen();
  saveGame();
  sound.play('deal');
  requestRender();
}

// Clears everything on screen left over from the game before.
function resetScreen() {
  shownScore = state.score;
  animations = [];
  shake = null;
  hudEl.style.transform = '';
  dropPiece();
  turns = [null, null, null];
  nudges = [null, null, null];
  fills = [null, null, null];
  trayBornAt = performance.now();
  el('gameover').hidden = true;
  el('confirm').hidden = true;
}

el('play-again').addEventListener('click', startNewGame);
el('restart').addEventListener('click', () => {
  if (state.gameOver || state.score === 0) {
    startNewGame();
  } else {
    // Drop any piece being dragged so it can't land behind the dialog.
    dropPiece();
    el('confirm').hidden = false;
    requestRender();
  }
});
el('confirm-yes').addEventListener('click', startNewGame);
el('confirm-no').addEventListener('click', () => { el('confirm').hidden = true; });

// ---------- modes ----------
// Classic | Spin, under the score. Each mode has its own saved game, so
// switching puts that game away and picks up the other mode's where it was.
const modeButtons = [...document.querySelectorAll('#modes button')];
function showMode() {
  for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === modeOf(state)));
}

// Returns false if it didn't switch.
function switchMode(mode) {
  // A game that has just ended shows its score first (that card then covers
  // the switch until a new game starts).
  if (!isMode(mode) || mode === modeOf(state) || state.gameOver) return false;
  saveGame();
  state = loadGame(mode);
  if (state.gameOver) {
    // Its end was already shown when it finished: start that mode afresh.
    state = newGame(Math.random, state.best, mode);
    state.startBest = state.best;
  }
  storageSet(MODE_KEY, mode);
  resetScreen();
  saveGame();
  showMode();
  announceMode(mode);
  sound.play('deal');
  requestRender();
  return true;
}

// The mode's name slams onto the board; Spin also says how to turn a piece.
function announceMode(mode) {
  const now = performance.now();
  const midX = L.boardX + L.boardSize / 2;
  const midY = L.boardY + L.boardSize / 2;
  const spin = mode === 'spin';
  animations.push({
    type: 'text', text: spin ? 'SPIN!' : 'CLASSIC!', fill: spin ? '#00d2ff' : '#ffe100', slam: !reduceMotion,
    x: midX, y: midY - L.cell * 0.5, start: now, duration: 1400, size: L.cell * 1.25, rot: -0.1,
  });
  if (spin) {
    animations.push({
      type: 'text', text: 'TAP A PIECE TO SPIN IT', x: midX, y: midY + L.cell * 1.2,
      start: now + 250, duration: 2600, size: L.cell * 0.5, rot: 0,
    });
  }
}

for (const b of modeButtons) {
  b.addEventListener('click', () => {
    if (!switchMode(b.dataset.mode)) sound.play('tap');
  });
}
showMode();

// ---------- sound ----------
// iOS only lets audio start when a finger lifts (or on a click or key press),
// not when it goes down, so every touch tries to wake the audio up.
for (const type of ['touchend', 'pointerup', 'click', 'keydown']) {
  document.addEventListener(type, () => sound.unlock(true), { capture: true, passive: true });
}
for (const type of ['touchstart', 'pointerdown']) {
  document.addEventListener(type, () => sound.unlock(false), { capture: true, passive: true });
}
const soundButton = el('sound');
function showSoundButton() {
  const muted = sound.isMuted();
  soundButton.classList.toggle('muted', muted);
  soundButton.setAttribute('aria-pressed', String(!muted));
  soundButton.setAttribute('aria-label', muted ? 'Sound off. Tap to turn on' : 'Sound on. Tap to turn off');
}
soundButton.addEventListener('click', () => {
  sound.setMuted(!sound.isMuted());
  showSoundButton();
});
showSoundButton();
for (const id of ['restart', 'confirm-no']) el(id).addEventListener('click', () => sound.play('tap'));

// iPhone only starts sound after a real tap, and dragging pieces doesn't
// count. So when sound is on but not playing (just opened, or iOS paused it
// while the app was in the background) a message under the tray asks for a
// tap. Any tap starts the sound (see unlock above) and clears the message.
function askForTapIfNeeded() {
  if (!sound.needsTap() || !el('gameover').hidden || !el('confirm').hidden) return;
  tapHint = true;
  requestRender();
}
document.addEventListener('click', () => {
  if (!tapHint) return;
  tapHint = false;
  requestRender();
}, { capture: true });
document.addEventListener('visibilitychange', () => {
  // Give iOS a moment to resume the sound by itself first.
  if (document.visibilityState === 'visible') setTimeout(askForTapIfNeeded, 600);
});

// ---------- start ----------
function relayout() {
  layout();
  // Effects hold pixel positions from the old layout; drop them rather than
  // draw them in the wrong place.
  animations = animations.filter((a) => a.type === 'place');
  requestRender();
}
window.addEventListener('resize', relayout);
window.addEventListener('orientationchange', () => setTimeout(relayout, 200));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveGame();
});

// ---------- "Add to Home Screen" tip ----------
// In a phone's browser tab (not the home-screen app) a tip at the bottom
// explains how to install the game. Hiding the tip is remembered.
//  - iPhone/iPad: a page can't install itself, so the tip gives the steps.
//  - Android: Chrome offers its own install prompt (beforeinstallprompt), so
//    the tip has an Install button that opens it. Browsers that don't offer
//    it (or not yet) get the menu steps instead.
const INSTALL_HINT_KEY = 'blockpop.installHint.hidden';
const ANDROID_PROMPT_WAIT_MS = 3000;
const installHint = el('install');
function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad asking for the desktop site
}
const isAndroid = /Android/.test(navigator.userAgent);
const hintHidden = () => storageGet(INSTALL_HINT_KEY) === '1';
const wantInstallHint = !isInstalled() && (isIOS() || isAndroid) && !hintHidden();
let installPrompt = null; // Chrome's deferred install prompt, once offered
// Android waits briefly before showing the tip, so Chrome has time to offer
// its install prompt and the tip doesn't change under the player's eyes.
let installHintReady = !isAndroid;

// The update banner takes the same spot and matters more, so it wins.
function showInstallHint() {
  const show = wantInstallHint && installHintReady && !hintHidden() && el('update').hidden;
  el('install-ios').hidden = !isIOS();
  el('install-android').hidden = !isAndroid || !!installPrompt;
  el('install-prompt').hidden = !installPrompt;
  el('install-button').hidden = !installPrompt;
  if (installHint.hidden !== !show) installHint.hidden = !show;
  relayout(); // the tip may have appeared, gone or changed height
}
function hideInstallHintForGood() {
  storageSet(INSTALL_HINT_KEY, '1');
  showInstallHint();
}
el('install-close').addEventListener('click', () => {
  sound.play('tap');
  hideInstallHintForGood();
});

if (wantInstallHint && isAndroid) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // Chrome shows our tip instead of its own small bar
    installPrompt = e;
    installHintReady = true;
    showInstallHint();
  });
  setTimeout(() => {
    if (installHintReady) return;
    installHintReady = true;
    showInstallHint();
  }, ANDROID_PROMPT_WAIT_MS);
}
el('install-button').addEventListener('click', async () => {
  const prompt = installPrompt;
  if (!prompt) return;
  sound.play('tap');
  installPrompt = null; // each prompt can only be shown once
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      hideInstallHintForGood();
      return;
    }
  } catch { /* the prompt couldn't open: fall back to the menu steps */ }
  showInstallHint();
});
window.addEventListener('appinstalled', hideInstallHintForGood);

showInstallHint();
relayout();
if (state.gameOver) showGameOver();
askForTapIfNeeded();

// Hook used by the automated browser tests.
window.blockPop = {
  get state() { return state; },
  get layout() { return L; },
  slotCenter: (i) => slotCenter(i),
  trayCell: (i) => trayCellFor(SHAPES[state.tray[i].shape]),
  newGame: startNewGame,
  get mode() { return modeOf(state); },
  setMode: switchMode,
  get press() { return press; },
  get status() { return trayStatus(state); },
  sounds: sound.played,
  get tapHint() { return tapHint; },
  isInstalled,
};

// ---------- offline + updates ----------
if ('serviceWorker' in navigator) {
  let reloading = false;
  let userAskedToUpdate = false;
  const updateButton = el('update');

  const readyText = updateButton.textContent;
  let updateTimer = 0;
  const offerUpdate = (reg) => {
    if (updateButton.hidden) {
      updateButton.hidden = false;
      showInstallHint();
      relayout();
    }
    updateButton.onclick = () => {
      // Ask whichever version is waiting *now*; an older one may have been replaced.
      const worker = reg.waiting;
      saveGame();
      if (!worker) {
        window.location.reload();
        return;
      }
      userAskedToUpdate = true;
      updateButton.textContent = 'Updating…';
      worker.postMessage({ type: 'SKIP_WAITING' });
      // If the switch doesn't happen, let the player try again.
      clearTimeout(updateTimer);
      updateTimer = setTimeout(() => {
        if (!reloading) updateButton.textContent = readyText;
      }, 5000);
    };
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!userAskedToUpdate || reloading) return;
    reloading = true;
    window.location.reload();
  });

  // Ask the phone to keep the game's saved files even when storage runs low.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(reg);
      });
    });
    // Home-screen apps can stay open for days; check for a new version
    // whenever the game comes back to the foreground, and every half hour.
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => { /* no offline support, the game still works online */ });
}
