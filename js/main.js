// Block Pop — screen, input and animation. Game rules live in logic.js.
import {
  SIZE, SHAPES, canPlace, linesCompletedBy, newGame, playMove, trayFits, isValidState, repairState,
} from './logic.js';

// ---------- colours ----------
// Index 0 is unused (empty cell). Indexes 1–7 match COLOR_COUNT in logic.js.
const COLORS = [null, '#ff5d73', '#ff9f43', '#ffd23f', '#4cd97b', '#3ec1f3', '#7c6cf2', '#ff7ad9'];
const SHADES = COLORS.map((c) => (c ? { base: c, dark: mix(c, '#2a1b5c', 0.28), light: mix(c, '#ffffff', 0.45) } : null));
const BOARD_BG = 'rgba(42, 26, 110, 0.32)';
const EMPTY_CELL = 'rgba(255, 255, 255, 0.13)';

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const m = (s) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return `rgb(${m(16)}, ${m(8)}, ${m(0)})`;
}

// ---------- storage ----------
const SAVE_KEY = 'blockpop.game.v1';
const BEST_KEY = 'blockpop.best';

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode or full: play on without saving */ }
}

function loadBest() {
  const n = Number(storageGet(BEST_KEY));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// A finished game stays saved (with gameOver set) until a new game starts,
// so the final score is shown even if the app is closed straight away.
function loadGame(best) {
  try {
    const saved = JSON.parse(storageGet(SAVE_KEY));
    if (isValidState(saved)) return repairState({ ...saved, best: Math.max(best, saved.best ?? 0) });
  } catch { /* fall through to a new game */ }
  return newGame(Math.random, best);
}

function saveGame() {
  storageSet(BEST_KEY, String(state.best));
  storageSet(SAVE_KEY, JSON.stringify(state));
}

// ---------- state ----------
let state = loadGame(loadBest());
state.startBest ??= state.best;
let shownScore = state.score;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const scoreEl = el('score');
const bestEl = el('best');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let L = null; // layout, in CSS pixels
let drag = null; // { index, x, y, lift, start, target: {row, col} | null }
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
  // The update banner is fixed over the bottom of the screen; keep the tray
  // clear of it while it is showing.
  const banner = document.getElementById('update');
  const reserve = banner && !banner.hidden ? banner.offsetHeight + 16 : 0;
  const fullH = h;
  h = Math.max(1, h - reserve);
  const cell = Math.floor(Math.min((w - gutter * 2) / SIZE, (h * 0.66) / SIZE, 64));
  const boardSize = cell * SIZE;
  const slotW = (w - gutter * 2) / 3;
  // Tray pieces are shown a bit smaller than on the board; extra-wide ones
  // shrink further to stay inside their slot (see trayCellFor).
  const trayCell = Math.min(cell * 0.62, slotW / 4.2);
  const trayH = Math.min(Math.max(trayCell * 5.2, cell * 3), Math.max(cell * 2.4, h - boardSize - 40));
  const gap = Math.max(16, cell * 0.45);
  const total = boardSize + gap + trayH;
  const top = Math.max(8, (h - total) * 0.45);
  L = {
    w, h: fullH, cell, boardSize, slotW, trayCell, trayH,
    boardX: Math.round((w - boardSize) / 2),
    boardY: Math.round(top),
    trayY: Math.round(top + boardSize + gap),
    gutter,
  };
}

function trayCellFor(shape) {
  return Math.min(L.trayCell, (L.slotW * 0.92) / shape.width, (L.trayH * 0.92) / shape.height);
}

function slotCenter(i) {
  return { x: L.gutter + L.slotW * (i + 0.5), y: L.trayY + L.trayH / 2 };
}

// ---------- drawing ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A rounded "candy" block: darker base, main colour on top, soft shine.
function drawBlock(x, y, size, color, alpha = 1, scale = 1) {
  const shade = SHADES[color];
  if (!shade || scale <= 0) return;
  const s = size * scale;
  const pad = s * 0.05;
  const bx = x + (size - s) / 2 + pad;
  const by = y + (size - s) / 2 + pad;
  const bs = s - pad * 2;
  const r = bs * 0.24;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = shade.dark;
  roundRect(bx, by, bs, bs, r);
  ctx.fill();
  ctx.fillStyle = shade.base;
  roundRect(bx, by, bs, bs * 0.88, r);
  ctx.fill();
  ctx.fillStyle = shade.light;
  ctx.globalAlpha = alpha * 0.7;
  roundRect(bx + bs * 0.16, by + bs * 0.12, bs * 0.34, bs * 0.16, bs * 0.08);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawShape(shape, color, x, y, cellSize, alpha = 1, scale = 1) {
  for (const [r, c] of shape.cells) drawBlock(x + c * cellSize, y + r * cellSize, cellSize, color, alpha, scale);
}

function drawBoard(now) {
  const { boardX: bx, boardY: by, cell, boardSize } = L;
  ctx.fillStyle = BOARD_BG;
  roundRect(bx - 8, by - 8, boardSize + 16, boardSize + 16, 18);
  ctx.fill();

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

  const placing = new Map(); // cell index -> pop scale, for just-placed blocks
  for (const a of animations) {
    if (a.type !== 'place') continue;
    const t = Math.min(1, (now - a.start) / 180);
    const scale = 0.8 + 0.2 * easeOutBack(t);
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
        roundRect(x + cell * 0.06, y + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.2);
        ctx.fill();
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
      drawBlock(bx + (ghost.col + c) * cell, by + (ghost.row + r) * cell, cell, ghost.color, strong ? 0.9 : 0.45);
    }
    if (clearSet) {
      // gentle pulse over the lines that will pop
      const pulse = 0.12 + 0.1 * Math.sin(now / 120);
      ctx.fillStyle = `rgba(255,255,255,${pulse})`;
      for (const i of clearSet) {
        const r = Math.floor(i / SIZE);
        const c = i % SIZE;
        roundRect(bx + c * cell + cell * 0.05, by + r * cell + cell * 0.05, cell * 0.9, cell * 0.9, cell * 0.22);
        ctx.fill();
      }
    }
  }
}

