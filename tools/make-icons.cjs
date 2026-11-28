// Draws the app icons with a headless browser. Run: node tools/make-icons.cjs
// (needs Playwright; only used when the icon design changes).
const { chromium } = require('playwright');
const path = require('path');

const html = (size, safe) => `<!doctype html><html><body style="margin:0">
<canvas id="c" width="${size}" height="${size}"></canvas>
<script>
const s = ${size}, ctx = document.getElementById('c').getContext('2d');
// Primary blue with diagonal stripes, matching the game background.
ctx.fillStyle = '#0047ff'; ctx.fillRect(0, 0, s, s);
ctx.save(); ctx.fillStyle = '#1a5cff'; ctx.translate(s / 2, s / 2); ctx.rotate(Math.PI / 4);
const st = s / 8; for (let x = -s; x < s; x += st * 2) ctx.fillRect(x, -s, st, s * 2); ctx.restore();
function mix(a, b, t) { const pa=parseInt(a.slice(1),16), pb=parseInt(b.slice(1),16); const m=(sh)=>Math.round(((pa>>sh)&255)+(((pb>>sh)&255)-((pa>>sh)&255))*t); return 'rgb('+m(16)+','+m(8)+','+m(0)+')'; }
// Same square bevelled block as the game (js/main.js bevelSquare).
function block(x, y, bs, c) {
  const ow = bs * 0.06; ctx.fillStyle = '#000'; ctx.fillRect(x, y, bs, bs);
  const ix = x + ow, iy = y + ow, is = bs - 2 * ow, b = is * 0.16;
  ctx.fillStyle = mix(c, '#ffffff', 0.55); ctx.fillRect(ix, iy, is, is);
  ctx.fillStyle = mix(c, '#000000', 0.42); ctx.beginPath(); ctx.moveTo(ix + is, iy); ctx.lineTo(ix + is, iy + is); ctx.lineTo(ix, iy + is); ctx.closePath(); ctx.fill();
  ctx.fillStyle = c; ctx.fillRect(ix + b, iy + b, is - 2 * b, is - 2 * b);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(ix + b, iy + b, is * 0.16, is * 0.16);
}
// A 3x3 dark panel with a T of blocks and one block blasting off the corner.
const area = s * ${safe};
const cell = area / 3, pad = cell * 0.04, off = (s - area) / 2;
const sh = cell * 0.14;
ctx.fillStyle = '#000'; ctx.fillRect(off + sh, off + sh, area, area);
ctx.fillRect(off - cell * 0.05, off - cell * 0.05, area + cell * 0.1, area + cell * 0.1);
ctx.fillStyle = '#16162a'; ctx.fillRect(off, off, area, area);
ctx.fillStyle = '#25253f';
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) ctx.fillRect(off + c*cell + cell*0.06, off + r*cell + cell*0.06, cell*0.88, cell*0.88);
const cells = [[0,0,'#ff1f2d'],[0,1,'#ffe100'],[0,2,'#1f6bff'],[1,1,'#00c43a'],[2,1,'#a426ff'],[2,0,'#ff7a00']];
for (const [r, c, col] of cells) block(off + c*cell + pad, off + r*cell + pad, cell - 2*pad, col);
ctx.save(); ctx.translate(off + 2.55*cell, off + 2.35*cell); ctx.rotate(0.35);
block(-cell*0.45, -cell*0.45, cell*0.9, '#00d2ff'); ctx.restore();
</script></body></html>`;

(async () => {
  const browser = await chromium.launch();

  const out = path.join(__dirname, '..', 'icons');
  const jobs = [
    ['apple-touch-icon.png', 180, 0.78],
    ['icon-192.png', 192, 0.78],
    ['icon-512.png', 512, 0.78],
    ['icon-maskable-512.png', 512, 0.6],
  ];
  for (const [name, size, safe] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(html(size, safe));
    await page.locator('#c').screenshot({ path: path.join(out, name) });
    await page.close();
  }
  await browser.close();
})();
