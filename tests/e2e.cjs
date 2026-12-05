// Browser test: plays Block Pop in headless Chromium at iPhone size.
// Run: node tests/e2e.cjs   (needs Playwright and python3; serves a temp copy)
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');

const ROOT = path.join(__dirname, '..');
const PORT = 8765;
const URL = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'blockpop-shots-'));

function copySite(dest) {
  for (const f of ['index.html', 'style.css', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(ROOT, f), path.join(dest, f));
  for (const d of ['js', 'icons']) fs.cpSync(path.join(ROOT, d), path.join(dest, d), { recursive: true });
}

async function main() {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'blockpop-site-'));
  copySite(site);
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: site, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  const errors = [];
  try {
    const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
    // Most checks play the game as the home-screen app. iOS marks that with
    // navigator.standalone, which a browser test has to fake.
    const asInstalled = (ctx) => ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
    });
    const context = await browser.newContext({ ...iphone, hasTouch: true });
    await asInstalled(context);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    // Dismiss "Tap anywhere to play" (it blocks play) by tapping the blank space at the bottom.
    async function tapToPlay(p) {
      if (!(await p.evaluate(() => window.blockPop.tapHint))) return;
      const blank = await p.evaluate(() => {
        const r = document.getElementById('game').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.bottom - 10 };
      });
      // Chrome's touch emulation drops the click from the first tap after a
      // drag it didn't use, so tap again if the first one doesn't land.
      for (let i = 0; i < 3 && (await p.evaluate(() => window.blockPop.tapHint)); i++) {
        await p.touchscreen.tap(blank.x, blank.y);
        await p.waitForTimeout(100);
      }
      assert.equal(await p.evaluate(() => window.blockPop.tapHint), false, 'tap message gone after a tap');
    }

    // What block `b` of tray piece `i` looks like: the colour at its middle
    // and on its left side, each as [r, g, b, alpha]. A piece that can't go on
    // the board as it is is drawn hollow: a flat frame in its own colour with
    // nothing drawn in the middle, so the page's blue shows through.
    const CLEAR = [0, 0, 0, 0];
    const solid = (hex) => [...[0, 2, 4].map((k) => parseInt(hex.slice(1 + k, 3 + k), 16)), 255];
    const RED = solid('#ff1f2d');
    const BLUE = solid('#1f6bff');
    const GREEN = solid('#00c43a');
    const PURPLE = solid('#a426ff');
    const blockLook = (p, i, b) => p.evaluate(async ([i, b]) => {
      const { SHAPES } = await import('./js/logic.js');
      const bp = window.blockPop;
      const shape = SHAPES[bp.state.tray[i].shape];
      const cs = bp.trayCell(i);
      const c = bp.slotCenter(i);
      const [row, col] = shape.cells[b];
      const x = c.x + (col + 0.5 - shape.width / 2) * cs;
      const y = c.y + (row + 0.5 - shape.height / 2) * cs;
      const canvas = document.getElementById('game');
      const k = canvas.width / canvas.getBoundingClientRect().width;
      const at = (x, y) => [...canvas.getContext('2d').getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data];
      return { middle: at(x, y), side: at(x - cs * 0.36, y) };
    }, [i, b]);
    const hollowIn = (color) => ({ middle: CLEAR, side: color });

    await page.goto(URL);
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await page.waitForTimeout(700);
    // "Tap anywhere to play" shows until the first tap, which starts the sound.
    assert.equal(await page.evaluate(() => window.blockPop.tapHint), true, 'tap message shown on first open');
    assert.equal(await page.evaluate(() => window.blockPop.isInstalled()), true, 'runs as the home-screen app');
    assert.ok(await page.evaluate(() => document.getElementById('install').hidden), 'no install tip in the home-screen app');
    await page.screenshot({ path: path.join(SHOTS, '1-start.png') });
    await tapToPlay(page);
    assert.equal(await page.evaluate(() => window.blockPop.tapHint), false, 'tap message gone after the first tap');
    assert.equal(await page.evaluate(async () => (await import('./js/sound.js')).needsTap()), false, 'sound running after the tap');

    // Screen position (page coords) of a finger that drops tray piece `i` at row/col.
    const fingerFor = (i, row, col, liftCells) => page.evaluate(([i, row, col, liftCells]) => {
      const bp = window.blockPop;
      const L = bp.layout;
      const SH = { w: 0, h: 0 };
      const item = bp.state.tray[i];
      const shapeRows = window.__shapeSize(item.shape);
      SH.w = shapeRows.w; SH.h = shapeRows.h;
      const rect = document.getElementById('game').getBoundingClientRect();
      const start = bp.slotCenter(i);
      return {
        start: { x: rect.left + start.x, y: rect.top + start.y },
        end: {
          x: rect.left + L.boardX + col * L.cell + (SH.w * L.cell) / 2,
          y: rect.top + L.boardY + row * L.cell + SH.h * L.cell + liftCells * L.cell,
        },
      };
    }, [i, row, col, liftCells]);
    await page.evaluate(async () => {
      const { SHAPES } = await import('./js/logic.js');
      window.__shapeSize = (id) => ({ w: SHAPES[id].width, h: SHAPES[id].height });
      window.__logic = await import('./js/logic.js');
    });

    // Real touch drag through the Chrome DevTools protocol (touch lifts the piece 1.4 cells).
    const cdp = await context.newCDPSession(page);
    async function touchDrag(i, row, col) {
      const { start, end } = await fingerFor(i, row, col, 1.4);
      const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(start) });
      for (let k = 1; k <= 8; k++) {
        const p = { x: start.x + ((end.x - start.x) * k) / 8, y: start.y + ((end.y - start.y) * k) / 8 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(p) });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(60);
    }

    // 1) Set up a nearly full row and complete it by dragging.
    await page.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(0);
      for (let c = 0; c < 8; c++) if (c < 4) s.board[7 * 8 + c] = 2;
      s.tray = [{ shape: 'bar4h', color: 4 }, { shape: 'sq2', color: 5 }, { shape: 'c3a', color: 1 }];
      s.score = 0; s.streak = 0; s.misses = 0;
    });
    await touchDrag(0, 7, 4);
    let st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.equal(st.tray[0], null, 'piece left the tray');
    assert.ok(st.board.every((v) => v === 0), 'row cleared, board empty');
    assert.equal(st.score, 4 + 20 + 300, 'score for 4 blocks + 1 line + all-clear bonus');
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(SHOTS, '2-clearing.png') });

    // 1b) Sounds: the clear played the right ones, mute works and is remembered,
    // and every sound renders to audible, undistorted audio.
    let sounds = await page.evaluate(() => [...window.blockPop.sounds]);
    for (const name of ['place', 'clear', 'allClear']) assert.ok(sounds.includes(name), `${name} sound played`);
    await page.waitForTimeout(900); // let the screen shake settle before tapping the score bar
    await page.tap('#sound');
    assert.equal(await page.evaluate(() => localStorage.getItem('blockpop.muted')), '1', 'mute saved');
    assert.ok(await page.evaluate(() => document.getElementById('sound').classList.contains('muted')), 'button shows muted');
    const countMuted = await page.evaluate(() => window.blockPop.sounds.length);
    await page.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(0);
      s.tray = [{ shape: 'sq2', color: 1 }, { shape: 'sq2', color: 2 }, { shape: 'sq2', color: 3 }];
    });
    await touchDrag(0, 0, 0);
    assert.equal(await page.evaluate(() => window.blockPop.sounds.length), countMuted, 'no sounds while muted');
    await page.reload();
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    assert.ok(await page.evaluate(() => document.getElementById('sound').classList.contains('muted')), 'still muted after reload');
    assert.equal(await page.evaluate(() => window.blockPop.tapHint), false, 'no tap message when sound is off');
    await page.tap('#sound');
    sounds = await page.evaluate(() => [...window.blockPop.sounds]);
    assert.ok(sounds.includes('soundOn'), 'sound-on chime played');
    const levels = await page.evaluate(async () => {
      const { SOUNDS, makeOutput } = await import('./js/sound.js');
      const out = {};
      for (const name of Object.keys(SOUNDS)) {
        const ctx = new OfflineAudioContext(1, 44100 * 2.5, 44100);
        SOUNDS[name](makeOutput(ctx), 0.01, { lines: 3, streak: 4, blocks: 9 });
        const data = (await ctx.startRendering()).getChannelData(0);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v));
        out[name] = peak;
      }
      return out;
    });
    for (const [name, peak] of Object.entries(levels)) {
      assert.ok(peak > 0.05 && peak <= 1, `${name} sound is audible and not clipping (peak ${peak.toFixed(3)})`);
    }
    await page.evaluate(async () => {
      window.__logic = await import('./js/logic.js');
      window.__shapeSize = (id) => ({ w: window.__logic.SHAPES[id].width, h: window.__logic.SHAPES[id].height });
    });

    // 2) Dropping off the board does nothing.
    const { start } = await fingerFor(1, 0, 0, 1.4);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 5, y: start.y - 5, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.ok(st.tray[1], 'piece returned to tray');

    // 3) A drag mid-way shows the ghost preview (screenshot only).
    await page.evaluate(() => {
      const s = window.blockPop.state;
      for (let c = 0; c < 6; c++) s.board[3 * 8 + c] = 6;
    });
    const mid = await fingerFor(1, 2, 6, 1.4);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...mid.start, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...mid.end, id: 1 }] });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS, '3-preview.png') });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.ok(st.board.slice(24, 32).every((v) => v === 0), 'row 3 cleared by the 2x2');

    // 4) Play 60 random legal moves by touch and check the state stays sane.
    for (let n = 0; n < 60; n++) {
      const move = await page.evaluate(() => {
        const { SHAPES, canPlace } = window.__logic;
        const s = window.blockPop.state;
        if (s.gameOver) return null;
        const opts = [];
        s.tray.forEach((t, i) => {
          if (!t) return;
          for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (canPlace(s.board, SHAPES[t.shape], r, c)) opts.push([i, r, c]);
        });
        return opts[Math.floor(Math.random() * opts.length)];
      });
      if (!move) break;
      const before = await page.evaluate(() => window.blockPop.state.score);
      await touchDrag(...move);
      const after = await page.evaluate(() => window.blockPop.state.score);
      assert.ok(after > before, `move ${n} scored`);
    }
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, '4-midgame.png') });

    // 5) The game survives a reload (saved to localStorage).
    if (await page.evaluate(() => window.blockPop.state.gameOver)) {
      // Random play boxed itself in; start again and make one move to have something to save.
      await page.evaluate(() => window.blockPop.newGame());
      await touchDrag(0, 0, 0);
    }
    const saved = await page.evaluate(() => JSON.stringify(window.blockPop.state));
    await page.reload();
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    const restored = await page.evaluate(() => JSON.stringify(window.blockPop.state));
    assert.equal(JSON.parse(restored).score, JSON.parse(saved).score, 'score restored');
    assert.deepEqual(JSON.parse(restored).board, JSON.parse(saved).board, 'board restored');

    // 5b) After opening again, "Tap anywhere to play" blocks play until a tap.
    assert.equal(await page.evaluate(() => window.blockPop.tapHint), true, 'tap message back after reopening');
    await page.evaluate(async () => {
      window.__logic = await import('./js/logic.js');
      window.__shapeSize = (id) => ({ w: window.__logic.SHAPES[id].width, h: window.__logic.SHAPES[id].height });
      const s = window.blockPop.state;
      s.board.fill(0);
      s.tray = [{ shape: 'sq2', color: 1 }, { shape: 'sq2', color: 2 }, { shape: 'sq2', color: 3 }];
    });
    await touchDrag(0, 0, 0);
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.ok(st.tray[0] && st.board.every((v) => v === 0), 'piece not placed before the first tap');
    await tapToPlay(page);
    await touchDrag(0, 0, 0);
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.equal(st.tray[0], null, 'piece placed after the first tap');

    // 6) Game over: nothing in the tray fits.
    await page.evaluate(async () => {
      window.__logic = await import('./js/logic.js');
      window.__shapeSize = (id) => ({ w: window.__logic.SHAPES[id].width, h: window.__logic.SHAPES[id].height });
      const s = window.blockPop.state;
      s.board.fill(3);
      for (let i = 0; i < 8; i++) s.board[i * 8 + i] = 0;
      s.board[1] = s.board[8] = 0;
      s.tray = [{ shape: 'c3a', color: 1 }, { shape: 'sq3', color: 2 }, { shape: 'sq3', color: 6 }];
      s.gameOver = false;
    });
    // A piece that doesn't fit is drawn hollow. It stays put when touched and
    // shakes its head, with a sound.
    assert.deepEqual(await page.evaluate(() => window.blockPop.status), ['fits', 'stuck', 'stuck'], 'the tray knows which pieces fit');
    await page.evaluate(() => { window.blockPop.sounds.length = 0; });
    await touchDrag(1, 0, 0);
    assert.deepEqual(await page.evaluate(() => [...window.blockPop.sounds]), ['nope'], 'a piece that does not fit is not picked up');
    await page.waitForTimeout(500); // let the shake finish
    await page.screenshot({ path: path.join(SHOTS, '5a-no-room.png') });
    assert.deepEqual((await blockLook(page, 0, 0)).middle, RED, 'a piece that fits is solid, in its own colour');
    assert.deepEqual(await blockLook(page, 1, 4), hollowIn(BLUE), 'a piece that does not fit is hollow');
    assert.deepEqual(await blockLook(page, 2, 4), hollowIn(PURPLE), 'and so is the other one');
    await touchDrag(0, 0, 0);
    // Reload straight away, before the game-over card has appeared: it must
    // still show on the next launch rather than silently starting a new game.
    await page.reload();
    await page.waitForSelector('#gameover:not([hidden])', { timeout: 3000 });
    assert.ok(Number(await page.textContent('#final-score')) > 0, 'final score shown after reload');
    assert.equal(await page.evaluate(() => window.blockPop.tapHint), false, 'no tap message behind the game-over card');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, '5-gameover.png') });
    const best = await page.evaluate(() => Number(localStorage.getItem('blockpop.best')));
    assert.ok(best > 0, 'best score saved');
    await page.tap('#play-again');
    await page.waitForSelector('#gameover', { state: 'hidden' });
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.equal(st.score, 0);
    assert.equal(st.best, best);
    assert.equal(await page.textContent('#best'), String(best));

    // 6b) A saved game with an empty tray is repaired on load, not stuck.
    await page.evaluate(() => {
      const s = JSON.parse(JSON.stringify(window.blockPop.state));
      s.tray = [null, null, null];
      s.gameOver = false;
      localStorage.setItem('blockpop.game.v1', JSON.stringify(s));
    });
    await page.reload();
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.ok(st.tray.every(Boolean), 'empty tray refilled on load');

    // 6c) A saved game holding a shape that was later removed keeps its board and gets a new tray.
    await page.evaluate(() => {
      const s = JSON.parse(JSON.stringify(window.blockPop.state));
      s.board[63] = 4;
      s.score = 77;
      s.tray = [{ shape: 'dot', color: 1 }, null, { shape: 'sq2', color: 2 }];
      localStorage.setItem('blockpop.game.v1', JSON.stringify(s));
      // Stop the save-on-hide during reload from overwriting what was just stored.
      window.addEventListener('visibilitychange', (e) => e.stopImmediatePropagation(), true);
    });
    await page.reload();
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    st = await page.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.equal(st.score, 77, 'old saved game kept');
    assert.equal(st.board[63], 4, 'old board kept');
    assert.ok(st.tray.every((t) => t && t.shape !== 'dot'), 'fresh tray without the removed shape');
    await page.evaluate(async () => {
      window.__logic = await import('./js/logic.js');
      window.__shapeSize = (id) => ({ w: window.__logic.SHAPES[id].width, h: window.__logic.SHAPES[id].height });
    });

    // 7) Restart button asks first once there is a score.
    await page.evaluate(() => { window.blockPop.state.score = 50; });
    await page.tap('#restart');
    await page.waitForSelector('#confirm:not([hidden])');
    await page.screenshot({ path: path.join(SHOTS, '6-confirm.png') });
    await page.tap('#confirm-no');
    assert.equal(await page.evaluate(() => window.blockPop.state.score), 50);

    // 8) Offline: once the service worker is in control, the game loads with no network.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    assert.equal(await page.title(), 'Block Pop');
    // A home-screen icon may open a slightly different address; it must still load offline.
    for (const alt of ['index.html', '?source=homescreen']) {
      await page.goto(new globalThis.URL(alt, URL).href);
      await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    }
    await page.goto(URL);
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    await context.setOffline(false);

    // 9) Update flow: deploy a new version, the banner appears, tapping it reloads onto it.
    const sw = fs.readFileSync(path.join(site, 'sw.js'), 'utf8');
    fs.writeFileSync(path.join(site, 'sw.js'), sw.replace(/const VERSION = '[^']+'/, "const VERSION = 'test-next'"));
    fs.writeFileSync(path.join(site, 'style.css'), fs.readFileSync(path.join(site, 'style.css'), 'utf8') + '\n/* next */\n');
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await page.waitForSelector('#update:not([hidden])', { timeout: 5000 });
    await page.screenshot({ path: path.join(SHOTS, '7-update.png') });
    const scoreBefore = await page.evaluate(() => window.blockPop.state.score);
    await Promise.all([page.waitForNavigation(), page.tap('#update')]);
    await page.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(page);
    const keys = await page.evaluate(() => caches.keys());
    assert.deepEqual(keys, ['block-pop-test-next'], 'old cache removed');
    const css = await page.evaluate(() => fetch('style.css').then((r) => r.text()));
    assert.ok(css.includes('/* next */'), 'new files served');
    assert.equal(await page.evaluate(() => window.blockPop.state.score), scoreBefore, 'game kept across update');

    // 10) Small phone (iPhone SE) in a Safari tab: the layout fits and the
    // "Add to Home Screen" tip shows below the tray until it is hidden.
    const se = await browser.newContext({ ...devices['iPhone SE'], hasTouch: true });
    const p2 = await se.newPage();
    p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(URL);
    await p2.waitForFunction(() => window.blockPop && window.blockPop.layout);
    assert.equal(await p2.evaluate(() => window.blockPop.isInstalled()), false, 'runs in a browser tab');
    assert.ok(!(await p2.evaluate(() => document.getElementById('install').hidden)), 'install tip shown in a browser tab');
    await tapToPlay(p2);
    await p2.waitForTimeout(700);
    let L = await p2.evaluate(() => window.blockPop.layout);
    assert.ok(L.trayY + L.trayH <= L.h, 'tray fits on screen');
    assert.ok(L.boardX >= 8, 'board inside screen');
    const tipTop = await p2.evaluate(() => {
      const c = document.getElementById('game').getBoundingClientRect();
      return document.getElementById('install').getBoundingClientRect().top - c.top;
    });
    assert.ok(L.trayY + L.trayH <= tipTop, 'tray clear of the install tip');
    assert.ok(L.bottom - (L.trayY + L.trayH) >= 24, 'room under the tray for "Tap anywhere to play"');
    await p2.screenshot({ path: path.join(SHOTS, '8-iphone-se-tip.png') });
    await p2.tap('#install-close');
    assert.ok(await p2.evaluate(() => document.getElementById('install').hidden), 'install tip hidden after tapping x');
    await p2.reload();
    await p2.waitForFunction(() => window.blockPop && window.blockPop.layout);
    assert.ok(await p2.evaluate(() => document.getElementById('install').hidden), 'install tip stays hidden');
    await tapToPlay(p2);
    await p2.waitForTimeout(700);
    L = await p2.evaluate(() => window.blockPop.layout);
    assert.ok(L.trayY + L.trayH <= L.h, 'tray fits on screen');
    assert.ok(L.bottom - (L.trayY + L.trayH) >= 24, 'room under the tray for "Tap anywhere to play"');
    const underSwitch = await p2.evaluate(() => {
      const c = document.getElementById('game').getBoundingClientRect();
      return c.top + window.blockPop.layout.boardY - 11 - document.getElementById('modes').getBoundingClientRect().bottom;
    });
    assert.ok(underSwitch >= 4, 'board panel clear of the mode switch');
    await p2.screenshot({ path: path.join(SHOTS, '8-iphone-se.png') });

    // 11) Android phone in a Chrome tab: the tip waits for Chrome's install
    // prompt, falls back to the menu steps, and offers an Install button
    // once Chrome offers the prompt. The test stands in for Chrome's prompt
    // (and blocks any real one) so it behaves the same every run.
    const android = await browser.newContext({ ...devices['Pixel 7'], hasTouch: true });
    await android.addInitScript(() => {
      window.addEventListener('beforeinstallprompt', (e) => { if (!e.fake) e.stopImmediatePropagation(); }, true);
      window.offerInstall = (outcome) => {
        const e = new Event('beforeinstallprompt', { cancelable: true });
        e.fake = true;
        e.prompt = () => { window.prompted = (window.prompted || 0) + 1; return Promise.resolve(); };
        e.userChoice = Promise.resolve({ outcome });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      };
    });
    const pa = await android.newPage();
    pa.on('pageerror', (e) => errors.push(String(e)));
    const tipState = () => pa.evaluate(() => {
      const shown = (id) => !document.getElementById(id).hidden;
      return { tip: shown('install'), steps: shown('install-android'), ios: shown('install-ios'), button: shown('install-button') };
    });
    await pa.goto(URL);
    await pa.waitForFunction(() => window.blockPop && window.blockPop.layout);
    assert.equal((await tipState()).tip, false, 'android tip waits for the install prompt');
    await pa.waitForFunction(() => !document.getElementById('install').hidden, null, { timeout: 5000 });
    assert.deepEqual(await tipState(), { tip: true, steps: true, ios: false, button: false }, 'menu steps when Chrome offers no prompt');
    await tapToPlay(pa);
    await pa.waitForTimeout(500);
    await pa.screenshot({ path: path.join(SHOTS, '9-android-steps.png') });
    // Chrome offers the prompt; the player says no, so the steps come back.
    assert.equal(await pa.evaluate(() => window.offerInstall('dismissed')), true, 'Chrome\'s own install bar held back');
    assert.deepEqual(await tipState(), { tip: true, steps: false, ios: false, button: true }, 'install button shown');
    let La = await pa.evaluate(() => window.blockPop.layout);
    const tipTopA = await pa.evaluate(() => {
      const c = document.getElementById('game').getBoundingClientRect();
      return document.getElementById('install').getBoundingClientRect().top - c.top;
    });
    assert.ok(La.trayY + La.trayH <= tipTopA, 'tray clear of the android tip');
    await pa.screenshot({ path: path.join(SHOTS, '10-android-install.png') });
    await pa.tap('#install-button');
    await pa.waitForFunction(() => !document.getElementById('install-android').hidden);
    assert.equal(await pa.evaluate(() => window.prompted), 1, 'install prompt opened');
    assert.deepEqual(await tipState(), { tip: true, steps: true, ios: false, button: false }, 'steps again after saying no');
    // Offered again; this time the player installs, and the tip goes for good.
    await pa.evaluate(() => window.offerInstall('accepted'));
    await pa.tap('#install-button');
    await pa.waitForFunction(() => document.getElementById('install').hidden);
    assert.equal(await pa.evaluate(() => window.prompted), 2, 'install prompt opened again');
    await pa.reload();
    await pa.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await pa.waitForTimeout(3500);
    assert.equal((await tipState()).tip, false, 'tip stays hidden after installing');
    await android.close();

    // 12) Spin mode, in its own context: it keeps its own game and best
    // score, a tap on a tray piece turns it, and a drag places it as usual.
    const c4 = await browser.newContext({ ...iphone, hasTouch: true });
    await asInstalled(c4);
    // A Spin game and best score saved before Spin's deals last got harder
    // (v2 keys), seeded once before the app first loads.
    await c4.addInitScript(() => {
      try {
        if (sessionStorage.getItem('test.seeded')) return;
        sessionStorage.setItem('test.seeded', '1');
        localStorage.setItem('blockpop.spin.best.v2', '999');
        localStorage.setItem('blockpop.spin.game.v2', '{"score":999}');
      } catch { /* a page without storage */ }
    });
    const p4 = await c4.newPage();
    p4.on('pageerror', (e) => errors.push(String(e)));
    p4.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p4.goto(URL);
    await p4.waitForFunction(() => window.blockPop && window.blockPop.layout);
    assert.deepEqual(await p4.evaluate(() => [localStorage.getItem('blockpop.spin.best.v2'), localStorage.getItem('blockpop.spin.game.v2')]),
      [null, null], 'Spin saves from the easier deals are wiped');
    await tapToPlay(p4);
    const cdp4 = await c4.newCDPSession(p4);
    const switchShows = () => p4.evaluate(() => [...document.querySelectorAll('#modes button')]
      .map((b) => `${b.dataset.mode}:${b.getAttribute('aria-pressed')}`).join(' '));
    const state4 = () => p4.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    const hudHeight = () => p4.evaluate(() => document.getElementById('hud').getBoundingClientRect().height);
    assert.equal(await p4.evaluate(() => window.blockPop.mode), 'classic', 'new players start in Classic');
    assert.equal(await switchShows(), 'classic:true spin:false', 'the switch shows Classic');
    const hudH = await hudHeight();

    // A Classic game in progress is put away by switching to Spin.
    await p4.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(0);
      s.board[0] = 1;
      s.score = 123456;
      s.best = 123456;
      s.tray = [{ shape: 'sq2', color: 1 }, { shape: 'bar4h', color: 2 }, { shape: 'c3a', color: 3 }];
    });
    await p4.tap('#modes [data-mode="spin"]');
    assert.equal(await p4.evaluate(() => window.blockPop.mode), 'spin', 'tapping Spin switches mode');
    assert.equal(await switchShows(), 'classic:false spin:true', 'the switch shows Spin');
    assert.equal(await p4.evaluate(() => localStorage.getItem('blockpop.mode')), 'spin', 'mode remembered');
    assert.equal(JSON.parse(await p4.evaluate(() => localStorage.getItem('blockpop.game.v1'))).score, 123456, 'Classic game saved when switching away');
    st = await state4();
    assert.equal(st.mode, 'spin', 'a Spin game');
    assert.equal(st.score, 0, 'Spin starts its own game');
    assert.equal(st.best, 0, 'Spin has its own best score');
    await p4.waitForTimeout(350);
    await p4.screenshot({ path: path.join(SHOTS, '11-spin.png') });

    // A tap on a tray piece turns it a quarter turn clockwise, and a small
    // wobble still counts as a tap.
    await p4.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(0);
      for (let r = 0; r < 4; r++) s.board[r * 8] = 2; // column 0 needs 4 more
      s.board[7 * 8 + 7] = 3;
      s.score = 0; s.streak = 0; s.misses = 0;
      s.tray = [{ shape: 'bar4h', color: 4 }, { shape: 'l4a', color: 1 }, { shape: 'sq2', color: 5 }];
    });
    const slot4 = (i) => p4.evaluate((i) => {
      const r = document.getElementById('game').getBoundingClientRect();
      const c = window.blockPop.slotCenter(i);
      return { x: r.left + c.x, y: r.top + c.y };
    }, i);
    async function touchTap(at, wobble = 0) {
      await cdp4.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...at, id: 1 }] });
      if (wobble) await cdp4.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + wobble, y: at.y, id: 1 }] });
      await cdp4.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await p4.waitForTimeout(50);
    }
    const trayShapes = () => p4.evaluate(() => window.blockPop.state.tray.map((t) => t && t.shape));
    await touchTap(await slot4(1));
    assert.deepEqual(await trayShapes(), ['bar4h', 'l4e', 'sq2'], 'a tap turns the piece');
    assert.ok((await p4.evaluate(() => [...window.blockPop.sounds])).includes('turn'), 'turn sound played');
    for (let k = 0; k < 3; k++) await touchTap(await slot4(1), 6);
    assert.deepEqual(await trayShapes(), ['bar4h', 'l4a', 'sq2'], 'four turns bring it back round');
    await touchTap(await slot4(0));
    await p4.waitForTimeout(80);
    await p4.screenshot({ path: path.join(SHOTS, '12-spin-turning.png') });
    assert.deepEqual(await trayShapes(), ['bar4v', 'l4a', 'sq2'], 'the bar stands up');
    assert.equal(JSON.parse(await p4.evaluate(() => localStorage.getItem('blockpop.spin.game.v3'))).tray[0].shape, 'bar4v', 'turns are saved');

    // A drag places the turned piece, as in Classic: it fills column 0. The
    // piece only lifts once the finger moves, so hold still a moment before
    // letting go while it finishes rising above the finger.
    const f4 = await p4.evaluate(() => {
      const L = window.blockPop.layout;
      const r = document.getElementById('game').getBoundingClientRect();
      const c = window.blockPop.slotCenter(0);
      return {
        start: { x: r.left + c.x, y: r.top + c.y },
        end: { x: r.left + L.boardX + 0.5 * L.cell, y: r.top + L.boardY + (4 + 4 + 1.4) * L.cell },
      };
    });
    await cdp4.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...f4.start, id: 1 }] });
    for (let k = 1; k <= 8; k++) {
      const pt = { x: f4.start.x + ((f4.end.x - f4.start.x) * k) / 8, y: f4.start.y + ((f4.end.y - f4.start.y) * k) / 8 };
      await cdp4.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...pt, id: 1 }] });
    }
    await p4.waitForTimeout(150);
    await cdp4.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p4.waitForTimeout(60);
    st = await state4();
    assert.equal(st.tray[0], null, 'turned piece placed');
    assert.ok([0, 1, 2, 3, 4, 5, 6, 7].every((r) => st.board[r * 8] === 0), 'column 0 filled and cleared');
    assert.equal(st.score, 4 + 20, 'scores as in Classic');

    // A square looks the same turned, so a tap doesn't turn it: it shakes
    // its head instead.
    await p4.evaluate(() => { window.blockPop.sounds.length = 0; });
    await touchTap(await slot4(2));
    assert.equal((await trayShapes())[2], 'sq2', 'a square does not turn');
    assert.deepEqual(await p4.evaluate(() => [...window.blockPop.sounds]), ['nope'], 'a tapped square says no');

    // A piece that doesn't fit as it is is drawn hollow and can't be picked
    // up, even one that would fit turned. A tap still turns it, and it fills
    // in once it fits.
    await p4.waitForTimeout(900); // let the screen shake settle
    await p4.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(1);
      for (let i = 0; i < 8; i++) s.board[i * 8 + i] = 0; // no line complete
      for (let r = 0; r < 4; r++) s.board[r * 8] = 0; // room for an upright bar
      s.tray = [{ shape: 'bar4h', color: 4 }, { shape: 'l4a', color: 1 }, { shape: 'sq2', color: 5 }];
    });
    assert.deepEqual(await p4.evaluate(() => window.blockPop.status), ['turn', 'stuck', 'stuck'], 'the tray knows which pieces fit');
    await p4.evaluate(() => { window.blockPop.sounds.length = 0; });
    const bar = await slot4(0);
    await cdp4.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...bar, id: 1 }] });
    for (let k = 1; k <= 6; k++) {
      await cdp4.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bar.x, y: bar.y - k * 15, id: 1 }] });
    }
    await p4.waitForTimeout(120);
    await p4.screenshot({ path: path.join(SHOTS, '13-spin-wont-fit.png') });
    await cdp4.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p4.waitForTimeout(50);
    assert.deepEqual(await trayShapes(), ['bar4h', 'l4a', 'sq2'], 'a piece that only fits turned is not picked up');
    assert.deepEqual(await p4.evaluate(() => [...window.blockPop.sounds]), ['nope'], 'it says no instead');
    assert.equal(await p4.evaluate(() => window.blockPop.press), null, 'and the finger lets go of it');
    await p4.waitForTimeout(400); // let the shake finish
    assert.deepEqual(await blockLook(p4, 0, 0), hollowIn(GREEN), 'a piece that only fits turned is hollow');
    await touchTap(bar);
    assert.deepEqual(await trayShapes(), ['bar4v', 'l4a', 'sq2'], 'a tap still turns it');
    assert.deepEqual(await p4.evaluate(() => window.blockPop.status), ['fits', 'stuck', 'stuck'], 'standing up, it fits');
    await p4.waitForTimeout(300); // let it finish turning and filling in
    assert.deepEqual((await blockLook(p4, 0, 0)).middle, GREEN, 'and it fills in');
    assert.deepEqual(await blockLook(p4, 1, 0), hollowIn(RED), 'the others stay hollow');

    // Back to Classic: its game is just as it was left, and a tap there
    // doesn't turn anything.
    await p4.waitForTimeout(400);
    await p4.evaluate(() => document.querySelector('#modes [data-mode="classic"]').click());
    st = await state4();
    assert.equal(st.mode, 'classic', 'back in Classic');
    assert.equal(st.score, 123456, 'Classic game picked up where it was left');
    assert.deepEqual(st.tray.map((t) => t && t.shape), ['sq2', 'bar4h', 'c3a'], 'with the same pieces');
    await p4.waitForTimeout(100);
    assert.ok(await p4.evaluate(() => document.getElementById('score').classList.contains('longer')), 'long score shown smaller');
    assert.equal(await hudHeight(), hudH, 'the HUD keeps its height with a long score');
    const fit = await p4.evaluate(() => [document.getElementById('game').getBoundingClientRect().height, window.blockPop.layout.h]);
    assert.ok(Math.abs(fit[0] - fit[1]) < 1, 'board laid out for the space it has');
    await touchTap(await slot4(1));
    assert.deepEqual(await trayShapes(), ['sq2', 'bar4h', 'c3a'], 'Classic pieces never turn');

    // The mode played last comes back after a reload, with its own best score.
    await p4.evaluate(() => document.querySelector('#modes [data-mode="spin"]').click());
    await p4.reload();
    await p4.waitForFunction(() => window.blockPop && window.blockPop.layout);
    assert.equal(await p4.evaluate(() => window.blockPop.mode), 'spin', 'opens in the mode played last');
    assert.equal(await switchShows(), 'classic:false spin:true', 'and the switch shows it');
    assert.equal((await state4()).score, 24, 'Spin game restored');
    assert.equal(await p4.evaluate(() => localStorage.getItem('blockpop.spin.best.v3')), '24', 'Spin best score saved');
    assert.equal(await p4.evaluate(() => localStorage.getItem('blockpop.best')), '123456', 'Classic best score kept apart');

    // A game that has just ended shows its score before the mode can change.
    const switched = await p4.evaluate(() => {
      window.blockPop.state.gameOver = true;
      return window.blockPop.setMode('classic');
    });
    assert.equal(switched, false, 'no switching away from a game that just ended');
    await c4.close();

    // 13) Opening the restart dialog mid-drag cancels the drag. Run last, in
    // its own context: Chrome's touch emulation drops the next tap after a
    // dialog opens under a finger that is still down.
    const c3 = await browser.newContext({ ...iphone, hasTouch: true });
    await asInstalled(c3);
    const p3 = await c3.newPage();
    p3.on('pageerror', (e) => errors.push(String(e)));
    await p3.goto(URL);
    await p3.waitForFunction(() => window.blockPop && window.blockPop.layout);
    await tapToPlay(p3);
    const cdp3 = await c3.newCDPSession(p3);
    await p3.evaluate(() => {
      const s = window.blockPop.state;
      s.board.fill(0);
      s.score = 10;
      s.tray = [{ shape: 'sq2', color: 1 }, { shape: 'sq2', color: 2 }, { shape: 'sq2', color: 3 }];
    });
    const dd = await p3.evaluate(() => {
      const L = window.blockPop.layout;
      const r = document.getElementById('game').getBoundingClientRect();
      const st = window.blockPop.slotCenter(0);
      return {
        start: { x: r.left + st.x, y: r.top + st.y },
        end: { x: r.left + L.boardX + 4.5 * L.cell, y: r.top + L.boardY + 5 * L.cell + 1.4 * L.cell },
      };
    });
    await cdp3.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...dd.start, id: 1 }] });
    await cdp3.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...dd.end, id: 1 }] });
    await p3.evaluate(() => document.getElementById('restart').click());
    await cdp3.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    st = await p3.evaluate(() => JSON.parse(JSON.stringify(window.blockPop.state)));
    assert.ok(!(await p3.evaluate(() => document.getElementById('confirm').hidden)), 'dialog open');
    assert.ok(st.board.every((v) => v === 0) && st.tray[0], 'no piece placed behind the dialog');
    await c3.close();

    assert.deepEqual(errors, [], 'no console errors');
    console.log(`All browser checks passed. Screenshots in ${SHOTS}`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