function drawTray(now) {
  const fits = trayFits(state);
  const born = reduceMotion ? 1 : Math.min(1, (now - trayBornAt) / 320);
  state.tray.forEach((item, i) => {
    if (!item || (drag && drag.index === i)) return;
    const shape = SHAPES[item.shape];
    const { x, y } = slotCenter(i);
    const cs = trayCellFor(shape);
    const appear = easeOutBack(Math.max(0, Math.min(1, born * 1.3 - i * 0.15)));
    if (appear <= 0) return;
    const ox = x - (shape.width * cs) / 2;
    const oy = y - (shape.height * cs) / 2;
    drawShape(shape, item.color, ox, oy, cs, fits[i] ? 1 : 0.3, appear);
  });
}

function drawDragged(now) {
  if (!drag) return;
  const item = state.tray[drag.index];
  const shape = SHAPES[item.shape];
  const { x, y, cs } = dragGeometry(shape, now);
  ctx.save();
  ctx.shadowColor = 'rgba(30, 15, 80, 0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  drawShape(shape, item.color, x, y, cs, drag.target ? 0.95 : 0.85);
  ctx.restore();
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

function drawEffects(now) {
  const keep = [];
  for (const a of animations) {
    const t = (now - a.start) / a.duration;
    if (t >= 1) continue;
    keep.push(a);
    if (t < 0) {
      // Cleared blocks are already gone from the board; hold them in place
      // until their turn to pop so they don't blink out early.
      if (a.type === 'clear') drawBlock(a.x, a.y, L.cell, a.color);
      continue;
    }
    if (a.type === 'clear') {
      const k = easeInBack(t);
      drawBlock(a.x, a.y, L.cell, a.color, 1 - t, 1 + 0.25 * Math.sin(t * Math.PI) - k);
      if (t < 0.35) {
        ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - t / 0.35)})`;
        roundRect(a.x + L.cell * 0.05, a.y + L.cell * 0.05, L.cell * 0.9, L.cell * 0.9, L.cell * 0.22);
        ctx.fill();
      }
    } else if (a.type === 'spark') {
      const sec = (now - a.start) / 1000;
      const x = a.x + a.vx * sec;
      const y = a.y + a.vy * sec + 900 * sec * sec;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = SHADES[a.color].light;
      const s = a.size * (1 - t * 0.5);
      roundRect(x - s / 2, y - s / 2, s, s, s * 0.3);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (a.type === 'text') {
      const rise = easeOutCubic(t) * L.cell * 1.2;
      const pop = Math.min(1, t * 6);
      ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      ctx.font = `900 ${Math.round(a.size * (0.6 + 0.4 * easeOutBack(pop)))}px ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, a.size * 0.18);
      ctx.strokeStyle = 'rgba(50, 30, 120, 0.85)';
      ctx.strokeText(a.text, a.x, a.y - rise);
      ctx.fillStyle = a.fill || '#fff';
      ctx.fillText(a.text, a.x, a.y - rise);
      ctx.globalAlpha = 1;
    }
  }
  animations = keep;
}

function draw(now) {
  ctx.clearRect(0, 0, L.w, L.h);
  drawBoard(now);
  drawTray(now);
  drawEffects(now);
  drawDragged(now);
}

// ---------- easing ----------
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeOutBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const easeInBack = (t) => 2.2 * t ** 3 - 1.2 * t ** 2;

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
  if (drag) updateTarget(now); // the piece is still growing/rising early in a drag
  draw(now);
  const trayAnimating = now - trayBornAt < 600;
  if (animations.length || drag || trayAnimating || shownScore !== state.score) requestRender();
}

function updateHud() {
  scoreEl.textContent = String(shownScore);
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

canvas.addEventListener('pointerdown', (e) => {
  if (drag || state.gameOver || !e.isPrimary || overlayOpen()) return;
  const { x, y } = pointerPos(e);
  const index = trayIndexAt(x, y);
  if (index < 0 || !state.tray[index]) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  // Fingers cover what they touch, so lift the piece above a finger. A mouse
  // pointer is precise enough to drag the piece from just above it.
  const lift = e.pointerType === 'mouse' ? L.cell * 0.25 : L.cell * 1.4;
  drag = { index, x, y, lift, start: performance.now(), target: null, pointerId: e.pointerId };
  updateTarget();
  requestRender();
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  e.preventDefault();
  const { x, y } = pointerPos(e);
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
  requestRender();
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));

// Stop iOS pinch-zoom and double-tap zoom getting in the way of play.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- moves ----------
const CHEERS = ['', '', 'Nice!', 'Great!', 'Amazing!', 'Incredible!'];

function commitMove(index, row, col) {
  const move = playMove(state, index, row, col);
  if (!move) return;
  const now = performance.now();
  const { cell, boardX, boardY } = L;

  animations.push({
    type: 'place',
    start: now,
    duration: 200,
    cells: move.shape.cells.map(([r, c]) => (row + r) * SIZE + col + c),
  });

  const cx = boardX + (col + move.shape.width / 2) * cell;
  const cy = boardY + (row + move.shape.height / 2) * cell;

  if (move.lines > 0) {
    for (const { r, c, color } of move.cleared) {
      const x = boardX + c * cell;
      const y = boardY + r * cell;
      const dist = Math.hypot(x + cell / 2 - cx, y + cell / 2 - cy) / cell;
      const delay = reduceMotion ? 0 : dist * 28;
      animations.push({ type: 'clear', start: now + delay, duration: 380, x, y, color });
      if (!reduceMotion) {
        for (let k = 0; k < 2; k++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 120 + Math.random() * 220;
          animations.push({
            type: 'spark', start: now + delay, duration: 700, color,
            x: x + cell / 2, y: y + cell / 2,
            vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 260,
            size: cell * (0.18 + Math.random() * 0.14),
          });
        }
      }
    }
  }

  const textX = Math.min(Math.max(cx, boardX + cell * 1.5), boardX + L.boardSize - cell * 1.5);
  animations.push({ type: 'text', text: `+${move.points}`, x: textX, y: cy, start: now, duration: 900, size: cell * 0.7 });

  const midX = boardX + L.boardSize / 2;
  const midY = boardY + L.boardSize / 2;
  let headline = null;
  if (move.boardCleared) headline = { text: 'All clear!', fill: '#ffe66d' };
  else if (move.lines >= 2) headline = { text: CHEERS[Math.min(move.lines, CHEERS.length - 1)], fill: '#ffe66d' };
  if (headline) {
    animations.push({ type: 'text', ...headline, x: midX, y: midY - cell * 0.6, start: now + 80, duration: 1200, size: cell * 1.1 });
  }
  if (move.lines > 0 && move.streak >= 2) {
    animations.push({
      type: 'text', text: `Combo x${move.streak}`, fill: '#ff9ed2',
      x: midX, y: midY + (headline ? cell * 0.7 : 0), start: now + 160, duration: 1200, size: cell * 0.85,
    });
  }

  if (move.dealt) trayBornAt = now;
  saveGame();

  if (move.gameOver) {
    clearTimeout(gameOverTimer);
    gameOverTimer = setTimeout(showGameOver, 900);
  }
  requestRender();
}

// ---------- overlays ----------
function showGameOver() {
  el('final-score').textContent = String(state.score);
  el('final-best').textContent = String(state.best);
  el('new-best').hidden = !(state.score > 0 && state.score > (state.startBest ?? state.best));
  el('gameover').hidden = false;
}

function startNewGame() {
  clearTimeout(gameOverTimer);
  state = newGame(Math.random, state.best);
  state.startBest = state.best; // to spot a new best score at game over
  shownScore = 0;
  animations = [];
  drag = null;
  trayBornAt = performance.now();
  saveGame();
  el('gameover').hidden = true;
  el('confirm').hidden = true;
  requestRender();
}

el('play-again').addEventListener('click', startNewGame);
el('restart').addEventListener('click', () => {
  if (state.gameOver || state.score === 0) {
    startNewGame();
  } else {
    // Drop any piece being dragged so it can't land behind the dialog.
    if (drag) {
      try { canvas.releasePointerCapture(drag.pointerId); } catch { /* ignore */ }
      drag = null;
    }
    el('confirm').hidden = false;
    requestRender();
  }
});
el('confirm-yes').addEventListener('click', startNewGame);
el('confirm-no').addEventListener('click', () => { el('confirm').hidden = true; });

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

relayout();
if (state.gameOver) showGameOver();

// Hook used by the automated browser tests.
window.blockPop = {
  get state() { return state; },
  get layout() { return L; },
  slotCenter: (i) => slotCenter(i),
  newGame: startNewGame,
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
